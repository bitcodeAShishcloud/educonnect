'use strict';

// Emulator-only proof of the admin-on-behalf meeting path. Run ONLY with:
//   npx --yes firebase-tools@15.37.0 emulators:exec \
//     --only auth,functions,firestore --project demo-educonnect -- \
//     "node --test functions/test/integration/on-behalf.integration.test.js"
//
// It exercises the REAL Express app in the functions emulator (mount guards,
// authorizePrivileged, resolveActionContext, meetingService) against the Auth
// and Firestore emulators. audit_logs is read through the Admin SDK because
// firestore.rules denies every client. No live project, credentials or FCM
// send is involved: the seeded classes have no student tokens.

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

let scenarioPromise = null;

function scenario() {
  if (!scenarioPromise) scenarioPromise = seedScenario();
  return scenarioPromise;
}

async function seedScenario() {
  // Admin and teacher profiles both carry an EMPTY permission map: the
  // on-behalf route must still admit the admin, and the teacher route must
  // still reject the ungranted teacher.
  const admin = await createUserWithRole('admin', 'admin', {});
  const teacher = await createUserWithRole('teacher', 'teacher', {});
  const otherTeacher = await createUserWithRole('teacher', 'teacher', {});
  const student = await createUserWithRole('student', 'student', {});

  const db = getFirestore();
  const classId = `class-ob-${SUFFIX}`;
  const otherClassId = `class-ob-other-${SUFFIX}`;
  for (const [id, owner] of [
    [classId, teacher.uid],
    [otherClassId, otherTeacher.uid],
  ]) {
    await db.collection('classes').doc(id).set({
      class_id: id,
      batch_name: 'on-behalf-batch',
      teacher_id: owner,
      student_ids: [], // no FCM tokens -> no push send in the function process
      created_at: Timestamp.now(),
    });
  }
  return { admin, teacher, otherTeacher, student, classId, otherClassId };
}

async function createAuditCount(adminUid) {
  const snap = await getFirestore()
    .collection('audit_logs')
    .where('action', '==', 'meeting.create')
    .get();
  return snap.docs.filter((doc) => doc.data().actor_uid === adminUid).length;
}

// --- Task 3: attribution, coherence, mismatch and bypass in one session -----

test('admin on-behalf create is owned by the teacher and audited with both identities', async () => {
  const s = await scenario();
  const response = await apiRequest('POST', '/admin/on-behalf/meetings', s.admin.idToken, {
    teacher_id: s.teacher.uid,
    class_id: s.classId,
    title: `On-behalf ${SUFFIX}`,
    scheduled_time: Date.now() + 60 * 60 * 1000,
  });
  assert.equal(response.status, 200);
  const meeting = await response.json();
  assert.equal(meeting.teacher_id, s.teacher.uid, 'ownership is the teacher, never the admin');
  assert.notEqual(meeting.teacher_id, s.admin.uid);
  assert.match(meeting.jitsi_room_name, /^ec-[A-Za-z0-9_-]{24}$/);

  const stored = await getFirestore().collection('meetings').doc(meeting.meeting_id).get();
  assert.equal(stored.data().teacher_id, s.teacher.uid);

  const audits = await getFirestore()
    .collection('audit_logs')
    .where('target_id', '==', meeting.meeting_id)
    .get();
  assert.equal(audits.docs.length, 1);
  const entry = audits.docs[0].data();
  assert.equal(entry.actor_uid, s.admin.uid);
  assert.equal(entry.on_behalf_of, s.teacher.uid);
  assert.equal(entry.action, 'meeting.create');
  assert.deepEqual(Object.keys(entry.summary), ['class_id']);
  assert.ok(!JSON.stringify(entry.summary).includes(meeting.jitsi_room_name));
});

