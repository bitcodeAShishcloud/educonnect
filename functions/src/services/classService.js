'use strict';

// Admin class overrides (Phase 9): teacher reassignment with its safe cascade
// (09-01, CLAS-01) and class archive (09-02). This module is the ONLY path that
// changes a class's teacher: the claim transaction flips `classes.teacher_id`
// and co-writes the `class.reassign` audit entry, then bounded drain passes
// cancel the old teacher's scheduled meetings and transfer live (draft and
// published) exams to the new teacher. Closed exams keep the old teacher as
// history; ongoing meetings are never force-ended and keep their stored
// teacher/status; in-progress attempts stay finishable because attempt-first
// authorization in examService is untouched. The old teacher loses class
// access immediately because every class gate re-reads `classes.teacher_id`
// and the transferred exam owners — no new ownership mechanism exists.
//
// The settle order mirrors permissionService: all reads precede all writes in
// every transaction, side effects (pushes) run only after commit, a productive
// pass co-writes one `class.cascade` summary, and the drain logs an error with
// exact counts instead of silently succeeding when a pass makes no progress or
// the MAX_CASCADE_PASSES safety bound is reached.

const { FieldValue } = require('firebase-admin/firestore');
const { ApiError } = require('../middleware');
const { db } = require('./firestoreService');
const { AUDIT_ACTIONS } = require('../constants/auditActions');
const { buildEntry, recordWithin } = require('./auditService');

// Documents transitioned per collection per transaction pass (same bound as
// the permission revoke cascade).
const CASCADE_LIMIT = 50;
// Safety bound on drain passes: 1,000 passes x CASCADE_LIMIT = 50,000 documents
// per collection. Normal completion drains to truncated=false; the bound only
// terminates a pathological non-progressing loop loudly.
const MAX_CASCADE_PASSES = 1000;

// Injectable notifier seam (same shape as permissionService/meetingService):
// production resolves lazily to notificationService; tests replace it without
// touching FCM or credentials. A notifier source is either an object
// `{ notifyClass, notifyUser }` or a bare function (treated as notifyClass).
let notifierProvider = null;

function __setNotifierProvider(provider) {
  notifierProvider = provider;
}

function __resetNotifierProvider() {
  notifierProvider = null;
}

function normalizeNotifiers(source) {
  if (!source) return null;
  if (typeof source === 'function') {
    return { notifyClass: source, notifyUser: null };
  }
  return { notifyClass: source.notifyClass ?? null, notifyUser: source.notifyUser ?? null };
}

function resolveNotifiers(override) {
  const overridden = normalizeNotifiers(override);
  if (overridden) return overridden;
  if (typeof notifierProvider === 'function') {
    const provided = normalizeNotifiers(notifierProvider());
    if (provided) return provided;
  }
  // Lazy require keeps the FCM sender out of module import and out of tests
  // that inject a fake.
  const notificationService = require('./notificationService');
  return {
    notifyClass: notificationService.notifyClass,
    notifyUser: notificationService.notifyUser,
  };
}

// Post-commit only. A push failure is logged and never escapes: the ownership
// change has already committed, so throwing would turn a committed reassign
// into a 500 whose retry is a same-teacher no-op that never re-pushes.
async function pushMeetingCancelled(notifiers, cancelledMeetings) {
  if (typeof notifiers.notifyClass !== 'function') return;
  for (const { classId, meetingId } of cancelledMeetings) {
    try {
      await notifiers.notifyClass(classId, { kind: 'meeting-cancelled', classId, meetingId });
    } catch (err) {
      console.error('[class-cascade] meeting-cancelled push failed', {
        classId,
        meetingId,
        error: err && err.message ? err.message : String(err),
      });
    }
  }
}

async function pushTeacherReassigned(notifiers, uid, classId) {
  if (typeof notifiers.notifyUser !== 'function') return;
  try {
    await notifiers.notifyUser(uid, { kind: 'teacher-reassigned', classId });
  } catch (err) {
    console.error('[class-reassign] teacher-reassigned push failed', {
      classId,
      error: err && err.message ? err.message : String(err),
    });
  }
}

