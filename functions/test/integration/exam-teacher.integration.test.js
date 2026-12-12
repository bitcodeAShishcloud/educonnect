'use strict';

// Emulator-only proof of teacher exam draft/publish/results routes with an
// injected publish notifier. Run ONLY with:
//   npx --yes firebase-tools@15.37.0 emulators:exec \
//     --only auth,functions,firestore --project demo-educonnect -- \
//     "node --test functions/test/integration/exam-teacher.integration.test.js"
// HTTP cases run against the emulator function process; seeded classes have no
// fcm_tokens, so the real notifier's fan-out is empty. The notifier-call and
// post-commit assertions call the service in THIS process with a fake — no
// live FCM endpoint, no credentials, no live project.

const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { Timestamp } = require('firebase-admin/firestore');
const { getAuth, getFirestore } = require('../../src/config/firebase');
const examService = require('../../src/services/examService');

const PROJECT_ID = 'demo-educonnect';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const AUTH_BASE = `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1`;
const FUNCTION_BASE =
  process.env.FUNCTIONS_BASE_URL ||
  `http://127.0.0.1:5001/${PROJECT_ID}/us-central1/api`;
const API_KEY = 'fake-api-key'; // Auth emulator placeholder, not a secret.

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const CLASS_ID = `class-exam-teacher-${SUFFIX}`;
const DIRECT_EXAM_ID = `exam-direct-${SUFFIX}`;
const OTHER_EXAM_ID = `exam-other-${SUFFIX}`;
const SENTINEL_QUESTION = 'SERVER-HELD-QUESTION-TEXT';

let teacher;
let otherTeacher;
let student;
let examId;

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
  await getAuth().setCustomUserClaims(uid, { role });
  const signIn = await authRest('accounts:signInWithPassword', {
    email,
    password,
    returnSecureToken: true,
  });
  // Phase 6: /teacher re-reads users/{uid}; seed the caller profile with the
  // permissions this suite exercises.
  await getFirestore().collection('users').doc(uid).set({
    uid,
    email,
    role,
    permissions: role === 'teacher' ? { createExams: true } : {},
    fcm_tokens: [],
    assigned_products: [],
    created_at: Timestamp.now(),
  });
  return { uid, idToken: signIn.idToken };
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
      question_text: SENTINEL_QUESTION,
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
  ];
}

function examBody() {
  return {
    class_id: CLASS_ID,
    title: 'Teacher Draft Exam',
    start_time: Date.now() - 60 * 1000,
    duration_minutes: 30,
    total_marks: 8,
    questions: questions(),
  };
}

async function seedDraftExam(id) {
  await getFirestore().collection('exams').doc(id).set({
    exam_id: id,
    class_id: CLASS_ID,
    teacher_id: teacher.uid,
    title: 'Direct Draft',
    start_time: Timestamp.fromMillis(Date.now() - 60 * 1000),
    duration_minutes: 30,
    total_marks: 8,
    status: 'draft',
    questions: questions(),
  });
}

before(async () => {
  teacher = await createUserWithRole('teacher', 'teacher');
  otherTeacher = await createUserWithRole('other-teacher', 'teacher');
  student = await createUserWithRole('student', 'student');
  await getFirestore().collection('classes').doc(CLASS_ID).set({
    class_id: CLASS_ID,
    batch_name: 'itest-exam-teacher',
    teacher_id: teacher.uid,
    // No user docs / fcm_tokens for these UIDs -> the real notifier sends nothing.
    student_ids: [student.uid],
    created_at: Timestamp.now(),
  });
});

after(() => {
  examService.__resetProviders();
});

test('POST /api/teacher/exams writes a draft with the full server-held question set', async () => {
  const response = await apiRequest('POST', '/teacher/exams', teacher.idToken, examBody());
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, 'draft');
  assert.equal(body.teacher_id, teacher.uid);
  examId = body.exam_id;

  const snap = await getFirestore().collection('exams').doc(examId).get();
  assert.equal(snap.exists, true);
  const doc = snap.data();
  assert.deepEqual(Object.keys(doc).sort(), [
    'class_id',
    'duration_minutes',
    'exam_id',
    'questions',
    'start_time',
    'status',
    'teacher_id',
    'title',
    'total_marks',
  ]);
  assert.equal(doc.status, 'draft');
  assert.equal(doc.teacher_id, teacher.uid);
  assert.ok(doc.start_time && typeof doc.start_time.toMillis === 'function');
  assert.equal(doc.questions.length, 2);
  assert.equal(doc.questions[0].correct_option_index, 2, 'answers stay server-held');
  assert.equal(doc.questions[0].question_text, SENTINEL_QUESTION);
});

