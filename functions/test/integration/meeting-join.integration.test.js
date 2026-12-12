'use strict';

// Emulator-only proof of membership-scoped join, locked status transitions and
// post-commit push wiring. Run ONLY with:
//   npx --yes firebase-tools@15.37.0 emulators:exec \
//     --only auth,functions,firestore --project demo-educonnect -- \
//     "node --test functions/test/integration/meeting-join.integration.test.js"
//
// HTTP cases run against the emulator function process (real notifier, but
// seeded classes have no FCM tokens so nothing is sent). Payload/ordering cases
// call the service directly in THIS process with an injected fake notifier —
// no FCM endpoint, no credential path, no live project.

const test = require('node:test');
const assert = require('node:assert/strict');
const { Timestamp } = require('firebase-admin/firestore');
const { getAuth, getFirestore } = require('../../src/config/firebase');
const {
  createMeeting,
  setStatus,
  __resetProviders,
  __setNotifierProvider,
  LOCKED_STATUSES,
} = require('../../src/services/meetingService');

const PROJECT_ID = 'demo-educonnect';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const AUTH_BASE = `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1`;
const FUNCTION_BASE =
  process.env.FUNCTIONS_BASE_URL ||
  `http://127.0.0.1:5001/${PROJECT_ID}/us-central1/api`;
const API_KEY = 'fake-api-key'; // Auth emulator placeholder, not a secret.

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const CLASS_ID = `class-join-${SUFFIX}`;
const MEETING_ID = `meeting-join-${SUFFIX}`;
const ROOM = `ec-${'b'.repeat(24)}`;
const JOIN_URL = `https://meet.jit.si/${ROOM}`;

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

function assertErrorEnvelope(body) {
  assert.deepEqual(Object.keys(body).sort(), ['error']);
  assert.equal(typeof body.error.code, 'string');
  assert.ok(body.error.code.length > 0);
  assert.equal(typeof body.error.message, 'string');
  assert.ok(body.error.message.length > 0);
}

async function seedScenario() {
  const teacher = await createUserWithRole('teacher', 'teacher');
  const member = await createUserWithRole('member', 'student');
  const outsider = await createUserWithRole('outsider', 'student');
  const intruder = await createUserWithRole('intruder', 'teacher');
  const db = getFirestore();

  for (const [user, role] of [
    [teacher, 'teacher'],
    [member, 'student'],
    [outsider, 'student'],
    [intruder, 'teacher'],
  ]) {
    await db.collection('users').doc(user.uid).set({
      uid: user.uid,
      name: user.uid,
      email: `${user.uid}@example.test`,
      role,
      // Phase 6/7: /teacher re-reads this profile; a teacher needs
      // scheduleClasses to start a class ('ongoing').
      permissions: role === 'teacher' ? { scheduleClasses: true } : {},
      fcm_tokens: [], // no FCM send in the function process
      assigned_products: [],
      created_at: Timestamp.now(),
    });
  }
  await db.collection('classes').doc(CLASS_ID).set({
    class_id: CLASS_ID,
    batch_name: 'join-batch',
    teacher_id: teacher.uid,
    student_ids: [member.uid],
    created_at: Timestamp.now(),
  });
  await db.collection('meetings').doc(MEETING_ID).set({
    meeting_id: MEETING_ID,
    class_id: CLASS_ID,
    teacher_id: teacher.uid,
    title: 'Join Test Meeting',
    scheduled_time: Timestamp.now(),
    jitsi_room_name: ROOM,
    status: 'scheduled',
  });
  return { teacher, member, outsider, intruder };
}

// --- HTTP: membership-scoped join -------------------------------------------

test('GET /api/meetings/:id/join returns room name and join URL to a class member', async () => {
  const { member } = await seedScenario();
  const response = await apiRequest(
    'GET',
    `/meetings/${MEETING_ID}/join`,
    member.idToken
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.meeting_id, MEETING_ID);
  assert.equal(body.jitsi_room_name, ROOM);
  assert.equal(body.join_url, JOIN_URL);
  assert.equal(body.class_id, CLASS_ID);
  assert.ok(!Object.prototype.hasOwnProperty.call(body, 'error'));
});