// Post-commit only, winner only. Students are reached through the class
// fan-out; the teacher is a single recipient (notifyClass never reaches the
// teacher), so the archive notifies both audiences exactly once. Payloads stay
// {kind, classId}: no batch name, no membership, no result data.
async function pushClassArchived(notifiers, classId, teacherId) {
  if (typeof notifiers.notifyClass === 'function') {
    try {
      await notifiers.notifyClass(classId, { kind: 'class-archived', classId });
    } catch (err) {
      console.error('[class-archive] class-archived student push failed', {
        classId,
        error: err && err.message ? err.message : String(err),
      });
    }
  }
  if (typeof notifiers.notifyUser === 'function' && typeof teacherId === 'string') {
    try {
      await notifiers.notifyUser(teacherId, { kind: 'class-archived', classId });
    } catch (err) {
      console.error('[class-archive] class-archived teacher push failed', {
        classId,
        error: err && err.message ? err.message : String(err),
      });
    }
  }
}

// Shared bounded drain used by every class cascade in this phase. `readPass`
// performs ALL reads of one pass transaction and reports `truncated` (the
// LIMIT+1 probe); `applyPass` writes the guarded transitions and returns
// `{ cancelled, counts }`; `onPassCommitted` runs the pass's pushes only after
// that pass commits. Counters collected inside a retried callback are
// overwritten per attempt, never appended. Returns the summed numeric counts
// across every pass of this one operation.
async function runBoundedDrain({ firestore, readPass, applyPass, onPassCommitted, label, targetId }) {
  const totals = {};
  let truncated = false;
  let passes = 0;

  for (;;) {
    let passCancelled = [];
    let passCounts = {};
    let passTruncated = false;
    await firestore.runTransaction(async (transaction) => {
      const read = await readPass(transaction, firestore);
      const applied = applyPass(transaction, firestore, read);
      passCancelled = applied.cancelled ?? [];
      passCounts = applied.counts ?? {};
      passTruncated = read.truncated === true;
    });
    passes += 1;

    if (onPassCommitted) {
      await onPassCommitted(passCancelled, passCounts);
    }

    let progress = 0;
    for (const [key, value] of Object.entries(passCounts)) {
      totals[key] = (totals[key] ?? 0) + value;
      progress += value;
    }
    truncated = passTruncated;

    if (!truncated) break;
    if (passes >= MAX_CASCADE_PASSES) {
      console.error(`[class-cascade] ${label} INCOMPLETE: safety bound reached`, {
        targetId,
        passes,
        truncated,
        ...totals,
      });
      break;
    }
    if (progress === 0) {
      console.error(`[class-cascade] ${label} INCOMPLETE: pass made no progress`, {
        targetId,
        passes,
        truncated,
        ...totals,
      });
      break;
    }
  }

  return totals;
}

