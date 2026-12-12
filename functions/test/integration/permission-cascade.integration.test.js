'use strict';

// 08-03 Task 3: emulator proof that a permission revoke cascades (scheduled
// meeting cancelled, fresh published exam drafted, attempted published exam
// closed) while an already-started attempt still submits and grades.
// Run ONLY via emulators:exec with --only auth,functions,firestore
// --project demo-educonnect. No live project, no credentials, no FCM send
// (seeded users have no tokens; the desktop event is the observable push).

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

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const CLASS_ID = `class-cascade-${SUFFIX}`;
const MEETING_ID = `meeting-cascade-${SUFFIX}`;
const EXAM_A_ID = `exam-cascade-fresh-${SUFFIX}`;
const EXAM_B_ID = `exam-cascade-attempted-${SUFFIX}`;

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
  const email = `${label}-${SUFFIX}@example.test`;
  const password = 'Passw0rd!';
  const signUp = await authRest('accounts:signUp', {
    email,
    password,
    returnSecureToken: true,
  });
  const uid = signUp.localId;
  await getAuth().setCustomUserClaims(uid, { role });
  const signIn = await authRest('accounts:signInWithPassword', {
    email,
    password,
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
    fcm_tokens: [],
    assigned_products: [],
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

function buildExam(examId, title) {
  return {
    exam_id: examId,
    class_id: CLASS_ID,
    title,
    start_time: Timestamp.fromMillis(Date.now() - 60 * 1000), // in-window now
    duration_minutes: 30,
    total_marks: 5,
    status: 'published',
    questions: [
      {
        id: 'q1',
        question_text: 'Q1',
        options: ['a', 'b', 'c'],
        correct_option_index: 2,
        marks: 5,
      },
    ],
  };
}

async function cascadeAuditRows(teacherUid) {
  const snap = await getFirestore()
    .collection('audit_logs')
    .where('action', '==', 'permission.cascade')
    .where('target_id', '==', teacherUid)
    .get();
  return snap.docs.map((doc) => doc.data());
}

async function cancellationEvents() {
  const snap = await getFirestore()
    .collection('notification_events')
    .where('kind', '==', 'meeting-cancelled')
    .where('meetingId', '==', MEETING_ID)
    .get();
  return snap.docs.map((doc) => doc.data());
}

test('revoking both permissions cascades once and the started attempt still submits and grades', async () => {
  const db = getFirestore();
  const admin = await createUserWithRole('cascade-admin', 'admin');
  await seedProfile({ ...admin, role: 'admin' });
  const teacher = await createUserWithRole('cascade-teacher', 'teacher');
  await seedProfile({
    ...teacher,
    role: 'teacher',
    permissions: { scheduleClasses: true, createExams: true },
  });
  const student = await createUserWithRole('cascade-student', 'student');
  await seedProfile({ ...student, role: 'student' });

  await db.collection('classes').doc(CLASS_ID).set({
    class_id: CLASS_ID,
    batch_name: 'cascade-batch',
    teacher_id: teacher.uid,
    student_ids: [student.uid],
    created_at: Timestamp.now(),
  });
  await db.collection('meetings').doc(MEETING_ID).set({
    meeting_id: MEETING_ID,
    class_id: CLASS_ID,
    teacher_id: teacher.uid,
    title: 'Cascade class',
    scheduled_time: Timestamp.fromMillis(Date.now() + 60 * 60 * 1000),
    jitsi_room_name: `ec-${'c'.repeat(24)}`,
    status: 'scheduled',
  });
  await db
    .collection('exams')
    .doc(EXAM_A_ID)
    .set({ ...buildExam(EXAM_A_ID, 'Fresh exam'), teacher_id: teacher.uid });
  await db
    .collection('exams')
    .doc(EXAM_B_ID)
    .set({ ...buildExam(EXAM_B_ID, 'Attempted exam'), teacher_id: teacher.uid });

  // The student starts exam B: the first in-window fetch writes the attempt.
  const fetchB = await apiRequest('GET', `/student/exams/${EXAM_B_ID}`, student.idToken);
  assert.equal(fetchB.status, 200);
  const attemptSnap = await db
    .collection('exam_attempts')
    .doc(`${EXAM_B_ID}_${student.uid}`)
    .get();
  assert.equal(attemptSnap.exists, true, 'the first fetch records the attempt');

  // The admin revokes both permissions.
  const revoke = await apiRequest(
    'PATCH',
    `/admin/teachers/${teacher.uid}/permissions`,
    admin.idToken,
    { scheduleClasses: false, createExams: false }
  );
  assert.equal(revoke.status, 200);
  assert.deepEqual(await revoke.json(), { scheduleClasses: false, createExams: false });

  const meeting = (await db.collection('meetings').doc(MEETING_ID).get()).data();
  assert.equal(meeting.status, 'cancelled');
  assert.ok(meeting.cancelled_at && typeof meeting.cancelled_at.toMillis === 'function');

  const examA = (await db.collection('exams').doc(EXAM_A_ID).get()).data();
  assert.equal(examA.status, 'draft', 'a published exam with no attempts returns to draft');
  assert.equal(examA.closed_at, undefined);

  const examB = (await db.collection('exams').doc(EXAM_B_ID).get()).data();
  assert.equal(examB.status, 'closed', 'a published exam with an attempt is closed, never drafted');
  assert.ok(examB.closed_at && typeof examB.closed_at.toMillis === 'function');

  // Exactly one secret-free cancellation event for the enrolled student.
  const events = await cancellationEvents();
  assert.equal(events.length, 1);
  assert.equal(events[0].kind, 'meeting-cancelled');
  assert.equal(events[0].classId, CLASS_ID);
  assert.ok(events[0].recipient_uids.includes(student.uid));
  assert.equal(events[0].jitsi_room_name, undefined);
  assert.equal(events[0].joinUrl, undefined);
  assert.equal(events[0].join_url, undefined);

  // Exactly one cascade summary row beside permission.update.
  const cascades = await cascadeAuditRows(teacher.uid);
  assert.equal(cascades.length, 1);
  assert.deepEqual(cascades[0].summary, {
    meetings_cancelled: 1,
    exams_unpublished: 1,
    exams_closed: 1,
  });
  assert.equal(cascades[0].actor_uid, admin.uid);

  // The started attempt still submits after the revoke and is graded by the
  // server (correct answer q1=2 is worth 5 marks).
  const submit = await apiRequest('POST', '/exams/submit', student.idToken, {
    examId: EXAM_B_ID,
    answers: { q1: 2 },
  });
  assert.equal(submit.status, 200, 'the attempt survives the cascade');
  const submission = await submit.json();
  assert.equal(typeof submission.marks_obtained, 'number');
  assert.equal(submission.marks_obtained, 5);

  // A repeated identical revoke is quiet: no second cascade row, no second
  // cancellation event.
  const repeat = await apiRequest(
    'PATCH',
    `/admin/teachers/${teacher.uid}/permissions`,
    admin.idToken,
    { scheduleClasses: false, createExams: false }
  );
  assert.equal(repeat.status, 200);
  assert.equal((await cascadeAuditRows(teacher.uid)).length, 1);
  assert.equal((await cancellationEvents()).length, 1);
});
