'use strict';

// 04-03 Task 2 (TDD RED): additive class routes under the admin mount guard.
// Unit-style route tests: a fake Firestore with a runTransaction seam and a
// local Express app with the same requireRole mount as app.js. No emulator,
// live project, network egress or credential is involved.

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { ApiError, requireRole, errorHandler } = require('../src/middleware');
const { createAdminRouter } = require('../src/routes/adminRoutes');
const {
  createClassDocument,
  patchClassInTransaction,
  __setFirestoreProvider,
  __resetFirestoreProvider,
} = require('../src/services/firestoreService');

function fakeFirestore(initial = {}) {
  const store = structuredClone(initial);
  const calls = [];
  let retryHook = null;

  function snapshot(name, id) {
    const data = store[name] && Object.prototype.hasOwnProperty.call(store[name], id)
      ? store[name][id]
      : undefined;
    return { exists: data !== undefined, data: () => (data === undefined ? undefined : { ...data }) };
  }

  function docRef(name, id) {
    return {
      _name: name,
      _id: id,
      async get() {
        calls.push({ kind: 'doc-get', name, id });
        return snapshot(name, id);
      },
      async set(data) {
        calls.push({ kind: 'set', name, id, data });
        store[name] = store[name] || {};
        store[name][id] = { ...data };
      },
      async update(patch) {
        calls.push({ kind: 'doc-update', name, id, patch });
        if (!store[name] || !store[name][id]) {
          throw new Error(`missing document ${name}/${id}`);
        }
        Object.assign(store[name][id], patch);
      },
      async delete() {
        calls.push({ kind: 'delete', name, id });
        if (store[name]) delete store[name][id];
      },
    };
  }

  const fake = {
    calls,
    store,
    setRetryHook(fn) {
      retryHook = fn;
    },
    collection(name) {
      calls.push({ kind: 'collection', name });
      return {
        doc: (id) => docRef(name, id),
        orderBy(field, direction) {
          calls.push({ kind: 'orderBy', name, field, direction });
          return {
            async get() {
              const docs = Object.entries(store[name] || {}).map(([id, data]) => ({
                id,
                data: () => ({ ...data }),
              }));
              return { docs };
            },
          };
        },
      };
    },
    async runTransaction(updateFunction) {
      calls.push({ kind: 'runTransaction' });
      let result;
      // Emulate Firestore's callback retry: the first attempt is discarded and
      // the callback re-reads the document after a concurrent writer committed.
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const pending = [];
        const tx = {
          async get(ref) {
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
          update(ref, data) {
            calls.push({ kind: 'tx-update', name: ref._name, id: ref._id, data });
            pending.push(() => Object.assign(store[ref._name][ref._id], data));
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
  return fake;
}

function withProvider(fake, fn) {
  __setFirestoreProvider(() => fake);
  return Promise.resolve().then(fn).finally(() => __resetFirestoreProvider());
}

function makeApp() {
  const app = express();
  app.use(express.json());
  // The real app.js calls authenticate(); this stub keeps the same contract so
  // the mount-time requireRole guard is exercised, not bypassed.
  app.use((req, _res, next) => {
    const token = /^Bearer\s+(\S+)$/i.exec(req.get('Authorization') || '')?.[1];
    if (!token) return next(new ApiError('UNAUTHENTICATED', 401, 'Missing token'));
    req.user = { uid: 'caller', role: token === 'admin-token' ? 'admin' : 'student' };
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

test('GET /admin/classes returns [] when no classes exist', async () => {
  await withProvider(fakeFirestore(), async () => {
    await withServer(async (base) => {
      const res = await request(base, 'GET', '/admin/classes', 'admin-token');
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), []);
    });
  });
});

test('new class routes inherit the mount-time requireRole guard', async () => {
  await withProvider(fakeFirestore(), async () => {
    await withServer(async (base) => {
      const routes = [
        ['GET', '/admin/classes', undefined],
        ['PATCH', '/admin/classes/c1', { student_ids: ['s2'] }],
        ['DELETE', '/admin/classes/c1', undefined],
      ];
      for (const [method, path, body] of routes) {
        assert.equal(
          (await request(base, method, path, undefined, body)).status,
          401,
          `${method} ${path} must reject an anonymous caller`
        );
        assert.equal(
          (await request(base, method, path, 'student-token', body)).status,
          403,
          `${method} ${path} must reject a student`
        );
      }
    });
  });
});

test('PATCH /admin/classes/:id merges in runTransaction and keeps a concurrent member', async () => {
  const fake = fakeFirestore({
    classes: {
      c1: {
        class_id: 'c1',
        batch_name: 'Batch A',
        teacher_id: 't1',
        student_ids: ['s1'],
        created_at: 'server-time',
      },
    },
    users: {
      s3: { uid: 's3', role: 'student', email: 's3@example.test' },
    },
  });
  fake.setRetryHook(() => {
    // A second writer commits s2 between the two callback attempts.
    fake.store.classes.c1.student_ids.push('s2');
  });

  await withProvider(fake, async () => {
    await withServer(async (base) => {
      const res = await request(base, 'PATCH', '/admin/classes/c1', 'admin-token', {
        add_student_ids: ['s3'],
      });
      assert.equal(res.status, 200);
      assert.deepEqual(
        [...fake.store.classes.c1.student_ids].sort(),
        ['s1', 's2', 's3'],
        'a concurrently added student must not be dropped'
      );
      assert.equal(fake.store.classes.c1.created_at, 'server-time');
      assert.ok(
        fake.calls.some((call) => call.kind === 'runTransaction'),
        'PATCH must run inside runTransaction'
      );
      assert.ok(
        fake.calls.filter((call) => call.kind === 'tx-get').length >= 2,
        'the callback must re-read on retry'
      );
    });
  });
});

test('repeat create with the same class_id updates one document', async () => {
  const fake = fakeFirestore();
  await withProvider(fake, async () => {
    // Directly exercise the injectable service helper to assert idempotency.
    await createClassDocument('c1', 'Batch A', 't1', ['s1']);
    await createClassDocument('c1', 'Batch B', 't1', ['s1']);
    assert.deepEqual(Object.keys(fake.store.classes), ['c1']);
    assert.equal(fake.store.classes.c1.batch_name, 'Batch B');
    assert.equal(
      fake.calls.filter((call) => call.kind === 'set' && call.id === 'c1').length,
      2
    );
  });
});

test('DELETE /admin/classes/:id removes the document and a missing id is 404', async () => {
  const fake = fakeFirestore({
    classes: { c1: { class_id: 'c1', batch_name: 'Batch A', teacher_id: 't1', student_ids: [] } },
  });
  await withProvider(fake, async () => {
    await withServer(async (base) => {
      const ok = await request(base, 'DELETE', '/admin/classes/c1', 'admin-token');
      assert.equal(ok.status, 200);
      assert.deepEqual(await ok.json(), { class_id: 'c1', deleted: true });
      assert.equal(fake.store.classes.c1, undefined);

      const missing = await request(base, 'DELETE', '/admin/classes/c1', 'admin-token');
      assert.equal(missing.status, 404);
    });
  });
});

test('PATCH rejects unknown, immutable and malformed fields with 422', async () => {
  const fake = fakeFirestore({
    classes: { c1: { class_id: 'c1', batch_name: 'Batch A', teacher_id: 't1', student_ids: [] } },
  });
  await withProvider(fake, async () => {
    await withServer(async (base) => {
      for (const body of [
        { created_at: 'client-time' },
        { class_id: 'other' },
        { student_ids: 'not-an-array' },
        { teacher_id: 42 },
        {},
      ]) {
        const res = await request(base, 'PATCH', '/admin/classes/c1', 'admin-token', body);
        assert.equal(res.status, 422, `body ${JSON.stringify(body)} must be rejected`);
      }
      assert.equal(
        fake.calls.some((call) => call.kind === 'tx-update'),
        false,
        'no rejected patch may write'
      );
    });
  });
});

test('patchClassInTransaction is exported as an injectable helper', () => {
  assert.equal(typeof patchClassInTransaction, 'function');
});
