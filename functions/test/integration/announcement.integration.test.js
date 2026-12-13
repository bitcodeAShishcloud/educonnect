'use strict';

// Emulator-only proof of the announcement API (Phase 10, plan 10-02 task 3;
// ANNC-01..03). Run ONLY with:
//   npx --yes firebase-tools@15.37.0 emulators:exec \
//     --only auth,functions,firestore --project demo-educonnect -- \
//     "node --test functions/test/integration/announcement.integration.test.js"
//
// No live project, no credentials and no FCM endpoint are used. HTTP cases run
// against the emulator function process; seeded users have no fcm_tokens so
// the real notifier's multicast fan-out is empty, and the one everyone send
// tolerates the missing FCM credentials because delivery is guarded and
// logged. The direct-delivery section calls the service in THIS process with
// an injected fake sender/topic recorder.

const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { Timestamp } = require('firebase-admin/firestore');
const { getAuth, getFirestore } = require('../../src/config/firebase');
const announcementService = require('../../src/services/announcementService');
const notificationService = require('../../src/services/notificationService');

const PROJECT_ID = 'demo-educonnect';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const AUTH_BASE = `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1`;
const FUNCTION_BASE =
  process.env.FUNCTIONS_BASE_URL ||
  `http://127.0.0.1:5001/${PROJECT_ID}/us-central1/api`;
const API_KEY = 'fake-api-key'; // Auth emulator placeholder, not a secret.

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const CLASS_ID = `class-annc-${SUFFIX}`;
const BODY_USER = `User announcement body ${SUFFIX}`;
const BODY_CLASS = `Class announcement body ${SUFFIX}`;
const BODY_ALL = `Everyone announcement body ${SUFFIX}`;

let adminA;
let adminB;
let adminC;
let teacher;
let student1;
let student2;

// --- auth REST helpers (same shape as admin.integration.test.js) -----------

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
  await getFirestore().collection('users').doc(uid).set({
    uid,
    email,
    role,
    permissions: {},
    // Deliberately empty: the real notifier then makes no multicast call.
    fcm_tokens: [],
    assigned_products: [],
    created_at: Timestamp.now(),
  });
  return { uid, email, idToken: signIn.idToken };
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

function assertErrorEnvelope(body) {
  assert.deepEqual(Object.keys(body).sort(), ['error']);
  assert.equal(typeof body.error.code, 'string');
  assert.ok(body.error.code.length > 0);
  assert.equal(typeof body.error.message, 'string');
  assert.ok(body.error.message.length > 0);
}

function sendBody(audience, body, extra = {}) {
  const input = { audience, body, ...extra };
  if (audience === 'class') input.class_id = CLASS_ID;
  if (audience === 'user') input.uid = student1.uid;
  return input;
}

function fakeMessaging() {
  const topicSends = [];
  const multicastSends = [];
  return {
    topicSends,
    multicastSends,
    async send(message) {
      topicSends.push(message);
      return { name: 'projects/demo/messages/topic-1' };
    },
    async sendEachForMulticast(message) {
      multicastSends.push(message);
      return {
        successCount: message.tokens.length,
        failureCount: 0,
        responses: message.tokens.map(() => ({ success: true })),
      };
    },
  };
}

before(async () => {
  adminA = await createUserWithRole('ann-admin-a', 'admin');
  adminB = await createUserWithRole('ann-admin-b', 'admin');
  adminC = await createUserWithRole('ann-admin-c', 'admin');
  teacher = await createUserWithRole('ann-teacher', 'teacher');
  student1 = await createUserWithRole('ann-student-1', 'student');
  student2 = await createUserWithRole('ann-student-2', 'student');
  await getFirestore().collection('classes').doc(CLASS_ID).set({
    class_id: CLASS_ID,
    batch_name: `Announcement Batch ${SUFFIX}`,
    teacher_id: teacher.uid,
    student_ids: [student1.uid, student2.uid],
    created_at: Timestamp.now(),
  });
});

after(() => {
  announcementService.__resetProviders();
  notificationService.__resetProviders();
});

// --- server-resolved estimates --------------------------------------------

test('estimates resolve all three audiences server-side', async () => {
  const all = await apiRequest('GET', '/admin/announcements/estimate?audience=all', adminA.idToken);
  assert.equal(all.status, 200);
  assert.deepEqual(await all.json(), { recipient_count: 3 });

  const klass = await apiRequest(
    'GET',
    `/admin/announcements/estimate?audience=class&class_id=${CLASS_ID}`,
    adminA.idToken
  );
  assert.equal(klass.status, 200);
  assert.deepEqual(await klass.json(), { recipient_count: 3 });

  const user = await apiRequest(
    'GET',
    `/admin/announcements/estimate?audience=user&uid=${student1.uid}`,
    adminA.idToken
  );
  assert.equal(user.status, 200);
  assert.deepEqual(await user.json(), { recipient_count: 1 });

  const missing = await apiRequest(
    'GET',
    '/admin/announcements/estimate?audience=class&class_id=does-not-exist',
    adminA.idToken
  );
  assert.equal(missing.status, 404);
  assertErrorEnvelope(await missing.json());
});

