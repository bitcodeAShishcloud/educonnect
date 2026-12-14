'use strict';

// 06-01 Task 1 (TDD RED): the end-to-end permission flip through the admin
// route, the permission service transaction, audit_logs and the admin audit
// projection. Unit-style: a fake Firestore with a runTransaction retry seam and
// a local Express app carrying the same mount-time requireRole guard as
// app.js. No emulator, live project, network egress or credential is involved.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { Timestamp } = require('firebase-admin/firestore');

const { ApiError, requireRole, errorHandler } = require('../src/middleware');
const { createAdminRouter } = require('../src/routes/adminRoutes');
const {
  __setFirestoreProvider,
  __resetFirestoreProvider,
} = require('../src/services/firestoreService');

const RETENTION_MS = 180 * 24 * 60 * 60 * 1000;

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

function fakeFirestore(initial = {}) {
  const store = cloneStore(initial);
  const calls = [];
  let retryHook = null;
  let autoId = 0;

  // Emulate the server resolving the FieldValue.serverTimestamp() sentinel.
  function materialize(data) {
    const out = { ...data };
    for (const [key, value] of Object.entries(out)) {
      if (value && value.constructor && value.constructor.name === 'ServerTimestampTransform') {
        out[key] = Timestamp.now();
      }
    }
    return out;
  }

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
    Object.assign(store[name][id], materialize(patch));
  }

  function docRef(name, id) {
    const docId = id === undefined ? `${name}-auto-${++autoId}` : id;
    return {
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
    const state = { filters: [], order: null, orderings: [], limit: Infinity, after: null };
    const fieldName = (field) => (typeof field === 'string' ? field : String(field));
    const query = {
      where(field, op, value) {
        state.filters.push({ field, op, value });
        return query;
      },
      orderBy(field, direction) {
        const ordering = { field: fieldName(field), direction };
        state.orderings.push(ordering);
        if (!state.order) state.order = ordering;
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
        let docs = Object.entries(store[name] || {}).map(([id, data]) => ({
          id,
          data: () => ({ ...data }),
        }));
        for (const filter of state.filters) {
          docs = docs.filter((doc) => doc.data()[filter.field] === filter.value);
        }
        if (state.orderings.length > 0) {
          const toComparable = (doc, field) => {
            if (field === '__name__') return doc.id;
            const value = doc.data()[field];
            return value && value.toMillis ? value.toMillis() : value;
          };
          docs.sort((a, b) => {
            for (const ordering of state.orderings) {
              const am = toComparable(a, ordering.field);
              const bm = toComparable(b, ordering.field);
              if (am !== bm) {
                const cmp = typeof am === 'number' && typeof bm === 'number' ? am - bm : am < bm ? -1 : 1;
                return ordering.direction === 'desc' ? -cmp : cmp;
              }
            }
            return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
          });
        }
        if (state.after) {
          const boundary = state.after.ts.toMillis ? state.after.ts.toMillis() : state.after.ts;
          const firstField = state.orderings[0] ? state.orderings[0].field : 'created_at';
          const tieDesc = state.orderings.some(
            (ordering) => ordering.field === '__name__' && ordering.direction === 'desc'
          );
          docs = docs.filter((doc) => {
            const value = doc.data()[firstField];
            const millis = value && value.toMillis ? value.toMillis() : value;
            if (millis !== boundary) return millis < boundary;
            return tieDesc ? doc.id < state.after.docId : doc.id > state.after.docId;
          });
        }
        return { docs: docs.slice(0, state.limit) };
      },
    };
    return query;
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

function withProvider(fake, fn) {
  __setFirestoreProvider(() => fake);
  return Promise.resolve().then(fn).finally(() => __resetFirestoreProvider());
}

function makeApp() {
  const app = express();
  app.use(express.json());
  // Stand-in for authenticate() + authorizePrivileged(): the same contract,
  // req.user from the token and req.caller from the fresh profile read.
  app.use((req, _res, next) => {
    const token = /^Bearer\s+(\S+)$/i.exec(req.get('Authorization') || '')?.[1];
    if (!token) return next(new ApiError('UNAUTHENTICATED', 401, 'Missing token'));
    const role = token === 'admin-token' ? 'admin' : token === 'teacher-token' ? 'teacher' : 'student';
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
      t1: {
        uid: 't1',
        role: 'teacher',
        email: 't1@example.test',
        permissions: { scheduleClasses: true },
      },
      s1: { uid: 's1', role: 'student', email: 's1@example.test' },
      ...(extra.users ?? {}),
    },
    ...extra,
  });
}

// --- permission route -----------------------------------------------------

test('PATCH /admin/teachers/:uid/permissions merges the patch and preserves untouched keys', async () => {
  const fake = seeded();
  await withProvider(fake, () =>
    withServer(async (base) => {
      const res = await request(base, 'PATCH', '/admin/teachers/t1/permissions', 'admin-token', {
        createExams: true,
      });
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { scheduleClasses: true, createExams: true });

      const stored = fake.store.users.t1;
      assert.deepEqual(stored.permissions, { scheduleClasses: true, createExams: true });
      assert.equal(stored.permissions_updated_by, 'admin-1');
      assert.ok(stored.permissions_updated_at instanceof Timestamp);
    })
  );
});

