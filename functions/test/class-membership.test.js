'use strict';

// 09-01 Task 3 (TDD RED): remove-capable membership deltas in
// patchClassInTransaction. Unit-style with a local fake Firestore supporting
// runTransaction and document reads; the audit factory mirrors the route's
// content-based choice (class.students for deltas, class.update for
// batch_name-only). No emulator, network or credential is involved.

const test = require('node:test');
const assert = require('node:assert/strict');
const { Timestamp } = require('firebase-admin/firestore');

const {
  patchClassInTransaction,
  __setFirestoreProvider,
  __resetFirestoreProvider,
} = require('../src/services/firestoreService');
const { buildEntry } = require('../src/services/auditService');
const { AUDIT_ACTIONS } = require('../src/constants/auditActions');

const ADMIN = { uid: 'admin-1', role: 'admin', email: 'admin@example.test' };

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
  let autoId = 0;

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
    return {
      id,
      exists: data !== undefined,
      data: () => (data === undefined ? undefined : { ...data }),
    };
  }

  function commitSet(name, id, data) {
    store[name] = store[name] || {};
    store[name][id] = materialize(data);
  }

  function commitUpdate(name, id, patch) {
    if (!store[name] || !store[name][id]) throw new Error(`missing document ${name}/${id}`);
    Object.assign(store[name][id], materialize(patch));
  }

  function docRef(name, id) {
    const docId = id === undefined ? `${name}-auto-${++autoId}` : id;
    return {
      _name: name,
      _id: docId,
      id: docId,
      async get() {
        return snapshot(name, docId);
      },
      async set(data) {
        commitSet(name, docId, data);
      },
      async update(patch) {
        commitUpdate(name, docId, patch);
      },
    };
  }

  return {
    store,
    collection(name) {
      return { doc: (id) => docRef(name, id) };
    },
    async runTransaction(updateFunction) {
      const pending = [];
      const tx = {
        async get(ref) {
          return snapshot(ref._name, ref._id);
        },
        set(ref, data) {
          pending.push(() => commitSet(ref._name, ref._id, data));
        },
        update(ref, data) {
          pending.push(() => commitUpdate(ref._name, ref._id, data));
        },
      };
      const result = await updateFunction(tx);
      for (const commit of pending) commit();
      return result;
    },
  };
}

async function withFake(fake, fn) {
  __setFirestoreProvider(() => fake);
  try {
    await fn();
  } finally {
    __resetFirestoreProvider();
  }
}

// Mirrors the admin route's audit choice: delta keys -> class.students with the
// service-computed actual counts; batch_name-only -> class.update.
function routeAuditFactory(classId, patch) {
  const hasDelta =
    Object.prototype.hasOwnProperty.call(patch, 'add_student_ids') ||
    Object.prototype.hasOwnProperty.call(patch, 'remove_student_ids');
  return ({ students_added, students_removed }) =>
    buildEntry({
      actor: ADMIN,
      action: hasDelta ? AUDIT_ACTIONS.CLASS_STUDENTS : AUDIT_ACTIONS.CLASS_UPDATE,
      targetType: 'class',
      targetId: classId,
      summary: hasDelta ? { students_added, students_removed } : { fields: 'batch_name' },
      outcome: 'success',
    });
}

function seedStore(extra = {}) {
  return {
    users: {
      s1: { uid: 's1', role: 'student', email: 's1@example.test' },
      s2: { uid: 's2', role: 'student', email: 's2@example.test' },
      s3: { uid: 's3', role: 'student', email: 's3@example.test' },
      s4: { uid: 's4', role: 'student', email: 's4@example.test' },
      t1: { uid: 't1', role: 'teacher', email: 't1@example.test' },
    },
    classes: {
      c1: { class_id: 'c1', batch_name: 'Batch A', teacher_id: 't1', student_ids: ['s1', 's2', 's3'] },
    },
    audit_logs: {},
    ...extra,
  };
}

