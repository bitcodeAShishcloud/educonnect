'use strict';

// 13-01 Task 1: first-sign-in provisioning.
// The real auth router runs against a fake Firestore transaction/query store and
// an injected fake Auth SDK, so no emulator, live project, network egress or
// credential is involved.

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { Timestamp } = require('firebase-admin/firestore');

const { ApiError, errorHandler } = require('../src/middleware');
const { createAuthRouter } = require('../src/routes/authRoutes');
const { AUDIT_ACTIONS } = require('../src/constants/auditActions');
const {
  __setFirestoreProvider,
  __resetFirestoreProvider,
  __setAuthProvider: __setFirestoreAuthProvider,
  __resetAuthProvider: __resetFirestoreAuthProvider,
} = require('../src/services/firestoreService');
const {
  __setAuthProvider: __setClaimsAuthProvider,
  __resetAuthProvider: __resetClaimsAuthProvider,
} = require('../src/services/claimsService');

function cloneStore(initial) {
  const store = {};
  for (const [collection, docs] of Object.entries(initial)) {
    store[collection] = {};
    for (const [id, data] of Object.entries(docs)) {
      store[collection][id] = { ...data };
    }
  }
  return store;
}

function applyPatch(target, patch) {
  for (const [key, value] of Object.entries(patch)) {
    const ctor = value && value.constructor ? value.constructor.name : '';
    if (ctor === 'DeleteTransform') {
      delete target[key];
    } else if (ctor === 'ServerTimestampTransform') {
      target[key] = Timestamp.now();
    } else {
      target[key] = value;
    }
  }
  return target;
}

function fakeFirestore(initial = {}, events = []) {
  const store = cloneStore(initial);
  const calls = [];
  let autoId = 0;

  function snapshot(name, id) {
    const data =
      store[name] && Object.prototype.hasOwnProperty.call(store[name], id)
        ? store[name][id]
        : undefined;
    return { exists: data !== undefined, data: () => (data === undefined ? undefined : { ...data }) };
  }

  function commitSet(name, id, data) {
    store[name] = store[name] || {};
    store[name][id] = applyPatch({}, data);
  }

  function commitUpdate(name, id, patch) {
    if (!store[name] || !store[name][id]) {
      throw new Error(`missing document ${name}/${id}`);
    }
    applyPatch(store[name][id], patch);
  }

  function docRef(name, id) {
    const docId = id === undefined ? `${name}-auto-${++autoId}` : id;
    return {
      _kind: 'doc',
      _name: name,
      _id: docId,
      async get() {
        calls.push({ kind: 'doc-get', name, id: docId });
        return snapshot(name, docId);
      },
      async set(data) {
        calls.push({ kind: 'set', name, id: docId, data });
        commitSet(name, docId, data);
      },
      async update(patch) {
        calls.push({ kind: 'doc-update', name, id: docId, patch });
        commitUpdate(name, docId, patch);
      },
      async delete() {
        calls.push({ kind: 'delete', name, id: docId });
        if (store[name]) delete store[name][docId];
      },
    };
  }

  function queryOn(name) {
    const state = { filters: [], order: null, limit: Infinity, after: null };
    const query = {
      _kind: 'query',
      _name: name,
      _state: state,
      where(field, op, value) {
        state.filters.push({ field, op, value });
        return query;
      },
      orderBy(field, direction) {
        state.order = { field, direction };
        return query;
      },
      startAfter(ts, docId) {
        state.after = { ts, docId };
        return query;
      },
      limit(n) {
        state.limit = n;
        return query;
      },
      async get() {
        calls.push({ kind: 'query-get', name, state: { ...state } });
        return evaluateQuery(name, state);
      },
    };
    return query;
  }

  function evaluateQuery(name, state) {
    let docs = Object.entries(store[name] || {}).map(([id, data]) => ({
      id,
      data: () => ({ ...data }),
    }));
    for (const filter of state.filters) {
      docs = docs.filter((doc) => doc.data()[filter.field] === filter.value);
    }
    return { docs: docs.slice(0, state.limit) };
  }

  return {
    calls,
    store,
    collection(name) {
      calls.push({ kind: 'collection', name });
      return { doc: (id) => docRef(name, id), ...queryOn(name) };
    },
    async runTransaction(updateFunction) {
      calls.push({ kind: 'runTransaction' });
      const pending = [];
      const tx = {
        async get(ref) {
          if (ref && ref._kind === 'query') {
            calls.push({ kind: 'tx-query-get', name: ref._name, state: { ...ref._state } });
            return evaluateQuery(ref._name, ref._state);
          }
          calls.push({ kind: 'tx-get', name: ref._name, id: ref._id });
          return snapshot(ref._name, ref._id);
        },
        set(ref, data) {
          calls.push({ kind: 'tx-set', name: ref._name, id: ref._id, data });
          pending.push(() => commitSet(ref._name, ref._id, data));
        },
        update(ref, data) {
          calls.push({ kind: 'tx-update', name: ref._name, id: ref._id, data });
          pending.push(() => commitUpdate(ref._name, ref._id, data));
        },
        delete(ref) {
          calls.push({ kind: 'tx-delete', name: ref._name, id: ref._id });
          pending.push(() => {
            if (store[ref._name]) delete store[ref._name][ref._id];
          });
        },
      };
      const result = await updateFunction(tx);
      for (const commit of pending) commit();
      events.push('tx-commit');
      return result;
    },
  };
}

