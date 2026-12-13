'use strict';

// Announcement delivery tests (Phase 10, plan 10-02 task 1). TDD RED first:
// every test here describes planned behavior and fails against the
// unimplemented transports. A local fake Firestore (documents, queries,
// aggregation count and runTransaction), a fake messaging provider that
// records topic sends and multicast sends, and the real notificationService
// fan-out keep this suite free of emulator, network and credential use.

const test = require('node:test');
const assert = require('node:assert/strict');

const announcementService = require('../src/services/announcementService');
const notificationService = require('../src/services/notificationService');
const firestoreService = require('../src/services/firestoreService');

// --- fake Firestore -------------------------------------------------------

function fakeFirestore(seed = {}) {
  const store = {};
  for (const [name, docs] of Object.entries(seed)) store[name] = { ...docs };
  const calls = [];
  let autoId = 0;

  function snapshot(name, id) {
    const data = store[name]?.[id];
    return {
      exists: data !== undefined,
      data: () => (data === undefined ? undefined : { ...data }),
    };
  }

  function docsFor(name) {
    return Object.entries(store[name] || {}).map(([id, data]) => ({
      id,
      data: () => ({ ...data }),
    }));
  }

  function runQuery(name, state) {
    let docs = docsFor(name);
    for (const filter of state.filters) {
      if (filter.op === '==') {
        docs = docs.filter((doc) => doc.data()[filter.field] === filter.value);
      } else if (filter.op === 'in') {
        docs = docs.filter((doc) => filter.value.includes(doc.data()[filter.field]));
      }
    }
    return { docs, empty: docs.length === 0, size: docs.length };
  }

  function queryOn(name) {
    const state = { filters: [], limit: Infinity };
    const query = {
      _isQuery: true,
      _name: name,
      _state: state,
      where(field, op, value) {
        state.filters.push({ field, op, value });
        return query;
      },
      limit(n) {
        state.limit = n;
        return query;
      },
      count() {
        return {
          async get() {
            calls.push({ kind: 'count-get', name, filters: state.filters });
            return { data: () => ({ count: runQuery(name, state).docs.length }) };
          },
        };
      },
      async get() {
        calls.push({ kind: 'query-get', name, filters: state.filters });
        return runQuery(name, state);
      },
    };
    return query;
  }

  function docRef(name, id) {
    const docId = id === undefined ? `${name}-auto-${++autoId}` : id;
    return {
      _isRef: true,
      id: docId,
      _name: name,
      _id: docId,
      async get() {
        calls.push({ kind: 'doc-get', name, id: docId });
        return snapshot(name, docId);
      },
      async set(data) {
        calls.push({ kind: 'doc-set', name, id: docId, data });
        store[name] = store[name] || {};
        store[name][docId] = { ...data };
      },
      async update(patch) {
        calls.push({ kind: 'doc-update', name, id: docId, patch });
        Object.assign(store[name][docId], patch);
      },
    };
  }

  const fake = {
    calls,
    store,
    collection(name) {
      const query = queryOn(name);
      return {
        ...query,
        doc: (id) => docRef(name, id),
      };
    },
    async runTransaction(updateFunction) {
      calls.push({ kind: 'runTransaction' });
      const pending = [];
      const transaction = {
        async get(ref) {
          if (ref && ref._isQuery) {
            calls.push({ kind: 'tx-get-query', name: ref._name });
            return runQuery(ref._name, ref._state);
          }
          calls.push({ kind: 'tx-get', name: ref._name, id: ref._id });
          return snapshot(ref._name, ref._id);
        },
        set(ref, data) {
          calls.push({ kind: 'tx-set', name: ref._name, id: ref._id, data });
          pending.push(() => {
            store[ref._name] = store[ref._name] || {};
            store[ref._name][ref._id] = { ...data };
          });
        },
        update(ref, patch) {
          calls.push({ kind: 'tx-update', name: ref._name, id: ref._id, patch });
          pending.push(() => Object.assign(store[ref._name][ref._id], patch));
        },
        delete(ref) {
          calls.push({ kind: 'tx-delete', name: ref._name, id: ref._id });
          pending.push(() => {
            if (store[ref._name]) delete store[ref._name][ref._id];
          });
        },
      };
      const result = await updateFunction(transaction, fake);
      for (const commit of pending) commit();
      return result;
    },
  };
  return fake;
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

function adminCaller(uid = 'admin-1') {
  return { uid, role: 'admin', email: `${uid}@example.test`, permissions: {} };
}

async function withProviders(fake, fn, options = {}) {
  const messaging = options.messaging ?? fakeMessaging();
  announcementService.__setFirestoreProvider(() => fake);
  announcementService.__setNowProvider(() => options.nowMs ?? 1000);
  notificationService.__setFirestoreProvider(() => fake);
  notificationService.__setMessagingProvider(() => messaging);
  firestoreService.__setFirestoreProvider(() => fake);
  try {
    return await fn({ messaging });
  } finally {
    announcementService.__resetProviders();
    notificationService.__resetProviders();
    firestoreService.__resetFirestoreProvider();
  }
}

function eventDocs(fake) {
  return Object.entries(fake.store.notification_events || {});
}

function announcementDocs(fake) {
  return Object.entries(fake.store.announcements || {});
}

function auditDocs(fake) {
  return Object.entries(fake.store.audit_logs || {});
}

function userDocReads(fake) {
  return fake.calls.filter((call) => call.name === 'users' && call.kind === 'doc-get');
}

// --- Task 1: class and everyone fan-out ------------------------------------

test('a class send resolves deduped membership including the teacher and writes one recipient-scoped event', async () => {
  const fake = fakeFirestore({
    users: {
      s1: { uid: 's1', role: 'student', fcm_tokens: ['tok-s1'] },
      s2: { uid: 's2', role: 'student', fcm_tokens: ['tok-s2'] },
      t1: { uid: 't1', role: 'teacher', fcm_tokens: ['tok-t1'] },
      outsider: { uid: 'outsider', role: 'student', fcm_tokens: ['tok-x'] },
    },
    classes: {
      c1: { class_id: 'c1', batch_name: 'Batch A', teacher_id: 't1', student_ids: ['s1', 's2', 's1'] },
    },
  });
  await withProviders(fake, async ({ messaging }) => {
    const result = await announcementService.sendAnnouncement(adminCaller(), {
      audience: 'class',
      class_id: 'c1',
      body: 'Class hello',
    });
    assert.equal(result.audience, 'class');
    assert.equal(result.recipient_count, 3);
    assert.equal(result.duplicate, false);

    // The stored announcement repeats the resolved membership exactly.
    const docs = announcementDocs(fake);
    assert.equal(docs.length, 1);
    const [, announcement] = docs[0];
    assert.deepEqual(announcement.recipient_uids, ['s1', 's2', 't1']);
    assert.equal(announcement.recipient_count, 3);
    assert.equal(announcement.class_id, 'c1');

    // Exactly the class members' user documents were read, never another user.
    const readIds = userDocReads(fake).map((call) => call.id).sort();
    assert.deepEqual(readIds, ['s1', 's2', 't1']);

    // Membership came through the transaction object.
    assert.ok(
      fake.calls.some((call) => call.kind === 'tx-get' && call.name === 'classes' && call.id === 'c1'),
      'the class document must be read through the transaction'
    );

    // One multicast send carrying every token, with a classId payload.
    assert.equal(messaging.multicastSends.length, 1);
    assert.deepEqual(messaging.multicastSends[0].tokens.slice().sort(), ['tok-s1', 'tok-s2', 'tok-t1']);
    assert.deepEqual(Object.keys(messaging.multicastSends[0].data).sort(), [
      'announcementId',
      'classId',
      'kind',
    ]);
    assert.equal(messaging.multicastSends[0].data.classId, 'c1');
    assert.equal(messaging.multicastSends[0].data.kind, 'announcement');
    assert.equal(messaging.topicSends.length, 0);

    // Exactly one desktop event with the five whitelisted fields.
    const events = eventDocs(fake);
    assert.equal(events.length, 1);
    const event = events[0][1];
    assert.deepEqual(Object.keys(event).sort(), [
      'announcementId',
      'classId',
      'created_at',
      'kind',
      'recipient_uids',
    ]);
    assert.deepEqual(event.recipient_uids, ['s1', 's2', 't1']);
    assert.equal(event.kind, 'announcement');
    assert.equal(event.classId, 'c1');
    assert.equal(event.announcementId, result.announcement_id);

    // No operator text ever crosses into the event or the push.
    assert.ok(!JSON.stringify(event).includes('Class hello'));
    assert.ok(!JSON.stringify(messaging.multicastSends[0].data).includes('Class hello'));
  });
});

test('a class fan-out of 1200 recipients chunks into at most 500 per multicast and per event', async () => {
  const users = {};
  const studentIds = [];
  for (let i = 0; i < 1200; i += 1) {
    const uid = `bulk-${i}`;
    users[uid] = { uid, role: 'student', fcm_tokens: [`tok-${i}`] };
    studentIds.push(uid);
  }
  const fake = fakeFirestore({
    users,
    classes: { bulk: { class_id: 'bulk', teacher_id: '', student_ids: studentIds } },
  });
  await withProviders(fake, async ({ messaging }) => {
    const result = await announcementService.sendAnnouncement(adminCaller(), {
      audience: 'class',
      class_id: 'bulk',
      body: 'Everyone in the batch',
    });
    assert.equal(result.recipient_count, 1200);

    assert.equal(messaging.multicastSends.length, 3);
    assert.deepEqual(
      messaging.multicastSends.map((send) => send.tokens.length),
      [500, 500, 200]
    );

    const events = eventDocs(fake);
    assert.equal(events.length, 3);
    const union = new Set();
    for (const [, event] of events) {
      assert.ok(event.recipient_uids.length <= 500);
      for (const uid of event.recipient_uids) union.add(uid);
    }
    assert.equal(union.size, 1200);
  });
});

test('an everyone send is one topic message and no event with zero user document reads', async () => {
  const fake = fakeFirestore({
    users: {
      s1: { uid: 's1', role: 'student', fcm_tokens: ['tok-s1'] },
      s2: { uid: 's2', role: 'student' },
      t1: { uid: 't1', role: 'teacher' },
      a1: { uid: 'a1', role: 'admin' },
    },
  });
  await withProviders(fake, async ({ messaging }) => {
    const result = await announcementService.sendAnnouncement(adminCaller(), {
      audience: 'all',
      body: 'Hello everyone',
    });
    assert.equal(result.audience, 'all');
    assert.equal(result.recipient_count, 3);

    const docs = announcementDocs(fake);
    assert.equal(docs.length, 1);
    const [, announcement] = docs[0];
    assert.deepEqual(announcement.recipient_uids, []);
    assert.equal(announcement.class_id, null);
    assert.equal(announcement.recipient_count, 3);

    // One topic send, data-only keys exactly [announcementId, kind].
    assert.equal(messaging.topicSends.length, 1);
    const topicSend = messaging.topicSends[0];
    assert.equal(topicSend.topic, 'announcements-all');
    assert.deepEqual(Object.keys(topicSend.data).sort(), ['announcementId', 'kind']);
    assert.equal(topicSend.data.kind, 'announcement');
    assert.equal(topicSend.data.announcementId, result.announcement_id);

    // No event write, no multicast, and no users document read at all.
    assert.equal(eventDocs(fake).length, 0);
    assert.equal(messaging.multicastSends.length, 0);
    assert.equal(userDocReads(fake).length, 0);
    // A count() aggregation is allowed and is the only users query.
    const counts = fake.calls.filter((call) => call.kind === 'count-get' && call.name === 'users');
    assert.equal(counts.length, 1);
    assert.deepEqual(counts[0].filters, [
      { field: 'role', op: 'in', value: ['student', 'teacher'] },
    ]);
  });
});

test('a user send payload has no classId while a class send names its class', async () => {
  const fake = fakeFirestore({
    users: {
      u1: { uid: 'u1', role: 'student', fcm_tokens: ['tok-u1'] },
      t1: { uid: 't1', role: 'teacher', fcm_tokens: ['tok-t1'] },
    },
    classes: { c1: { class_id: 'c1', teacher_id: 't1', student_ids: [] } },
  });
  await withProviders(fake, async ({ messaging }) => {
    await announcementService.sendAnnouncement(adminCaller(), {
      audience: 'user',
      uid: 'u1',
      body: 'Just you',
    });
    await announcementService.sendAnnouncement(adminCaller(), {
      audience: 'class',
      class_id: 'c1',
      body: 'Just this class',
    });

    assert.equal(messaging.multicastSends.length, 2);
    const [userSend, classSend] = messaging.multicastSends;
    assert.deepEqual(Object.keys(userSend.data).sort(), ['announcementId', 'kind']);
    assert.ok(!Object.prototype.hasOwnProperty.call(userSend.data, 'classId'));
    assert.deepEqual(Object.keys(classSend.data).sort(), ['announcementId', 'classId', 'kind']);
    assert.equal(classSend.data.classId, 'c1');
  });
});

test('a topic sender failure is logged and the committed send still resolves', async () => {
  const fake = fakeFirestore({
    users: { s1: { uid: 's1', role: 'student' } },
  });
  const failing = {
    async send() {
      throw new Error('topic down');
    },
    async sendEachForMulticast() {
      throw new Error('unused');
    },
  };
  const originalError = console.error;
  const logs = [];
  console.error = (...args) => logs.push(args);
  try {
    await withProviders(
      fake,
      async () => {
        const result = await announcementService.sendAnnouncement(adminCaller(), {
          audience: 'all',
          body: 'Still committed',
        });
        assert.equal(typeof result.announcement_id, 'string');
        assert.equal(announcementDocs(fake).length, 1);
        assert.equal(auditDocs(fake).length, 1);
      },
      { messaging: failing }
    );
  } finally {
    console.error = originalError;
  }
  assert.equal(logs.length, 1);
  const serialized = JSON.stringify(logs[0]);
  assert.ok(serialized.includes('topic down'));
  assert.ok(!serialized.includes('Still committed'));
});

test('a class with no students still reaches its teacher and missing or archived classes write nothing', async () => {
  const fake = fakeFirestore({
    users: { t1: { uid: 't1', role: 'teacher', fcm_tokens: ['tok-t1'] } },
    classes: {
      empty: { class_id: 'empty', teacher_id: 't1', student_ids: [] },
      old: { class_id: 'old', teacher_id: 't1', student_ids: [], archived_at: '2026-01-01T00:00:00Z' },
    },
  });
  await withProviders(fake, async ({ messaging }) => {
    const result = await announcementService.sendAnnouncement(adminCaller(), {
      audience: 'class',
      class_id: 'empty',
      body: 'Only the teacher',
    });
    assert.equal(result.recipient_count, 1);
    assert.equal(messaging.multicastSends.length, 1);
    assert.deepEqual(messaging.multicastSends[0].tokens, ['tok-t1']);
    const [, event] = eventDocs(fake)[0];
    assert.deepEqual(event.recipient_uids, ['t1']);

    const before = {
      announcements: announcementDocs(fake).length,
      audits: auditDocs(fake).length,
      sends: messaging.multicastSends.length + messaging.topicSends.length,
    };
    for (const classId of ['missing', 'old']) {
      await assert.rejects(
        () =>
          announcementService.sendAnnouncement(adminCaller(), {
            audience: 'class',
            class_id: classId,
            body: 'Nobody',
          }),
        (err) => err.code === 'AUDIENCE_NOT_FOUND' && err.status === 404,
        classId
      );
    }
    assert.equal(announcementDocs(fake).length, before.announcements);
    assert.equal(auditDocs(fake).length, before.audits);
    assert.equal(messaging.multicastSends.length + messaging.topicSends.length, before.sends);
  });
});

// --- WR-01: malformed tokens and total delivery failure --------------------

test('a malformed client-written fcm_tokens value never aborts a class fan-out', async () => {
  const fake = fakeFirestore({
    users: {
      bad: { uid: 'bad', role: 'student', fcm_tokens: 42 },
      weird: { uid: 'weird', role: 'student', fcm_tokens: ['tok-ok', 7, ''] },
      good: { uid: 'good', role: 'student', fcm_tokens: ['tok-good'] },
    },
    classes: {
      c1: { class_id: 'c1', teacher_id: '', student_ids: ['bad', 'weird', 'good'] },
    },
  });
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    await withProviders(fake, async ({ messaging }) => {
      const result = await announcementService.sendAnnouncement(adminCaller(), {
        audience: 'class',
        class_id: 'c1',
        body: 'Still delivers',
      });
      assert.equal(result.recipient_count, 3);
      assert.equal(result.delivery_failed, false);

      // The two valid tokens are sent; the malformed user contributes none but
      // the fan-out completes for everyone else.
      assert.equal(messaging.multicastSends.length, 1);
      assert.deepEqual(messaging.multicastSends[0].tokens.slice().sort(), [
        'tok-good',
        'tok-ok',
      ]);
      const [, event] = eventDocs(fake)[0];
      assert.deepEqual(event.recipient_uids.slice().sort(), ['bad', 'good', 'weird']);
    });
  } finally {
    console.warn = originalWarn;
  }
  assert.ok(warnings.length >= 1, 'a malformed value is logged, not silently dropped');
});

