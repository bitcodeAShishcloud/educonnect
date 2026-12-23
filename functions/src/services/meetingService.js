'use strict';

// Meeting authority lives here, never in the request body or the client.
//
// - createMeeting generates the Jitsi room secret with generateJitsiRoomName()
//   (D-06) and ignores any client-supplied room-name field (T-02-09).
// - The class-ownership check runs before the write, so a teacher cannot create
//   a meeting in another teacher's class (T-02-11).
// - The notifier is injected (default: lazy require of the Plan 02 notification
//   service) and is called ONLY after the Firestore write resolves — never
//   inside a transaction, so a retry cannot double-send (T-02-12).

const { randomUUID } = require('node:crypto');
const { FieldValue, Timestamp } = require('firebase-admin/firestore');
const { getFirestore } = require('../config/firebase');
const { ApiError } = require('../middleware');
const { generateJitsiRoomName } = require('../utils/roomName');
const { toMillis } = require('../utils/time');
const { buildEntry, recordWithin } = require('./auditService');
const { AUDIT_ACTIONS } = require('../constants/auditActions');
const {
  invalidateDashboard,
  invalidateForUsers,
  invalidateClassStudents,
} = require('./cacheService');

const JITSI_BASE_URL = 'https://meet.jit.si';
// Locked status values (meetings schema in PROJECT.md). Nothing else is accepted
// by the teacher PATCH path: this is the teacher-settable list.
const LOCKED_STATUSES = Object.freeze(['scheduled', 'ongoing', 'ended']);
// The persisted schema enum: LOCKED_STATUSES plus the server-owned terminal
// `cancelled` value (set only by cancelMeeting, never by the PATCH path).
const MEETING_STATUSES = Object.freeze([...LOCKED_STATUSES, 'cancelled']);

// Injectable seams. Production resolves lazily; tests replace both without
// touching FCM or credentials.
let firestoreProvider = () => getFirestore();
let notifierProvider = null;

function __setFirestoreProvider(provider) {
  firestoreProvider = provider;
}

function __setNotifierProvider(provider) {
  notifierProvider = provider;
}

