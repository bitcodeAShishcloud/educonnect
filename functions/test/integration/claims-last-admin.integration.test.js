'use strict';

// 06-02 Task 2: emulator-only proof of role/document convergence and the
// last-admin guard on both removal paths. Run ONLY via emulators:exec with
// --only auth,functions,firestore --project demo-educonnect. No live project,
// no credentials, no service-account file is ever read here.
//
// The tests run sequentially inside one emulator session and keep the
// invariant "exactly one admin exists at the start of each test", which is what
// the LAST_ADMIN guard counts.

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

// A fresh sign-in AFTER a claim change: the returned token carries the claim
// as it is at that moment (used to keep an admin-claim token after a demotion).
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

async function roleChangeRows(targetUid) {
  const snap = await getFirestore()
    .collection('audit_logs')
    .where('target_id', '==', targetUid)
    .where('action', '==', 'role.change')
    .get();
  return snap.docs.map((doc) => doc.data());
}

// A refused action writes a best-effort FAILURE entry (A-15); only success
// entries prove a committed role change.
async function successRoleChangeRows(targetUid) {
  return (await roleChangeRows(targetUid)).filter((row) => row.outcome === 'success');
}

test('demoting the only admin is 409 LAST_ADMIN and leaves the document admin', async () => {
  const admin = await createUserWithRole('only-admin', 'admin');
  await seedProfile({ ...admin, role: 'admin' });

  const response = await apiRequest('POST', '/auth/claims', admin.idToken, {
    uid: admin.uid,
    role: 'student',
  });
  assert.equal(response.status, 409);
  assert.equal(await errorCode(response), 'LAST_ADMIN');

  const doc = await getFirestore().collection('users').doc(admin.uid).get();
  assert.equal(doc.data().role, 'admin');
  assert.equal((await successRoleChangeRows(admin.uid)).length, 0);
});

test('deleting the only admin is 409 LAST_ADMIN and keeps document and credential', async () => {
  const [adminDoc] = (await getFirestore().collection('users').where('role', '==', 'admin').get()).docs;
  const admin = adminDoc.data();
  const token = await signIn(admin.email);

  const anonymous = await apiRequest('DELETE', `/admin/users/${admin.uid}`);
  assert.equal(anonymous.status, 401, 'anonymous delete must stay unauthenticated');

  const guarded = await apiRequest('DELETE', `/admin/users/${admin.uid}`, token);
  assert.equal(guarded.status, 409);
  assert.equal(await errorCode(guarded), 'LAST_ADMIN');

  const doc = await getFirestore().collection('users').doc(admin.uid).get();
  assert.ok(doc.exists);
  const credential = await getAuth().getUser(admin.uid);
  assert.equal(credential.uid, admin.uid);
});

test('promote then demote converges document, claim and audit; the stale admin token gets TOKEN_STALE', async () => {
  const adminDoc = (await getFirestore().collection('users').where('role', '==', 'admin').get()).docs[0];
  const admin = adminDoc.data();
  const adminToken = await signIn(admin.email);

  const teacher = await createUserWithRole('promoted-teacher', 'teacher');
  await seedProfile({ ...teacher, role: 'teacher', permissions: { createExams: true } });

  const promote = await apiRequest('POST', '/auth/claims', adminToken, {
    uid: teacher.uid,
    role: 'admin',
  });
  assert.equal(promote.status, 200);
  const promoteBody = await promote.json();
  assert.equal(promoteBody.tokenRefreshRequired, true);

  const promoted = await getFirestore().collection('users').doc(teacher.uid).get();
  assert.equal(promoted.data().role, 'admin');
  assert.ok(!Object.prototype.hasOwnProperty.call(promoted.data(), 'permissions'));
  assert.equal((await successRoleChangeRows(teacher.uid)).length, 1);

  // Sign in while admin so the token carries the admin claim, then demote.
  const staleAdminToken = await signIn(teacher.email);
  const demote = await apiRequest('POST', '/auth/claims', adminToken, {
    uid: teacher.uid,
    role: 'teacher',
  });
  assert.equal(demote.status, 200);

  const demoted = await getFirestore().collection('users').doc(teacher.uid).get();
  assert.equal(demoted.data().role, 'teacher');
  assert.equal((await successRoleChangeRows(teacher.uid)).length, 2);

  // The still-admin token now disagrees with the document: fail closed.
  const stale = await apiRequest('GET', '/admin/users', staleAdminToken);
  assert.equal(stale.status, 401);
  assert.equal(await errorCode(stale), 'TOKEN_STALE');
});

test('a second admin may demote the first admin', async () => {
  const firstDoc = (await getFirestore().collection('users').where('role', '==', 'admin').get()).docs[0];
  const first = firstDoc.data();
  const firstToken = await signIn(first.email);

  const second = await createUserWithRole('second-admin', 'teacher');
  await seedProfile({ ...second, role: 'teacher' });
  const promote = await apiRequest('POST', '/auth/claims', firstToken, {
    uid: second.uid,
    role: 'admin',
  });
  assert.equal(promote.status, 200);
  const secondToken = await signIn(second.email);

  const demoteFirst = await apiRequest('POST', '/auth/claims', secondToken, {
    uid: first.uid,
    role: 'student',
  });
  assert.equal(demoteFirst.status, 200);

  const firstAfter = await getFirestore().collection('users').doc(first.uid).get();
  assert.equal(firstAfter.data().role, 'student');
  assert.equal((await successRoleChangeRows(first.uid)).length, 1);
});