// --- three audiences over HTTP, documents and exactly-once audit ----------

test('three audiences send and persist documents with exactly-once audit', async () => {
  const db = getFirestore();
  const userSend = await apiRequest(
    'POST',
    '/admin/announcements',
    adminA.idToken,
    sendBody('user', BODY_USER)
  );
  assert.equal(userSend.status, 200);
  const userResult = await userSend.json();
  assert.equal(userResult.audience, 'user');
  assert.equal(userResult.recipient_count, 1);
  assert.equal(userResult.duplicate, false);

  const classSend = await apiRequest(
    'POST',
    '/admin/announcements',
    adminA.idToken,
    sendBody('class', BODY_CLASS)
  );
  assert.equal(classSend.status, 200, 'a class send never 500s without FCM credentials');
  const classResult = await classSend.json();
  assert.equal(classResult.recipient_count, 3);

  const allSend = await apiRequest(
    'POST',
    '/admin/announcements',
    adminA.idToken,
    sendBody('all', BODY_ALL)
  );
  assert.equal(allSend.status, 200, 'an everyone send never 500s without FCM credentials');
  const allResult = await allSend.json();
  assert.equal(allResult.recipient_count, 3);

  const snap = await db
    .collection('announcements')
    .where('created_by', '==', adminA.uid)
    .get();
  assert.equal(snap.size, 3);

  const byId = Object.fromEntries(snap.docs.map((doc) => [doc.id, doc.data()]));
  const allDoc = byId[allResult.announcement_id];
  assert.deepEqual(allDoc.recipient_uids, []);
  assert.equal(allDoc.class_id, null);
  const classDoc = byId[classResult.announcement_id];
  assert.ok(classDoc.recipient_uids.includes(teacher.uid));
  assert.equal(classDoc.class_id, CLASS_ID);
  assert.equal(classDoc.recipient_count, 3);

  const audits = await db
    .collection('audit_logs')
    .where('action', '==', 'announcement.send')
    .where('actor_uid', '==', adminA.uid)
    .get();
  assert.equal(audits.size, 3, 'one audit entry per send');
  for (const doc of audits.docs) {
    const entry = doc.data();
    assert.deepEqual(Object.keys(entry.summary).sort(), ['audience', 'recipient_count']);
    const serialized = JSON.stringify(entry);
    for (const body of [BODY_USER, BODY_CLASS, BODY_ALL]) {
      assert.ok(!serialized.includes(body), 'operator text never reaches the audit log');
    }
  }
});

// --- paged history --------------------------------------------------------

test('history pages newest-first with a cursor and no repeated entry', async () => {
  const first = await apiRequest('GET', '/admin/announcements?limit=2', adminA.idToken);
  const firstPage = await first.json();
  assert.equal(first.status, 200, JSON.stringify(firstPage));
  assert.equal(firstPage.announcements.length, 2);
  assert.equal(firstPage.has_more, true);
  assert.equal(typeof firstPage.next_cursor, 'string');
  assert.ok(firstPage.next_cursor.length > 0);

  const second = await apiRequest(
    'GET',
    `/admin/announcements?limit=2&cursor=${encodeURIComponent(firstPage.next_cursor)}`,
    adminA.idToken
  );
  const secondPage = await second.json();
  assert.equal(second.status, 200, JSON.stringify(secondPage));
  assert.equal(secondPage.has_more, false);
  assert.equal(secondPage.next_cursor, null);

  const firstIds = new Set(firstPage.announcements.map((entry) => entry.id));
  for (const entry of secondPage.announcements) {
    assert.ok(!firstIds.has(entry.id), 'a cursor page must not repeat an entry');
  }
  const loaded = [...firstPage.announcements, ...secondPage.announcements];
  assert.equal(new Set(loaded.map((entry) => entry.id)).size, loaded.length);
  assert.ok(loaded.length >= 3);
  assert.ok(loaded.every((entry) => typeof entry.audience_label === 'string' || entry.audience_label === null));
});

// --- rate limit -----------------------------------------------------------

test('the sixth send in one window is 429 and writes nothing', async () => {
  for (let i = 0; i < 5; i += 1) {
    const res = await apiRequest(
      'POST',
      '/admin/announcements',
      adminB.idToken,
      sendBody('user', `Rate limited message ${i}`)
    );
    assert.equal(res.status, 200, `send ${i}`);
  }
  const before = await getFirestore()
    .collection('announcements')
    .where('created_by', '==', adminB.uid)
    .count()
    .get();
  const sixth = await apiRequest(
    'POST',
    '/admin/announcements',
    adminB.idToken,
    sendBody('user', 'One too many')
  );
  assert.equal(sixth.status, 429);
  const error = await sixth.json();
  assert.equal(error.error.code, 'RATE_LIMITED');
  const after = await getFirestore()
    .collection('announcements')
    .where('created_by', '==', adminB.uid)
    .count()
    .get();
  assert.equal(after.data().count, before.data().count, 'the refused send wrote no document');
  assert.equal(after.data().count, 5);
});

