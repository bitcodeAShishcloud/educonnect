'use strict';

// 11-02 Task 3: emulator sequential repeat-call proofs for SC-4 (publish,
// meeting cancel, class archive, announcement request_id send). Run ONLY via
// its own fresh emulators:exec session:
//   npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/hardening-repeat-call.integration.test.js"
// One file per fresh session: shared state poisons count assertions.
//
// Boundary (A-11-05): a sequential second call proves sequential
// idempotency only. Callback-retry (forced-retry) proof lives in the unit
// fakes (exam-close / class-archive / class-reassign tests, 11-02 tasks 1-2);
// true concurrent-transaction contention cannot be forced in the fake or
// emulator seams and is recorded as an operator-UAT residual in 11-03. No
// live FCM delivery is asserted: notification evidence is the persisted
// notification_events documents only, and seeded users carry empty token
// lists. Credential-free demo-educonnect + Auth emulator fake key only.

const test = require('node:test');
const assert = require('node:assert/strict');
const { Timestamp } = require('firebase-admin/firestore');
const { getAuth, getFirestore } = require('../../src/config/firebase');

const PROJECT_ID = 'demo-educonnect';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const AUTH_BASE = `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1`;
const FUNCTION_BASE =
  process.env.FUNCTIONS_BASE_URL ||
  `http://127.0.0.1:5001/${PROJECT_ID}/us-central1/api`;
const API_KEY = 'fake-api-key'; // Auth emulator placeholder, not a secret.
const PASSWORD = 'Passw0rd!';