// Reassign a class to a new teacher (CLAS-01, A-09-01/A-09-02/A-09-04):
// claim transaction first (fresh class + target-user reads, archived refused,
// same-teacher idempotent no-op), then the bounded drain, then exactly one
// teacher-reassigned push per teacher. Returns scalar identity + drain totals.
async function reassignClass(actor, classId, newTeacherId, notifierOverride) {
  if (!actor || typeof actor.uid !== 'string' || actor.uid.length === 0) {
    throw new Error('reassignClass requires the caller context');
  }
  if (typeof classId !== 'string' || classId.length === 0) {
    throw new ApiError('NOT_FOUND', 404, 'class not found');
  }
  if (typeof newTeacherId !== 'string' || newTeacherId.length === 0) {
    throw new ApiError('INVALID_TEACHER_ID', 422, 'teacher_id must be a non-empty string');
  }

  const firestore = db();
  const notifiers = resolveNotifiers(notifierOverride);

  // Outer state is overwritten on every transaction attempt (never appended),
  // so a Firestore callback retry cannot double-drain or double-push.
  let claimed = false;
  let oldTeacherId = null;

  await firestore.runTransaction(async (transaction) => {
    const classRef = firestore.collection('classes').doc(classId);
    const classSnap = await transaction.get(classRef);
    if (!classSnap.exists) {
      throw new ApiError('NOT_FOUND', 404, 'class not found');
    }
    const klass = classSnap.data() ?? {};
    if (klass.archived_at !== undefined && klass.archived_at !== null) {
      throw new ApiError('CLASS_ARCHIVED', 409, 'class is archived');
    }

    // Fresh target validation inside the transaction (the resolveActionContext
    // shape): the body role is never consulted.
    const userRef = firestore.collection('users').doc(newTeacherId);
    const userSnap = await transaction.get(userRef);
    if (!userSnap.exists) {
      throw new ApiError('TARGET_NOT_FOUND', 404, 'target user not found');
    }
    const target = userSnap.data() ?? {};
    if (target.role !== 'teacher') {
      throw new ApiError('INVALID_TEACHER_ID', 422, 'target is not a teacher');
    }

    claimed = false;
    oldTeacherId = klass.teacher_id ?? null;
    // A-09-01: reassigning to the current teacher is an idempotent no-op —
    // zero writes, zero audit rows, zero pushes, and no drain.
    if (klass.teacher_id === newTeacherId) {
      return;
    }

    transaction.update(classRef, { teacher_id: newTeacherId });
    recordWithin(
      transaction,
      firestore,
      buildEntry({
        actor,
        action: AUDIT_ACTIONS.CLASS_REASSIGN,
        targetType: 'class',
        targetId: classId,
        // Before/after come from the transaction reads, never the body
        // beyond the validated target uid.
        summary: { from_teacher_id: oldTeacherId, to_teacher_id: newTeacherId },
        outcome: 'success',
      })
    );
    claimed = true;
  });

  if (!claimed) {
    return {
      class_id: classId,
      teacher_id: newTeacherId,
      claimed: false,
      meetings_cancelled: 0,
      exams_transferred: 0,
    };
  }

  const totals = await runBoundedDrain({
    firestore,
    label: 'reassign cascade',
    targetId: classId,
    readPass: async (transaction, fs) => {
      // WR-01: re-read the claim inside every drain transaction. A later
      // reassign writes this same class document, so this read conflicts with
      // it: a superseded drain retries, sees the new owner and aborts instead
      // of transferring ownership to a teacher who no longer owns the class.
      const classSnap = await transaction.get(fs.collection('classes').doc(classId));
      const klass = classSnap.exists ? classSnap.data() ?? {} : {};
      if (klass.teacher_id !== newTeacherId) {
        return { meetingDocs: [], examDocs: [], truncated: false };
      }

      let truncated = false;
      const meetingsSnap = await transaction.get(
        fs
          .collection('meetings')
          .where('class_id', '==', classId)
          .where('status', '==', 'scheduled')
          .limit(CASCADE_LIMIT + 1)
      );
      const meetingDocs = meetingsSnap.docs ?? [];
      truncated = truncated || meetingDocs.length > CASCADE_LIMIT;

      // Scoped to the OLD teacher as well as live status: a transfer keeps
      // status draft/published, so an unscoped status filter would re-read
      // the just-transferred exams on every follow-up pass and never drain.
      const examsSnap = await transaction.get(
        fs
          .collection('exams')
          .where('class_id', '==', classId)
          .where('teacher_id', '==', oldTeacherId)
          .where('status', 'in', ['draft', 'published'])
          .limit(CASCADE_LIMIT + 1)
      );
      const examDocs = examsSnap.docs ?? [];
      truncated = truncated || examDocs.length > CASCADE_LIMIT;

      return {
        meetingDocs: meetingDocs.slice(0, CASCADE_LIMIT),
        examDocs: examDocs.slice(0, CASCADE_LIMIT),
        truncated,
      };
    },
    applyPass: (transaction, fs, read) => {
      const cancelled = [];
      const counts = { meetings_cancelled: 0, exams_closed: 0, exams_transferred: 0 };

      for (const doc of read.meetingDocs) {
        const data = doc.data() ?? {};
        // Explicit guard beside the status filter: a meeting no longer
        // scheduled (e.g. concurrently cancelled) contributes nothing.
        if (data.status !== 'scheduled') continue;
        transaction.update(fs.collection('meetings').doc(doc.id), {
          status: 'cancelled',
          cancelled_at: FieldValue.serverTimestamp(),
        });
        counts.meetings_cancelled += 1;
        cancelled.push({ classId, meetingId: data.meeting_id ?? doc.id });
      }

      for (const doc of read.examDocs) {
        const data = doc.data() ?? {};
        if (data.status !== 'draft' && data.status !== 'published') continue;
        if (data.teacher_id !== oldTeacherId) continue;
        // Transfer scope (A-09-02): live exams only. Closed exams keep the
        // old teacher_id as history and are never read here.
        transaction.update(fs.collection('exams').doc(doc.id), {
          teacher_id: newTeacherId,
        });
        counts.exams_transferred += 1;
      }

      if (counts.meetings_cancelled > 0 || counts.exams_transferred > 0) {
        recordWithin(
          transaction,
          fs,
          buildEntry({
            actor,
            action: AUDIT_ACTIONS.CLASS_CASCADE,
            targetType: 'class',
            targetId: classId,
            summary: counts,
            outcome: 'success',
          })
        );
      }

      return { cancelled, counts };
    },
    onPassCommitted: async (cancelled) => {
      await pushMeetingCancelled(notifiers, cancelled);
    },
  });

  // After the drain, exactly once each: notifyClass would reach students
  // only, so the teachers are addressed individually (Pitfall 7).
  await pushTeacherReassigned(notifiers, oldTeacherId, classId);
  await pushTeacherReassigned(notifiers, newTeacherId, classId);

  return {
    class_id: classId,
    teacher_id: newTeacherId,
    claimed: true,
    meetings_cancelled: totals.meetings_cancelled ?? 0,
    exams_transferred: totals.exams_transferred ?? 0,
  };
}