// --- request_id idempotency ----------------------------------------------

test('a repeated request_id returns the same announcement with no new document', async () => {
  const db = getFirestore();
  const first = await apiRequest('POST', '/admin/announcements', adminA.idToken, {
    audience: 'user',
    uid: student2.uid,
    body: 'Idempotent announcement',
    request_id: `req-${SUFFIX}`,
  });
  assert.equal(first.status, 200);
  const firstResult = await first.json();
  assert.equal(firstResult.duplicate, false);

  const before = await db
    .collection('announcements')
    .where('created_by', '==', adminA.uid)
    .count()
    .get();

  const repeat = await apiRequest('POST', '/admin/announcements', adminA.idToken, {
    audience: 'user',
    uid: student2.uid,
    body: 'Idempotent announcement retried',
    request_id: `req-${SUFFIX}`,
  });
  assert.equal(repeat.status, 200);
  const repeatResult = await repeat.json();
  assert.equal(repeatResult.duplicate, true);
  assert.equal(repeatResult.announcement_id, firstResult.announcement_id);
  assert.equal(repeatResult.audience, firstResult.audience);
  assert.equal(repeatResult.recipient_count, firstResult.recipient_count);

  const after = await db
    .collection('announcements')
    .where('created_by', '==', adminA.uid)
    .count()
    .get();
  assert.equal(after.data().count, before.data().count, 'the repeat wrote no second document');
});

// --- structural access control -------------------------------------------

test('teacher and student tokens are 403 on every admin announcement route', async () => {
  for (const caller of [teacher, student1]) {
    const routes = [
      ['POST', '/admin/announcements', sendBody('user', 'Nope')],
      ['GET', '/admin/announcements/estimate?audience=all', undefined],
      ['GET', '/admin/announcements', undefined],
    ];
    for (const [method, path, body] of routes) {
      const res = await apiRequest(method, path, caller.idToken, body);
      assert.equal(res.status, 403, `${caller.email} ${method} ${path}`);
      assertErrorEnvelope(await res.json());
    }
  }
});

// --- direct delivery with injected fakes against the emulator -------------

test('direct delivery: class event keys/recipients and one everyone topic data send', async () => {
  const db = getFirestore();
  for (const uid of [student1.uid, student2.uid, teacher.uid]) {
    await db.collection('users').doc(uid).update({ fcm_tokens: [`tok-${uid}`] });
  }

  const messaging = fakeMessaging();
  notificationService.__setMessagingProvider(() => messaging);
  announcementService.__setNotifierProvider(() => ({
    notifyUser: (uid, payload) => notificationService.notifyUser(uid, payload),
    notifyUids: (uids, payload) => notificationService.notifyUids(uids, payload),
    notifyTopic: (topic, payload) => notificationService.notifyTopic(topic, payload),
  }));

  const caller = {
    uid: adminC.uid,
    role: 'admin',
    email: adminC.email,
    permissions: {},
  };

  try {
    const beforeSnap = await db.collection('notification_events').get();
    const beforeIds = new Set(beforeSnap.docs.map((doc) => doc.id));

    const classResult = await announcementService.sendAnnouncement(caller, {
      audience: 'class',
      class_id: CLASS_ID,
      body: 'Direct class delivery',
    });

    const classEvents = (await db.collection('notification_events').get()).docs.filter(
      (doc) => !beforeIds.has(doc.id)
    );
    assert.equal(classEvents.length, 1, 'exactly one new event document');
    const event = classEvents[0].data();
    assert.deepEqual(Object.keys(event).sort(), [
      'announcementId',
      'classId',
      'created_at',
      'kind',
      'recipient_uids',
    ]);
    assert.deepEqual(
      event.recipient_uids.slice().sort(),
      [student1.uid, student2.uid, teacher.uid].sort()
    );
    assert.equal(event.kind, 'announcement');
    assert.equal(event.classId, CLASS_ID);
    assert.equal(event.announcementId, classResult.announcement_id);
    assert.ok(!JSON.stringify(event).includes('Direct class delivery'));

    assert.equal(messaging.multicastSends.length, 1);
    assert.ok(messaging.multicastSends[0].tokens.length <= 500);

    const eventCountAfterClass = (await db.collection('notification_events').get()).size;

    const allResult = await announcementService.sendAnnouncement(caller, {
      audience: 'all',
      body: 'Direct everyone delivery',
    });
    assert.equal(messaging.topicSends.length, 1);
    const topicSend = messaging.topicSends[0];
    assert.equal(topicSend.topic, 'announcements-all');
    assert.deepEqual(Object.keys(topicSend.data).sort(), ['announcementId', 'kind']);
    assert.equal(topicSend.data.announcementId, allResult.announcement_id);
    assert.ok(!JSON.stringify(topicSend.data).includes('Direct everyone delivery'));

    const eventCountAfterAll = (await db.collection('notification_events').get()).size;
    assert.equal(eventCountAfterAll, eventCountAfterClass, 'the everyone send writes no event');
  } finally {
    announcementService.__resetProviders();
    notificationService.__resetProviders();
  }
});
