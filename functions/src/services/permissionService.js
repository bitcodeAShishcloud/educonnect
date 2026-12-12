'use strict';

// The only writer of `users.permissions`. The admin route is the only caller;
// the field is server-owned (never in MUTABLE_USER_FIELDS and never in the
// owner update rule), so a teacher can never grant themselves a flag.
//
// The permission write and its audit entry share one Firestore transaction:
// the callback may be retried on contention but commits exactly once, so a
// retry cannot duplicate the audit row.
//
// Revoke cascade (08-03, CANC-03): only a true->false transition fires it.
// Inside the same transaction, after every read and before any write, the
// teacher's scheduled meetings are cancelled (status cancelled +
// cancelled_at — the guard transition shape from meetingService's
// cancelMeeting, written directly because that primitive opens its own
// transaction and cannot be nested) and their published exams are drafted
// when they have no attempt or closed (status closed + closed_at) when one
// exists, so in-progress attempts stay finishable. Ongoing meetings are
// never force-ended and no submission, draft or grade is deleted. One
// permission.cascade summary entry with scalar counts is co-written beside
// permission.update. Cancellation pushes run only after commit, once per
// cancelled meeting, with a secret-free payload.

const { FieldValue } = require('firebase-admin/firestore');
const { ApiError } = require('../middleware');
const { db } = require('./firestoreService');
const { isPermissionKey } = require('../constants/permissions');
const { AUDIT_ACTIONS } = require('../constants/auditActions');
const { buildEntry, recordWithin } = require('./auditService');

// Documents transitioned per collection per transaction pass. Task 2 adds
// limit(CASCADE_LIMIT + 1) truncation detection and bounded post-commit
// follow-up passes, so a larger cascade completes idempotently; pushes and
// the per-pass summary audit still commit exactly once per pass.
const CASCADE_LIMIT = 50;

// Injectable notifier seam (same shape as meetingService): production
// resolves lazily; tests replace it without touching FCM or credentials.
let notifierProvider = null;

function __setNotifierProvider(provider) {
  notifierProvider = provider;
}

function __resetNotifierProvider() {
  notifierProvider = null;
}

