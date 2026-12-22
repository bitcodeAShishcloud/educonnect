'use strict';

// 13-02 Task 2: duplicate-email refusal on POST /admin/users.
// Real admin router + fake Firestore transaction store + injected fake Auth.

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { Timestamp } = require('firebase-admin/firestore');

const { ApiError, requireRole, errorHandler } = require('../src/middleware');
const { createAdminRouter } = require('../src/routes/adminRoutes');
const { AUDIT_ACTIONS } = require('../src/constants/auditActions');
const {
  __setFirestoreProvider,
  __resetFirestoreProvider,
  __setAuthProvider,
  __resetAuthProvider,
} = require('../src/services/firestoreService');
const {
  __setAuthProvider: __setClaimsAuthProvider,
  __resetAuthProvider: __resetClaimsAuthProvider,
} = require('../src/services/claimsService');

function userNotFound() {
  return Object.assign(new Error('no user record'), { code: 'auth/user-not-found' });
}

function emailExists() {
  return Object.assign(new Error('email exists'), { code: 'auth/email-already-exists' });
}

function applyPatch(target, patch) {
  for (const [key, value] of Object.entries(patch)) {
    const ctor = value && value.constructor ? value.constructor.name : '';
    if (ctor === 'DeleteTransform') delete target[key];
    else if (ctor === 'ServerTimestampTransform') target[key] = Timestamp.now();
    else target[key] = value;
  }
  return target;
}

function fakeFirestore() {
  const store = {};
  let autoId = 0;

  function snapshot(name, id) {
    const data = store[name]?.[id];
    return { exists: data !== undefined, data: () => (data === undefined ? undefined : { ...data }) };
  }

  function commitSet(name, id, data) {
    store[name] = store[name] || {};
    store[name][id] = applyPatch({}, data);
  }

  function docRef(name, id) {
    const docId = id === undefined ? `${name}-auto-${++autoId}` : id;
    return {
      _kind: 'doc',
      _name: name,
      _id: docId,
      async get() {
        return snapshot(name, docId);
      },
      async set(data) {
        commitSet(name, docId, data);
      },
      async update(patch) {
        applyPatch(store[name][docId], patch);
      },
      async delete() {
        if (store[name]) delete store[name][docId];
      },
    };
  }

  return {
    store,
    collection(name) {
      return { doc: (id) => docRef(name, id) };
    },
    async runTransaction(fn) {
      const pending = [];
      const tx = {
        async get(ref) {
          return snapshot(ref._name, ref._id);
        },
        set(ref, data) {
          pending.push(() => commitSet(ref._name, ref._id, data));
        },
        update(ref, data) {
          pending.push(() => applyPatch(store[ref._name][ref._id], data));
        },
        delete(ref) {
          pending.push(() => {
            if (store[ref._name]) delete store[ref._name][ref._id];
          });
        },
      };
      const result = await fn(tx);
      for (const commit of pending) commit();
      return result;
    },
  };
}

function fakeAuth(initialUsers = []) {
  const byEmail = new Map(initialUsers.map((u) => [u.email, u]));
  const byUid = new Map(initialUsers.map((u) => [u.uid, u]));
  const calls = [];
  const emailLookupQueue = [];
  let createError = null;
  return {
    calls,
    byEmail,
    emailLookupQueue,
    setCreateError(error) {
      createError = error;
    },
    async createUser({ email, displayName }) {
      calls.push({ kind: 'createUser', email, displayName });
      if (createError) throw createError;
      const record = { uid: `auth-${email}`, email };
      byEmail.set(email, record);
      byUid.set(record.uid, record);
      return record;
    },
    async updateUser() {},
    async deleteUser() {},
    async getUser(uid) {
      calls.push({ kind: 'getUser', uid });
      const record = byUid.get(uid);
      if (!record) throw userNotFound();
      return { ...record, customClaims: {} };
    },
    async getUserByEmail(email) {
      calls.push({ kind: 'getUserByEmail', email });
      if (emailLookupQueue.length > 0) {
        const next = emailLookupQueue.shift();
        if (next instanceof Error) throw next;
        if (next) return next;
      }
      const record = byEmail.get(email);
      if (!record) throw userNotFound();
      return record;
    },
    async setCustomUserClaims(uid, claims) {
      calls.push({ kind: 'setClaims', uid, claims });
    },
  };
}

