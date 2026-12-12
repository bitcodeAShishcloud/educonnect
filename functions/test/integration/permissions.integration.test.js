'use strict';

// 06-01 Task 2: emulator-only proof of the fresh-read caller context and the
// per-teacher permission gates. Run ONLY via emulators:exec with
// --only auth,functions,firestore --project demo-educonnect. No live project,
// no credentials, no service-account file is ever read here.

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

async function seedClass(classId, teacherUid) {
  await getFirestore().collection('classes').doc(classId).set({
    class_id: classId,
    batch_name: 'itest-batch',
    teacher_id: teacherUid,
    student_ids: [], // no student tokens: notification fan-out is empty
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

function meetingBody(classId, title = 'Integration Meeting') {
  return { class_id: classId, title, scheduled_time: Date.now() + 60 * 60 * 1000 };
}

function examBody(classId, title = 'Integration Exam') {
  return {
    class_id: classId,
    title,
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

// --- /auth/me -------------------------------------------------------------

test('GET /api/auth/me returns the fresh permissions map and never raises TOKEN_STALE', async () => {
  const teacher = await createUserWithRole('me', 'teacher');
  await seedProfile({ ...teacher, role: 'teacher', permissions: { scheduleClasses: true } });

  const response = await apiRequest('GET', '/auth/me', teacher.idToken);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.uid, teacher.uid);
  assert.equal(body.role, 'teacher');
  assert.deepEqual(body.permissions, { scheduleClasses: true });

  // A document/claim divergence is a read, not a privileged action: /auth/me
  // must still answer so the client can discover the fresh state.
  await getFirestore().collection('users').doc(teacher.uid).update({ role: 'admin' });
  const again = await apiRequest('GET', '/auth/me', teacher.idToken);
  assert.equal(again.status, 200);
  assert.deepEqual((await again.json()).permissions, { scheduleClasses: true });
});

// --- meeting create gating + admin grant ----------------------------------

test('an ungranted teacher is blocked on meeting create and admitted after an admin grant', async () => {
  const admin = await createUserWithRole('admin', 'admin');
  await seedProfile({ ...admin, role: 'admin' });
  const teacher = await createUserWithRole('teacher', 'teacher');
  await seedProfile({ ...teacher, role: 'teacher', permissions: {} });
  const classId = uniqueClassId('grant');
  await seedClass(classId, teacher.uid);

  const blocked = await apiRequest('POST', '/teacher/meetings', teacher.idToken, meetingBody(classId));
  assert.equal(blocked.status, 403);
  assert.equal(await errorCode(blocked), 'PERMISSION_REQUIRED');

  const grant = await apiRequest(
    'PATCH',
    `/admin/teachers/${teacher.uid}/permissions`,
    admin.idToken,
    { scheduleClasses: true }
  );
  assert.equal(grant.status, 200);
  assert.deepEqual(await grant.json(), { scheduleClasses: true });

  const allowed = await apiRequest('POST', '/teacher/meetings', teacher.idToken, meetingBody(classId));
  assert.equal(allowed.status, 200);

  // Exactly one audit row for the grant, with the actor copied from the fresh
  // admin profile and a whitelisted diff summary.
  const audit = await getFirestore()
    .collection('audit_logs')
    .where('target_id', '==', teacher.uid)
    .get();
  assert.equal(audit.size, 1);
  const entry = audit.docs[0].data();
  assert.equal(entry.actor_uid, admin.uid);
  assert.equal(entry.actor_label, admin.email);
  assert.equal(entry.actor_role, 'admin');
  assert.equal(entry.action, 'permission.update');
  assert.deepEqual(entry.summary, { changed: { scheduleClasses: { from: false, to: true } } });
  assert.ok(entry.expire_at.toMillis() - entry.created_at.toMillis() > 179 * 24 * 60 * 60 * 1000);
});

// --- start gated, end never gated -----------------------------------------

test('starting a meeting is gated by scheduleClasses but ending is never gated', async () => {
  const admin = await createUserWithRole('admin', 'admin');
  await seedProfile({ ...admin, role: 'admin' });
  const teacher = await createUserWithRole('teacher', 'teacher');
  await seedProfile({ ...teacher, role: 'teacher', permissions: { scheduleClasses: true } });
  const classId = uniqueClassId('start');
  await seedClass(classId, teacher.uid);

  const created = await apiRequest('POST', '/teacher/meetings', teacher.idToken, meetingBody(classId));
  assert.equal(created.status, 200);
  const { meeting_id: meetingId } = await created.json();

  // The class goes live BEFORE the revoke: the 08-03 cascade cancels only
  // scheduled meetings, so an ongoing class is untouched and the revoked
  // teacher must still be able to end it below.
  const started = await apiRequest(
    'PATCH',
    `/teacher/meetings/${meetingId}/status`,
    teacher.idToken,
    { status: 'ongoing' }
  );
  assert.equal(started.status, 200);

  const revoke = await apiRequest(
    'PATCH',
    `/admin/teachers/${teacher.uid}/permissions`,
    admin.idToken,
    { scheduleClasses: false }
  );
  assert.equal(revoke.status, 200);
  const afterRevoke = await getFirestore().collection('meetings').doc(meetingId).get();
  assert.equal(afterRevoke.data().status, 'ongoing', 'the cascade never force-ends an ongoing class');

  const start = await apiRequest(
    'PATCH',
    `/teacher/meetings/${meetingId}/status`,
    teacher.idToken,
    { status: 'ongoing' }
  );
  assert.equal(start.status, 403);
  assert.equal(await errorCode(start), 'PERMISSION_REQUIRED');

  // A revoked teacher must always be able to end a live class.
  const end = await apiRequest(
    'PATCH',
    `/teacher/meetings/${meetingId}/status`,
    teacher.idToken,
    { status: 'ended' }
  );
  assert.equal(end.status, 200);
  assert.equal((await end.json()).status, 'ended');
});

// --- exam create/publish gating ------------------------------------------

test('exam creation and publishing are gated by createExams', async () => {
  const admin = await createUserWithRole('admin', 'admin');
  await seedProfile({ ...admin, role: 'admin' });
  const teacher = await createUserWithRole('teacher', 'teacher');
  await seedProfile({ ...teacher, role: 'teacher', permissions: {} });
  const classId = uniqueClassId('exam');
  await seedClass(classId, teacher.uid);

  const blocked = await apiRequest('POST', '/teacher/exams', teacher.idToken, examBody(classId));
  assert.equal(blocked.status, 403);
  assert.equal(await errorCode(blocked), 'PERMISSION_REQUIRED');

  await apiRequest('PATCH', `/admin/teachers/${teacher.uid}/permissions`, admin.idToken, {
    createExams: true,
  });
  const created = await apiRequest('POST', '/teacher/exams', teacher.idToken, examBody(classId));
  assert.equal(created.status, 200);
  const { exam_id: examId } = await created.json();

  await apiRequest('PATCH', `/admin/teachers/${teacher.uid}/permissions`, admin.idToken, {
    createExams: false,
  });
  const publishBlocked = await apiRequest(
    'POST',
    `/teacher/exams/${examId}/publish`,
    teacher.idToken
  );
  assert.equal(publishBlocked.status, 403);
  assert.equal(await errorCode(publishBlocked), 'PERMISSION_REQUIRED');

  await apiRequest('PATCH', `/admin/teachers/${teacher.uid}/permissions`, admin.idToken, {
    createExams: true,
  });
  const published = await apiRequest('POST', `/teacher/exams/${examId}/publish`, teacher.idToken);
  assert.equal(published.status, 200);
  assert.equal((await published.json()).status, 'published');
});

// --- fail-closed caller checks --------------------------------------------

test('a teacher with no caller profile is rejected with 403 FORBIDDEN', async () => {
  const teacher = await createUserWithRole('orphan', 'teacher');
  const response = await apiRequest(
    'POST',
    '/teacher/meetings',
    teacher.idToken,
    meetingBody('any-class')
  );
  assert.equal(response.status, 403);
  assert.equal(await errorCode(response), 'FORBIDDEN');
});

test('a demoted admin is rejected with 401 TOKEN_STALE on the next privileged request', async () => {
  const admin = await createUserWithRole('demoted', 'admin');
  await seedProfile({ ...admin, role: 'admin' });

  const ok = await apiRequest('GET', '/admin/dashboard', admin.idToken);
  assert.equal(ok.status, 200);

  await getFirestore().collection('users').doc(admin.uid).update({ role: 'teacher' });
  const stale = await apiRequest('GET', '/admin/dashboard', admin.idToken);
  assert.equal(stale.status, 401);
  assert.equal(await errorCode(stale), 'TOKEN_STALE');
});
