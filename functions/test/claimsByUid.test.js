'use strict';

// 06-02 Task 2 (TDD RED): role/document convergence and the last-admin guard.
// The real authorizePrivileged chain runs against a fake Firestore profile
// store, and the Auth SDK is injected, so no emulator, live project, network
// egress or credential is involved.

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { FieldValue, Timestamp } = require('firebase-admin/firestore');

const {
  ApiError,
  requireRole,
  authorizePrivileged,
  errorHandler,
} = require('../src/middleware');
const { createAuthRouter } = require('../src/routes/authRoutes');
const { createAdminRouter } = require('../src/routes/adminRoutes');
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
  let failAuditWrites = false;

  function snapshot(name, id) {
    const data = store[name] && Object.prototype.hasOwnProperty.call(store[name], id)
      ? store[name][id]
      : undefined;
    return { exists: data !== undefined, data: () => (data === undefined ? undefined : { ...data }) };
  }

  function commitSet(name, id, data) {
    store[name] = store[name] || {};
    const target = {};
    store[name][id] = applyPatch(target, data);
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
        if (name === 'audit_logs' && failAuditWrites) {
          throw new Error('audit backend unavailable');
        }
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
    if (state.order) {
      docs.sort((a, b) => {
        const av = a.data()[state.order.field];
        const bv = b.data()[state.order.field];
        const am = av && av.toMillis ? av.toMillis() : av;
        const bm = bv && bv.toMillis ? bv.toMillis() : bv;
        if (am !== bm) return state.order.direction === 'desc' ? bm - am : am - bm;
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      });
    }
    if (state.after) {
      const boundary = state.after.ts.toMillis ? state.after.ts.toMillis() : state.after.ts;
      docs = docs.filter((doc) => {
        const value = doc.data()[state.order.field];
        const millis = value && value.toMillis ? value.toMillis() : value;
        return millis < boundary || (millis === boundary && doc.id > state.after.docId);
      });
    }
    return { docs: docs.slice(0, state.limit) };
  }

  return {
    calls,
    store,
    setAuditWriteFailure(value) {
      failAuditWrites = value;
    },
    collection(name) {
      calls.push({ kind: 'collection', name });
      const query = queryOn(name);
      return { doc: (id) => docRef(name, id), ...query };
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

function fakeAuth(events = []) {
  const claimsWrites = [];
  const deleted = [];
  const unknownUids = new Set();
  const getUserCalls = [];
  return {
    claimsWrites,
    deleted,
    unknownUids,
    getUserCalls,
    async createUser({ email }) {
      return { uid: `auth-${email}`, email };
    },
    async updateUser() {},
    async deleteUser(uid) {
      deleted.push(uid);
      events.push('auth-delete');
    },
    async getUser(uid) {
      getUserCalls.push(uid);
      if (unknownUids.has(uid)) {
        throw Object.assign(new Error('no user record'), { code: 'auth/user-not-found' });
      }
      return { uid, email: `${uid}@example.test`, customClaims: {} };
    },
    async setCustomUserClaims(uid, claims) {
      claimsWrites.push({ uid, claims });
      events.push('claims');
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

// Token format `<uid>:<role>` models the claim state frozen at sign-in: after a
// demotion the old token keeps its admin role, exactly the stale-token case.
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
  app.use('/admin', requireRole(['admin']), authorizePrivileged, createAdminRouter());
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

function admin(uid, extra = {}) {
  return { uid, role: 'admin', email: `${uid}@example.test`, fcm_tokens: [], ...extra };
}

function auditRows(fake) {
  return Object.values(fake.store.audit_logs ?? {});
}

function successRows(fake) {
  return auditRows(fake).filter((row) => row.outcome === 'success');
}


// --- claims route: uid-only profile creation (13-02) ------------------------

test('a known Auth uid with no profile is created with the assigned role, audit and claim', async () => {
  const events = [];
  const fake = fakeFirestore({ users: { a1: admin('a1') } }, events);
  const auth = fakeAuth(events);
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      const res = await request(base, 'POST', '/auth/claims', 'a1:admin', {
        uid: 'new-user',
        role: 'teacher',
      });
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), {
        uid: 'new-user',
        role: 'teacher',
        tokenRefreshRequired: true,
        created: true,
      });

      const doc = fake.store.users['new-user'];
      assert.equal(doc.role, 'teacher');
      assert.equal(doc.email, 'new-user@example.test');
      assert.deepEqual(doc.fcm_tokens, []);
      assert.deepEqual(doc.assigned_products, []);
      assert.ok(doc.created_at);

      const rows = successRows(fake);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].action, AUDIT_ACTIONS.USER_CREATE);
      assert.equal(rows[0].target_id, 'new-user');
      assert.deepEqual(rows[0].summary, { role: 'teacher' });
      assert.equal(auth.claimsWrites.length, 1);
      assert.ok(
        events.lastIndexOf('tx-commit') < events.indexOf('claims'),
        'the claim is written after the document transaction'
      );
    })
  );
});

