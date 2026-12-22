'use strict';

// 06-02 Task 1 (TDD RED): every shipped admin mutation writes exactly one
// audit entry inside its Firestore transaction. Unit-style: a fake Firestore
// with a runTransaction retry seam, fake Auth and messaging providers, and a
// local Express app carrying the same mount-time requireRole guard as app.js.
// No emulator, live project, network egress or credential is involved.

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
  __setAuthProvider: __setFirestoreAuthProvider,
  __resetAuthProvider: __resetFirestoreAuthProvider,
} = require('../src/services/firestoreService');
const {
  __setAuthProvider: __setClaimsAuthProvider,
  __resetAuthProvider: __resetClaimsAuthProvider,
} = require('../src/services/claimsService');
const notificationService = require('../src/services/notificationService');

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

function materialize(data) {
  const out = {};
  return applyPatch(out, data);
}

function fakeFirestore(initial = {}) {
  const store = cloneStore(initial);
  const calls = [];
  let retryHook = null;
  let autoId = 0;

  function snapshot(name, id) {
    const data = store[name] && Object.prototype.hasOwnProperty.call(store[name], id)
      ? store[name][id]
      : undefined;
    return { exists: data !== undefined, data: () => (data === undefined ? undefined : { ...data }) };
  }

  function commitSet(name, id, data) {
    store[name] = store[name] || {};
    store[name][id] = materialize(data);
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
    setRetryHook(fn) {
      retryHook = fn;
    },
    collection(name) {
      calls.push({ kind: 'collection', name });
      const query = queryOn(name);
      return { doc: (id) => docRef(name, id), ...query };
    },
    async runTransaction(updateFunction) {
      calls.push({ kind: 'runTransaction' });
      let result;
      // Emulate Firestore's callback retry: the first attempt's writes are
      // discarded and the callback runs again against current state.
      for (let attempt = 0; attempt < 2; attempt += 1) {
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
        result = await updateFunction(tx);
        if (attempt === 0 && retryHook) {
          const hook = retryHook;
          retryHook = null;
          hook();
          continue;
        }
        for (const commit of pending) commit();
        break;
      }
      return result;
    },
  };
}

function fakeAuth() {
  const calls = [];
  let counter = 0;
  return {
    calls,
    async createUser({ email, displayName }) {
      const uid = `auth-uid-${++counter}`;
      calls.push({ kind: 'create', uid, email, displayName });
      return { uid, email };
    },
    async updateUser(uid, fields) {
      calls.push({ kind: 'update', uid, fields });
    },
    async deleteUser(uid) {
      calls.push({ kind: 'delete', uid });
    },
    async getUser(uid) {
      return { uid, customClaims: {} };
    },
    async getUserByEmail(email) {
      // No pre-existing Auth account for the seeded emails: the duplicate
      // precheck misses and the create proceeds.
      const err = new Error(`no user record for ${email}`);
      err.code = 'auth/user-not-found';
      throw err;
    },
    async setCustomUserClaims(uid, claims) {
      calls.push({ kind: 'claims', uid, claims });
    },
  };
}

function withProviders(fake, auth, fn) {
  __setFirestoreProvider(() => fake);
  __setFirestoreAuthProvider(() => auth);
  __setClaimsAuthProvider(() => auth);
  notificationService.__setFirestoreProvider(() => fake);
  notificationService.__setMessagingProvider(() => ({
    async sendEachForMulticast(message) {
      return { responses: message.tokens.map(() => ({ success: true })) };
    },
  }));
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      __resetFirestoreProvider();
      __resetFirestoreAuthProvider();
      __resetClaimsAuthProvider();
      notificationService.__resetProviders();
    });
}

