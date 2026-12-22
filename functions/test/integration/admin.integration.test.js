'use strict';

// Emulator-only proof of the admin route group. Run ONLY via
// emulators:exec --only auth,functions,firestore --project demo-educonnect.
// No live project, no credentials, no service-account file is ever read here.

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
  if (role !== undefined) {
    await getAuth().setCustomUserClaims(uid, { role });
  }
  // Sign in AFTER the claim write so the ID token actually carries the role.
  const signIn = await authRest('accounts:signInWithPassword', {
    email,
    password,
    returnSecureToken: true,
  });
  // Phase 6: privileged mounts re-read users/{uid}; seed the caller profile.
  await getFirestore().collection('users').doc(uid).set({
    uid,
    email,
    role: role ?? 'student',
    permissions: {},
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

function postUsers(idToken, body) {
  return apiRequest('POST', '/admin/users', idToken, body);
}

async function createApiUser(adminToken, role = 'student') {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `api-${suffix}@example.test`;
  const response = await postUsers(adminToken, { email, role });
  assert.equal(response.status, 200);
  const body = await response.json();
  return { uid: body.uid, email };
}

function assertErrorEnvelope(body) {
  assert.deepEqual(Object.keys(body).sort(), ['error']);
  assert.equal(typeof body.error.code, 'string');
  assert.ok(body.error.code.length > 0);
  assert.equal(typeof body.error.message, 'string');
  assert.ok(body.error.message.length > 0);
}

// --- Task 1 tracer: end-to-end admin user creation behind requireRole --------

test('admin token creates a user end-to-end with the locked schema and delegated claim', async () => {
  const admin = await createUserWithRole('admin', 'admin');
  const newEmail = `created-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;

  // Body tries to inject a uid and promote the caller; both must be ignored.
  const response = await postUsers(admin.idToken, {
    email: newEmail,
    role: 'teacher',
    uid: 'ATTACKER_SUPPLIED_UID',
    callerRole: 'admin',
    isAdmin: true,
  });
  assert.equal(response.status, 200);

  const body = await response.json();
  assert.ok(!Object.prototype.hasOwnProperty.call(body, 'error'));
  assert.equal(typeof body.uid, 'string');
  assert.ok(body.uid.length > 0);
  assert.notEqual(body.uid, 'ATTACKER_SUPPLIED_UID');
  assert.equal(body.email, newEmail);
  assert.equal(body.role, 'teacher');
  assert.equal(body.tokenRefreshRequired, true);

  // The target-role claim was written by the delegated claims service.
  const authUser = await getAuth().getUser(body.uid);
  assert.equal(authUser.customClaims?.role, 'teacher');

  // The persisted users document matches the exact locked schema.
  const snap = await getFirestore().collection('users').doc(body.uid).get();
  assert.equal(snap.exists, true);
  const doc = snap.data();
  assert.deepEqual(Object.keys(doc).sort(), [
    'assigned_products',
    'created_at',
    'email',
    'fcm_tokens',
    'role',
    'uid',
  ]);
  assert.equal(doc.uid, body.uid);
  assert.equal(doc.email, newEmail);
  assert.equal(doc.role, 'teacher');
  assert.deepEqual(doc.fcm_tokens, []);
  assert.deepEqual(doc.assigned_products, []);
  assert.ok(doc.created_at, 'created_at must be set from server time');
  assert.ok(!Object.prototype.hasOwnProperty.call(doc, 'callerRole'));
  assert.ok(!Object.prototype.hasOwnProperty.call(doc, 'isAdmin'));

  // The caller was not mutated by the request body.
  const after = await getAuth().getUser(admin.uid);
  assert.equal(after.customClaims?.role, 'admin');
});

test('student token calling POST /api/admin/users is rejected with 403', async () => {
  const student = await createUserWithRole('student', 'student');
  const newEmail = `blocked-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;

  // Body tries to self-promote; the verified token role still wins.
  const response = await postUsers(student.idToken, {
    email: newEmail,
    role: 'admin',
    callerRole: 'admin',
  });
  assert.equal(response.status, 403);
  assertErrorEnvelope(await response.json());
});

test('unauthenticated call to POST /api/admin/users is rejected with 401', async () => {
  const response = await postUsers(undefined, {
    email: 'anon@example.test',
    role: 'teacher',
  });
  assert.equal(response.status, 401);
  assertErrorEnvelope(await response.json());
});

// --- Task 2 expansion: remaining verbs, class creation, dashboard -----------

test('GET /api/admin/users returns 200 with a pagination envelope', async () => {
  const admin = await createUserWithRole('admin', 'admin');
  const response = await apiRequest('GET', '/admin/users', admin.idToken);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(Array.isArray(body), false);
  assert.deepEqual(Object.keys(body).sort(), ['has_more', 'items', 'next_cursor']);
  assert.ok(Array.isArray(body.items));
  assert.equal(typeof body.has_more, 'boolean');
  assert.ok(body.next_cursor === null || typeof body.next_cursor === 'string');

  const limited = await apiRequest('GET', '/admin/users?limit=1', admin.idToken);
  assert.equal(limited.status, 200);
  const limitedBody = await limited.json();
  assert.ok(limitedBody.items.length <= 1);
  assert.ok(limitedBody.next_cursor === null || typeof limitedBody.next_cursor === 'string');
});

test('GET /api/admin/users/:uid returns the persisted user', async () => {
  const admin = await createUserWithRole('admin', 'admin');
  const created = await createApiUser(admin.idToken, 'teacher');

  const response = await apiRequest('GET', `/admin/users/${created.uid}`, admin.idToken);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.uid, created.uid);
  assert.equal(body.role, 'teacher');
  assert.deepEqual(body.fcm_tokens, []);
  assert.deepEqual(body.assigned_products, []);
});

test('PATCH /api/admin/users/:uid updates only whitelisted fields', async () => {
  const admin = await createUserWithRole('admin', 'admin');
  const created = await createApiUser(admin.idToken, 'student');

  const response = await apiRequest('PATCH', `/admin/users/${created.uid}`, admin.idToken, {
    name: 'Updated Name',
    email: 'updated@example.test',
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.name, 'Updated Name');
  assert.equal(body.email, 'updated@example.test');
  assert.equal(body.role, 'student');

  // The Auth sign-in email follows the persisted email; no divergence.
  const authUser = await getAuth().getUser(created.uid);
  assert.equal(authUser.email, 'updated@example.test');
});

test('PATCH rejects immutable role, identity and unknown fields with 422', async () => {
  const admin = await createUserWithRole('admin', 'admin');
  const created = await createApiUser(admin.idToken, 'student');

  for (const patch of [
    { role: 'admin' },
    { uid: 'ATTACKER' },
    { callerRole: 'admin', isAdmin: true },
    { created_at: 'now' },
    { email: 42 },
    { email: '' },
  ]) {
    const response = await apiRequest(
      'PATCH',
      `/admin/users/${created.uid}`,
      admin.idToken,
      patch
    );
    assert.equal(response.status, 422);
    assertErrorEnvelope(await response.json());
  }
  // The immutable role survived every rejected write.
  const after = await apiRequest('GET', `/admin/users/${created.uid}`, admin.idToken);
  assert.equal((await after.json()).role, 'student');
});

test('DELETE /api/admin/users/:uid removes the document and revokes the Auth account', async () => {
  const admin = await createUserWithRole('admin', 'admin');
  const created = await createApiUser(admin.idToken, 'student');

  const deleted = await apiRequest('DELETE', `/admin/users/${created.uid}`, admin.idToken);
  assert.equal(deleted.status, 200);
  assert.deepEqual(await deleted.json(), { uid: created.uid, deleted: true });

  const missing = await apiRequest('GET', `/admin/users/${created.uid}`, admin.idToken);
  assert.equal(missing.status, 404);
  assertErrorEnvelope(await missing.json());

  // The credential is gone too: no role-bearing token can be minted again.
  await assert.rejects(
    () => getAuth().getUser(created.uid),
    (err) => err.code === 'auth/user-not-found'
  );
});

test('POST /api/admin/classes persists the exact locked class schema', async () => {
  const admin = await createUserWithRole('admin', 'admin');
  const classId = `class-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const payload = {
    class_id: classId,
    batch_name: 'Batch A',
    teacher_id: 'teacher-1',
    student_ids: ['student-1', 'student-2'],
  };

  const response = await apiRequest('POST', '/admin/classes', admin.idToken, payload);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), payload);

  const snap = await getFirestore().collection('classes').doc(classId).get();
  assert.equal(snap.exists, true);
  const doc = snap.data();
  assert.deepEqual(Object.keys(doc).sort(), [
    'batch_name',
    'class_id',
    'created_at',
    'student_ids',
    'teacher_id',
  ]);
  assert.equal(doc.class_id, classId);
  assert.equal(doc.batch_name, 'Batch A');
  assert.equal(doc.teacher_id, 'teacher-1');
  assert.deepEqual(doc.student_ids, ['student-1', 'student-2']);
  assert.ok(doc.created_at, 'created_at must be set from server time');
});

test('GET /api/admin/dashboard returns numeric users/meetings/exams counts', async () => {
  const admin = await createUserWithRole('admin', 'admin');
  const response = await apiRequest('GET', '/admin/dashboard', admin.idToken);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(Object.keys(body).sort(), ['exams', 'meetings', 'users']);
  for (const key of ['users', 'meetings', 'exams']) {
    assert.equal(typeof body[key], 'number', `${key} count must be numeric`);
    assert.ok(Number.isInteger(body[key]) && body[key] >= 0, `${key} must be a non-negative integer`);
  }
});

test('every admin route rejects a student with 403 and an anonymous caller with 401', async () => {
  const student = await createUserWithRole('student', 'student');
  const routes = [
    ['GET', '/admin/users', undefined],
    ['POST', '/admin/users', { email: 'x@example.test', role: 'teacher' }],
    ['GET', '/admin/users/some-uid', undefined],
    ['PATCH', '/admin/users/some-uid', { name: 'x' }],
    ['DELETE', '/admin/users/some-uid', undefined],
    ['POST', '/admin/classes', { class_id: 'c', batch_name: 'b', teacher_id: 't', student_ids: [] }],
    ['GET', '/admin/dashboard', undefined],
  ];

  for (const [method, path, body] of routes) {
    const asStudent = await apiRequest(method, path, student.idToken, body);
    assert.equal(asStudent.status, 403, `${method} ${path} must reject a student`);
    assertErrorEnvelope(await asStudent.json());

    const asAnon = await apiRequest(method, path, undefined, body);
    assert.equal(asAnon.status, 401, `${method} ${path} must reject an anonymous caller`);
    assertErrorEnvelope(await asAnon.json());
  }
});