// Archive a class (CLAS-03, [Class delete], [Cascade idempotency]): the claim
// transaction flips the additive `archived_at`/`archived_by` marker and
// co-writes the single `class.archive` entry; only the claim winner drains the
// bounded cascade that cancels scheduled meetings and closes published exams.
// Drafts stay draft, closed exams and ongoing/ended meetings are untouched,
// and nothing is ever deleted: submissions, drafts, attempts and results stay
// readable and attributable because teacher_id/student_ids are never cleared.
async function archiveClass(actor, classId, notifierOverride) {
  if (!actor || typeof actor.uid !== 'string' || actor.uid.length === 0) {
    throw new Error('archiveClass requires the caller context');
  }
  if (typeof classId !== 'string' || classId.length === 0) {
    throw new ApiError('NOT_FOUND', 404, 'class not found');
  }

  const firestore = db();
  const notifiers = resolveNotifiers(notifierOverride);

  // Outer state is overwritten on every transaction attempt (never appended):
  // a Firestore callback retry cannot double-claim or double-push.
  let claimed = false;
  let teacherId = null;

  await firestore.runTransaction(async (transaction) => {
    const classRef = firestore.collection('classes').doc(classId);
    const classSnap = await transaction.get(classRef);
    if (!classSnap.exists) {
      throw new ApiError('NOT_FOUND', 404, 'class not found');
    }
    const klass = classSnap.data() ?? {};
    claimed = false;
    teacherId = klass.teacher_id ?? null;
    // Repeat archive (sequential or concurrent): idempotent 200 no-op. The
    // transaction read is the single decision point, so exactly one caller
    // ever wins the claim and writes the audit entry.
    if (klass.archived_at !== undefined && klass.archived_at !== null) {
      return;
    }

    // Additive marker only: ownership and membership are preserved so members
    // keep read access and every stored result stays attributable.
    transaction.update(classRef, {
      archived_at: FieldValue.serverTimestamp(),
      archived_by: actor.uid,
    });
    recordWithin(
      transaction,
      firestore,
      buildEntry({
        actor,
        action: AUDIT_ACTIONS.CLASS_ARCHIVE,
        targetType: 'class',
        targetId: classId,
        summary: { class_id: classId },
        outcome: 'success',
      })
    );
    claimed = true;
  });

  if (!claimed) {
    return {
      class_id: classId,
      archived: true,
      claimed: false,
      meetings_cancelled: 0,
      exams_closed: 0,
    };
  }

  const totals = await runBoundedDrain({
    firestore,
    label: 'archive cascade',
    targetId: classId,
    readPass: async (transaction, fs) => {
      let truncated = false;
      const meetingsSnap = await transaction.get(
        fs
          .collection('meetings')
          .where('class_id', '==', classId)
          .where('status', '==', 'scheduled')
          .limit(CASCADE_LIMIT + 1)
      );
      const meetingDocs = meetingsSnap.docs ?? [];
      truncated = truncated || meetingDocs.length > CASCADE_LIMIT;

      // Only published exams close; drafts stay draft and invisible
      // ([Archived drafts]), closed exams are history and never re-read.
      const examsSnap = await transaction.get(
        fs
          .collection('exams')
          .where('class_id', '==', classId)
          .where('status', '==', 'published')
          .limit(CASCADE_LIMIT + 1)
      );
      const examDocs = examsSnap.docs ?? [];
      truncated = truncated || examDocs.length > CASCADE_LIMIT;

      return {
        meetingDocs: meetingDocs.slice(0, CASCADE_LIMIT),
        examDocs: examDocs.slice(0, CASCADE_LIMIT),
        truncated,
      };
    },
    applyPass: (transaction, fs, read) => {
      const cancelled = [];
      const counts = { meetings_cancelled: 0, exams_closed: 0, exams_transferred: 0 };

      for (const doc of read.meetingDocs) {
        const data = doc.data() ?? {};
        // Explicit guard beside the status filter: a meeting no longer
        // scheduled (e.g. concurrently cancelled) contributes nothing.
        if (data.status !== 'scheduled') continue;
        transaction.update(fs.collection('meetings').doc(doc.id), {
          status: 'cancelled',
          cancelled_at: FieldValue.serverTimestamp(),
        });
        counts.meetings_cancelled += 1;
        cancelled.push({ classId, meetingId: data.meeting_id ?? doc.id });
      }

      for (const doc of read.examDocs) {
        const data = doc.data() ?? {};
        if (data.status !== 'published') continue;
        transaction.update(fs.collection('exams').doc(doc.id), {
          status: 'closed',
          closed_at: FieldValue.serverTimestamp(),
        });
        counts.exams_closed += 1;
      }

      if (counts.meetings_cancelled > 0 || counts.exams_closed > 0) {
        recordWithin(
          transaction,
          fs,
          buildEntry({
            actor,
            action: AUDIT_ACTIONS.CLASS_CASCADE,
            targetType: 'class',
            targetId: classId,
            summary: counts,
            outcome: 'success',
          })
        );
      }

      return { cancelled, counts };
    },
    onPassCommitted: async (cancelled) => {
      await pushMeetingCancelled(notifiers, cancelled);
    },
  });

  await pushClassArchived(notifiers, classId, teacherId);

  return {
    class_id: classId,
    archived: true,
    claimed: true,
    meetings_cancelled: totals.meetings_cancelled ?? 0,
    exams_closed: totals.exams_closed ?? 0,
  };
}

module.exports = {
  reassignClass,
  archiveClass,
  __setNotifierProvider,
  __resetNotifierProvider,
  CASCADE_LIMIT,
  MAX_CASCADE_PASSES,
};
