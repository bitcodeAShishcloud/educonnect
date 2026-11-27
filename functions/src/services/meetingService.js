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
const { Timestamp } = require('firebase-admin/firestore');
const { getFirestore } = require('../config/firebase');
const { ApiError } = require('../middleware');
const { generateJitsiRoomName } = require('../utils/roomName');
const { toMillis } = require('../utils/time');

const JITSI_BASE_URL = 'https://meet.jit.si';
// Locked status values (meetings schema in PROJECT.md). Nothing else is accepted.
const LOCKED_STATUSES = Object.freeze(['scheduled', 'ongoing', 'ended']);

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

// Create a meeting for a class the caller owns. `input` is deliberately read
// field-by-field: room-name-like keys are never consulted, so a client cannot
// influence the stored secret (T-02-09).
async function createMeeting(teacherUid, input, notifierOverride) {
  const body = input ?? {};
  const { class_id: classId, title, scheduled_time: scheduledTime } = body;

  if (typeof classId !== 'string' || classId.length === 0) {
    throw new ApiError('INVALID_CLASS_ID', 422, 'class_id is required');
  }
  if (typeof title !== 'string' || title.length === 0) {
    throw new ApiError('INVALID_TITLE', 422, 'title is required');
  }
  const scheduledTimestamp = toFirestoreTimestamp(scheduledTime);

  const db = firestoreProvider();
  const classSnap = await db.collection('classes').doc(classId).get();
  if (!classSnap.exists) {
    throw new ApiError('NOT_FOUND', 404, 'class not found');
  }
  if (classSnap.data()?.teacher_id !== teacherUid) {
    throw new ApiError('FORBIDDEN', 403, 'only the class teacher may create a meeting');
  }

  const meetingId = randomUUID();
  const jitsiRoomName = generateJitsiRoomName();
  const meeting = {
    meeting_id: meetingId,
    class_id: classId,
    teacher_id: teacherUid,
    title,
    scheduled_time: scheduledTimestamp,
    jitsi_room_name: jitsiRoomName,
    status: 'scheduled',
  };

  // The Admin SDK write commits before any side effect. No transaction here:
  // the push fan-out is external and must not re-run on a Firestore retry.
  await db.collection('meetings').doc(meetingId).set(meeting);

  const notify = notifierOverride || resolveNotifier();
  await notify(classId, {
    kind: 'meeting-created',
    classId,
    meetingId,
    title,
    roomName: jitsiRoomName,
    joinUrl: buildJoinUrl(jitsiRoomName),
  });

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
// never by a collection listing (CR-02, WR-03).
function projectMeetingMetadata(meeting) {
  return {
    meeting_id: meeting.meeting_id,
    class_id: meeting.class_id,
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
// narrow Admin SDK queries (`array-contains` on classes, chunked `whereIn` on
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
  // Firestore `whereIn` accepts at most 10 values per query.
  for (let start = 0; start < classIds.length; start += 10) {
    const chunk = classIds.slice(start, start + 10);
    const snap = await db.collection('meetings').where('class_id', 'whereIn', chunk).get();
    rows.push(...snap.docs.map((doc) => projectMeetingMetadata(doc.data())));
  }
  return rows.sort((a, b) => a.title.localeCompare(b.title));
}

// Status transitions are restricted to the three locked values. The write
// commits first; only then is the notifier called (never inside a transaction),
// so a Firestore retry cannot double-send (T-02-12). `actor` is optional and,
// when supplied from req.user, enforces that a teacher may only change a
// meeting they own while an admin may change any meeting.
async function setStatus(meetingId, status, notifierOverride, actor) {
  if (!LOCKED_STATUSES.includes(status)) {
    throw new ApiError(
      'INVALID_STATUS',
      422,
      `invalid status '${status}'; allowed statuses: ${LOCKED_STATUSES.join(', ')}`
    );
  }

  const db = firestoreProvider();
  const ref = db.collection('meetings').doc(meetingId);
  const snap = await ref.get();
  if (!snap.exists) {
    throw new ApiError('NOT_FOUND', 404, 'meeting not found');
  }
  const meeting = snap.data();
  if (
    actor &&
    actor.role !== 'admin' &&
    actor.uid !== meeting.teacher_id
  ) {
    throw new ApiError('FORBIDDEN', 403, 'only the class teacher may change meeting status');
  }

  await ref.update({ status });

  const notify = notifierOverride || resolveNotifier();
  await notify(meeting.class_id, {
    kind: 'meeting-status',
    classId: meeting.class_id,
    meetingId,
    status,
    roomName: meeting.jitsi_room_name,
    joinUrl: buildJoinUrl(meeting.jitsi_room_name),
  });

  return { meeting_id: meetingId, status };
}

module.exports = {
  createMeeting,
  getJoinInfo,
  projectMeetingMetadata,
  listTeacherMeetings,
  listStudentMeetings,
  setStatus,
  buildJoinUrl,
  JITSI_BASE_URL,
  LOCKED_STATUSES,
  __setFirestoreProvider,
  __setNotifierProvider,
  __resetProviders,
};
