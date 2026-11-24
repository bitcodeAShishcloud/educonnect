'use strict';

// Pure unit tests for the shared Admin SDK service. A fake Firestore double
// is injected, so no network call, emulator, or credential is involved.
// Proves that dashboard counts use a bounded aggregation (never a full
// collection scan) and that the CRUD helpers operate at document level.

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createDocument,
  getDocument,
  listDocuments,
  updateDocument,
  deleteDocument,
  countCollection,
  buildUserDoc,
  buildClassDoc,
  __setFirestoreProvider,
  __resetFirestoreProvider,
} = require('../src/services/firestoreService');

function fakeFirestore({ count = 0, docs = {} } = {}) {
  const calls = [];

  function docRef(id) {
    return {
      async set(data) {
        calls.push({ kind: 'set', id, data });
      },
      async get() {
        calls.push({ kind: 'doc-get', id });
        const exists = Object.prototype.hasOwnProperty.call(docs, id);
        return { exists, data: () => (exists ? { ...docs[id] } : undefined) };
      },
      async update(patch) {
        calls.push({ kind: 'update', id, patch });
      },
      async delete() {
        calls.push({ kind: 'delete', id });
      },
    };
  }

  const collectionRef = {
    doc(id) {
      calls.push({ kind: 'doc', id });
      return docRef(id);
    },
    count() {
      calls.push({ kind: 'count' });
      return {
        async get() {
          calls.push({ kind: 'count-get' });
          return { data: () => ({ count }) };
        },
      };
    },
    orderBy(field, direction) {
      calls.push({ kind: 'orderBy', field, direction });
      return collectionRef;
    },
    async get() {
      // A whole-collection read. The count helper must NEVER reach this.
      calls.push({ kind: 'collection-get' });
      return { docs: [] };
    },
  };

  return {
    calls,
    collection(name) {
      calls.push({ kind: 'collection', name });
      return collectionRef;
    },
  };
}

function withProvider(fake, fn) {
  __setFirestoreProvider(() => fake);
  return Promise.resolve()
    .then(fn)
    .finally(() => __resetFirestoreProvider());
}

test('countCollection uses a bounded aggregation, not an unbounded read', async () => {
  const fake = fakeFirestore({ count: 7 });
  await withProvider(fake, async () => {
    assert.equal(await countCollection('users'), 7);
  });

  const kinds = fake.calls.map((call) => call.kind);
  assert.deepEqual(kinds, ['collection', 'count', 'count-get']);
  assert.deepEqual(fake.calls[0], { kind: 'collection', name: 'users' });
  assert.ok(!kinds.includes('collection-get'), 'count must not scan the collection');
  assert.ok(!kinds.includes('doc'), 'count must not read individual documents');
});

test('create/get/update/delete helpers use document-level access', async () => {
  const fake = fakeFirestore({ docs: { 'u-1': { uid: 'u-1', role: 'student' } } });
  await withProvider(fake, async () => {
    await createDocument('users', 'u-2', { uid: 'u-2' });
    assert.deepEqual(await getDocument('users', 'u-1'), { uid: 'u-1', role: 'student' });
    await updateDocument('users', 'u-1', { email: 'a@example.test' });
    await deleteDocument('users', 'u-1');
  });

  const kinds = fake.calls.map((call) => call.kind);
  assert.ok(!kinds.includes('collection-get'), 'CRUD must never scan the collection');
  assert.deepEqual(
    kinds.filter((kind) => kind === 'doc'),
    ['doc', 'doc', 'doc', 'doc']
  );
  assert.deepEqual(fake.calls.find((call) => call.kind === 'set').data, { uid: 'u-2' });
  assert.deepEqual(fake.calls.find((call) => call.kind === 'update').patch, {
    email: 'a@example.test',
  });
  assert.equal(fake.calls.filter((call) => call.kind === 'delete').length, 1);
});

test('listDocuments reads an ordered collection (list endpoint only)', async () => {
  const fake = fakeFirestore();
  await withProvider(fake, async () => {
    assert.deepEqual(await listDocuments('users'), []);
  });
  const order = fake.calls.find((call) => call.kind === 'orderBy');
  assert.deepEqual(order, { kind: 'orderBy', field: 'created_at', direction: 'desc' });
});

test('buildUserDoc and buildClassDoc match the locked schemas', () => {
  const user = buildUserDoc('u-1', 'a@example.test', 'teacher');
  assert.deepEqual(Object.keys(user).sort(), [
    'assigned_products',
    'created_at',
    'email',
    'fcm_tokens',
    'role',
    'uid',
  ]);
  assert.deepEqual(user.fcm_tokens, []);
  assert.deepEqual(user.assigned_products, []);
  assert.ok(user.created_at, 'created_at must be a server timestamp');

  const klass = buildClassDoc('c-1', 'Batch A', 'teacher-1', ['s-1', 's-2']);
  assert.deepEqual(Object.keys(klass).sort(), [
    'batch_name',
    'class_id',
    'created_at',
    'student_ids',
    'teacher_id',
  ]);
  assert.deepEqual(klass, {
    class_id: 'c-1',
    batch_name: 'Batch A',
    teacher_id: 'teacher-1',
    student_ids: ['s-1', 's-2'],
    created_at: klass.created_at,
  });
  assert.ok(klass.created_at, 'created_at must be a server timestamp');
});
