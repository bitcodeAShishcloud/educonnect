'use strict';

// Topic subscription route tests (Phase 10, plan 10-02 task 2). TDD RED first:
// the route and its mount do not exist yet. A local Express app with the same
// authorizePrivileged chain as app.js, a fake Firestore user document and a
// fake messaging provider recording topic calls keep this suite free of
// emulator, network and credential use.

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const {
  authorizePrivileged,
  errorHandler,
  __setCallerProfileReader,
  __resetCallerProfileReader,
} = require('../src/middleware');
const { createAnnouncementRouter } = require('../src/routes/announcementRoutes');
const notificationService = require('../src/services/notificationService');
const firestoreService = require('../src/services/firestoreService');

// --- fakes ----------------------------------------------------------------

function fakeUserStore(users = {}) {
  const reads = [];
  return {
    reads,
    collection(name) {
      return {
        doc(id) {
          reads.push({ name, id });
          return {
            async get() {
              const data = users[id];
              return { exists: data !== undefined, data: () => data };
            },
          };
        },
      };
    },
  };
}

function fakeMessaging() {
  const calls = [];
  return {
    calls,
    async subscribeToTopic(tokens, topic) {
      calls.push({ method: 'subscribeToTopic', tokens, topic });
    },
    async unsubscribeFromTopic(tokens, topic) {
      calls.push({ method: 'unsubscribeFromTopic', tokens, topic });
    },
  };
}

// --- local app with the real authorizePrivileged chain ---------------------

function makeApp({ uid = 'caller-1', role = 'student' } = {}) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { uid, role };
    next();
  });
  app.use('/announcements', authorizePrivileged, createAnnouncementRouter());
  app.use(errorHandler);
  return app;
}

async function withServer(app, fn) {
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function withRoute({ uid = 'caller-1', role = 'student', users = {} } = {}, fn) {
  const store = fakeUserStore(users);
  const messaging = fakeMessaging();
  __setCallerProfileReader(async (requestedUid) => ({
    uid: requestedUid,
    role,
    email: `${requestedUid}@example.test`,
    permissions: {},
  }));
  firestoreService.__setFirestoreProvider(() => store);
  notificationService.__setMessagingProvider(() => messaging);
  try {
    await withServer(makeApp({ uid, role }), (base) => fn({ base, store, messaging }));
  } finally {
    __resetCallerProfileReader();
    firestoreService.__resetFirestoreProvider();
    notificationService.__resetProviders();
  }
}

function postSubscribe(base, body) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  return fetch(`${base}/announcements/subscribe`, {
    method: 'POST',
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

function studentDoc(uid, tokens) {
  return { [uid]: { uid, role: 'student', fcm_tokens: tokens } };
}

// --- the subscription matrix ---------------------------------------------

test('a student subscribes only their own stored tokens, deduplicated', async () => {
  await withRoute(
    { uid: 'student-1', role: 'student', users: studentDoc('student-1', ['tok-a', 'tok-b', 'tok-a', 42, '']) },
    async ({ base, store, messaging }) => {
      const res = await postSubscribe(base, { subscribe: true });
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), {
        topic: 'announcements-all',
        subscribed_tokens: 2,
      });

      assert.equal(messaging.calls.length, 1);
      assert.deepEqual(messaging.calls[0], {
        method: 'subscribeToTopic',
        tokens: ['tok-a', 'tok-b'],
        topic: 'announcements-all',
      });

      // The body never chooses whose tokens are managed: only the caller doc.
      assert.deepEqual(store.reads, [{ name: 'users', id: 'student-1' }]);
    }
  );
});

test('1500 unique tokens are two SDK calls of 1000 and 500', async () => {
  const tokens = Array.from({ length: 1500 }, (_, i) => `tok-${i}`);
  await withRoute(
    { uid: 'student-1', role: 'student', users: studentDoc('student-1', tokens) },
    async ({ base, messaging }) => {
      const res = await postSubscribe(base, { subscribe: true });
      assert.equal(res.status, 200);
      assert.equal((await res.json()).subscribed_tokens, 1500);
      assert.equal(messaging.calls.length, 2);
      assert.equal(messaging.calls[0].tokens.length, 1000);
      assert.equal(messaging.calls[1].tokens.length, 500);
    }
  );
});

test('unsubscribe uses the matching SDK call and reports the same count', async () => {
  await withRoute(
    { uid: 'student-1', role: 'student', users: studentDoc('student-1', ['tok-a', 'tok-b']) },
    async ({ base, messaging }) => {
      const res = await postSubscribe(base, { subscribe: false });
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), {
        topic: 'announcements-all',
        subscribed_tokens: 2,
      });
      assert.equal(messaging.calls.length, 1);
      assert.equal(messaging.calls[0].method, 'unsubscribeFromTopic');
      assert.deepEqual(messaging.calls[0].tokens, ['tok-a', 'tok-b']);
    }
  );
});

