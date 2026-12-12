'use strict';

// Emulator-only proof of admin-only claims provisioning. Run ONLY via
// emulators:exec --project demo-educonnect. No live project, no credentials.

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
  const signIn = await authRest('accounts:signInWithPassword', {
    email,
    password,
    returnSecureToken: true,
  });
  // Phase 6: the claims route re-reads users/{uid}; seed the caller profile.
  await getFirestore().collection('users').doc(uid).set({
    uid,
    email,
    role: role ?? 'student',
    permissions: {},
    fcm_tokens: [],
    assigned_products: [],
    created_at: Timestamp.now(),
  });
  return { uid, idToken: signIn.idToken };
}

function postClaims(idToken, body) {
  return fetch(`${FUNCTION_BASE}/auth/claims`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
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

test('student token calling POST /api/auth/claims is rejected with 403', async () => {
  const student = await createUserWithRole('student', 'student');
  const target = await createUserWithRole('target', undefined);

  const response = await postClaims(student.idToken, {
    uid: target.uid,
    role: 'teacher',
  });
  assert.equal(response.status, 403);
  assertErrorEnvelope(await response.json());

  const after = await getAuth().getUser(target.uid);
  assert.equal(after.customClaims?.role, undefined);
});

test('admin token provisions teacher role with refresh flag and no caller-controlled field', async () => {
  const admin = await createUserWithRole('admin', 'admin');
  const target = await createUserWithRole('target', undefined);

  const response = await postClaims(admin.idToken, {
    uid: target.uid,
    role: 'teacher',
    callerRole: 'student',
    isAdmin: true,
  });
  assert.equal(response.status, 200);

  const body = await response.json();
  assert.deepEqual(body, {
    uid: target.uid,
    role: 'teacher',
    tokenRefreshRequired: true,
  });
  assert.ok(!Object.prototype.hasOwnProperty.call(body, 'error'));

  const after = await getAuth().getUser(target.uid);
  assert.equal(after.customClaims?.role, 'teacher');
});

test('invalid target role returns 422 with the uniform envelope and writes nothing', async () => {
  const admin = await createUserWithRole('admin', 'admin');
  const target = await createUserWithRole('target', undefined);

  const response = await postClaims(admin.idToken, {
    uid: target.uid,
    role: 'superadmin',
  });
  assert.equal(response.status, 422);
  assertErrorEnvelope(await response.json());

  const after = await getAuth().getUser(target.uid);
  assert.equal(after.customClaims?.role, undefined);
});
