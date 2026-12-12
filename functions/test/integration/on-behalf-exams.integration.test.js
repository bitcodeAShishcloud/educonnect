'use strict';

// Emulator-only proof of the admin-on-behalf exam lifecycle. Run ONLY with:
//   npx --yes firebase-tools@15.37.0 emulators:exec \
//     --only auth,functions,firestore --project demo-educonnect -- \
//     "node --test functions/test/integration/on-behalf-exams.integration.test.js \
//        functions/test/integration/exam-teacher.integration.test.js"
//
// It exercises the REAL Express app in the functions emulator (mount guards,
// authorizePrivileged, resolveActionContext, examService) against the Auth and
// Firestore emulators. audit_logs is read through the Admin SDK because
// firestore.rules denies every client. Seeded students carry no FCM tokens, so
// the real notifier's fan-out is empty: no live FCM endpoint, no credentials.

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

async function createUserWithRole(label, role, permissions = {}) {
  const email = `${label}-${SUFFIX}-${Math.random().toString(36).slice(2, 6)}@example.test`;
  const password = 'Passw0rd!';
  const signUp = await authRest('accounts:signUp', {
    email,
    password,
    returnSecureToken: true,
  });
  const uid = signUp.localId;
  await getAuth().setCustomUserClaims(uid, { role });
  // Sign in AFTER the claim write so the ID token carries the role.
  const signIn = await authRest('accounts:signInWithPassword', {
    email,
    password,
    returnSecureToken: true,
  });
  // authorizePrivileged re-reads users/{uid} on every privileged request.
  await getFirestore().collection('users').doc(uid).set({
    uid,
    email,
    role,
    permissions,
    fcm_tokens: [],
    assigned_products: [],
    created_at: Timestamp.now(),
  });
  return { uid, email, idToken: signIn.idToken };
}