test('publish commits status before calling the notifier with an answer-free payload', async () => {
  await seedDraftExam(DIRECT_EXAM_ID);
  const calls = [];

  async function fakeNotifier(classId, payload) {
    const snap = await getFirestore().collection('exams').doc(DIRECT_EXAM_ID).get();
    calls.push({ classId, payload, statusAtCall: snap.data().status });
  }
  examService.__setNotifierProvider(fakeNotifier);

  const result = await examService.publishExam(
    DIRECT_EXAM_ID,
    undefined,
    {
      actorUid: teacher.uid,
      actorRole: 'teacher',
      actorEmail: null,
      teacherUid: teacher.uid,
      override: false,
    }
  );
  assert.deepEqual(result, { exam_id: DIRECT_EXAM_ID, status: 'published' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].classId, CLASS_ID);
  assert.equal(calls[0].payload.examId, DIRECT_EXAM_ID);
  assert.equal(calls[0].payload.kind, 'exam-published');
  assert.equal(calls[0].statusAtCall, 'published', 'notifier runs only after the write commits');
  const serialized = JSON.stringify(calls[0].payload);
  assert.ok(!serialized.includes('correct_option_index'), 'no answer key in push payload');
  assert.ok(!serialized.includes(SENTINEL_QUESTION), 'no question content in push payload');

  // A repeat publish is a no-op: no second push.
  await examService.publishExam(DIRECT_EXAM_ID, undefined, {
    actorUid: teacher.uid,
    actorRole: 'teacher',
    actorEmail: null,
    teacherUid: teacher.uid,
    override: false,
  });
  assert.equal(calls.length, 1);
});

test('POST publish over HTTP marks the exam published', async () => {
  const response = await apiRequest(
    'POST',
    `/teacher/exams/${examId}/publish`,
    teacher.idToken,
    undefined
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, 'published');
  const snap = await getFirestore().collection('exams').doc(examId).get();
  assert.equal(snap.data().status, 'published');
});

test('results route is owner-visible, teacher/admin-only and 403 for a student', async () => {
  await getFirestore().collection('submissions').doc(`${examId}_${student.uid}`).set({
    submission_id: `${examId}_${student.uid}`,
    exam_id: examId,
    student_id: student.uid,
    answers: { q1: 2, q2: 1 },
    marks_obtained: 5,
    submitted_at: Timestamp.now(),
    auto_submitted: false,
  });

  const asOwner = await apiRequest(
    'GET',
    `/teacher/exams/${examId}/submissions`,
    teacher.idToken
  );
  assert.equal(asOwner.status, 200);
  const rows = await asOwner.json();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].student_id, student.uid);
  assert.equal(rows[0].marks_obtained, 5);

  const asOtherTeacher = await apiRequest(
    'GET',
    `/teacher/exams/${examId}/submissions`,
    otherTeacher.idToken
  );
  assert.equal(asOtherTeacher.status, 403);
  assertErrorEnvelope(await asOtherTeacher.json());

  const asStudent = await apiRequest(
    'GET',
    `/teacher/exams/${examId}/submissions`,
    student.idToken
  );
  assert.equal(asStudent.status, 403);
  assertErrorEnvelope(await asStudent.json());

  const anonymous = await apiRequest('GET', `/teacher/exams/${examId}/submissions`);
  assert.equal(anonymous.status, 401);
  assertErrorEnvelope(await anonymous.json());
});

test('a non-owning teacher and a student cannot publish an exam', async () => {
  await seedDraftExam(OTHER_EXAM_ID);

  const asOtherTeacher = await apiRequest(
    'POST',
    `/teacher/exams/${OTHER_EXAM_ID}/publish`,
    otherTeacher.idToken,
    undefined
  );
  assert.equal(asOtherTeacher.status, 403);
  assertErrorEnvelope(await asOtherTeacher.json());

  const asStudent = await apiRequest(
    'POST',
    `/teacher/exams/${OTHER_EXAM_ID}/publish`,
    student.idToken,
    undefined
  );
  assert.equal(asStudent.status, 403);
  assertErrorEnvelope(await asStudent.json());

  const snap = await getFirestore().collection('exams').doc(OTHER_EXAM_ID).get();
  assert.equal(snap.data().status, 'draft', 'a rejected publish must not change status');
});