function resolveNotifier() {
  if (typeof notifierProvider === 'function') {
    return notifierProvider;
  }
  // Lazy require keeps the FCM sender out of module import and out of tests
  // that inject a fake.
  return require('./notificationService').notifyClass;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function validatePatch(patch) {
  if (!isPlainObject(patch)) {
    throw new ApiError(
      'INVALID_PERMISSION',
      422,
      'permissions must be an object of boolean flags'
    );
  }
  const keys = Object.keys(patch);
  if (keys.length === 0) {
    throw new ApiError('EMPTY_UPDATE', 422, 'no permission fields supplied');
  }
  for (const key of keys) {
    if (!isPermissionKey(key)) {
      throw new ApiError('INVALID_PERMISSION', 422, `unknown permission '${key}'`);
    }
    if (typeof patch[key] !== 'boolean') {
      throw new ApiError('INVALID_PERMISSION', 422, `permission '${key}' must be a boolean`);
    }
  }
  return keys;
}

async function setPermissions(actor, targetUid, patch) {
  // Validate before touching Firestore: a rejected patch writes nothing.
  const keys = validatePatch(patch);
  if (!actor || typeof actor.uid !== 'string' || actor.uid.length === 0) {
    throw new Error('setPermissions requires the caller context');
  }

  const firestore = db();
  // Cancelled meetings collected inside the retried callback: overwritten on
  // every attempt (never appended), so a retry cannot double-push. This is
  // internal only — setPermissions still resolves to the merged permissions
  // map exactly as before.
  let cancelledMeetings = [];

  const result = await firestore.runTransaction(async (transaction) => {
    const ref = firestore.collection('users').doc(targetUid);
    const snap = await transaction.get(ref);
    if (!snap.exists) {
      throw new ApiError('NOT_FOUND', 404, 'user not found');
    }
    const user = snap.data() ?? {};
    // Only teachers carry permissions: no grant-to-student "for later".
    if (user.role !== 'teacher') {
      throw new ApiError('INVALID_TEACHER_ID', 422, 'target is not a teacher');
    }

    const before = isPlainObject(user.permissions) ? user.permissions : {};
    const after = { ...before, ...patch };

    // Only a true->false transition fires the cascade: a grant or a repeated
    // revoke writes no cascade entry and sends no push (A-08-11).
    const revoked = keys.filter((key) => before[key] === true && after[key] === false);

    // READ PHASE — Firestore rejects a read after any write in the same
    // transaction, so every cascade read happens before the first write.
    let meetingDocs = [];
    if (revoked.includes('scheduleClasses')) {
      const meetingsSnap = await transaction.get(
        firestore
          .collection('meetings')
          .where('teacher_id', '==', targetUid)
          .where('status', '==', 'scheduled')
          .limit(CASCADE_LIMIT)
      );
      meetingDocs = meetingsSnap.docs ?? [];
    }

    const examEntries = [];
    if (revoked.includes('createExams')) {
      const examsSnap = await transaction.get(
        firestore
          .collection('exams')
          .where('teacher_id', '==', targetUid)
          .where('status', '==', 'published')
          .limit(CASCADE_LIMIT)
      );
      for (const doc of examsSnap.docs ?? []) {
        const data = doc.data() ?? {};
        const examId = data.exam_id ?? doc.id;
        const attemptsSnap = await transaction.get(
          firestore.collection('exam_attempts').where('exam_id', '==', examId).limit(1)
        );
        const hasAttempt = !(
          attemptsSnap.empty ?? ((attemptsSnap.docs ?? []).length === 0)
        );
        examEntries.push({ id: doc.id, data, hasAttempt });
      }
    }

    // Only changed keys are recorded; `from` is normalized to the
    // default-deny boolean so a non-boolean stored value can never leak into
    // the summary.
    const changed = {};
    for (const key of keys) {
      if (before[key] !== after[key]) {
        changed[key] = { from: before[key] === true, to: after[key] };
      }
    }

    // WRITE PHASE
    const cancelled = [];
    const counts = { meetings_cancelled: 0, exams_unpublished: 0, exams_closed: 0 };

    transaction.update(ref, {
      permissions: after,
      permissions_updated_at: FieldValue.serverTimestamp(),
      permissions_updated_by: actor.uid,
    });
    recordWithin(
      transaction,
      firestore,
      buildEntry({
        actor,
        action: AUDIT_ACTIONS.PERMISSION_UPDATE,
        targetType: 'user',
        targetId: targetUid,
        summary: { changed },
        outcome: 'success',
      })
    );

    for (const doc of meetingDocs) {
      const data = doc.data() ?? {};
      // Explicit guard beside the status filter: a meeting that is no longer
      // scheduled (e.g. concurrently cancelled) contributes nothing.
      if (data.status !== 'scheduled') {
        continue;
      }
      transaction.update(firestore.collection('meetings').doc(doc.id), {
        status: 'cancelled',
        cancelled_at: FieldValue.serverTimestamp(),
      });
      counts.meetings_cancelled += 1;
      cancelled.push({
        classId: data.class_id,
        meetingId: data.meeting_id ?? doc.id,
      });
    }

    for (const entry of examEntries) {
      if (entry.data.status !== 'published') {
        continue;
      }
      if (!entry.hasAttempt) {
        // Provably safe unpublish: zero attempts, so nothing can be orphaned
        // in draft (A-08-04, A-08-13).
        transaction.update(firestore.collection('exams').doc(entry.id), {
          status: 'draft',
        });
        counts.exams_unpublished += 1;
      } else {
        // Attempts exist: close (never draft) so recorded attempts finish
        // inside their deadline while no new start is possible.
        transaction.update(firestore.collection('exams').doc(entry.id), {
          status: 'closed',
          closed_at: FieldValue.serverTimestamp(),
        });
        counts.exams_closed += 1;
      }
    }

    if (
      counts.meetings_cancelled > 0 ||
      counts.exams_unpublished > 0 ||
      counts.exams_closed > 0
    ) {
      recordWithin(
        transaction,
        firestore,
        buildEntry({
          actor,
          action: AUDIT_ACTIONS.PERMISSION_CASCADE,
          targetType: 'user',
          targetId: targetUid,
          summary: counts,
          outcome: 'success',
        })
      );
    }

    cancelledMeetings = cancelled;
    return after;
  });

  // Post-commit only: one secret-free push per cancelled meeting. No room
  // name or join URL ever reaches this payload (A-08-08).
  if (cancelledMeetings.length > 0) {
    const notify = resolveNotifier();
    for (const { classId, meetingId } of cancelledMeetings) {
      await notify(classId, { kind: 'meeting-cancelled', classId, meetingId });
    }
  }

  return result;
}

module.exports = {
  setPermissions,
  __setNotifierProvider,
  __resetNotifierProvider,
  CASCADE_LIMIT,
};