function __resetProviders() {
  firestoreProvider = () => getFirestore();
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

// WR-02: every notify below runs only after its Firestore transition has
// committed. A push failure must never escape as a 500 — the claim-winner
// retry is an idempotent no-op that would never re-push, so students would
// silently never be told. Log with the meeting/class ids and keep the
// committed result as the success it is.
async function notifyAfterCommit(label, classId, meetingId, send) {
  try {
    await send();
  } catch (err) {
    console.error(`[meeting-service] ${label} push failed`, {
      classId,
      meetingId,
      error: err && err.message ? err.message : String(err),
    });
  }
}

function buildJoinUrl(roomName) {
  return `${JITSI_BASE_URL}/${roomName}`;
}

function toFirestoreTimestamp(value) {
  if (value && typeof value.toMillis === 'function') {
    return value;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Timestamp.fromMillis(value);
  }
  if (typeof value === 'string') {
    const millis = Date.parse(value);
    if (Number.isFinite(millis)) {
      return Timestamp.fromMillis(millis);
    }
  }
  throw new ApiError(
    'INVALID_SCHEDULED_TIME',
    422,
    'scheduled_time must be a Firestore Timestamp, epoch millis, or ISO string'
  );
}

// Create a meeting for a class the subject teacher owns. `ctx` is the action
// context built by resolveActionContext: the actor (admin or teacher) and the
// subject whose ownership is written. `input` is deliberately read
// field-by-field: room-name-like keys are never consulted, so a client cannot
// influence the stored secret (T-02-09).
async function createMeeting(ctx, input, notifierOverride) {
  if (
    !ctx ||
    typeof ctx.actorUid !== 'string' ||
    typeof ctx.teacherUid !== 'string' ||
    ctx.teacherUid.length === 0
  ) {
    throw new ApiError('INVALID_ACTION_CONTEXT', 422, 'action context is required');
  }
  const body = input ?? {};
  const { class_id: classId, title, scheduled_time: scheduledTime } = body;

  if (typeof classId !== 'string' || classId.length === 0) {
    throw new ApiError('INVALID_CLASS_ID', 422, 'class_id is required');
  }
  if (typeof title !== 'string' || title.length === 0) {
    throw new ApiError('INVALID_TITLE', 422, 'title is required');
  }
  const scheduledTimestamp = toFirestoreTimestamp(scheduledTime);

  const meetingId = randomUUID();
  const jitsiRoomName = generateJitsiRoomName();
  const meeting = {
    meeting_id: meetingId,
    class_id: classId,
    // Ownership is always the subject teacher, never the admin actor.
    teacher_id: ctx.teacherUid,
    title,
    scheduled_time: scheduledTimestamp,
    jitsi_room_name: jitsiRoomName,
    status: 'scheduled',
  };

  const firestore = firestoreProvider();
  let classStudentIds = [];
  // The class read, the ownership check, the meeting write and (for an admin)
  // the audit entry share one transaction: a retry cannot duplicate the audit
  // row and a mismatch aborts before any write (T-07-02, T-07-03).
  await firestore.runTransaction(async (transaction) => {
    classStudentIds = [];
    const classRef = firestore.collection('classes').doc(classId);
    const classSnap = await transaction.get(classRef);
    if (!classSnap.exists) {
      throw new ApiError('NOT_FOUND', 404, 'class not found');
    }
    const classDoc = classSnap.data() ?? {};
    // Archived classes are read-only (A-09-05): every creation path refuses
    // before the ownership branches, for the owning teacher and an admin
    // on-behalf alike, and before any write or audit co-write.
    if (classDoc.archived_at !== undefined && classDoc.archived_at !== null) {
      throw new ApiError('CLASS_ARCHIVED', 409, 'class is archived');
    }
    if (ctx.override) {
      // An admin override changes WHO may act, never WHAT is valid: the
      // selected teacher must own the class (no split-brain ownership).
      if (classDoc.teacher_id !== ctx.teacherUid) {
        throw new ApiError(
          'CLASS_TEACHER_MISMATCH',
          409,
          'the selected teacher does not own this class'
        );
      }
    } else if (classDoc.teacher_id !== ctx.teacherUid) {
      throw new ApiError('FORBIDDEN', 403, 'only the class teacher may create a meeting');
    }

    classStudentIds = Array.isArray(classDoc.student_ids)
      ? [...classDoc.student_ids]
      : [];
    transaction.set(firestore.collection('meetings').doc(meetingId), meeting);

    if (ctx.actorRole === 'admin') {
      recordWithin(
        transaction,
        firestore,
        buildEntry({
          actor: { uid: ctx.actorUid, role: ctx.actorRole, email: ctx.actorEmail ?? null },
          action: AUDIT_ACTIONS.MEETING_CREATE,
          targetType: 'meeting',
          targetId: meetingId,
          // Whitelisted summary only: no room name, no title.
          summary: { class_id: classId },
          outcome: 'success',
          onBehalfOf: classDoc.teacher_id,
        })
      );
    }
  });

  // Post-commit invalidation: meetings count in the admin dashboard and the
  // new meeting appears in enrolled students' metadata lists.
  await invalidateDashboard();
  await invalidateForUsers(classStudentIds, ['student-meetings']);

  // The notifier is external: it runs ONLY after the commit, never inside the
  // retried callback, so a Firestore retry cannot double-send (T-02-12).
  const notify = notifierOverride || resolveNotifier();
  await notifyAfterCommit('meeting-created', classId, meetingId, () =>
    notify(classId, {
      kind: 'meeting-created',
      classId,
      meetingId,
      title,
      roomName: jitsiRoomName,
      joinUrl: buildJoinUrl(jitsiRoomName),
    })
  );

  return meeting;
}

// Join info is the room secret plus a direct join URL. It is released only
// after a role check AND a class-membership check (T-02-11). `role` is supplied
// by the caller from req.user (the verified token) — it is never read from a
// request body, and an absent/unknown role fails closed with 403.
async function getJoinInfo(uid, meetingId, role) {
  const db = firestoreProvider();
  const meetingSnap = await db.collection('meetings').doc(meetingId).get();
  if (!meetingSnap.exists) {
    throw new ApiError('NOT_FOUND', 404, 'meeting not found');
  }
  const meeting = meetingSnap.data();

  const classSnap = await db.collection('classes').doc(meeting.class_id).get();
  if (!classSnap.exists) {
    throw new ApiError('NOT_FOUND', 404, 'class not found');
  }
  const classDoc = classSnap.data();
  const isOwner =
    classDoc.teacher_id === uid && (role === 'teacher' || role === 'admin');
  const isMemberStudent =
    role === 'student' &&
    Array.isArray(classDoc.student_ids) &&
    classDoc.student_ids.includes(uid);
  if (!isOwner && !isMemberStudent) {
    throw new ApiError('FORBIDDEN', 403, 'not a member of this meeting');
  }

  // Status gate AFTER membership: a cancelled meeting withdraws the room
  // secret, and the 409 carries no room field. Outsiders already got their
  // 403 above, so they never learn the meeting's status (T-08-06).
  if (meeting.status === 'cancelled') {
    throw new ApiError('MEETING_CANCELLED', 409, 'this live class was cancelled');
  }

  // Phase 9 (09-REVIEW WR-02): an archived class is read-only, and its
  // cascade may still be draining. Membership alone must never keep a
  // meeting joinable after the archive claim commits.
  if (classDoc.archived_at !== undefined && classDoc.archived_at !== null) {
    throw new ApiError('CLASS_ARCHIVED', 409, 'class is archived');
  }

  return {
    meeting_id: meeting.meeting_id,
    class_id: meeting.class_id,
    title: meeting.title,
    status: meeting.status,
    scheduled_time: meeting.scheduled_time,
    jitsi_room_name: meeting.jitsi_room_name,
    join_url: buildJoinUrl(meeting.jitsi_room_name),
  };
}

// Metadata-only projection for list routes. Built field by field: the room
// secret and join URL are bearer capabilities released ONLY by getJoinInfo,
// never by a collection listing (CR-02, WR-03). teacher_id is non-secret and
// lets the admin on-behalf list filter by the selected teacher (Pitfall 9).
function projectMeetingMetadata(meeting) {
  return {
    meeting_id: meeting.meeting_id,
    class_id: meeting.class_id,
    teacher_id: meeting.teacher_id,
    title: meeting.title,
    scheduled_time: toMillis(meeting.scheduled_time),
    status: meeting.status,
  };
}

// Teacher/admin list of meetings. Ownership comes only from the verified actor;
// `role`/`teacher_id` are never read from a request body. Room-name-free.
async function listTeacherMeetings(actor) {
  const isAdmin = Boolean(actor && actor.role === 'admin');
  if (!isAdmin && (!actor || actor.role !== 'teacher' || !actor.uid)) {
    throw new ApiError('FORBIDDEN', 403, 'only teachers and admins may list meetings');
  }

  const db = firestoreProvider();
  let query = db.collection('meetings');
  if (!isAdmin) {
    query = query.where('teacher_id', '==', actor.uid);
  }
  const snap = await query.get();
  return snap.docs.map((doc) => projectMeetingMetadata(doc.data()));
}

// Student list of meetings in classes the verified uid is enrolled in. Uses
// narrow Admin SDK queries (`array-contains` on classes, chunked `in` on
// meetings) and the same room-name-free projection. Identity comes only from
// req.user, so no client-supplied uid can widen the result set.
async function listStudentMeetings(uid) {
  if (!uid) {
    throw new ApiError('FORBIDDEN', 403, 'not enrolled in any class');
  }

  const db = firestoreProvider();
  const classesSnap = await db
    .collection('classes')
    .where('student_ids', 'array-contains', uid)
    .get();
  const classIds = classesSnap.docs
    .map((doc) => doc.data()?.class_id ?? doc.id)
    .filter((classId) => typeof classId === 'string' && classId.length > 0);
  if (classIds.length === 0) {
    return [];
  }

  const rows = [];
  // Firestore `in` accepts at most 10 values per query.
  for (let start = 0; start < classIds.length; start += 10) {
    const chunk = classIds.slice(start, start + 10);
    const snap = await db.collection('meetings').where('class_id', 'in', chunk).get();
    rows.push(...snap.docs.map((doc) => projectMeetingMetadata(doc.data())));
  }
  return rows.sort((a, b) => a.title.localeCompare(b.title));
}

// Status transitions are restricted to the three locked values. `ctx` is the
// action context: for a teacher self-context the ownership 403 is unchanged;
// for an admin on-behalf context the selected teacher must be the meeting's
// stored owner (409 TARGET_MISMATCH) and the audit attribution comes from the
// SUBJECT document, never the request body. The transition is claimed inside
// one transaction so a retry or a repeat cannot duplicate the audit row, and
// the notifier runs after commit only for the claim winner (A-04, T-07-04).
async function setStatus(meetingId, status, notifierOverride, ctx) {
  if (!LOCKED_STATUSES.includes(status)) {
    throw new ApiError(
      'INVALID_STATUS',
      422,
      `invalid status '${status}'; allowed statuses: ${LOCKED_STATUSES.join(', ')}`
    );
  }
  if (
    !ctx ||
    typeof ctx.actorUid !== 'string' ||
    typeof ctx.teacherUid !== 'string' ||
    ctx.teacherUid.length === 0
  ) {
    throw new ApiError('INVALID_ACTION_CONTEXT', 422, 'action context is required');
  }

  const firestore = firestoreProvider();
  const ref = firestore.collection('meetings').doc(meetingId);

  const claim = await firestore.runTransaction(async (transaction) => {
    const snap = await transaction.get(ref);
    if (!snap.exists) {
      throw new ApiError('NOT_FOUND', 404, 'meeting not found');
    }
    const meeting = snap.data() ?? {};

    if (ctx.override) {
      // The picker is a hint; the subject's stored owner is the truth.
      if (ctx.teacherUid !== meeting.teacher_id) {
        throw new ApiError(
          'TARGET_MISMATCH',
          409,
          'the selected teacher does not own this meeting'
        );
      }
    } else if (ctx.teacherUid !== meeting.teacher_id) {
      throw new ApiError(
        'FORBIDDEN',
        403,
        'only the class teacher may change meeting status'
      );
    }

    if (meeting.status === 'cancelled') {
      // Cancellation is terminal: no transition may leave it (Pitfall 4).
      throw new ApiError('INVALID_STATUS', 409, 'a cancelled meeting cannot change status');
    }

    if (meeting.status === status) {
      // Repeat transition: same 200 shape, no write, no audit, no push.
      return {
        claimed: false,
        classId: meeting.class_id,
        roomName: meeting.jitsi_room_name,
      };
    }

    transaction.update(ref, { status });

    if (ctx.actorRole === 'admin') {
      recordWithin(
        transaction,
        firestore,
        buildEntry({
          actor: { uid: ctx.actorUid, role: ctx.actorRole, email: ctx.actorEmail ?? null },
          action: AUDIT_ACTIONS.MEETING_STATUS,
          targetType: 'meeting',
          targetId: meetingId,
          summary: { status },
          outcome: 'success',
          onBehalfOf: meeting.teacher_id,
        })
      );
    }

    return { claimed: true, classId: meeting.class_id, roomName: meeting.jitsi_room_name };
  });

  if (claim.claimed) {
    await invalidateClassStudents(claim.classId, ['student-meetings'], {
      firestore,
    });
    const notify = notifierOverride || resolveNotifier();
    await notifyAfterCommit('meeting-status', claim.classId, meetingId, () =>
      notify(claim.classId, {
        kind: 'meeting-status',
        classId: claim.classId,
        meetingId,
        status,
        roomName: claim.roomName,
        joinUrl: buildJoinUrl(claim.roomName),
      })
    );
  }

  return { meeting_id: meetingId, status };
}

// Cancel a meeting: a dedicated terminal transition, NOT another
// LOCKED_STATUSES value. The teacher PATCH path notifies with the room secret;
// a cancellation push must never carry it, so cancel has its own primitive,
// its own audit action and its own secret-free payload (08-RESEARCH Pattern 2,
// Pitfall 3). Shared by the admin on-behalf route, the revoke cascade and
// Phase 9's class delete.
//
// - scheduled -> cancelled, with cancelled_at from the server clock.
// - A repeat cancel is an idempotent 200 no-op: no second push, no second audit.
// - ongoing/ended are refused 409: an ongoing class is never force-ended; a
//   cancelled meeting can never leave the cancelled state.
// - Ownership mirrors setStatus: an admin override must name the stored owner
//   (409 TARGET_MISMATCH); a teacher may only cancel their own meeting (403).
// - The claim transaction makes the audit row exactly-once and the notify runs
//   after commit for the claim winner only (T-08-08).
async function cancelMeeting(meetingId, ctx, notifierOverride) {
  if (
    !ctx ||
    typeof ctx.actorUid !== 'string' ||
    typeof ctx.teacherUid !== 'string' ||
    ctx.teacherUid.length === 0
  ) {
    throw new ApiError('INVALID_ACTION_CONTEXT', 422, 'action context is required');
  }

  const firestore = firestoreProvider();
  const ref = firestore.collection('meetings').doc(meetingId);

  const claim = await firestore.runTransaction(async (transaction) => {
    const snap = await transaction.get(ref);
    if (!snap.exists) {
      throw new ApiError('NOT_FOUND', 404, 'meeting not found');
    }
    const meeting = snap.data() ?? {};

    if (ctx.override) {
      // The picker is a hint; the subject's stored owner is the truth.
      if (ctx.teacherUid !== meeting.teacher_id) {
        throw new ApiError(
          'TARGET_MISMATCH',
          409,
          'the selected teacher does not own this meeting'
        );
      }
    } else if (ctx.teacherUid !== meeting.teacher_id) {
      throw new ApiError(
        'FORBIDDEN',
        403,
        'only the class teacher may cancel this meeting'
      );
    }

    if (meeting.status === 'cancelled') {
      // Idempotent repeat: same 200 shape, no write, no audit, no push.
      return { claimed: false, classId: meeting.class_id };
    }
    if (meeting.status === 'ongoing') {
      // No force-end: participants already inside the room are not ejected.
      throw new ApiError(
        'INVALID_STATUS',
        409,
        'an ongoing class cannot be cancelled, end it instead'
      );
    }
    if (meeting.status === 'ended') {
      throw new ApiError('INVALID_STATUS', 409, 'an ended meeting cannot be cancelled');
    }

    transaction.update(ref, {
      status: 'cancelled',
      cancelled_at: FieldValue.serverTimestamp(),
    });

    if (ctx.actorRole === 'admin') {
      recordWithin(
        transaction,
        firestore,
        buildEntry({
          actor: { uid: ctx.actorUid, role: ctx.actorRole, email: ctx.actorEmail ?? null },
          action: AUDIT_ACTIONS.MEETING_CANCEL,
          targetType: 'meeting',
          targetId: meetingId,
          // Whitelisted summary only: no room name, no join URL.
          summary: { status: 'cancelled' },
          outcome: 'success',
          onBehalfOf: meeting.teacher_id,
        })
      );
    }

    return { claimed: true, classId: meeting.class_id };
  });

  if (claim.claimed) {
    await invalidateClassStudents(claim.classId, ['student-meetings'], {
      firestore,
    });
    // Post-commit only, and only for the winner. The payload is deliberately
    // {kind, classId, meetingId}: the room secret is withdrawn, not resent.
    const notify = notifierOverride || resolveNotifier();
    await notifyAfterCommit('meeting-cancelled', claim.classId, meetingId, () =>
      notify(claim.classId, {
        kind: 'meeting-cancelled',
        classId: claim.classId,
        meetingId,
      })
    );
  }

  return { meeting_id: meetingId, status: 'cancelled' };
}

module.exports = {
  createMeeting,
  getJoinInfo,
  projectMeetingMetadata,
  listTeacherMeetings,
  listStudentMeetings,
  setStatus,
  cancelMeeting,
  buildJoinUrl,
  JITSI_BASE_URL,
  LOCKED_STATUSES,
  MEETING_STATUSES,
  __setFirestoreProvider,
  __setNotifierProvider,
  __resetProviders,
};