function auditRows(fake, action) {
  return Object.values(fake.store.audit_logs ?? {}).filter((row) => row.action === action);
}

function expectApiError(code, status) {
  return (err) => {
    assert.equal(err.code, code);
    assert.equal(err.status, status);
    return true;
  };
}

test('removing a student actually shrinks student_ids and audits only actual counts', async () => {
  const fake = fakeFirestore(seedStore());
  await withFake(fake, async () => {
    const patch = { remove_student_ids: ['s2'] };
    await patchClassInTransaction('c1', patch, routeAuditFactory('c1', patch));

    assert.deepEqual(fake.store.classes.c1.student_ids, ['s1', 's3']);
    const rows = auditRows(fake, 'class.students');
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0].summary, { students_added: 0, students_removed: 1 });
    assert.equal(rows[0].target_type, 'class');
    assert.equal(rows[0].target_id, 'c1');
  });
});

test('add+remove delta preserves existing order then appends adds; no-ops count zero', async () => {
  const fake = fakeFirestore(seedStore());
  await withFake(fake, async () => {
    const patch = { add_student_ids: ['s4', 's1'], remove_student_ids: ['s1', 'ghost-member'] };
    // s1 in both lists is refused at the route/service boundary, so this first
    // call uses a disjoint delta; the overlap case has its own test below.
    const disjoint = { add_student_ids: ['s4'], remove_student_ids: ['s2', 'ghost-member'] };
    await patchClassInTransaction('c1', disjoint, routeAuditFactory('c1', disjoint));
    assert.deepEqual(fake.store.classes.c1.student_ids, ['s1', 's3', 's4']);
    assert.deepEqual(auditRows(fake, 'class.students')[0].summary, {
      students_added: 1,
      students_removed: 1,
    });

    // Re-adding an enrolled uid and removing a non-member changes nothing.
    const noop = { add_student_ids: ['s4'], remove_student_ids: ['ghost-member'] };
    await patchClassInTransaction('c1', noop, routeAuditFactory('c1', noop));
    assert.deepEqual(fake.store.classes.c1.student_ids, ['s1', 's3', 's4']);
    assert.deepEqual(auditRows(fake, 'class.students')[1].summary, {
      students_added: 0,
      students_removed: 0,
    });
    void patch;
  });
});

test('sequential adds both survive and remove-then-readd ends enrolled exactly once', async () => {
  const fake = fakeFirestore(seedStore());
  await withFake(fake, async () => {
    const addS4 = { add_student_ids: ['s4'] };
    await patchClassInTransaction('c1', addS4, routeAuditFactory('c1', addS4));
    assert.deepEqual(fake.store.classes.c1.student_ids, ['s1', 's2', 's3', 's4']);

    const removeS4 = { remove_student_ids: ['s4'] };
    await patchClassInTransaction('c1', removeS4, routeAuditFactory('c1', removeS4));
    assert.deepEqual(fake.store.classes.c1.student_ids, ['s1', 's2', 's3']);

    await patchClassInTransaction('c1', addS4, routeAuditFactory('c1', addS4));
    assert.deepEqual(fake.store.classes.c1.student_ids, ['s1', 's2', 's3', 's4']);
    assert.equal(fake.store.classes.c1.student_ids.filter((id) => id === 's4').length, 1);
  });
});

test('unknown added uid rejects 404 TARGET_NOT_FOUND before any write', async () => {
  const fake = fakeFirestore(seedStore());
  await withFake(fake, async () => {
    const patch = { add_student_ids: ['no-such-user'] };
    await assert.rejects(
      () => patchClassInTransaction('c1', patch, routeAuditFactory('c1', patch)),
      expectApiError('TARGET_NOT_FOUND', 404)
    );
    assert.deepEqual(fake.store.classes.c1.student_ids, ['s1', 's2', 's3']);
    assert.equal(Object.keys(fake.store.audit_logs).length, 0);
  });
});