test('PATCH rejects unknown keys, non-booleans and an empty patch with 422 and writes nothing', async () => {
  const fake = seeded();
  await withProvider(fake, () =>
    withServer(async (base) => {
      const bodies = [
        { permissions: true },
        { unknownFlag: true },
        { createExams: 'true' },
        { createExams: 1 },
        { scheduleClasses: null },
        {},
        [],
      ];
      for (const body of bodies) {
        const res = await request(base, 'PATCH', '/admin/teachers/t1/permissions', 'admin-token', body);
        assert.equal(res.status, 422, `body ${JSON.stringify(body)} must be rejected`);
      }
      assert.equal(
        fake.calls.some((call) => call.kind === 'tx-update' || call.kind === 'tx-set'),
        false,
        'a rejected patch must not write'
      );
      assert.deepEqual(fake.store.users.t1.permissions, { scheduleClasses: true });
    })
  );
});

test('PATCH returns 404 for a missing target and 422 INVALID_TEACHER_ID for a non-teacher', async () => {
  const fake = seeded();
  await withProvider(fake, () =>
    withServer(async (base) => {
      const missing = await request(base, 'PATCH', '/admin/teachers/ghost/permissions', 'admin-token', {
        createExams: true,
      });
      assert.equal(missing.status, 404);

      const student = await request(base, 'PATCH', '/admin/teachers/s1/permissions', 'admin-token', {
        createExams: true,
      });
      assert.equal(student.status, 422);
      const body = await student.json();
      assert.equal(body.error.code, 'INVALID_TEACHER_ID');
    })
  );
});

test('PATCH writes exactly one audit entry even when the transaction callback retries', async () => {
  const fake = seeded();
  let hookFires = 0;
  fake.setRetryHook(() => {
    hookFires += 1;
  });

  await withProvider(fake, () =>
    withServer(async (base) => {
      const res = await request(base, 'PATCH', '/admin/teachers/t1/permissions', 'admin-token', {
        createExams: true,
      });
      assert.equal(res.status, 200);
      assert.equal(hookFires, 1, 'attempt 0 must be discarded and the callback re-run once');

      const rows = Object.values(fake.store.audit_logs ?? {});
      assert.equal(rows.length, 1, 'a retried transaction must commit exactly one audit row');
      const [entry] = rows;
      assert.deepEqual(Object.keys(entry).sort(), [
        'action',
        'actor_label',
        'actor_role',
        'actor_uid',
        'created_at',
        'expire_at',
        'on_behalf_of',
        'outcome',
        'summary',
        'target_id',
        'target_type',
      ]);
      assert.equal(entry.actor_uid, 'admin-1');
      assert.equal(entry.actor_role, 'admin');
      assert.equal(entry.actor_label, 'admin@example.test');
      assert.equal(entry.action, 'permission.update');
      assert.equal(entry.target_type, 'user');
      assert.equal(entry.target_id, 't1');
      assert.equal(entry.on_behalf_of, null);
      assert.equal(entry.outcome, 'success');
      assert.deepEqual(entry.summary, { changed: { createExams: { from: false, to: true } } });
      assert.ok(entry.created_at instanceof Timestamp);
      assert.ok(entry.expire_at instanceof Timestamp);
      const delta = entry.expire_at.toMillis() - entry.created_at.toMillis();
      assert.ok(Math.abs(delta - RETENTION_MS) < 5000, 'expire_at must be created_at + 180 days');
    })
  );
});