function withProviders(fake, auth, fn) {
  __setFirestoreProvider(() => fake);
  __setAuthProvider(() => auth);
  __setClaimsAuthProvider(() => auth);
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      __resetFirestoreProvider();
      __resetAuthProvider();
      __resetClaimsAuthProvider();
    });
}

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const token = /^Bearer\s+(\S+)$/i.exec(req.get('Authorization') || '')?.[1];
    if (!token) return next(new ApiError('UNAUTHENTICATED', 401, 'Missing token'));
    req.user = { uid: 'a1', role: 'admin' };
    return next();
  });
  app.use('/admin', requireRole(['admin']), createAdminRouter());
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

function createUser(base, body) {
  return fetch(`${base}/admin/users`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer a1:admin',
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

function auditRows(fake) {
  return Object.values(fake.store.audit_logs ?? {});
}

test('an existing Auth email is refused 409 USER_EXISTS with the uid and no side effects', async () => {
  const fake = fakeFirestore();
  const auth = fakeAuth([
    { uid: 'auth-taken', email: 'taken@example.test', customClaims: {} },
  ]);
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      const res = await createUser(base, { email: 'taken@example.test', role: 'teacher' });
      assert.equal(res.status, 409);
      const body = await res.json();
      assert.equal(body.error.code, 'USER_EXISTS');
      assert.deepEqual(body.error.details, { uid: 'auth-taken' });

      assert.ok(!auth.calls.some((call) => call.kind === 'createUser'));
      assert.equal(Object.keys(fake.store.users ?? {}).length, 0);
      assert.equal(auditRows(fake).length, 0);
    })
  );
});

test('a fresh email still creates the account and audits exactly once', async () => {
  const fake = fakeFirestore();
  const auth = fakeAuth();
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      const res = await createUser(base, { email: 'fresh@example.test', role: 'teacher' });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.email, 'fresh@example.test');
      assert.equal(body.role, 'teacher');
      assert.ok(fake.store.users["auth-fresh@example.test"]);
      const rows = auditRows(fake);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].action, AUDIT_ACTIONS.USER_CREATE);
      assert.deepEqual(rows[0].summary, { role: 'teacher' });
    })
  );
});

test('a create race maps auth/email-already-exists to 409 with the raced uid', async () => {
  const fake = fakeFirestore();
  const auth = fakeAuth();
  // Precheck misses, createUser throws, follow-up lookup finds the winner.
  auth.emailLookupQueue.push(null, { uid: 'auth-race', email: 'race@example.test' });
  auth.setCreateError(emailExists());
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      const res = await createUser(base, { email: 'race@example.test', role: 'student' });
      assert.equal(res.status, 409);
      const body = await res.json();
      assert.equal(body.error.code, 'USER_EXISTS');
      assert.deepEqual(body.error.details, { uid: 'auth-race' });
      assert.equal(auditRows(fake).length, 0);
    })
  );
});

test('a create race with a failing follow-up lookup is 409 without details', async () => {
  const fake = fakeFirestore();
  const auth = fakeAuth();
  auth.emailLookupQueue.push(null, userNotFound());
  auth.setCreateError(emailExists());
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      const res = await createUser(base, { email: 'race2@example.test', role: 'student' });
      assert.equal(res.status, 409);
      const body = await res.json();
      assert.equal(body.error.code, 'USER_EXISTS');
      assert.equal(Object.prototype.hasOwnProperty.call(body.error, 'details'), false);
      assert.equal(auditRows(fake).length, 0);
    })
  );
});

test('invalid input is refused before any Auth lookup', async () => {
  const fake = fakeFirestore();
  const auth = fakeAuth();
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      const badRole = await createUser(base, { email: 'x@example.test', role: 'superadmin' });
      assert.equal(badRole.status, 422);
      const badEmail = await createUser(base, { email: '', role: 'teacher' });
      assert.equal(badEmail.status, 422);
      assert.ok(!auth.calls.some((call) => call.kind === 'getUserByEmail'));
    })
  );
});