function makeApp() {
  const app = express();
  app.use(express.json());
  // Stand-in for authenticate() + authorizePrivileged(): the same contract,
  // req.user from the token and req.caller from the fresh profile read.
  app.use((req, _res, next) => {
    const token = /^Bearer\s+(\S+)$/i.exec(req.get('Authorization') || '')?.[1];
    if (!token) return next(new ApiError('UNAUTHENTICATED', 401, 'Missing token'));
    const role = token === 'admin-token' ? 'admin' : 'student';
    const uid = `${role}-1`;
    req.user = { uid, role };
    req.caller = { uid, role, email: `${role}@example.test`, permissions: {} };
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

function seeded(extra = {}) {
  return fakeFirestore({
    users: {
      u1: {
        uid: 'u1',
        role: 'student',
        email: 'u1@example.test',
        fcm_tokens: [],
        assigned_products: [],
      },
      t1: {
        uid: 't1',
        role: 'teacher',
        email: 't1@example.test',
        fcm_tokens: [],
        assigned_products: [],
      },
      ...(extra.users ?? {}),
    },
    classes: {
      c1: {
        class_id: 'c1',
        batch_name: 'Batch A',
        teacher_id: 't1',
        student_ids: ['u1'],
        created_at: 'server-time',
      },
    },
    ...(extra.collections ?? {}),
  });
}

function auditRows(fake) {
  return Object.values(fake.store.audit_logs ?? {});
}

function assertNoForbiddenSummaryContent(fake) {
  const forbidden = ['fcm_tokens', 'jitsi_room_name', 'correct_option_index', 'marks_obtained'];
  for (const row of auditRows(fake)) {
    const summary = JSON.stringify(row.summary ?? {});
    assert.ok(!summary.includes('@'), `summary must not contain an email: ${summary}`);
    for (const term of forbidden) {
      assert.ok(!summary.includes(term), `summary must not contain ${term}: ${summary}`);
    }
  }
}

// The seven shipped mutation routes, their success request and the one audit
// action code each must write.
const MUTATIONS = [
  {
    name: 'POST /admin/users',
    action: AUDIT_ACTIONS.USER_CREATE,
    run: (base) => request(base, 'POST', '/admin/users', 'admin-token', {
      email: 'new@example.test',
      role: 'teacher',
      name: 'New Teacher',
    }),
    rejection: (base) => request(base, 'POST', '/admin/users', 'admin-token', {
      email: 'new@example.test',
      role: 'superadmin',
    }),
  },
  {
    name: 'PATCH /admin/users/:uid',
    action: AUDIT_ACTIONS.USER_UPDATE,
    run: (base) => request(base, 'PATCH', '/admin/users/u1', 'admin-token', { name: 'Renamed' }),
    rejection: (base) => request(base, 'PATCH', '/admin/users/u1', 'admin-token', { role: 'admin' }),
  },
  {
    name: 'DELETE /admin/users/:uid',
    action: AUDIT_ACTIONS.USER_DELETE,
    run: (base) => request(base, 'DELETE', '/admin/users/u1', 'admin-token'),
    rejection: (base) => request(base, 'DELETE', '/admin/users/ghost', 'admin-token'),
  },
  {
    name: 'POST /admin/classes',
    action: AUDIT_ACTIONS.CLASS_CREATE,
    run: (base) => request(base, 'POST', '/admin/classes', 'admin-token', {
      class_id: 'c2',
      batch_name: 'Batch B',
      teacher_id: 't1',
      student_ids: ['u1'],
    }),
    rejection: (base) => request(base, 'POST', '/admin/classes', 'admin-token', {
      class_id: 'c2',
      teacher_id: 't1',
      student_ids: [],
    }),
  },
  {
    name: 'PATCH /admin/classes/:classId',
    action: AUDIT_ACTIONS.CLASS_UPDATE,
    run: (base) => request(base, 'PATCH', '/admin/classes/c1', 'admin-token', {
      batch_name: 'Batch A2',
    }),
    rejection: (base) => request(base, 'PATCH', '/admin/classes/c1', 'admin-token', {
      created_at: 'client-time',
    }),
  },
  {
    name: 'DELETE /admin/classes/:classId',
    // The hard delete is retired: DELETE is the archive alias and emits the
    // single class.archive claim entry ([Route shapes], [class.delete audit]).
    action: AUDIT_ACTIONS.CLASS_ARCHIVE,
    run: (base) => request(base, 'DELETE', '/admin/classes/c1', 'admin-token'),
    rejection: (base) => request(base, 'DELETE', '/admin/classes/ghost', 'admin-token'),
  },
  {
    name: 'POST /admin/products/assign',
    action: AUDIT_ACTIONS.PRODUCT_ASSIGN,
    run: (base) => request(base, 'POST', '/admin/products/assign', 'admin-token', {
      email: 'u1@example.test',
      product: 'pro-pack',
    }),
    rejection: (base) => request(base, 'POST', '/admin/products/assign', 'admin-token', {
      email: 'ghost@example.test',
      product: 'pro-pack',
    }),
  },
];

for (const mutation of MUTATIONS) {
  test(`${mutation.name} writes exactly one ${mutation.action} audit entry on success`, async () => {
    const fake = seeded();
    const auth = fakeAuth();
    await withProviders(fake, auth, () =>
      withServer(async (base) => {
        const res = await mutation.run(base);
        assert.equal(res.status, 200, `${mutation.name} must succeed`);

        const rows = auditRows(fake);
        assert.equal(rows.length, 1, `${mutation.name} must write exactly one audit row`);
        assert.equal(rows[0].action, mutation.action);
        assert.equal(rows[0].actor_uid, 'admin-1');
        assert.equal(rows[0].actor_role, 'admin');
        assert.equal(rows[0].outcome, 'success');
        assert.ok(rows[0].created_at instanceof Timestamp);
        assertNoForbiddenSummaryContent(fake);
      })
    );
  });

  test(`${mutation.name} writes no audit entry when the request is rejected`, async () => {
    const fake = seeded();
    const auth = fakeAuth();
    await withProviders(fake, auth, () =>
      withServer(async (base) => {
        const res = await mutation.rejection(base);
        assert.ok(res.status === 404 || res.status === 422, 'the rejection must be 404 or 422');
        assert.equal(auditRows(fake).length, 0, 'a rejected request must not be audited');
      })
    );
  });
}

test('a forced transaction retry still writes exactly one class.update audit entry', async () => {
  const fake = seeded();
  const auth = fakeAuth();
  fake.setRetryHook(() => {
    // A concurrent writer changes the document between the two attempts.
    fake.store.classes.c1.batch_name = 'Concurrent Batch';
  });

  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      const res = await request(base, 'PATCH', '/admin/classes/c1', 'admin-token', {
        batch_name: 'Retried Batch',
      });
      assert.equal(res.status, 200);
      const rows = auditRows(fake).filter((row) => row.action === AUDIT_ACTIONS.CLASS_UPDATE);
      assert.equal(rows.length, 1, 'a retried transaction must commit exactly one audit row');
    })
  );
});