test('a user send tolerates a malformed fcm_tokens value', async () => {
  const fake = fakeFirestore({
    users: { u1: { uid: 'u1', role: 'student', fcm_tokens: { not: 'an array' } } },
  });
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    await withProviders(fake, async ({ messaging }) => {
      const result = await announcementService.sendAnnouncement(adminCaller(), {
        audience: 'user',
        uid: 'u1',
        body: 'Just you',
      });
      assert.equal(result.delivery_failed, false);
      assert.equal(messaging.multicastSends.length, 0);
      assert.equal(eventDocs(fake).length, 1);
    });
  } finally {
    console.warn = originalWarn;
  }
});

test('a fan-out whose every slice fails is reported as delivery_failed, not plain success', async () => {
  const fake = fakeFirestore({
    users: {
      s1: { uid: 's1', role: 'student', fcm_tokens: ['tok-s1'] },
      s2: { uid: 's2', role: 'student', fcm_tokens: ['tok-s2'] },
    },
    classes: { c1: { class_id: 'c1', teacher_id: '', student_ids: ['s1', 's2'] } },
  });
  const failing = {
    async send() {
      throw new Error('unused');
    },
    async sendEachForMulticast() {
      throw new Error('fcm down');
    },
  };
  const originalError = console.error;
  const logs = [];
  console.error = (...args) => logs.push(args);
  try {
    await withProviders(
      fake,
      async () => {
        const result = await announcementService.sendAnnouncement(adminCaller(), {
          audience: 'class',
          class_id: 'c1',
          body: 'Nobody gets this',
        });
        // The announcement is committed, but the response says delivery
        // failed: the route cannot present a plain 200 success body.
        assert.equal(result.delivery_failed, true);
        assert.equal(announcementDocs(fake).length, 1);
        assert.equal(auditDocs(fake).length, 1);
      },
      { messaging: failing }
    );
  } finally {
    console.error = originalError;
  }
  assert.ok(logs.length >= 1);
});