test('on-behalf status is claimed once; mismatch and student target are rejected', async () => {
  const s = await scenario();
  const db = getFirestore();
  const meetingId = `meeting-ob-${SUFFIX}`;
  await db.collection('meetings').doc(meetingId).set({
    meeting_id: meetingId,
    class_id: s.classId,
    teacher_id: s.teacher.uid,
    title: `Status ${SUFFIX}`,
    scheduled_time: Timestamp.now(),
    jitsi_room_name: `ec-${'d'.repeat(24)}`,
    status: 'scheduled',
  });

  const body = { teacher_id: s.teacher.uid, status: 'ended' };
  for (let i = 0; i < 2; i += 1) {
    const response = await apiRequest(
      'PATCH',
      `/admin/on-behalf/meetings/${meetingId}/status`,
      s.admin.idToken,
      body
    );
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { meeting_id: meetingId, status: 'ended' });
  }

  const audits = await db
    .collection('audit_logs')
    .where('target_id', '==', meetingId)
    .get();
  assert.equal(audits.docs.length, 1, 'a repeated transition writes no second audit row');
  const entry = audits.docs[0].data();
  assert.equal(entry.action, 'meeting.status');
  assert.equal(entry.actor_uid, s.admin.uid);
  assert.equal(entry.on_behalf_of, s.teacher.uid);
  assert.deepEqual(Object.keys(entry.summary), ['status']);

  const mismatch = await apiRequest(
    'PATCH',
    `/admin/on-behalf/meetings/${meetingId}/status`,
    s.admin.idToken,
    { teacher_id: s.otherTeacher.uid, status: 'ongoing' }
  );
  assert.equal(mismatch.status, 409);
  assert.equal((await mismatch.json()).error.code, 'TARGET_MISMATCH');
  const unchanged = await db.collection('meetings').doc(meetingId).get();
  assert.equal(unchanged.data().status, 'ended');

  const studentTarget = await apiRequest(
    'PATCH',
    `/admin/on-behalf/meetings/${meetingId}/status`,
    s.admin.idToken,
    { teacher_id: s.student.uid, status: 'ongoing' }
  );
  assert.equal(studentTarget.status, 422);
  assert.equal((await studentTarget.json()).error.code, 'INVALID_TEACHER_ID');
});

test('on-behalf create in another teacher\'s class is 409 and writes nothing', async () => {
  const s = await scenario();
  const before = await createAuditCount(s.admin.uid);
  const title = `Split ${SUFFIX}`;
  const response = await apiRequest('POST', '/admin/on-behalf/meetings', s.admin.idToken, {
    teacher_id: s.teacher.uid,
    class_id: s.otherClassId, // owned by otherTeacher
    title,
    scheduled_time: Date.now(),
  });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error.code, 'CLASS_TEACHER_MISMATCH');

  const meetings = await getFirestore()
    .collection('meetings')
    .where('title', '==', title)
    .get();
  assert.equal(meetings.docs.length, 0, 'no meeting may be written on a mismatch');
  assert.equal(await createAuditCount(s.admin.uid), before, 'no audit entry on a mismatch');
});

test('admin bypass and teacher denial hold in the same session', async () => {
  const s = await scenario();

  // An ungranted teacher cannot create a meeting (permission gate).
  const teacherDenied = await apiRequest('POST', '/teacher/meetings', s.teacher.idToken, {
    class_id: s.classId,
    title: `Denied ${SUFFIX}`,
    scheduled_time: Date.now(),
  });
  assert.equal(teacherDenied.status, 403);
  assertErrorEnvelope(await teacherDenied.json());

  // ...while the admin succeeds for the same teacher with an empty permission map.
  const adminCreate = await apiRequest('POST', '/admin/on-behalf/meetings', s.admin.idToken, {
    teacher_id: s.teacher.uid,
    class_id: s.classId,
    title: `Bypass ${SUFFIX}`,
    scheduled_time: Date.now(),
  });
  assert.equal(adminCreate.status, 200);

  // An admin mutation on /teacher without an on-behalf target is 422 ...
  const adminMutation = await apiRequest(
    'PATCH',
    '/teacher/meetings/any-meeting/status',
    s.admin.idToken,
    { status: 'ended' }
  );
  assert.equal(adminMutation.status, 422);
  assert.equal((await adminMutation.json()).error.code, 'INVALID_TEACHER_ID');

  // ...while an admin read on /teacher stays 200.
  const adminRead = await apiRequest('GET', '/teacher/meetings', s.admin.idToken);
  assert.equal(adminRead.status, 200);
  assert.ok(Array.isArray(await adminRead.json()));
});