function fakeAuth(initialUsers = {}, events = []) {
  const users = new Map(Object.entries(initialUsers));
  const claimsWrites = [];
  return {
    users,
    claimsWrites,
    async getUser(uid) {
      const record = users.get(uid);
      if (!record) {
        throw Object.assign(new Error('no user record'), { code: 'auth/user-not-found' });
      }
      return record;
    },
    async setCustomUserClaims(uid, claims) {
      claimsWrites.push({ uid, claims: { ...claims } });
      events.push('claims');
    },
    async createUser() {
      throw new Error('createUser is not expected in bootstrap tests');
    },
    async updateUser() {},
    async deleteUser() {},
    async getUserByEmail() {
      throw new Error('getUserByEmail is not expected in bootstrap tests');
    },
  };
}

function withProviders(fake, auth, fn) {
  __setFirestoreProvider(() => fake);
  __setFirestoreAuthProvider(() => auth);
  __setClaimsAuthProvider(() => auth);
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      __resetFirestoreProvider();
      __resetFirestoreAuthProvider();
      __resetClaimsAuthProvider();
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

function request(base, method, path, token, body) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return fetch(`${base}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

function googleUser(uid, email, extra = {}) {
  return {
    uid,
    email,
    emailVerified: true,
    displayName: 'Google User',
    providerData: [{ providerId: 'google.com' }],
    customClaims: {},
    ...extra,
  };
}

function passwordUser(uid, email) {
  return {
    uid,
    email,
    emailVerified: true,
    providerData: [{ providerId: 'password' }],
    customClaims: {},
  };
}

function auditRows(fake) {
  return Object.values(fake.store.audit_logs ?? {});
}

test('a verified first-time Google user gets one student profile, audit row and claim', async () => {
  const events = [];
  const fake = fakeFirestore({}, events);
  const auth = fakeAuth({ g1: googleUser('g1', 'g1@example.test') }, events);
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      const res = await request(base, 'POST', '/auth/bootstrap', 'g1:undefined');
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), {
        uid: 'g1',
        role: 'student',
        provisioned: true,
        tokenRefreshRequired: true,
      });

      assert.equal(fake.store.users.g1.role, 'student');
      assert.equal(fake.store.users.g1.email, 'g1@example.test');
      assert.equal(fake.store.users.g1.name, 'Google User');
      assert.deepEqual(fake.store.users.g1.fcm_tokens, []);
      assert.deepEqual(fake.store.users.g1.assigned_products, []);
      assert.ok(fake.store.users.g1.created_at);

      const rows = auditRows(fake);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].action, AUDIT_ACTIONS.USER_CREATE);
      assert.equal(rows[0].target_id, 'g1');
      assert.deepEqual(rows[0].summary, { role: 'student' });
      assert.equal(auth.claimsWrites.length, 1);
      assert.ok(
        events.lastIndexOf('tx-commit') < events.indexOf('claims'),
        'the claim is written only after the document transaction commits'
      );
    })
  );
});

test('a second bootstrap call is a no-op returning the existing role', async () => {
  const events = [];
  const fake = fakeFirestore({}, events);
  const auth = fakeAuth({ g1: googleUser('g1', 'g1@example.test') }, events);
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      assert.equal((await request(base, 'POST', '/auth/bootstrap', 'g1:x')).status, 200);
      const docWrites = fake.calls.filter((c) => c.kind === 'tx-set').length;
      const claimWrites = auth.claimsWrites.length;
      const audits = auditRows(fake).length;

      const second = await request(base, 'POST', '/auth/bootstrap', 'g1:x');
      assert.equal(second.status, 200);
      assert.deepEqual(await second.json(), { uid: 'g1', role: 'student', provisioned: false });
      assert.equal(fake.calls.filter((c) => c.kind === 'tx-set').length, docWrites);
      assert.equal(auth.claimsWrites.length, claimWrites);
      assert.equal(auditRows(fake).length, audits);
    })
  );
});

test('a verified non-Google user without a profile stays pending with no writes', async () => {
  const events = [];
  const fake = fakeFirestore({}, events);
  const auth = fakeAuth({ p1: passwordUser('p1', 'p1@example.test') }, events);
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      const res = await request(base, 'POST', '/auth/bootstrap', 'p1:x');
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { uid: 'p1', role: null, provisioned: false });
      assert.equal(fake.store.users?.p1, undefined);
      assert.equal(auditRows(fake).length, 0);
      assert.equal(auth.claimsWrites.length, 0);
    })
  );
});

test('an unverified Google user is refused 403 EMAIL_NOT_VERIFIED with no writes', async () => {
  const events = [];
  const fake = fakeFirestore({}, events);
  const auth = fakeAuth(
    { g1: googleUser('g1', 'g1@example.test', { emailVerified: false }) },
    events
  );
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      const res = await request(base, 'POST', '/auth/bootstrap', 'g1:x');
      assert.equal(res.status, 403);
      assert.equal((await res.json()).error.code, 'EMAIL_NOT_VERIFIED');
      assert.equal(fake.store.users?.g1, undefined);
      assert.equal(auditRows(fake).length, 0);
      assert.equal(auth.claimsWrites.length, 0);
    })
  );
});

test('a Google email already used by another profile is refused 409 USER_EXISTS', async () => {
  const events = [];
  const fake = fakeFirestore(
    { users: { old: { uid: 'old', email: 'shared@example.test', role: 'teacher' } } },
    events
  );
  const auth = fakeAuth({ g1: googleUser('g1', 'shared@example.test') }, events);
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      const res = await request(base, 'POST', '/auth/bootstrap', 'g1:x');
      assert.equal(res.status, 409);
      assert.equal((await res.json()).error.code, 'USER_EXISTS');
      assert.equal(fake.store.users?.g1, undefined);
      assert.equal(Object.keys(fake.store.users).length, 1);
      assert.equal(auditRows(fake).length, 0);
      assert.equal(auth.claimsWrites.length, 0);
      assert.ok(
        fake.calls.some((c) => c.kind === 'tx-query-get' && c.name === 'users'),
        'the duplicate email is checked inside the transaction'
      );
    })
  );
});

test('an existing teacher profile is returned unchanged by bootstrap', async () => {
  const events = [];
  const fake = fakeFirestore(
    { users: { t1: { uid: 't1', email: 't1@example.test', role: 'teacher' } } },
    events
  );
  const auth = fakeAuth({ t1: googleUser('t1', 't1@example.test') }, events);
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      const res = await request(base, 'POST', '/auth/bootstrap', 't1:x');
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { uid: 't1', role: 'teacher', provisioned: false });
      assert.equal(fake.store.users.t1.role, 'teacher');
      assert.equal(auth.claimsWrites.length, 0);
      assert.equal(auditRows(fake).length, 0);
    })
  );
});

test('the request body never decides the role or the target', async () => {
  const events = [];
  const fake = fakeFirestore({}, events);
  const auth = fakeAuth({ g1: googleUser('g1', 'g1@example.test') }, events);
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      const res = await request(base, 'POST', '/auth/bootstrap', 'g1:x', {
        role: 'admin',
        uid: 'victim',
      });
      assert.equal(res.status, 200);
      assert.equal(fake.store.users.g1.role, 'student');
      assert.equal(fake.store.users.victim, undefined);
    })
  );
});

test('bootstrap requires a bearer token', async () => {
  const fake = fakeFirestore({}, []);
  const auth = fakeAuth({ g1: googleUser('g1', 'g1@example.test') }, []);
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      const res = await request(base, 'POST', '/auth/bootstrap');
      assert.equal(res.status, 401);
      assert.equal(fake.store.users?.g1, undefined);
    })
  );
});
