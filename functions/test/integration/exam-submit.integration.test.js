'use strict';

// Emulator-only proof of server-time grading and idempotent submission.
// Run ONLY with:
//   npx --yes firebase-tools@15.37.0 emulators:exec \
//     --only auth,functions,firestore --project demo-educonnect -- \
//     "node --test functions/test/integration/exam-submit.integration.test.js"
// No live project, no credentials, no FCM call. Every authority value comes
// from the function host; the request body is deliberately hostile.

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
const CLASS_ID = `class-exam-submit-${SUFFIX}`;
const EXAM_ID = `exam-submit-${SUFFIX}`;
const EARLY_EXAM_ID = `exam-submit-early-${SUFFIX}`;
const LATE_EXAM_ID = `exam-submit-late-${SUFFIX}`;
const DRAFT_EXAM_ID = `exam-submit-draft-${SUFFIX}`;
const DURATION = 30;
const GRACE_MS = 60_000;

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
  const email = `${label}-${SUFFIX}-${Math.random().toString(36).slice(2, 6)}@example.test`;
  const password = 'Passw0rd!';
  const signUp = await authRest('accounts:signUp', {
    email,
    password,
    returnSecureToken: true,
  });
  const uid = signUp.localId;
  if (role !== undefined) {
    await getAuth().setCustomUserClaims(uid, { role });
  }
  const signIn = await authRest('accounts:signInWithPassword', {
    email,
    password,
    returnSecureToken: true,
  });
  return { uid, idToken: signIn.idToken };
}