function apiRequest(method, path, idToken, body) {
  const headers = {};
  if (body !== undefined) {
    headers['content-type'] = 'application/json';
  }
  if (idToken !== undefined) {
    headers.Authorization = `Bearer ${idToken}`;
  }
  return fetch(`${FUNCTION_BASE}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

function assertErrorEnvelope(body) {
  assert.deepEqual(Object.keys(body).sort(), ['error']);
  assert.equal(typeof body.error.code, 'string');
  assert.ok(body.error.code.length > 0);
  assert.equal(typeof body.error.message, 'string');
  assert.ok(body.error.message.length > 0);
}

function questions() {
  return [
    {
      id: 'q1',
      question_text: 'Which option is correct?',
      options: ['alpha', 'beta', 'gamma'],
      correct_option_index: 2,
      marks: 5,
    },
  ];
}

let scenarioPromise = null;

function scenario() {
  if (!scenarioPromise) scenarioPromise = seedScenario();
  return scenarioPromise;
}

async function seedScenario() {
  // Admin and teacher profiles both carry an EMPTY permission map: the
  // on-behalf route must still admit the admin.
  const admin = await createUserWithRole('admin', 'admin', {});
  const teacher = await createUserWithRole('teacher', 'teacher', {});
  const otherTeacher = await createUserWithRole('teacher', 'teacher', {});
  const student = await createUserWithRole('student', 'student', {});

  const db = getFirestore();
  const classId = `class-exam-ob-${SUFFIX}`;
  await db.collection('classes').doc(classId).set({
    class_id: classId,
    batch_name: 'on-behalf-exam-batch',
    teacher_id: teacher.uid,
    student_ids: [student.uid], // no FCM tokens -> no push send in the function process
    created_at: Timestamp.now(),
  });
  return { admin, teacher, otherTeacher, student, classId };
}

// --- Task 3: exam on-behalf lifecycle, window guard and metadata ------------

test('admin creates, publishes and closes a teacher exam without voiding an in-window attempt', async () => {
  const s = await scenario();
  const db = getFirestore();
  const startMillis = Date.now() - 60 * 1000; // inside the window right now

  const createRes = await apiRequest('POST', '/admin/on-behalf/exams', s.admin.idToken, {
    teacher_id: s.teacher.uid,
    class_id: s.classId,
    title: `On-behalf exam ${SUFFIX}`,
    start_time: startMillis,
    duration_minutes: 30,
    total_marks: 5,
    questions: questions(),
  });
  assert.equal(createRes.status, 200);
  const exam = await createRes.json();
  const examId = exam.exam_id;
  assert.equal(exam.teacher_id, s.teacher.uid, 'ownership is the teacher, never the admin');
  assert.notEqual(exam.teacher_id, s.admin.uid);

  const stored = await db.collection('exams').doc(examId).get();
  assert.equal(stored.data().teacher_id, s.teacher.uid);

  const publishRes = await apiRequest(
    'POST',
    `/admin/on-behalf/exams/${examId}/publish`,
    s.admin.idToken,
    { teacher_id: s.teacher.uid }
  );
  assert.equal(publishRes.status, 200);
  assert.deepEqual(await publishRes.json(), { exam_id: examId, status: 'published' });

  // The enrolled student reads the exam while it is in its window. This first
  // fetch is what records the server-written attempt.
  const studentRead = await apiRequest('GET', `/student/exams/${examId}`, s.student.idToken);
  assert.equal(studentRead.status, 200);

  // The in-window close is ALLOWED (Phase 8): attempt holders are protected
  // by their attempt deadline, and everyone else is exactly who closing stops.
  const closeInWindow = await apiRequest(
    'POST',
    `/admin/on-behalf/exams/${examId}/close`,
    s.admin.idToken,
    { teacher_id: s.teacher.uid }
  );
  assert.equal(closeInWindow.status, 200);
  assert.deepEqual(await closeInWindow.json(), { exam_id: examId, status: 'closed' });
  assert.equal((await db.collection('exams').doc(examId).get()).data().status, 'closed');

  // The attempt survives the close: the student can still re-read the
  // sanitized exam and submit, and the server grades it.
  const studentReadAgain = await apiRequest('GET', `/student/exams/${examId}`, s.student.idToken);
  assert.equal(studentReadAgain.status, 200, 'the close must not void the attempt');
  const submitRes = await apiRequest('POST', '/exams/submit', s.student.idToken, {
    examId,
    answers: { q1: 2 },
  });
  assert.equal(submitRes.status, 200, 'a recorded attempt may submit after the close');
  const submission = await submitRes.json();
  assert.equal(typeof submission.marks_obtained, 'number');
  assert.equal(submission.marks_obtained, 5, 'the closed exam still grades server-side');

  // A picker that disagrees with the stored owner is 409 before any write.
  const mismatch = await apiRequest(
    'POST',
    `/admin/on-behalf/exams/${examId}/close`,
    s.admin.idToken,
    { teacher_id: s.otherTeacher.uid }
  );
  assert.equal(mismatch.status, 409);
  assert.equal((await mismatch.json()).error.code, 'TARGET_MISMATCH');
  assert.equal((await db.collection('exams').doc(examId).get()).data().status, 'published');

  const closeRes = await apiRequest(
    'POST',
    `/admin/on-behalf/exams/${examId}/close`,
    s.admin.idToken,
    { teacher_id: s.teacher.uid }
  );
  assert.equal(closeRes.status, 200);
  assert.deepEqual(await closeRes.json(), { exam_id: examId, status: 'closed' });

  const closed = await db.collection('exams').doc(examId).get();
  assert.equal(closed.data().status, 'closed');
  assert.ok(closed.data().closed_at, 'closed_at must be stored');

  // Exactly one exam.close entry, naming both identities; create and publish
  // are attributed the same way.
  const auditSnap = await db
    .collection('audit_logs')
    .where('target_id', '==', examId)
    .get();
  const entries = auditSnap.docs.map((doc) => doc.data());
  const byAction = (action) => entries.filter((entry) => entry.action === action);
  assert.deepEqual(entries.map((entry) => entry.action).sort(), [
    'exam.close',
    'exam.create',
    'exam.publish',
  ]);
  assert.equal(byAction('exam.close').length, 1);
  for (const entry of entries) {
    assert.equal(entry.actor_uid, s.admin.uid);
    assert.equal(entry.on_behalf_of, s.teacher.uid);
  }
  assert.deepEqual(Object.keys(byAction('exam.close')[0].summary), ['status']);
  assert.equal(byAction('exam.close')[0].summary.status, 'closed');

  // The admin exam list exposes the owner so the on-behalf list can group.
  const listRes = await apiRequest('GET', '/teacher/exams', s.admin.idToken);
  assert.equal(listRes.status, 200);
  const rows = await listRes.json();
  const row = rows.find((item) => item.examId === examId);
  assert.ok(row, 'the exam must be listed for the admin');
  assert.equal(row.teacherId, s.teacher.uid);

  // An admin mutation on /teacher without an on-behalf target is 422 ...
  const adminPublish = await apiRequest(
    'POST',
    `/teacher/exams/${examId}/publish`,
    s.admin.idToken,
    undefined
  );
  assert.equal(adminPublish.status, 422);
  assert.equal((await adminPublish.json()).error.code, 'INVALID_TEACHER_ID');

  // ...while the admin read stays 200.
  const adminRead = await apiRequest('GET', '/teacher/exams', s.admin.idToken);
  assert.equal(adminRead.status, 200);
  assert.ok(Array.isArray(await adminRead.json()));
});
