'use strict';

// 13-01 Task 2: GET /auth/me provider projection.
// Real router + fake Firestore document store + injected fake Auth record.

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const { ApiError, errorHandler } = require('../src/middleware');
const {
  createAuthRouter,
  ALLOWED_PROVIDER_IDS,
  projectProviders,
} = require('../src/routes/authRoutes');
const {
  __setFirestoreProvider,
  __resetFirestoreProvider,
  __setAuthProvider,
  __resetAuthProvider,
} = require('../src/services/firestoreService');

function fakeFirestore(initial = {}) {
  const store = JSON.parse(JSON.stringify(initial));
  return {
    store,
    collection(name) {
      return {
        doc(id) {
          return {
            async get() {
              const data = store[name]?.[id];
              return {
                exists: data !== undefined,
                data: () => (data === undefined ? undefined : { ...data }),
              };
            },
          };
        },
      };
    },
  };
}

function fakeAuth(record) {
  return {
    async getUser(uid) {
      if (!record) {
        throw Object.assign(new Error('no user record'), { code: 'auth/user-not-found' });
      }
      return { uid, ...record };
    },
  };
}

function withProviders(fake, auth, fn) {
  __setFirestoreProvider(() => fake);
  __setAuthProvider(() => auth);
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      __resetFirestoreProvider();
      __resetAuthProvider();
    });
}

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const token = /^Bearer\s+(\S+)$/i.exec(req.get('Authorization') || '')?.[1];
    if (!token) return next(new ApiError('UNAUTHENTICATED', 401, 'Missing token'));
    const [uid, role] = token.split(':');
    req.user = { uid, role };
    return next();
  });
  app.use(createAuthRouter());
  app.use(errorHandler);
  return app;
}

async function withServer(fn) {
  const server = await new Promise((resolve) => {
    const instance = makeApp().listen(0, '127.0.0.1', () => resolve(instance));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function getMe(base, token = 'u1:student') {
  return fetch(`${base}/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
}

test('projectProviders keeps only the allow-list, in canonical order, deduplicated', () => {
  assert.deepEqual(ALLOWED_PROVIDER_IDS, ['password', 'google.com']);
  assert.deepEqual(
    projectProviders({
      providerData: [{ providerId: 'google.com' }, { providerId: 'password' }],
    }),
    ['password', 'google.com']
  );
  assert.deepEqual(
    projectProviders({
      providerData: [
        { providerId: 'facebook.com' },
        { providerId: 'google.com' },
        { providerId: 'google.com' },
      ],
    }),
    ['google.com']
  );
  assert.deepEqual(projectProviders({ providerData: [] }), []);
  assert.deepEqual(projectProviders(null), []);
});

test('/auth/me returns email, providers and permissions from the fixed projection', async () => {
  const fake = fakeFirestore({
    users: { u1: { uid: 'u1', email: 'profile@example.test', permissions: { createExams: true } } },
  });
  const auth = fakeAuth({
    email: 'auth@example.test',
    displayName: 'Private Name',
    providerData: [{ providerId: 'google.com' }, { providerId: 'password' }],
  });
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      const res = await getMe(base);
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.deepEqual(body, {
        uid: 'u1',
        role: 'student',
        email: 'profile@example.test',
        providers: ['password', 'google.com'],
        permissions: { createExams: true },
      });
      const raw = JSON.stringify(body);
      assert.ok(!raw.includes('facebook.com'));
      assert.ok(!raw.includes('Private Name'));
    })
  );
});

test('/auth/me filters unknown providers and deduplicates', async () => {
  const fake = fakeFirestore({ users: {} });
  const auth = fakeAuth({
    email: 'auth@example.test',
    providerData: [
      { providerId: 'facebook.com' },
      { providerId: 'google.com' },
      { providerId: 'google.com' },
    ],
  });
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      const body = await (await getMe(base)).json();
      assert.deepEqual(body.providers, ['google.com']);
      assert.ok(!JSON.stringify(body).includes('facebook.com'));
    })
  );
});

test('/auth/me treats an empty or absent providerData as no providers', async () => {
  for (const providerData of [[], undefined]) {
    const fake = fakeFirestore({ users: {} });
    const auth = fakeAuth({ email: 'auth@example.test', providerData });
    await withProviders(fake, auth, () =>
      withServer(async (base) => {
        assert.deepEqual((await (await getMe(base)).json()).providers, []);
      })
    );
  }
});

test('/auth/me degrades to providers: [] when the Auth record is gone', async () => {
  const fake = fakeFirestore({ users: { u1: { uid: 'u1', email: 'profile@example.test' } } });
  await withProviders(fake, fakeAuth(null), () =>
    withServer(async (base) => {
      const res = await getMe(base);
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.deepEqual(body.providers, []);
      assert.equal(body.email, 'profile@example.test');
    })
  );
});

test('/auth/me email falls back to Auth then null', async () => {
  const cases = [
    [{ users: { u1: { uid: 'u1' } } }, { email: 'auth@example.test' }, 'auth@example.test'],
    [{ users: { u1: { uid: 'u1' } } }, {}, null],
    [{ users: { u1: { uid: 'u1', email: 'profile@example.test' } } }, {}, 'profile@example.test'],
  ];
  for (const [store, authRecord, expected] of cases) {
    const fake = fakeFirestore(store);
    const auth = fakeAuth(authRecord);
    await withProviders(fake, auth, () =>
      withServer(async (base) => {
        assert.equal((await (await getMe(base)).json()).email, expected);
      })
    );
  }
});

test('/auth/me still requires a bearer token', async () => {
  const fake = fakeFirestore({ users: {} });
  await withProviders(fake, fakeAuth({}), () =>
    withServer(async (base) => {
      const res = await fetch(`${base}/auth/me`);
      assert.equal(res.status, 401);
    })
  );
});