test('an admin cannot subscribe but can unsubscribe', async () => {
  const users = { 'admin-1': { uid: 'admin-1', role: 'admin', fcm_tokens: ['tok-admin'] } };
  await withRoute({ uid: 'admin-1', role: 'admin', users }, async ({ base, messaging }) => {
    const refused = await postSubscribe(base, { subscribe: true });
    assert.equal(refused.status, 403);
    const body = await refused.json();
    assert.equal(body.error.code, 'ADMIN_NOT_SUBSCRIBED');
    assert.equal(messaging.calls.length, 0, 'the refusal must reach no messaging call');

    const allowed = await postSubscribe(base, { subscribe: false });
    assert.equal(allowed.status, 200);
    assert.equal((await allowed.json()).subscribed_tokens, 1);
    assert.equal(messaging.calls.length, 1);
    assert.equal(messaging.calls[0].method, 'unsubscribeFromTopic');
  });
});

test('a caller with no tokens is a 200 no-op', async () => {
  await withRoute(
    { uid: 'student-1', role: 'student', users: studentDoc('student-1', []) },
    async ({ base, messaging }) => {
      for (const subscribe of [true, false]) {
        const res = await postSubscribe(base, { subscribe });
        assert.equal(res.status, 200);
        assert.deepEqual(await res.json(), {
          topic: 'announcements-all',
          subscribed_tokens: 0,
        });
      }
      assert.equal(messaging.calls.length, 0);
    }
  );
});

test('the body shape is validated before any messaging', async () => {
  await withRoute(
    { uid: 'student-1', role: 'student', users: studentDoc('student-1', ['tok-a']) },
    async ({ base, messaging }) => {
      const cases = [
        [{ subscribe: 'yes' }, 'INVALID_SUBSCRIPTION'],
        [undefined, 'INVALID_SUBSCRIPTION'],
        [{ subscribe: true, uid: 'someone-else' }, 'INVALID_SUBSCRIPTION_FIELD'],
      ];
      for (const [body, code] of cases) {
        const res = await postSubscribe(base, body);
        assert.equal(res.status, 422, JSON.stringify(body));
        assert.equal((await res.json()).error.code, code);
      }
      assert.equal(messaging.calls.length, 0);
    }
  );
});

test('a messaging failure degrades to a 200 with zero subscribed tokens', async () => {
  const store = fakeUserStore(studentDoc('student-1', ['tok-a']));
  const failing = {
    async subscribeToTopic() {
      throw new Error('fcm topic down');
    },
    async unsubscribeFromTopic() {
      throw new Error('fcm topic down');
    },
  };
  __setCallerProfileReader(async (uid) => ({ uid, role: 'student', permissions: {} }));
  firestoreService.__setFirestoreProvider(() => store);
  notificationService.__setMessagingProvider(() => failing);
  const originalError = console.error;
  const logs = [];
  console.error = (...args) => logs.push(args);
  try {
    await withServer(makeApp({ uid: 'student-1', role: 'student' }), async (base) => {
      const res = await postSubscribe(base, { subscribe: true });
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), {
        topic: 'announcements-all',
        subscribed_tokens: 0,
      });
    });
  } finally {
    console.error = originalError;
    __resetCallerProfileReader();
    firestoreService.__resetFirestoreProvider();
    notificationService.__resetProviders();
  }
  assert.equal(logs.length, 1);
  const serialized = JSON.stringify(logs[0]);
  assert.ok(serialized.includes('fcm topic down'));
  assert.ok(!serialized.includes('tok-a'), 'the log must never contain a token');
});