test('one failed slice does not stop the later slices of the same class', async () => {
  const users = {};
  const studentIds = [];
  for (let i = 0; i < 1200; i += 1) {
    const uid = `bulk-${i}`;
    users[uid] = { uid, role: 'student', fcm_tokens: [`tok-${i}`] };
    studentIds.push(uid);
  }
  const fake = fakeFirestore({
    users,
    classes: { bulk: { class_id: 'bulk', teacher_id: '', student_ids: studentIds } },
  });
  const attempts = [];
  const flaky = {
    async send() {
      throw new Error('unused');
    },
    async sendEachForMulticast(message) {
      attempts.push(message.tokens.length);
      if (attempts.length === 1) throw new Error('first slice down');
      return {
        successCount: message.tokens.length,
        failureCount: 0,
        responses: message.tokens.map(() => ({ success: true })),
      };
    },
  };
  const originalError = console.error;
  console.error = () => {};
  try {
    await withProviders(
      fake,
      async () => {
        const result = await announcementService.sendAnnouncement(adminCaller(), {
          audience: 'class',
          class_id: 'bulk',
          body: 'Mostly delivered',
        });
        // Not every slice failed, so this is not a total failure...
        assert.equal(result.delivery_failed, false);
        assert.deepEqual(attempts, [500, 500, 200]);
        // ...and the two surviving slices still wrote their desktop events.
        assert.equal(eventDocs(fake).length, 2);
      },
      { messaging: flaky }
    );
  } finally {
    console.error = originalError;
  }
});
