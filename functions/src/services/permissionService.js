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
//
// The cascade is bounded per transaction: each query reads CASCADE_LIMIT + 1
// documents to detect truncation, transitions only the first CASCADE_LIMIT,
// and continues in idempotent post-commit follow-up transactions until
// nothing matching remains (WR-03). MAX_CASCADE_PASSES is only a high safety
// bound against a non-progressing loop — 50,000 documents per collection at
// CASCADE_LIMIT per pass — and hitting it (or a zero-progress pass) logs an
// error with the exact transitioned counts instead of silently returning
// success with leftovers still joinable. The status filters plus an explicit
// status check are the per-document guards, so a document concurrently
// transitioned between passes contributes no count and no push.

const { FieldValue } = require('firebase-admin/firestore');
const { ApiError } = require('../middleware');
const { db } = require('./firestoreService');
const { isPermissionKey } = require('../constants/permissions');
const { AUDIT_ACTIONS } = require('../constants/auditActions');
const { buildEntry, recordWithin } = require('./auditService');
const { invalidateUserCaches, invalidateClassStudents } = require('./cacheService');

// Documents transitioned per collection per transaction pass.
const CASCADE_LIMIT = 50;
// Safety bound on post-commit follow-up passes after the permission
// transaction (WR-03). Normal completion is draining to truncated=false;
// this bound (1,000 passes x CASCADE_LIMIT = 50,000 documents per
// collection) exists only so a pathological non-progressing loop terminates
// loudly instead of hanging the request. Kept exported under its original
// name for callers/tests that read it as the cascade bound.
const MAX_CASCADE_PASSES = 1000;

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

// READ PHASE of one cascade pass: every read happens before any write in the
// pass's transaction (Firestore rejects a read after a write). Each query
// asks for CASCADE_LIMIT + 1 so truncation is detected without a second
// count; only the first CASCADE_LIMIT documents are transitioned.
async function readCascade(transaction, firestore, targetUid, revoked) {
  let truncated = false;
  let meetingDocs = [];
  if (revoked.includes('scheduleClasses')) {
    const meetingsSnap = await transaction.get(
      firestore
        .collection('meetings')
        .where('teacher_id', '==', targetUid)
        .where('status', '==', 'scheduled')
        .limit(CASCADE_LIMIT + 1)
    );
    const docs = meetingsSnap.docs ?? [];
    truncated = truncated || docs.length > CASCADE_LIMIT;
    meetingDocs = docs.slice(0, CASCADE_LIMIT);
  }

  const examEntries = [];
  if (revoked.includes('createExams')) {
    const examsSnap = await transaction.get(
      firestore
        .collection('exams')
        .where('teacher_id', '==', targetUid)
        .where('status', '==', 'published')
        .limit(CASCADE_LIMIT + 1)
    );
    const docs = examsSnap.docs ?? [];
    truncated = truncated || docs.length > CASCADE_LIMIT;
    for (const doc of docs.slice(0, CASCADE_LIMIT)) {
      const data = doc.data() ?? {};
      const examId = data.exam_id ?? doc.id;
      const attemptsSnap = await transaction.get(
        firestore.collection('exam_attempts').where('exam_id', '==', examId).limit(1)
      );
      const hasAttempt = !(attemptsSnap.empty ?? ((attemptsSnap.docs ?? []).length === 0));
      examEntries.push({ id: doc.id, data, hasAttempt });
    }
  }

  return { meetingDocs, examEntries, truncated };
}

// WRITE PHASE of one cascade pass: applies the guarded transitions and
// co-writes the pass's permission.cascade summary (only when the pass
// actually transitioned something). Returns the cancelled meetings for the
// post-commit pushes; the caller keeps them in variables overwritten on
// every transaction attempt, never appended across retries.
function applyCascade(transaction, firestore, actor, targetUid, { meetingDocs, examEntries }) {
  const cancelled = [];
  const counts = { meetings_cancelled: 0, exams_unpublished: 0, exams_closed: 0 };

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

  return { cancelled, counts };
}

// Class ids whose student-facing lists a cascade pass changed: cancelled
// meetings (actual transitions) and published exams (unpublished or closed).
function cascadeClassIds(read, applied) {
  const ids = new Set();
  for (const item of applied?.cancelled ?? []) {
    if (typeof item?.classId === 'string' && item.classId.length > 0) {
      ids.add(item.classId);
    }
  }
  for (const entry of read?.examEntries ?? []) {
    const classId = entry?.data?.class_id;
    if (
      entry?.data?.status === 'published' &&
      typeof classId === 'string' &&
      classId.length > 0
    ) {
      ids.add(classId);
    }
  }
  return ids;
}

// Post-commit only: one secret-free push per cancelled meeting. No room
// name or join URL ever reaches this payload (A-08-08).
//
// WR-02: the cascade transition has already committed by the time pushes
// run, so a push failure must never escape — an escaping throw would turn
// the committed revoke into a 500 whose retry is a true->false no-op, and
// (before the continuation loop) would strand every meeting past the first
// batch. Each push is therefore attempted independently: failures are
// logged with their meeting id and the remaining pushes and passes proceed.
async function pushCancelledMeetings(cancelledMeetings) {
  for (const { classId, meetingId } of cancelledMeetings) {
    try {
      const notify = resolveNotifier();
      await notify(classId, { kind: 'meeting-cancelled', classId, meetingId });
    } catch (err) {
      console.error('[permission-cascade] meeting-cancelled push failed', {
        classId,
        meetingId,
        error: err && err.message ? err.message : String(err),
      });
    }
  }
}

