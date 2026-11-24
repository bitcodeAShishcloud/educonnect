'use strict';

// Emulator-only proof of the admin route group. Run ONLY via
// emulators:exec --only auth,functions,firestore --project demo-educonnect.
// No live project, no credentials, no service-account file is ever read here.

const test = require('node:test');
const assert = require('node:assert/strict');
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
  return { uid, email, idToken: signIn.idToken };
}

function postUsers(idToken, body) {
  const headers = { 'content-type': 'application/json' };
  if (idToken !== undefined) {
    headers.Authorization = `Bearer ${idToken}`;
  }
  return fetch(`${FUNCTION_BASE}/admin/users`, {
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
