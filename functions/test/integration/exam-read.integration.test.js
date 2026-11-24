'use strict';

// Emulator-only proof that the student exam read path never leaks the answer
// key. Run ONLY with:
//   npx --yes firebase-tools@15.37.0 emulators:exec \
//     --only auth,functions,firestore --project demo-educonnect -- \
//     "node --test functions/test/integration/exam-read.integration.test.js"
// No live project, no credentials. firestore.rules is NOT modified: students
// are denied direct exam reads, so this function is their only exam read path.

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
const CLASS_ID = `class-exam-read-${SUFFIX}`;
const EXAM_ID = `exam-read-${SUFFIX}`;
const EARLY_EXAM_ID = `exam-read-early-${SUFFIX}`;
// A distinctive canary stored ONLY in answer-key fields of the seeded exam.
// The sanitized projection must not carry the field name or this value.
const ANSWER_KEY_CANARY = `ANSWER-KEY-DO-NOT-LEAK-${SUFFIX}`;
const CORRECT_INDEX = 2;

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

function apiRequest(method, path, idToken) {
  const headers = {};
  if (idToken !== undefined) {
    headers.Authorization = `Bearer ${idToken}`;
  }
  return fetch(`${FUNCTION_BASE}${path}`, { method, headers });
}

function getExam(idToken, examId) {
  return apiRequest('GET', `/student/exams/${examId}`, idToken);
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
    batch_name: 'itest-exam-read',
    teacher_id: teacherUid,
    student_ids: studentUids,
    created_at: Timestamp.now(),
  });
}

function buildExam(examId, startTimestamp) {
  return {
    exam_id: examId,
    class_id: CLASS_ID,
    title: 'Sanitization Proof Exam',
    start_time: startTimestamp,
    duration_minutes: 30,
    total_marks: 5,
    status: 'published',
    questions: [
      {
        id: 'q1',
        question_text: 'Which option is correct?',
        options: ['alpha', 'beta', 'gamma', 'delta'],
        correct_option_index: CORRECT_INDEX,
        marks: 5,
      },
    ],
    // Answer-key canaries that exist ONLY on the server-held exam document.
    // Neither the field names nor the value may appear in a student response.
    correct_option_value: ANSWER_KEY_CANARY,
    answer_key_sentinel: ANSWER_KEY_CANARY,
  };
}

function assertNoKeyAnywhere(value, forbiddenKeys, forbiddenValue) {
  if (Array.isArray(value)) {
    for (const item of value) {
      assertNoKeyAnywhere(item, forbiddenKeys, forbiddenValue);
    }
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      assert.ok(!forbiddenKeys.includes(key), `leaked answer-key field: ${key}`);
      assertNoKeyAnywhere(child, forbiddenKeys, forbiddenValue);
    }
  }
  if (typeof value === 'string') {
    assert.notEqual(value, forbiddenValue);
  }
}

test('in-window enrolled student receives a sanitized exam with no answer key', async () => {
  const teacher = await createUserWithRole('teacher', 'teacher');
  const student = await createUserWithRole('student', 'student');
  await seedClass(teacher.uid, [student.uid]);

  const startMillis = Date.now() - 60 * 1000; // already started
  await getFirestore()
    .collection('exams')
    .doc(EXAM_ID)
    .set(buildExam(EXAM_ID, Timestamp.fromMillis(startMillis)));

  const response = await getExam(student.idToken, EXAM_ID);
  assert.equal(response.status, 200);
  const raw = await response.text();
  const body = JSON.parse(raw);

  // Field-by-field whitelist: exactly these keys, nothing else.
  assert.deepEqual(Object.keys(body).sort(), [
    'duration_minutes',
    'examId',
    'questions',
    'serverTime',
    'start_time',
    'title',
    'total_marks',
  ]);
  assert.equal(body.examId, EXAM_ID);
  assert.equal(body.title, 'Sanitization Proof Exam');
  assert.equal(body.duration_minutes, 30);
  assert.equal(body.total_marks, 5);
  assert.equal(body.start_time, startMillis); // epoch millis per D-08
  assert.equal(typeof body.serverTime, 'number');
  assert.equal(body.questions.length, 1);
  assert.deepEqual(Object.keys(body.questions[0]).sort(), [
    'id',
    'marks',
    'options',
    'question_text',
  ]);
  assert.deepEqual(body.questions[0].options, ['alpha', 'beta', 'gamma', 'delta']);

  // Raw-text assertions: neither the answer-key field name nor the distinctive
  // correct-option value stored in the seeded exam may reach the student.
  assert.ok(!raw.includes('correct_option_index'), 'answer-key field name leaked');
  assert.ok(!raw.includes('correct_option_value'), 'answer-key field name leaked');
  assert.ok(!raw.includes('answer_key_sentinel'), 'answer-key field name leaked');
  assert.ok(!raw.includes(ANSWER_KEY_CANARY), 'answer-key value leaked');
  assertNoKeyAnywhere(
    body,
    ['correct_option_index', 'correct_option_value', 'answer_key_sentinel'],
    ANSWER_KEY_CANARY
  );
});

test('early fetch before start_time is rejected with 422', async () => {
  const teacher = await createUserWithRole('teacher', 'teacher');
  const student = await createUserWithRole('student', 'student');
  await seedClass(teacher.uid, [student.uid]);

  const future = Date.now() + 10 * 60 * 1000;
  await getFirestore()
    .collection('exams')
    .doc(EARLY_EXAM_ID)
    .set(buildExam(EARLY_EXAM_ID, Timestamp.fromMillis(future)));

  const response = await getExam(student.idToken, EARLY_EXAM_ID);
  assert.equal(response.status, 422);
  assertErrorEnvelope(await response.json());
});

test('a student not enrolled in the class gets 403', async () => {
  const teacher = await createUserWithRole('teacher', 'teacher');
  const outsider = await createUserWithRole('student', 'student');
  await seedClass(teacher.uid, []); // outsider is not in student_ids

  await getFirestore()
    .collection('exams')
    .doc(EXAM_ID)
    .set(buildExam(EXAM_ID, Timestamp.fromMillis(Date.now() - 60 * 1000)));

  const response = await getExam(outsider.idToken, EXAM_ID);
  assert.equal(response.status, 403);
  assertErrorEnvelope(await response.json());
});

test('a non-student token calling the student route gets 403', async () => {
  const teacher = await createUserWithRole('teacher', 'teacher');
  const response = await getExam(teacher.idToken, EXAM_ID);
  assert.equal(response.status, 403);
  assertErrorEnvelope(await response.json());
});

test('an unauthenticated call to the student route gets 401', async () => {
  const response = await getExam(undefined, EXAM_ID);
  assert.equal(response.status, 401);
  assertErrorEnvelope(await response.json());
});