function submit(idToken, body) {
  const headers = { 'content-type': 'application/json' };
  if (idToken !== undefined) {
    headers.Authorization = `Bearer ${idToken}`;
  }
  return fetch(`${FUNCTION_BASE}/exams/submit`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

function assertErrorEnvelope(body) {
  assert.deepEqual(Object.keys(body).sort(), ['error']);
  assert.equal(typeof body.error.code, 'string');
  assert.ok(body.error.code.length > 0);
  assert.equal(typeof body.error.message, 'string');
  assert.ok(body.error.message.length > 0);
}

async function seedClass(teacherUid, studentUids) {
  await getFirestore().collection('classes').doc(CLASS_ID).set({
    class_id: CLASS_ID,
    batch_name: 'itest-exam-submit',
    teacher_id: teacherUid,
    student_ids: studentUids,
    created_at: Timestamp.now(),
  });
}

function buildExam(examId, startMillis, durationMinutes = DURATION) {
  return {
    exam_id: examId,
    class_id: CLASS_ID,
    title: 'Grading Proof Exam',
    start_time: Timestamp.fromMillis(startMillis),
    duration_minutes: durationMinutes,
    total_marks: 8,
    status: 'published',
    questions: [
      {
        id: 'q1',
        question_text: 'Q1',
        options: ['a', 'b', 'c'],
        correct_option_index: 2,
        marks: 5,
      },
      {
        id: 'q2',
        question_text: 'Q2',
        options: ['a', 'b', 'c'],
        correct_option_index: 0,
        marks: 3,
      },
    ],
  };
}

// A deliberately hostile body: a client timestamp, a fabricated score, and
// authority fields. Only `answers` may influence the server-side grade.
function hostileBody(examId) {
  return {
    examId,
    answers: { q1: 2, q2: 1 }, // q1 correct (5 marks), q2 wrong (0)
    submitted_at: 0,
    marks_obtained: 999,
    auto_submitted: true,
    role: 'admin',
    student_id: 'someone-else',
  };
}

async function submissionsFor(examId, uid) {
  const snap = await getFirestore()
    .collection('submissions')
    .where('exam_id', '==', examId)
    .where('student_id', '==', uid)
    .get();
  return snap.docs.map((doc) => doc.data());
}

test('duplicate submit replays the saved grade and leaves exactly one document', async () => {
  const teacher = await createUserWithRole('teacher', 'teacher');
  const student = await createUserWithRole('student', 'student');
  await seedClass(teacher.uid, [student.uid]);
  await getFirestore()
    .collection('exams')
    .doc(EXAM_ID)
    .set(buildExam(EXAM_ID, Date.now() - 60 * 1000));

  const first = await submit(student.idToken, hostileBody(EXAM_ID));
  assert.equal(first.status, 200);
  const firstBody = await first.json();
  assert.equal(firstBody.marks_obtained, 5, 'server-computed grade, not the client 999');
  assert.equal(firstBody.auto_submitted, false);
  assert.equal(firstBody.student_id, student.uid);

  const second = await submit(student.idToken, hostileBody(EXAM_ID));
  assert.equal(second.status, 200, 'a duplicate is an idempotent 200 replay (D-09)');
  const secondBody = await second.json();
  assert.equal(secondBody.marks_obtained, 5);
  assert.equal(secondBody.marks_obtained, firstBody.marks_obtained);

  const docs = await submissionsFor(EXAM_ID, student.uid);
  assert.equal(docs.length, 1, 'exactly one document per exam/student pair');
  const saved = docs[0];
  assert.equal(saved.submission_id, `${EXAM_ID}_${student.uid}`);
  assert.equal(saved.exam_id, EXAM_ID);
  assert.equal(saved.student_id, student.uid, 'client student_id must be ignored');
  assert.equal(saved.marks_obtained, 5, 'client score must be ignored');
  assert.equal(saved.auto_submitted, false, 'client auto_submitted must be ignored');
  assert.ok(!Object.prototype.hasOwnProperty.call(saved, 'role'));
  assert.ok(saved.submitted_at && typeof saved.submitted_at.toMillis === 'function',
    'submitted_at must be a server Timestamp');
});

test('an early submission is rejected with 422 and writes nothing', async () => {
  const teacher = await createUserWithRole('teacher', 'teacher');
  const student = await createUserWithRole('student', 'student');
  await seedClass(teacher.uid, [student.uid]);
  await getFirestore()
    .collection('exams')
    .doc(EARLY_EXAM_ID)
    .set(buildExam(EARLY_EXAM_ID, Date.now() + 10 * 60 * 1000));

  const response = await submit(student.idToken, hostileBody(EARLY_EXAM_ID));
  assert.equal(response.status, 422);
  assertErrorEnvelope(await response.json());
  assert.equal((await submissionsFor(EARLY_EXAM_ID, student.uid)).length, 0);
});

test('submitting a draft exam is rejected as not found and writes nothing', async () => {
  const teacher = await createUserWithRole('teacher', 'teacher');
  const student = await createUserWithRole('student', 'student');
  await seedClass(teacher.uid, [student.uid]);
  await getFirestore()
    .collection('exams')
    .doc(DRAFT_EXAM_ID)
    .set({ ...buildExam(DRAFT_EXAM_ID, Date.now() - 60 * 1000), status: 'draft' });

  const response = await submit(student.idToken, hostileBody(DRAFT_EXAM_ID));
  assert.equal(response.status, 404, 'a draft must be indistinguishable from a missing exam');
  assertErrorEnvelope(await response.json());
  assert.equal((await submissionsFor(DRAFT_EXAM_ID, student.uid)).length, 0);
});

test('a submission past deadline plus grace is rejected with 422', async () => {
  const teacher = await createUserWithRole('teacher', 'teacher');
  const student = await createUserWithRole('student', 'student');
  await seedClass(teacher.uid, [student.uid]);
  const expiredStart = Date.now() - (DURATION * 60_000 + GRACE_MS + 5 * 60_000);
  await getFirestore()
    .collection('exams')
    .doc(LATE_EXAM_ID)
    .set(buildExam(LATE_EXAM_ID, expiredStart));

  const response = await submit(student.idToken, hostileBody(LATE_EXAM_ID));
  assert.equal(response.status, 422);
  assertErrorEnvelope(await response.json());
  assert.equal((await submissionsFor(LATE_EXAM_ID, student.uid)).length, 0);
});

test('a student not enrolled in the class gets 403', async () => {
  const teacher = await createUserWithRole('teacher', 'teacher');
  const outsider = await createUserWithRole('student', 'student');
  await seedClass(teacher.uid, []);
  await getFirestore()
    .collection('exams')
    .doc(EXAM_ID)
    .set(buildExam(EXAM_ID, Date.now() - 60 * 1000));

  const response = await submit(outsider.idToken, hostileBody(EXAM_ID));
  assert.equal(response.status, 403);
  assertErrorEnvelope(await response.json());
});

test('non-student and anonymous callers are rejected', async () => {
  const teacher = await createUserWithRole('teacher', 'teacher');
  const asTeacher = await submit(teacher.idToken, hostileBody(EXAM_ID));
  assert.equal(asTeacher.status, 403);
  assertErrorEnvelope(await asTeacher.json());

  const anonymous = await submit(undefined, hostileBody(EXAM_ID));
  assert.equal(anonymous.status, 401);
  assertErrorEnvelope(await anonymous.json());
});