async function authRest(method, body) {
  const response = await fetch(`${AUTH_BASE}/${method}?key=${API_KEY}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await response.json();
  if (!response.ok) {
    throw new Error(`Auth emulator ${method} failed: ${JSON.stringify(json)}`);
  }
  return json;
}

async function createUserWithRole(label, role) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `${label}-${suffix}@example.test`;
  const signUp = await authRest('accounts:signUp', {
    email,
    password: PASSWORD,
    returnSecureToken: true,
  });
  const uid = signUp.localId;
  await getAuth().setCustomUserClaims(uid, { role });
  const signIn = await authRest('accounts:signInWithPassword', {
    email,
    password: PASSWORD,
    returnSecureToken: true,
  });
  return { uid, email, idToken: signIn.idToken };
}

async function seedProfile({ uid, email, role, permissions }) {
  await getFirestore().collection('users').doc(uid).set({
    uid,
    email,
    role,
    ...(permissions !== undefined ? { permissions } : {}),
    // Deliberately empty: the real notifier makes no multicast call, while
    // persistDesktopEvent still writes the desktop event for resolved uids.
    fcm_tokens: [],
    assigned_products: [],
    created_at: Timestamp.now(),
  });
}

async function seedClass(classId, teacherUid, studentIds = []) {
  await getFirestore().collection('classes').doc(classId).set({
    class_id: classId,
    batch_name: 'repeat-call-batch',
    teacher_id: teacherUid,
    student_ids: studentIds,
    created_at: Timestamp.now(),
  });
}

function apiRequest(method, path, idToken, body) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (idToken !== undefined) headers.Authorization = `Bearer ${idToken}`;
  return fetch(`${FUNCTION_BASE}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

function uniqueId(label) {
  return `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function auditCount(action, targetId) {
  const snap = await getFirestore()
    .collection('audit_logs')
    .where('action', '==', action)
    .where('target_id', '==', targetId)
    .get();
  return snap.size;
}

async function eventCount(field, value) {
  const snap = await getFirestore()
    .collection('notification_events')
    .where(field, '==', value)
    .get();
  return snap.size;
}

// Fresh admin + teacher (+ optional student member) per scenario, so every
// count below scopes to ids no other scenario in this session can touch.
async function seedActors(label, { withStudent = false } = {}) {
  const admin = await createUserWithRole(`${label}-admin`, 'admin');
  await seedProfile({ ...admin, role: 'admin' });
  const teacher = await createUserWithRole(`${label}-teacher`, 'teacher');
  await seedProfile({
    ...teacher,
    role: 'teacher',
    permissions: { scheduleClasses: true, createExams: true },
  });
  let student = null;
  if (withStudent) {
    student = await createUserWithRole(`${label}-student`, 'student');
    await seedProfile({ ...student, role: 'student' });
  }
  return { admin, teacher, student };
}

test('publishing twice via on-behalf returns the claimed no-op shape with exactly one audit row and one event', async () => {
  const { admin, teacher, student } = await seedActors('repeat-publish', { withStudent: true });
  const db = getFirestore();
  const classId = uniqueId('class-publish');
  const examId = uniqueId('exam-publish');
  await seedClass(classId, teacher.uid, [student.uid]);
  await db.collection('exams').doc(examId).set({
    exam_id: examId,
    class_id: classId,
    teacher_id: teacher.uid,
    title: 'Repeat publish exam',
    start_time: Timestamp.fromMillis(Date.now() - 60_000),
    duration_minutes: 30,
    total_marks: 5,
    questions: [
      {
        id: 'q1',
        question_text: 'Q1',
        options: ['a', 'b', 'c'],
        correct_option_index: 1,
        marks: 5,
      },
    ],
    status: 'draft',
  });

  const body = { teacher_id: teacher.uid };
  const first = await apiRequest('POST', `/admin/on-behalf/exams/${examId}/publish`, admin.idToken, body);
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { exam_id: examId, status: 'published' });

  const second = await apiRequest('POST', `/admin/on-behalf/exams/${examId}/publish`, admin.idToken, body);
  assert.equal(second.status, 200);
  assert.deepEqual(await second.json(), { exam_id: examId, status: 'published' });

  assert.equal((await db.collection('exams').doc(examId).get()).data().status, 'published');
  assert.equal(await auditCount('exam.publish', examId), 1, 'exactly one exam.publish audit row');
  // exam-published persists with only {kind, classId, examId} (notificationService
  // per-kind whitelist); the seeded student resolves exactly one such event.
  assert.equal(await eventCount('examId', examId), 1, 'exactly one exam-published event');
});

test('cancelling twice via on-behalf returns the idempotent shape with exactly one audit row and one event', async () => {
  const { admin, teacher, student } = await seedActors('repeat-cancel', { withStudent: true });
  const db = getFirestore();
  const classId = uniqueId('class-cancel');
  const meetingId = uniqueId('meeting-cancel');
  await seedClass(classId, teacher.uid, [student.uid]);
  await db.collection('meetings').doc(meetingId).set({
    meeting_id: meetingId,
    class_id: classId,
    teacher_id: teacher.uid,
    title: 'Repeat cancel meeting',
    jitsi_room_name: 'repeat-cancel-room-secret',
    scheduled_time: Timestamp.fromMillis(Date.now() + 60 * 60 * 1000),
    status: 'scheduled',
  });

  const body = { teacher_id: teacher.uid };
  const first = await apiRequest('POST', `/admin/on-behalf/meetings/${meetingId}/cancel`, admin.idToken, body);
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { meeting_id: meetingId, status: 'cancelled' });

  const second = await apiRequest('POST', `/admin/on-behalf/meetings/${meetingId}/cancel`, admin.idToken, body);
  assert.equal(second.status, 200);
  assert.deepEqual(await second.json(), { meeting_id: meetingId, status: 'cancelled' });

  assert.equal((await db.collection('meetings').doc(meetingId).get()).data().status, 'cancelled');
  assert.equal(await auditCount('meeting.cancel', meetingId), 1, 'exactly one meeting.cancel audit row');
  // meeting-cancelled persists with only {kind, classId, meetingId}; with the
  // seeded student resolved once, exactly one such event exists.
  assert.equal(await eventCount('meetingId', meetingId), 1, 'exactly one meeting-cancelled event');
});

test('archiving twice returns claimed-then-no-op with exactly one audit row and preserves the seeded submission', async () => {
  const { admin, teacher, student } = await seedActors('repeat-archive', { withStudent: true });
  const db = getFirestore();
  const classId = uniqueId('class-archive');
  const meetingId = uniqueId('meeting-archive');
  const examId = uniqueId('exam-archive');
  const submissionId = `${examId}_${student.uid}`;
  await seedClass(classId, teacher.uid, [student.uid]);
  await db.collection('meetings').doc(meetingId).set({
    meeting_id: meetingId,
    class_id: classId,
    teacher_id: teacher.uid,
    title: 'Archive drain meeting',
    jitsi_room_name: 'repeat-archive-room-secret',
    scheduled_time: Timestamp.fromMillis(Date.now() + 60 * 60 * 1000),
    status: 'scheduled',
  });
  await db.collection('exams').doc(examId).set({
    exam_id: examId,
    class_id: classId,
    teacher_id: teacher.uid,
    title: 'Archive drain exam',
    start_time: Timestamp.fromMillis(Date.now() - 60_000),
    duration_minutes: 30,
    total_marks: 5,
    questions: [
      {
        id: 'q1',
        question_text: 'Q1',
        options: ['a', 'b', 'c'],
        correct_option_index: 1,
        marks: 5,
      },
    ],
    status: 'published',
  });
  await db.collection('submissions').doc(submissionId).set({
    submission_id: submissionId,
    exam_id: examId,
    student_id: student.uid,
    answers: { q1: 1 },
    marks_obtained: 5,
  });

  const first = await apiRequest('POST', `/admin/classes/${classId}/archive`, admin.idToken);
  assert.equal(first.status, 200);
  const firstBody = await first.json();
  assert.equal(firstBody.class_id, classId);
  assert.equal(firstBody.archived, true);
  assert.equal(firstBody.claimed, true);

  const second = await apiRequest('POST', `/admin/classes/${classId}/archive`, admin.idToken);
  assert.equal(second.status, 200);
  const secondBody = await second.json();
  assert.equal(secondBody.class_id, classId);
  assert.equal(secondBody.archived, true);
  assert.equal(secondBody.claimed, false, 'the repeat archive is the claimed no-op');

  const classSnap = await db.collection('classes').doc(classId).get();
  assert.ok(classSnap.exists, 'archive never deletes the class document');
  assert.ok(classSnap.data().archived_at, 'the additive archived_at marker is set');
  assert.equal(classSnap.data().teacher_id, teacher.uid);
  assert.equal(await auditCount('class.archive', classId), 1, 'exactly one class.archive audit row');
  assert.equal(await eventCount('meetingId', meetingId), 1, 'exactly one drain meeting-cancelled event');

  const submission = await db.collection('submissions').doc(submissionId).get();
  assert.ok(submission.exists, 'the seeded submission survives both archives');
  assert.equal(submission.data().marks_obtained, 5);
  assert.deepEqual(submission.data().answers, { q1: 1 });
});

test('repeating an announcement send with the same request_id returns duplicate true with exactly one document, audit row and event', async () => {
  const { admin, student } = await seedActors('repeat-announce', { withStudent: true });
  const db = getFirestore();
  const requestId = uniqueId('req-announce');
  const body = {
    audience: 'user',
    uid: student.uid,
    body: 'Repeat-call announcement body',
    request_id: requestId,
  };

  const first = await apiRequest('POST', '/admin/announcements', admin.idToken, body);
  assert.equal(first.status, 200);
  const firstResult = await first.json();
  assert.equal(firstResult.duplicate, false);
  assert.equal(firstResult.audience, 'user');
  assert.equal(firstResult.recipient_count, 1);
  assert.equal(typeof firstResult.announcement_id, 'string');

  const second = await apiRequest('POST', '/admin/announcements', admin.idToken, body);
  assert.equal(second.status, 200);
  const secondResult = await second.json();
  assert.equal(secondResult.duplicate, true);
  assert.equal(secondResult.announcement_id, firstResult.announcement_id);
  assert.equal(secondResult.audience, firstResult.audience);
  assert.equal(secondResult.recipient_count, firstResult.recipient_count);

  const stored = await db.collection('announcements').where('request_id', '==', requestId).get();
  assert.equal(stored.size, 1, 'exactly one stored announcement carries the request_id');
  assert.equal(stored.docs[0].id, firstResult.announcement_id);

  assert.equal(
    await auditCount('announcement.send', firstResult.announcement_id),
    1,
    'exactly one announcement.send audit row'
  );
  // The user-audience event persists {kind, announcementId} for the one
  // resolved recipient (notificationService per-kind whitelist).
  assert.equal(
    await eventCount('announcementId', firstResult.announcement_id),
    1,
    'exactly one announcement notification event'
  );
});