test('GET /api/meetings/:id/join also allows the owning teacher', async () => {
  const { teacher } = await seedScenario();
  const response = await apiRequest(
    'GET',
    `/meetings/${MEETING_ID}/join`,
    teacher.idToken
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).jitsi_room_name, ROOM);
});

test('GET /api/meetings/:id/join rejects an outsider with 403', async () => {
  const { outsider } = await seedScenario();
  const response = await apiRequest(
    'GET',
    `/meetings/${MEETING_ID}/join`,
    outsider.idToken
  );
  assert.equal(response.status, 403);
  assertErrorEnvelope(await response.json());
});

test('GET /api/meetings/:id/join refuses a cancelled meeting with 409 MEETING_CANCELLED and no room fields', async () => {
  const { member, outsider } = await seedScenario();
  await getFirestore().collection('meetings').doc(MEETING_ID).update({ status: 'cancelled' });

  const response = await apiRequest(
    'GET',
    `/meetings/${MEETING_ID}/join`,
    member.idToken
  );
  assert.equal(response.status, 409);
  const body = await response.json();
  assertErrorEnvelope(body);
  assert.equal(body.error.code, 'MEETING_CANCELLED');
  assert.equal(JSON.stringify(body).includes(ROOM), false, 'no room secret in the 409');
  assert.equal('jitsi_room_name' in body, false);
  assert.equal('join_url' in body, false);

  // Membership still gates first: an outsider learns nothing about the status.
  const outsiderResponse = await apiRequest(
    'GET',
    `/meetings/${MEETING_ID}/join`,
    outsider.idToken
  );
  assert.equal(outsiderResponse.status, 403);
  assertErrorEnvelope(await outsiderResponse.json());
});

test('GET /api/meetings/:id/join rejects an anonymous caller with 401', async () => {
  const response = await apiRequest('GET', `/meetings/${MEETING_ID}/join`, undefined);
  assert.equal(response.status, 401);
  assertErrorEnvelope(await response.json());
});

// --- HTTP: locked status transitions ----------------------------------------

test('PATCH status accepts only locked statuses and persists the change', async () => {
  const { teacher } = await seedScenario();
  for (const status of LOCKED_STATUSES) {
    const response = await apiRequest(
      'PATCH',
      `/teacher/meetings/${MEETING_ID}/status`,
      teacher.idToken,
      { status }
    );
    assert.equal(response.status, 200, `${status} must be accepted`);
    assert.deepEqual(await response.json(), { meeting_id: MEETING_ID, status });
    const snap = await getFirestore().collection('meetings').doc(MEETING_ID).get();
    assert.equal(snap.data().status, status);
  }
});

test('PATCH status rejects an invalid value with 422 and writes nothing', async () => {
  const { teacher } = await seedScenario();
  const response = await apiRequest(
    'PATCH',
    `/teacher/meetings/${MEETING_ID}/status`,
    teacher.idToken,
    { status: 'cancelled' }
  );
  assert.equal(response.status, 422);
  assertErrorEnvelope(await response.json());
  const snap = await getFirestore().collection('meetings').doc(MEETING_ID).get();
  assert.equal(snap.data().status, 'scheduled');
});

test('PATCH status is teacher/admin-only and ownership-scoped', async () => {
  const { member, intruder } = await seedScenario();
  for (const user of [member, intruder]) {
    const response = await apiRequest(
      'PATCH',
      `/teacher/meetings/${MEETING_ID}/status`,
      user.idToken,
      { status: 'ongoing' }
    );
    assert.equal(response.status, 403);
    assertErrorEnvelope(await response.json());
  }
  const anon = await apiRequest(
    'PATCH',
    `/teacher/meetings/${MEETING_ID}/status`,
    undefined,
    { status: 'ongoing' }
  );
  assert.equal(anon.status, 401);
  assertErrorEnvelope(await anon.json());
});