async function setPermissions(actor, targetUid, patch) {
  // Validate before touching Firestore: a rejected patch writes nothing.
  const keys = validatePatch(patch);
  if (!actor || typeof actor.uid !== 'string' || actor.uid.length === 0) {
    throw new Error('setPermissions requires the caller context');
  }

  const firestore = db();
  // State collected inside the retried callback: overwritten on every attempt
  // (never appended), so a retry cannot double-push or double-continue. All
  // of it is internal only — setPermissions still resolves to the merged
  // permissions map exactly as before.
  let cancelledMeetings = [];
  let truncated = false;
  let cascadeRevoked = [];
  let firstPassClassIds = [];
  const affectedClassIds = new Set();
  // WR-03: accurate per-collection transition totals across every pass, for
  // the escalation log if the cascade ever stops with leftovers behind.
  let firstPassCounts = { meetings_cancelled: 0, exams_unpublished: 0, exams_closed: 0 };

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

    const read = await readCascade(transaction, firestore, targetUid, revoked);

    // Only changed keys are recorded; `from` is normalized to the
    // default-deny boolean so a non-boolean stored value can never leak into
    // the summary.
    const changed = {};
    for (const key of keys) {
      if (before[key] !== after[key]) {
        changed[key] = { from: before[key] === true, to: after[key] };
      }
    }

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

    const applied = applyCascade(transaction, firestore, actor, targetUid, read);
    cancelledMeetings = applied.cancelled;
    firstPassCounts = applied.counts;
    truncated = read.truncated;
    cascadeRevoked = revoked;
    firstPassClassIds = [...cascadeClassIds(read, applied)];
    return after;
  });

  for (const classId of firstPassClassIds) affectedClassIds.add(classId);

  try {
    await pushCancelledMeetings(cancelledMeetings);

    // Idempotent continuation until drained (WR-03): while the previous pass
    // was truncated, run a fresh transaction per pass (all reads before any
    // write, same guards) and push for that pass only after it commits. The
    // loop normally exits on truncated=false with nothing left behind; the
    // MAX_CASCADE_PASSES safety bound and the zero-progress guard below exist
    // only to terminate a pathological loop, and both escalate with the exact
    // transitioned counts instead of silently looking complete.
    const totals = { ...firstPassCounts };
    let passes = 0;
    while (truncated) {
      if (passes >= MAX_CASCADE_PASSES) {
        console.error('[permission-cascade] revoke cascade INCOMPLETE: safety bound reached', {
          targetUid,
          passes,
          truncated,
          meetings_cancelled: totals.meetings_cancelled,
          exams_unpublished: totals.exams_unpublished,
          exams_closed: totals.exams_closed,
        });
        break;
      }
      passes += 1;
      let passCancelled = [];
      let passTruncated = false;
      let passCounts = { meetings_cancelled: 0, exams_unpublished: 0, exams_closed: 0 };
      let passClassIds = [];
      await firestore.runTransaction(async (transaction) => {
        const read = await readCascade(transaction, firestore, targetUid, cascadeRevoked);
        const applied = applyCascade(transaction, firestore, actor, targetUid, read);
        passCancelled = applied.cancelled;
        passCounts = applied.counts;
        passTruncated = read.truncated;
        passClassIds = [...cascadeClassIds(read, applied)];
      });
      for (const classId of passClassIds) affectedClassIds.add(classId);
      await pushCancelledMeetings(passCancelled);
      totals.meetings_cancelled += passCounts.meetings_cancelled;
      totals.exams_unpublished += passCounts.exams_unpublished;
      totals.exams_closed += passCounts.exams_closed;
      truncated = passTruncated;
      const madeProgress =
        passCounts.meetings_cancelled + passCounts.exams_unpublished + passCounts.exams_closed > 0;
      if (truncated && !madeProgress) {
        console.error('[permission-cascade] revoke cascade INCOMPLETE: pass made no progress', {
          targetUid,
          passes,
          truncated,
          meetings_cancelled: totals.meetings_cancelled,
          exams_unpublished: totals.exams_unpublished,
          exams_closed: totals.exams_closed,
        });
        break;
      }
    }

    return result;
  } finally {
    // Post-commit best-effort invalidation: the target's user-scoped caches and
    // the student exam/meeting lists for every class the cascade touched.
    // Disabled cache makes both helpers immediate no-ops (no Firestore reads).
    await invalidateUserCaches(targetUid);
    for (const classId of affectedClassIds) {
      await invalidateClassStudents(classId, ['student-exams', 'student-meetings'], {
        firestore,
      });
    }
  }
}

module.exports = {
  setPermissions,
  __setNotifierProvider,
  __resetNotifierProvider,
  CASCADE_LIMIT,
  MAX_CASCADE_PASSES,
};