test('product assignment notifies only after the audit transaction commits', async () => {
  const fake = seeded();
  const auth = fakeAuth();
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      const res = await request(base, 'POST', '/admin/products/assign', 'admin-token', {
        email: 'u1@example.test',
        product: 'pro-pack',
      });
      assert.equal(res.status, 200);

      const txIndex = fake.calls.findIndex((call) => call.kind === 'runTransaction');
      const notifyReadIndex = fake.calls.findLastIndex(
        (call) => call.kind === 'doc-get' && call.name === 'users' && call.id === 'u1'
      );
      assert.ok(txIndex >= 0, 'the assignment must run in a transaction');
      assert.ok(notifyReadIndex > txIndex, 'notifyUser must read the user after the commit');
    })
  );
});

test('an unauthenticated or non-admin caller cannot reach a mutation', async () => {
  const fake = seeded();
  const auth = fakeAuth();
  await withProviders(fake, auth, () =>
    withServer(async (base) => {
      assert.equal((await request(base, 'POST', '/admin/users', undefined, {})).status, 401);
      assert.equal(
        (await request(base, 'POST', '/admin/users', 'student-token', { email: 'x@example.test', role: 'teacher' })).status,
        403
      );
      assert.equal(auditRows(fake).length, 0);
    })
  );
});