test('PATCH on a non-admin mount is rejected before the handler', async () => {
  const fake = seeded();
  await withProvider(fake, () =>
    withServer(async (base) => {
      const res = await request(base, 'PATCH', '/admin/teachers/t1/permissions', 'teacher-token', {
        createExams: true,
      });
      assert.equal(res.status, 403);
    })
  );
});

// --- audit projection -----------------------------------------------------

function auditRow(id, millis, actor = 'admin-1') {
  return {
    actor_uid: actor,
    actor_role: 'admin',
    actor_label: `${actor}@example.test`,
    action: 'permission.update',
    target_type: 'user',
    target_id: 't1',
    on_behalf_of: null,
    summary: { changed: { createExams: { from: false, to: true } } },
    outcome: 'success',
    created_at: Timestamp.fromMillis(millis),
    expire_at: Timestamp.fromMillis(millis + RETENTION_MS),
  };
}

test('GET /admin/audit returns entries newest first with ISO created_at and no expire_at', async () => {
  const fake = seeded({
    audit_logs: {
      older: auditRow('older', 1000),
      newer: auditRow('newer', 2000),
    },
  });
  await withProvider(fake, () =>
    withServer(async (base) => {
      const res = await request(base, 'GET', '/admin/audit', 'admin-token');
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.deepEqual(body.entries.map((entry) => entry.id), ['newer', 'older']);
      assert.equal(body.has_more, false);
      assert.equal(body.next_cursor, null);
      for (const entry of body.entries) {
        assert.equal(typeof entry.created_at, 'string');
        assert.ok(Number.isFinite(Date.parse(entry.created_at)));
        assert.ok(!Object.prototype.hasOwnProperty.call(entry, 'expire_at'));
      }
    })
  );
});

test('GET /admin/audit paginates with limit and an opaque cursor', async () => {
  const fake = seeded({
    audit_logs: {
      a: auditRow('a', 1000),
      b: auditRow('b', 2000),
      c: auditRow('c', 3000),
    },
  });
  await withProvider(fake, () =>
    withServer(async (base) => {
      const first = await request(base, 'GET', '/admin/audit?limit=2', 'admin-token');
      assert.equal(first.status, 200);
      const firstBody = await first.json();
      assert.deepEqual(firstBody.entries.map((entry) => entry.id), ['c', 'b']);
      assert.equal(firstBody.has_more, true);
      assert.equal(typeof firstBody.next_cursor, 'string');

      const second = await request(
        base,
        'GET',
        `/admin/audit?limit=2&cursor=${encodeURIComponent(firstBody.next_cursor)}`,
        'admin-token'
      );
      assert.equal(second.status, 200);
      const secondBody = await second.json();
      assert.deepEqual(secondBody.entries.map((entry) => entry.id), ['a']);
      assert.equal(secondBody.has_more, false);
      assert.equal(secondBody.next_cursor, null);
    })
  );
});

test('GET /admin/audit rejects an out-of-range limit with 422', async () => {
  const fake = seeded();
  await withProvider(fake, () =>
    withServer(async (base) => {
      for (const limit of ['0', '101', 'abc', '1.5']) {
        const res = await request(base, 'GET', `/admin/audit?limit=${limit}`, 'admin-token');
        assert.equal(res.status, 422, `limit=${limit} must be rejected`);
      }
    })
  );
});

// --- escalation guard -----------------------------------------------------

test('MUTABLE_USER_FIELDS never contains permissions (self-grant path)', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'routes', 'adminRoutes.js'),
    'utf8'
  );
  const match = source.match(/const MUTABLE_USER_FIELDS = new Set\(\[([\s\S]*?)\]\);/);
  assert.ok(match, 'MUTABLE_USER_FIELDS must be declared as a Set literal');
  assert.doesNotMatch(match[1], /permissions/);
});