test('wrong-role added uid rejects 422 INVALID_STUDENT_ID before any write', async () => {
  const fake = fakeFirestore(seedStore());
  await withFake(fake, async () => {
    const patch = { add_student_ids: ['t1'] };
    await assert.rejects(
      () => patchClassInTransaction('c1', patch, routeAuditFactory('c1', patch)),
      expectApiError('INVALID_STUDENT_ID', 422)
    );
    assert.deepEqual(fake.store.classes.c1.student_ids, ['s1', 's2', 's3']);
    assert.equal(Object.keys(fake.store.audit_logs).length, 0);
  });
});

test('same uid in both add and remove lists rejects 422 INVALID_STUDENT_IDS', async () => {
  const fake = fakeFirestore(seedStore());
  await withFake(fake, async () => {
    const patch = { add_student_ids: ['s2'], remove_student_ids: ['s2'] };
    await assert.rejects(
      () => patchClassInTransaction('c1', patch, routeAuditFactory('c1', patch)),
      expectApiError('INVALID_STUDENT_IDS', 422)
    );
    assert.deepEqual(fake.store.classes.c1.student_ids, ['s1', 's2', 's3']);
    assert.equal(Object.keys(fake.store.audit_logs).length, 0);
  });
});

test('membership edit on an archived class rejects 409 CLASS_ARCHIVED', async () => {
  const store = seedStore();
  store.classes.c1.archived_at = Timestamp.now();
  const fake = fakeFirestore(store);
  await withFake(fake, async () => {
    const patch = { remove_student_ids: ['s2'] };
    await assert.rejects(
      () => patchClassInTransaction('c1', patch, routeAuditFactory('c1', patch)),
      expectApiError('CLASS_ARCHIVED', 409)
    );
    assert.deepEqual(fake.store.classes.c1.student_ids, ['s1', 's2', 's3']);
    assert.equal(Object.keys(fake.store.audit_logs).length, 0);
  });
});

test('a patch key outside batch_name/add_student_ids/remove_student_ids rejects 422 INVALID_FIELD', async () => {
  const fake = fakeFirestore(seedStore());
  await withFake(fake, async () => {
    for (const patch of [{ teacher_id: 't9' }, { student_ids: [] }]) {
      await assert.rejects(
        () => patchClassInTransaction('c1', patch, routeAuditFactory('c1', patch)),
        expectApiError('INVALID_FIELD', 422)
      );
    }
    assert.deepEqual(fake.store.classes.c1.student_ids, ['s1', 's2', 's3']);
    assert.equal(fake.store.classes.c1.teacher_id, 't1');
    assert.equal(Object.keys(fake.store.audit_logs).length, 0);
  });
});

test('batch_name-only patch keeps the class.update entry and leaves students untouched', async () => {
  const fake = fakeFirestore(seedStore());
  await withFake(fake, async () => {
    const patch = { batch_name: 'Batch B' };
    await patchClassInTransaction('c1', patch, routeAuditFactory('c1', patch));
    assert.equal(fake.store.classes.c1.batch_name, 'Batch B');
    assert.deepEqual(fake.store.classes.c1.student_ids, ['s1', 's2', 's3']);
    const rows = auditRows(fake, 'class.update');
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0].summary, { fields: 'batch_name' });
    assert.equal(auditRows(fake, 'class.students').length, 0);
  });
});

test('missing class rejects 404 NOT_FOUND', async () => {
  const fake = fakeFirestore(seedStore());
  await withFake(fake, async () => {
    const patch = { remove_student_ids: ['s2'] };
    await assert.rejects(
      () => patchClassInTransaction('missing', patch, routeAuditFactory('missing', patch)),
      expectApiError('NOT_FOUND', 404)
    );
    assert.equal(Object.keys(fake.store.audit_logs).length, 0);
  });
});
