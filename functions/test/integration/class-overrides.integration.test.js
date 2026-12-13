'use strict';

// Emulator-only proof for Phase 9 class overrides (09-01): reassignment access
// loss on the very next request, teacher-token refusal on the admin route, and
// (Task 3) removed-student attempt continuity. Run ONLY via:
//   npx --yes firebase-tools@15.37.0 emulators:exec \
//     --only auth,functions,firestore --project demo-educonnect -- \
//     "node --test functions/test/integration/class-overrides.integration.test.js"
// No live project, no credentials, no FCM call (users carry no tokens).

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
  if (role !== undefined) {
    await getAuth().setCustomUserClaims(uid, { role });
  }
  const signIn = await authRest('accounts:signInWithPassword', {
    email,
    password,
    returnSecureToken: true,
  });
  await getFirestore().collection('users').doc(uid).set({
    uid,
    email,
    role: role ?? 'student',
    permissions,
    fcm_tokens: [],
    assigned_products: [],
    created_at: Timestamp.now(),
  });
  return { uid, email, idToken: signIn.idToken };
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

// --- Task 2: reassignment denies the old teacher on the next request --------

test('reassign: old teacher refused on join/create/results, new teacher publishes the transferred draft, teacher token gets 403 on the route', async () => {
  const admin = await createUserWithRole('admin', 'admin');
  const oldTeacher = await createUserWithRole('teacher', 'teacher', {
    scheduleClasses: true,
    createExams: true,
  });
  const newTeacher = await createUserWithRole('teacher', 'teacher', {
    scheduleClasses: true,
    createExams: true,
  });
  const student = await createUserWithRole('student', 'student');

  const classId = `class-reassign-${SUFFIX}`;
  const createdClass = await apiRequest('POST', '/admin/classes', admin.idToken, {
    class_id: classId,
    batch_name: 'Overrides Batch',
    teacher_id: oldTeacher.uid,
    student_ids: [student.uid],
  });
  assert.equal(createdClass.status, 200);

  const meetingRes = await apiRequest('POST', '/teacher/meetings', oldTeacher.idToken, {
    class_id: classId,
    title: 'Scheduled class',
    scheduled_time: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  });
  assert.equal(meetingRes.status, 200, 'old teacher seeds a scheduled meeting');
  const meeting = await meetingRes.json();

  const examRes = await apiRequest('POST', '/teacher/exams', oldTeacher.idToken, {
    class_id: classId,
    title: 'Transfer Draft',
    duration_minutes: 30,
    questions: [
      {
        id: 'q1',
        question_text: 'Q1',
        options: ['a', 'b', 'c'],
        correct_option_index: 2,
        marks: 5,
      },
    ],
  });
  assert.equal(examRes.status, 200, 'old teacher seeds a draft exam');
  const draft = await examRes.json();
  assert.equal(draft.teacher_id, oldTeacher.uid);
  assert.equal(draft.status, 'draft');

  // A teacher token cannot reach the reassign route at all (admin mount).
  const asTeacher = await apiRequest(
    'POST',
    `/admin/classes/${classId}/reassign`,
    oldTeacher.idToken,
    { teacher_id: newTeacher.uid }
  );
  assert.equal(asTeacher.status, 403, 'teacher token receives 403 on the reassign route');

  // The one admin call: cancel + transfer cascade.
  const reassignRes = await apiRequest(
    'POST',
    `/admin/classes/${classId}/reassign`,
    admin.idToken,
    { teacher_id: newTeacher.uid }
  );
  assert.equal(reassignRes.status, 200);
  const reassignBody = await reassignRes.json();
  assert.equal(reassignBody.class_id, classId);
  assert.equal(reassignBody.teacher_id, newTeacher.uid);
  assert.equal(reassignBody.meetings_cancelled, 1);
  assert.equal(reassignBody.exams_transferred, 1);

  // Stored state: class flipped, meeting cancelled, exam transferred.
  const classSnap = await getFirestore().collection('classes').doc(classId).get();
  assert.equal(classSnap.data().teacher_id, newTeacher.uid);
  const meetingSnap = await getFirestore().collection('meetings').doc(meeting.meeting_id).get();
  assert.equal(meetingSnap.data().status, 'cancelled');
  const examSnap = await getFirestore().collection('exams').doc(draft.exam_id).get();
  assert.equal(examSnap.data().teacher_id, newTeacher.uid);
  assert.equal(examSnap.data().status, 'draft');

  // Old teacher, very next request: join refused.
  const joinRes = await apiRequest('GET', `/meetings/${meeting.meeting_id}/join`, oldTeacher.idToken);
  assert.equal(joinRes.status, 403, 'old teacher join refused after reassign');

  // Old teacher: create meeting refused.
  const createMeetingRes = await apiRequest('POST', '/teacher/meetings', oldTeacher.idToken, {
    class_id: classId,
    title: 'Should fail',
    scheduled_time: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  });
  assert.equal(createMeetingRes.status, 403, 'old teacher create-meeting refused');

  // Old teacher: create exam refused.
  const createExamRes = await apiRequest('POST', '/teacher/exams', oldTeacher.idToken, {
    class_id: classId,
    title: 'Should fail',
    duration_minutes: 10,
    questions: [
      { id: 'q1', question_text: 'Q', options: ['a', 'b'], correct_option_index: 0, marks: 1 },
    ],
  });
  assert.equal(createExamRes.status, 403, 'old teacher create-exam refused');

  // Old teacher: transferred-exam results refused.
  const resultsRes = await apiRequest(
    'GET',
    `/teacher/exams/${draft.exam_id}/submissions`,
    oldTeacher.idToken
  );
  assert.equal(resultsRes.status, 403, 'old teacher results read refused');

  // New teacher publishes the transferred draft.
  const publishRes = await apiRequest(
    'POST',
    `/teacher/exams/${draft.exam_id}/publish`,
    newTeacher.idToken,
    {}
  );
  assert.equal(publishRes.status, 200, 'new teacher publishes the transferred draft');
  assert.equal((await publishRes.json()).status, 'published');
});
