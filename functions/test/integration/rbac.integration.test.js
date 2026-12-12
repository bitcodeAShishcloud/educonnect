'use strict';

// Emulator-only proof of the authenticated request chain. Run ONLY via
// emulators:exec --project demo-educonnect. No live project, no credentials,
// no service-account file is ever read here.

const test = require('node:test');
const assert = require('node:assert/strict');
const { getAuth } = require('../../src/config/firebase');

const PROJECT_ID = 'demo-educonnect';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const AUTH_BASE = `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1`;
// The onRequest function is named `api`, so its URL prefix is the public
// `/api` segment. Internal routes are role-relative; e.g. /auth/me below is
// reached at .../us-central1/api/auth/me (D-01).
const FUNCTION_BASE =
  process.env.FUNCTIONS_BASE_URL ||
  `http://127.0.0.1:5001/${PROJECT_ID}/us-central1/api`;
// The Auth emulator accepts any API key; this is a placeholder, not a secret.
const API_KEY = 'fake-api-key';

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

  // Seed claims the same merge-safe way scripts/setClaims.js does; here the
  // freshly created user has no claims, so a single write is sufficient.
  if (role !== undefined) {
    await getAuth().setCustomUserClaims(uid, { role });
  }

  // Sign in AFTER the claim write so the ID token actually carries the role.
  const signIn = await authRest('accounts:signInWithPassword', {
    email,
    password,
    returnSecureToken: true,
  });
  return { uid, idToken: signIn.idToken };
}

function assertErrorEnvelope(body) {
  assert.deepEqual(Object.keys(body).sort(), ['error']);
  assert.equal(typeof body.error.code, 'string');
  assert.ok(body.error.code.length > 0);
  assert.equal(typeof body.error.message, 'string');
  assert.ok(body.error.message.length > 0);
}

test('missing Bearer token is rejected with 401 and the uniform envelope', async () => {
  const response = await fetch(`${FUNCTION_BASE}/auth/me`);
  assert.equal(response.status, 401);
  assertErrorEnvelope(await response.json());
});

test('claims-bearing token gets 200 with uid, role and a default-deny permissions map', async () => {
  const { uid, idToken } = await createUserWithRole('student', 'student');
  const response = await fetch(`${FUNCTION_BASE}/auth/me`, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body, { uid, role: 'student', permissions: {} });
  assert.ok(!Object.prototype.hasOwnProperty.call(body, 'error'));
});

test('token with a role outside the locked set is rejected with 403', async () => {
  const { idToken } = await createUserWithRole('outsider', 'guest');
  const response = await fetch(`${FUNCTION_BASE}/auth/me`, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  assert.equal(response.status, 403);
  assertErrorEnvelope(await response.json());
});