// --- Injected notifier: payload + post-commit ordering ----------------------

test('createMeeting calls the injected notifier after commit with room name and join URL', async () => {
  __resetProviders();
  const db = getFirestore();
  const ownerUid = `owner-${SUFFIX}`;
  const ownerClassId = `class-notify-${SUFFIX}`;
  await db.collection('classes').doc(ownerClassId).set({
    class_id: ownerClassId,
    batch_name: 'notify-batch',
    teacher_id: ownerUid,
    student_ids: [],
    created_at: Timestamp.now(),
  });

  const calls = [];
  const fakeNotifier = async (classId, payload) => {
    // The write must already be committed when the side effect runs. A read
    // outside a transaction cannot see an uncommitted write.
    const snap = await db.collection('meetings').doc(payload.meetingId).get();
    assert.equal(snap.exists, true, 'notifier must run after the Firestore commit');
    calls.push({ classId, payload, storedRoom: snap.data().jitsi_room_name });
  };
  __setNotifierProvider(fakeNotifier);

  try {
    const meeting = await createMeeting(
      {
        actorUid: ownerUid,
        actorRole: 'teacher',
        actorEmail: null,
        teacherUid: ownerUid,
        override: false,
      },
      {
        class_id: ownerClassId,
        title: 'Notify Meeting',
        scheduled_time: Date.now(),
      }
    );
    assert.equal(calls.length, 1);
    assert.equal(calls[0].classId, ownerClassId);
    assert.equal(calls[0].payload.kind, 'meeting-created');
    assert.equal(calls[0].payload.roomName, meeting.jitsi_room_name);
    assert.equal(calls[0].payload.joinUrl, `https://meet.jit.si/${meeting.jitsi_room_name}`);
    assert.equal(calls[0].storedRoom, meeting.jitsi_room_name);
  } finally {
    __resetProviders();
  }
});

test('setStatus calls the injected notifier after commit and never on invalid status', async () => {
  __resetProviders();
  const { teacher } = await seedScenario();
  const calls = [];
  const fakeNotifier = async (classId, payload) => {
    const snap = await getFirestore().collection('meetings').doc(MEETING_ID).get();
    assert.equal(snap.data().status, payload.status, 'status must commit before notify');
    calls.push({ classId, payload });
  };
  __setNotifierProvider(fakeNotifier);

  const ctx = {
    actorUid: teacher.uid,
    actorRole: 'teacher',
    actorEmail: null,
    teacherUid: teacher.uid,
    override: false,
  };
  try {
    // The seeded meeting starts 'scheduled': a repeat of that value is a
    // no-op claim (no push), so exercise the two real transitions.
    const transitions = ['ongoing', 'ended'];
    for (const status of transitions) {
      const result = await setStatus(MEETING_ID, status, undefined, ctx);
      assert.deepEqual(result, { meeting_id: MEETING_ID, status });
    }
    assert.equal(calls.length, transitions.length);
    for (const call of calls) {
      assert.equal(call.classId, CLASS_ID);
      assert.equal(call.payload.roomName, ROOM);
      assert.equal(call.payload.joinUrl, JOIN_URL);
    }

    // A repeated transition is claimed once: 200, no second push (A-04).
    const repeat = await setStatus(MEETING_ID, 'ended', undefined, ctx);
    assert.deepEqual(repeat, { meeting_id: MEETING_ID, status: 'ended' });
    assert.equal(calls.length, transitions.length, 'a repeat must not notify');

    await assert.rejects(
      () => setStatus(MEETING_ID, 'cancelled', undefined, ctx),
      (err) => err.code === 'INVALID_STATUS' && err.status === 422
    );
    assert.equal(calls.length, transitions.length, 'invalid status must not notify');
  } finally {
    __resetProviders();
  }
});
