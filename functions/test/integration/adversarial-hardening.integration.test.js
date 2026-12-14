'use strict';

// 11-01: cross-phase adversarial hardening scenarios (SC-1/SC-2/SC-3).
// Run ONLY via its own fresh emulators:exec session:
//   npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/adversarial-hardening.integration.test.js"
// One file per fresh session: shared state poisons count assertions.
// No live project, no credentials; demo-educonnect + Auth emulator fake key only.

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

// Fresh sign-in AFTER a claim change: token carries the claim at that moment.
async function signIn(email) {
  const result = await authRest('accounts:signInWithPassword', {
    email,
    password: PASSWORD,
    returnSecureToken: true,
  });
  return result.idToken;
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

async function seedClass(classId, teacherUid, studentIds = []) {
  await getFirestore().collection('classes').doc(classId).set({
    class_id: classId,
    batch_name: 'adversarial-batch',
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

async function errorCode(response) {
  const body = await response.json();
  return body.error?.code;
}

function meetingBody(classId, title = 'Adversarial Meeting') {
  return { class_id: classId, title, scheduled_time: Date.now() + 60 * 60 * 1000 };
}

function examBody(classId, title = 'Adversarial Exam') {
  return {
    class_id: classId,
    title,
    start_time: Date.now() - 60 * 1000,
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
  };
}

function uniqueClassId(label) {
  return `class-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function successRoleChangeRows(targetUid) {
  const snap = await getFirestore()
    .collection('audit_logs')
    .where('target_id', '==', targetUid)
    .where('action', '==', 'role.change')
    .get();
  return snap.docs.map((doc) => doc.data()).filter((row) => row.outcome === 'success');
}

// --- SC-1: same-token revoke denial (tracer) -------------------------------

test('a revoked teacher is denied 403 PERMISSION_REQUIRED on the very next same-token request, but may still end a live meeting', async () => {
  const admin = await createUserWithRole('revoke-admin', 'admin');
  await seedProfile({ ...admin, role: 'admin' });
  const teacher = await createUserWithRole('revoke-teacher', 'teacher');
  await seedProfile({
    ...teacher,
    role: 'teacher',
    permissions: { scheduleClasses: true, createExams: true },
  });
  const classId = uniqueClassId('revoke');
  await seedClass(classId, teacher.uid); // empty student_ids: no fan-out tokens

  // Minted ONCE while granted; this stored string is reused verbatim below.
  // No sign-in or refresh after revocation (Pitfall 4 discipline).
  const teacherToken = teacher.idToken;

  const created = await apiRequest('POST', '/teacher/meetings', teacherToken, meetingBody(classId));
  assert.equal(created.status, 200);
  const { meeting_id: meetingId } = await created.json();

  const started = await apiRequest(
    'PATCH',
    `/teacher/meetings/${meetingId}/status`,
    teacherToken,
    { status: 'ongoing' }
  );
  assert.equal(started.status, 200);

  const revoke = await apiRequest(
    'PATCH',
    `/admin/teachers/${teacher.uid}/permissions`,
    admin.idToken,
    { scheduleClasses: false, createExams: false }
  );
  assert.equal(revoke.status, 200);

  // Very next requests with the SAME pre-revoke token: no re-sign-in between.
  const meetingDenied = await apiRequest('POST', '/teacher/meetings', teacherToken, meetingBody(classId));
  assert.equal(meetingDenied.status, 403);
  assert.equal(await errorCode(meetingDenied), 'PERMISSION_REQUIRED');

  const examDenied = await apiRequest('POST', '/teacher/exams', teacherToken, examBody(classId));
  assert.equal(examDenied.status, 403);
  assert.equal(await errorCode(examDenied), 'PERMISSION_REQUIRED');

  // Ending the already-ongoing meeting is never permission-gated.
  const ended = await apiRequest(
    'PATCH',
    `/teacher/meetings/${meetingId}/status`,
    teacherToken,
    { status: 'ended' }
  );
  assert.equal(ended.status, 200);
  assert.equal((await ended.json()).status, 'ended');
});

test('a demoted admin stale token is 401 TOKEN_STALE on privileged mounts and 200 on /auth/me', async () => {
  const admin = await createUserWithRole('demote-actor', 'admin');
  await seedProfile({ ...admin, role: 'admin' });
  const teacher = await createUserWithRole('demote-teacher', 'teacher');
  await seedProfile({ ...teacher, role: 'teacher', permissions: { createExams: true } });

  const promote = await apiRequest('POST', '/auth/claims', admin.idToken, {
    uid: teacher.uid,
    role: 'admin',
  });
  assert.equal(promote.status, 200);

  // Sign in while the claim is admin to capture the soon-stale token.
  const staleAdminToken = await signIn(teacher.email);

  const demote = await apiRequest('POST', '/auth/claims', admin.idToken, {
    uid: teacher.uid,
    role: 'teacher',
  });
  assert.equal(demote.status, 200);
  assert.equal((await getFirestore().collection('users').doc(teacher.uid).get()).data().role, 'teacher');

  // TOKEN_STALE scope is authorizePrivileged mounts only (/admin, /teacher,
  // /announcements, claims route); no universal-rejection claim is made.
  const stale = await apiRequest('GET', '/admin/teachers', staleAdminToken);
  assert.equal(stale.status, 401);
  assert.equal(await errorCode(stale), 'TOKEN_STALE');

  // /auth/me is the documented recovery read: same stale token still 200.
  // (Its `role` field is the token claim per authRoutes.js; the fresh
  // document role is asserted above via the Admin SDK.)
  const me = await apiRequest('GET', '/auth/me', staleAdminToken);
  assert.equal(me.status, 200);
  const meBody = await me.json();
  assert.equal(meBody.uid, teacher.uid);
});