test('an admin can create a missing profile with the admin role', async () => {
  const events = [];
  const fake = fakeFirestore({ users: { a1: admin('a1') } }, events);
  const auth = fakeAuth(events);
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      const res = await request(base, 'POST', '/auth/claims', 'a1:admin', {
        uid: 'new-admin',
        role: 'admin',
      });
      assert.equal(res.status, 200);
      assert.equal(fake.store.users['new-admin'].role, 'admin');
      assert.equal(successRows(fake)[0].action, AUDIT_ACTIONS.USER_CREATE);
    })
  );
});

test('a repeat assignment of the same role is an update, not a second create', async () => {
  const events = [];
  const fake = fakeFirestore(
    { users: { a1: admin('a1'), u2: { uid: 'u2', email: 'u2@example.test', role: 'student' } } },
    events
  );
  const auth = fakeAuth(events);
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      const res = await request(base, 'POST', '/auth/claims', 'a1:admin', {
        uid: 'u2',
        role: 'student',
      });
      assert.equal(res.status, 200);
      assert.equal((await res.json()).created, false);
      assert.equal(Object.keys(fake.store.users).filter((id) => id === 'u2').length, 1);
      const rows = successRows(fake);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].action, AUDIT_ACTIONS.ROLE_CHANGE);
      assert.deepEqual(rows[0].summary, { from: 'student', to: 'student' });
    })
  );
});

test('an Auth target without an email is refused 422 with no writes', async () => {
  const events = [];
  const fake = fakeFirestore({ users: { a1: admin('a1') } }, events);
  const auth = fakeAuth(events);
  auth.getUser = async (uid) => ({ uid, email: undefined, customClaims: {} });
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      const res = await request(base, 'POST', '/auth/claims', 'a1:admin', {
        uid: 'no-email',
        role: 'teacher',
      });
      assert.equal(res.status, 422);
      assert.equal((await res.json()).error.code, 'INVALID_EMAIL');
      assert.equal(fake.store.users['no-email'], undefined);
      assert.equal(successRows(fake).length, 0);
      assert.equal(auth.claimsWrites.length, 0);
    })
  );
});

test('an invalid role is refused before any Auth read', async () => {
  const events = [];
  const fake = fakeFirestore({ users: { a1: admin('a1') } }, events);
  const auth = fakeAuth(events);
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      const res = await request(base, 'POST', '/auth/claims', 'a1:admin', {
        uid: 'target',
        role: 'superadmin',
      });
      assert.equal(res.status, 422);
      assert.equal((await res.json()).error.code, 'INVALID_ROLE');
      assert.deepEqual(auth.getUserCalls, []);
      assert.equal(successRows(fake).length, 0);
    })
  );
});

test('an empty uid is refused before any Auth read', async () => {
  const events = [];
  const fake = fakeFirestore({ users: { a1: admin('a1') } }, events);
  const auth = fakeAuth(events);
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      const res = await request(base, 'POST', '/auth/claims', 'a1:admin', {
        uid: '',
        role: 'teacher',
      });
      assert.equal(res.status, 422);
      assert.deepEqual(auth.getUserCalls, []);
    })
  );
});
