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

const JITSI_BASE_URL = 'https://meet.jit.si';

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

module.exports = {
  createMeeting,
  buildJoinUrl,
  JITSI_BASE_URL,
  __setFirestoreProvider,
  __setNotifierProvider,
  __resetProviders,
};
