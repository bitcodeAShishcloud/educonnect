'use strict';

// Emulator-only proof of server-authoritative Jitsi room naming.
// Run ONLY with:
//   npx --yes firebase-tools@15.37.0 emulators:exec \
//     --only auth,functions,firestore --project demo-educonnect -- \
//     "node --test functions/test/integration/meeting.integration.test.js"
// No live project, no credentials, and no FCM call: the seeded class has no
// student tokens, so the lazy notifier's fan-out is an empty send.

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
const ROOM_RE = /^ec-[A-Za-z0-9_-]{24}$/;
// A valid-shaped value so the client-injection assertion is not accidentally
// satisfied by the regex alone.
const ATTEMPTED_ROOM = `ec-${'A'.repeat(24)}`;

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
  // Phase 6: /teacher re-reads users/{uid}; seed the caller profile with the
  // permissions this suite exercises.
  await getFirestore().collection('users').doc(uid).set({
    uid,
    email,
    role: role ?? 'student',
    permissions: role === 'teacher' ? { scheduleClasses: true } : {},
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

function postMeeting(idToken, body) {
  return apiRequest('POST', '/teacher/meetings', idToken, body);
}

async function seedClass(classId, teacherUid) {
  await getFirestore().collection('classes').doc(classId).set({
    class_id: classId,
    batch_name: 'itest-batch',
    teacher_id: teacherUid,
    student_ids: [], // no tokens -> no FCM send in the function process
    created_at: Timestamp.now(),
  });
}

function assertErrorEnvelope(body) {
  assert.deepEqual(Object.keys(body).sort(), ['error']);
  assert.equal(typeof body.error.code, 'string');
  assert.ok(body.error.code.length > 0);
  assert.equal(typeof body.error.message, 'string');
  assert.ok(body.error.message.length > 0);
}

test('POST /api/teacher/meetings stores a server-only unguessable room name', async () => {
  const teacher = await createUserWithRole('teacher', 'teacher');
  const classId = `class-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await seedClass(classId, teacher.uid);

  const scheduledTime = Date.now() + 60 * 60 * 1000;
  const created = [];
  for (let i = 0; i < 2; i += 1) {
    const response = await postMeeting(teacher.idToken, {
      class_id: classId,
      title: `Meeting ${i}`,
      scheduled_time: scheduledTime,
      // Three client-supplied room-name spellings: all must be ignored.
      jitsi_room_name: ATTEMPTED_ROOM,
      roomName: ATTEMPTED_ROOM,
      room_name: ATTEMPTED_ROOM,
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.ok(!Object.prototype.hasOwnProperty.call(body, 'error'));
    created.push(body);
  }

  const [first, second] = created;
  for (const meeting of created) {
    assert.match(meeting.jitsi_room_name, ROOM_RE);
    assert.notEqual(meeting.jitsi_room_name, ATTEMPTED_ROOM);
    assert.notEqual(meeting.jitsi_room_name, meeting.meeting_id);
    assert.notEqual(meeting.jitsi_room_name, meeting.title);

    const snap = await getFirestore().collection('meetings').doc(meeting.meeting_id).get();
    assert.equal(snap.exists, true);
    const doc = snap.data();
    assert.deepEqual(Object.keys(doc).sort(), [
      'class_id',
      'jitsi_room_name',
      'meeting_id',
      'scheduled_time',
      'status',
      'teacher_id',
      'title',
    ]);
    assert.equal(doc.meeting_id, meeting.meeting_id);
    assert.equal(doc.class_id, classId);
    assert.equal(doc.teacher_id, teacher.uid);
    assert.equal(doc.title, meeting.title);
    assert.equal(doc.status, 'scheduled');
    assert.ok(doc.scheduled_time, 'scheduled_time must be persisted');
    assert.equal(doc.jitsi_room_name, meeting.jitsi_room_name);
    assert.notEqual(doc.jitsi_room_name, ATTEMPTED_ROOM);
    assert.notEqual(doc.jitsi_room_name, doc.meeting_id);
    assert.notEqual(doc.jitsi_room_name, doc.title);
    assert.ok(!Object.values(doc).includes(ATTEMPTED_ROOM));
  }

  assert.notEqual(first.jitsi_room_name, second.jitsi_room_name);
  assert.notEqual(first.meeting_id, second.meeting_id);
});

test('student token calling POST /api/teacher/meetings is rejected with 403', async () => {
  const student = await createUserWithRole('student', 'student');
  const response = await postMeeting(student.idToken, {
    class_id: 'any-class',
    title: 'Blocked',
    scheduled_time: Date.now(),
    jitsi_room_name: ATTEMPTED_ROOM,
  });
  assert.equal(response.status, 403);
  assertErrorEnvelope(await response.json());
});

test('a teacher cannot create a meeting in another teacher\'s class', async () => {
  const owner = await createUserWithRole('teacher', 'teacher');
  const intruder = await createUserWithRole('teacher', 'teacher');
  const classId = `class-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await seedClass(classId, owner.uid);

  const response = await postMeeting(intruder.idToken, {
    class_id: classId,
    title: 'Intrusion',
    scheduled_time: Date.now(),
  });
  assert.equal(response.status, 403);
  assertErrorEnvelope(await response.json());

  const meetings = await getFirestore().collection('meetings').get();
  for (const doc of meetings.docs) {
    assert.notEqual(doc.data().title, 'Intrusion');
  }
});

test('unauthenticated POST /api/teacher/meetings is rejected with 401', async () => {
  const response = await postMeeting(undefined, {
    class_id: 'any-class',
    title: 'Anon',
    scheduled_time: Date.now(),
  });
  assert.equal(response.status, 401);
  assertErrorEnvelope(await response.json());
});
