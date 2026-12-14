'use strict';

// 09-01 Task 1 (tracer, TDD RED): teacher reassignment with its cancel/transfer
// cascade. Unit-style with a local fake Firestore (runTransaction + where/limit
// queries incl. `in`) and the injected notifier seam. No emulator, network or
// credential is involved.

const test = require('node:test');
const assert = require('node:assert/strict');
const { Timestamp } = require('firebase-admin/firestore');

// Guarded require: the RED run must fail on the targeted assertion (the service
// does not exist yet), not on a module-load crash before any assertion runs.
let classService = null;
try {
  classService = require('../src/services/classService');
} catch (_err) {
  classService = null;
}

const {
  __setFirestoreProvider,
  __resetFirestoreProvider,
} = require('../src/services/firestoreService');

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

function fakeFirestore(initial = {}, hooks = {}) {
  const store = cloneStore(initial);
  const calls = [];
  let autoId = 0;
  let txIndex = 0;
  let retryHook = null;

  function materialize(data) {
    const out = { ...data };
    for (const [key, value] of Object.entries(out)) {
      if (value && value.constructor && value.constructor.name === 'ServerTimestampTransform') {
        out[key] = Timestamp.now();
      }
    }
    return out;
  }

  function docRef(name, id) {
    const docId = id === undefined ? `${name}-auto-${++autoId}` : id;
    return {
      _name: name,
      _id: docId,
      id: docId,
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

  function snapshot(name, id) {
    const data = store[name] && Object.prototype.hasOwnProperty.call(store[name], id)
      ? store[name][id]
      : undefined;
    return {
      id,
      ref: docRef(name, id),
      exists: data !== undefined,
      data: () => (data === undefined ? undefined : { ...data }),
    };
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

  function runQuery(name, state) {
    let docs = Object.entries(store[name] || {}).map(([id, data]) => ({
      id,
      ref: docRef(name, id),
      data: () => ({ ...data }),
    }));
    for (const filter of state.filters) {
      if (filter.op === '==') {
        docs = docs.filter((doc) => doc.data()[filter.field] === filter.value);
      } else if (filter.op === 'in') {
        docs = docs.filter((doc) => filter.value.includes(doc.data()[filter.field]));
      } else if (filter.op === '>=') {
        docs = docs.filter((doc) => doc.data()[filter.field] >= filter.value);
      } else if (filter.op === '<=') {
        docs = docs.filter((doc) => doc.data()[filter.field] <= filter.value);
      } else {
        throw new Error(`unsupported fake query op ${filter.op}`);
      }
    }
    const page = docs.slice(0, state.limit);
    return { docs: page, empty: page.length === 0, size: page.length };
  }

  function queryOn(name) {
    const state = { filters: [], limit: Infinity };
    const query = {
      _isQuery: true,
      _name: name,
      _state: state,
      where(field, op, value) {
        state.filters.push({ field, op, value });
        return query;
      },
      limit(n) {
        state.limit = n;
        return query;
      },
      async get() {
        calls.push({ kind: 'query-get', name });
        return runQuery(name, state);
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
      const query = queryOn(name);
      return { doc: (id) => docRef(name, id), ...query };
    },
    async runTransaction(updateFunction) {
      txIndex += 1;
      if (typeof hooks.beforeTransaction === 'function') {
        hooks.beforeTransaction(txIndex, store);
      }
      // Emulate Firestore's callback retry (permission-revoke-cascade
      // semantics): attempt 0's buffered writes are discarded when the
      // hook is armed, and the callback re-runs against the unchanged
      // store; only the final attempt commits. hooks.beforeTransaction
      // runs only before the first attempt of this transaction.
      let result;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const pending = [];
        const tx = {
          async get(target) {
            if (target && target._isQuery) {
              return runQuery(target._name, target._state);
            }
            return snapshot(target._name, target._id);
          },
          set(ref, data) {
            pending.push(() => commitSet(ref._name, ref._id, data));
          },
          update(ref, data) {
            pending.push(() => commitUpdate(ref._name, ref._id, data));
          },
          delete(ref) {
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

function recordingNotifier(calls) {
  return {
    notifyClass: async (classId, payload) => {
      calls.push({ fn: 'notifyClass', classId, payload: { ...payload } });
    },
    notifyUser: async (uid, payload) => {
      calls.push({ fn: 'notifyUser', uid, payload: { ...payload } });
    },
  };
}

async function withService(fake, notifyCalls, fn) {
  __setFirestoreProvider(() => fake);
  assert.ok(classService, 'classService module must exist');
  assert.equal(typeof classService.reassignClass, 'function');
  if (typeof classService.__setNotifierProvider === 'function') {
    const notifier = recordingNotifier(notifyCalls);
    classService.__setNotifierProvider(() => notifier);
  }
  try {
    await fn();
  } finally {
    __resetFirestoreProvider();
    if (typeof classService.__resetNotifierProvider === 'function') {
      classService.__resetNotifierProvider();
    }
  }
}

function seedStore(extra = {}) {
  return {
    users: {
      oldTeacher: { uid: 'oldTeacher', role: 'teacher', email: 'old@example.test' },
      newTeacher: { uid: 'newTeacher', role: 'teacher', email: 'new@example.test' },
    },
    classes: {
      c1: { class_id: 'c1', teacher_id: 'oldTeacher', student_ids: ['s1'] },
    },
    meetings: {},
    exams: {},
    audit_logs: {},
    ...extra,
  };
}

function auditEntries(fake, action) {
  return Object.values(fake.store.audit_logs ?? {}).filter((row) => row.action === action);
}

test('reassignClass flips the class, cancels the scheduled meeting, transfers live exams and notifies both teachers', async () => {
  const fake = fakeFirestore(
    seedStore({
      meetings: {
        m1: {
          meeting_id: 'm1',
          class_id: 'c1',
          teacher_id: 'oldTeacher',
          jitsi_room_name: 'secret-room-1',
          status: 'scheduled',
        },
        m2: {
          meeting_id: 'm2',
          class_id: 'c1',
          teacher_id: 'oldTeacher',
          jitsi_room_name: 'secret-room-2',
          status: 'ongoing',
        },
      },
      exams: {
        e1: { exam_id: 'e1', class_id: 'c1', teacher_id: 'oldTeacher', status: 'draft' },
        e2: { exam_id: 'e2', class_id: 'c1', teacher_id: 'oldTeacher', status: 'published' },
        e3: { exam_id: 'e3', class_id: 'c1', teacher_id: 'oldTeacher', status: 'closed' },
      },
    })
  );
  const notifyCalls = [];

  await withService(fake, notifyCalls, async () => {
    const result = await classService.reassignClass(ADMIN, 'c1', 'newTeacher');

    assert.equal(result.class_id, 'c1');
    assert.equal(result.teacher_id, 'newTeacher');
    assert.equal(result.meetings_cancelled, 1);
    assert.equal(result.exams_transferred, 2);

    // The claim flipped only the class teacher.
    assert.equal(fake.store.classes.c1.teacher_id, 'newTeacher');

    // Scheduled cancelled with cancelled_at; ongoing untouched (no force-end,
    // no retroactive attribution change).
    assert.equal(fake.store.meetings.m1.status, 'cancelled');
    assert.ok(fake.store.meetings.m1.cancelled_at instanceof Timestamp);
    assert.equal(fake.store.meetings.m2.status, 'ongoing');
    assert.equal(fake.store.meetings.m2.teacher_id, 'oldTeacher');
    assert.equal(fake.store.meetings.m2.cancelled_at, undefined);

    // Draft and published transfer; closed stays with the old teacher.
    assert.equal(fake.store.exams.e1.teacher_id, 'newTeacher');
    assert.equal(fake.store.exams.e2.teacher_id, 'newTeacher');
    assert.equal(fake.store.exams.e3.teacher_id, 'oldTeacher');

    // Exactly one class.reassign audit entry with the before/after summary.
    const reassigns = auditEntries(fake, 'class.reassign');
    assert.equal(reassigns.length, 1);
    assert.equal(reassigns[0].target_type, 'class');
    assert.equal(reassigns[0].target_id, 'c1');
    assert.deepEqual(reassigns[0].summary, {
      from_teacher_id: 'oldTeacher',
      to_teacher_id: 'newTeacher',
    });

    // Exactly one meeting-cancelled class push and one teacher-reassigned
    // user push per teacher, each with the exact secret-free key set.
    const classPushes = notifyCalls.filter((c) => c.fn === 'notifyClass');
    const userPushes = notifyCalls.filter((c) => c.fn === 'notifyUser');
    assert.equal(classPushes.length, 1);
    assert.deepEqual(Object.keys(classPushes[0].payload).sort(), [
      'classId',
      'kind',
      'meetingId',
    ]);
    assert.equal(classPushes[0].payload.kind, 'meeting-cancelled');
    assert.equal(classPushes[0].payload.classId, 'c1');
    assert.equal(classPushes[0].payload.meetingId, 'm1');

    assert.equal(userPushes.length, 2);
    assert.deepEqual(userPushes.map((c) => c.uid).sort(), ['newTeacher', 'oldTeacher']);
    for (const push of userPushes) {
      assert.deepEqual(Object.keys(push.payload).sort(), ['classId', 'kind']);
      assert.equal(push.payload.kind, 'teacher-reassigned');
      assert.equal(push.payload.classId, 'c1');
    }

    // No payload carries a room name, join URL, email or answer data.
    const serialized = JSON.stringify(notifyCalls);
    assert.ok(!serialized.includes('secret-room'), 'no room name in any payload');
    assert.ok(!serialized.includes('@example.test'), 'no email in any payload');
    assert.ok(!serialized.includes('joinUrl'), 'no join URL in any payload');
  });
});

// --- Task 2: validation, same-teacher no-op, bounded drain -------------------

function expectApiError(code, status) {
  return (err) => {
    assert.equal(err.code, code);
    assert.equal(err.status, status);
    return true;
  };
}

test('missing class rejects 404 NOT_FOUND with zero writes and zero audit rows', async () => {
  const fake = fakeFirestore(seedStore());
  const notifyCalls = [];
  await withService(fake, notifyCalls, async () => {
    await assert.rejects(
      () => classService.reassignClass(ADMIN, 'missing-class', 'newTeacher'),
      expectApiError('NOT_FOUND', 404)
    );
    assert.deepEqual(fake.store.classes.c1, {
      class_id: 'c1',
      teacher_id: 'oldTeacher',
      student_ids: ['s1'],
    });
    assert.equal(Object.keys(fake.store.audit_logs).length, 0);
    assert.equal(notifyCalls.length, 0);
  });
});

test('missing target user rejects 404 TARGET_NOT_FOUND and changes nothing', async () => {
  const fake = fakeFirestore(
    seedStore({
      meetings: {
        m1: { meeting_id: 'm1', class_id: 'c1', teacher_id: 'oldTeacher', status: 'scheduled' },
      },
      exams: {
        e1: { exam_id: 'e1', class_id: 'c1', teacher_id: 'oldTeacher', status: 'draft' },
      },
    })
  );
  const notifyCalls = [];
  await withService(fake, notifyCalls, async () => {
    await assert.rejects(
      () => classService.reassignClass(ADMIN, 'c1', 'ghost-user'),
      expectApiError('TARGET_NOT_FOUND', 404)
    );
    assert.equal(fake.store.classes.c1.teacher_id, 'oldTeacher');
    assert.equal(fake.store.meetings.m1.status, 'scheduled');
    assert.equal(fake.store.exams.e1.teacher_id, 'oldTeacher');
    assert.equal(Object.keys(fake.store.audit_logs).length, 0);
    assert.equal(notifyCalls.length, 0);
  });
});

test('student-role and admin-role targets reject 422 INVALID_TEACHER_ID and change nothing', async () => {
  const store = seedStore({
    meetings: {
      m1: { meeting_id: 'm1', class_id: 'c1', teacher_id: 'oldTeacher', status: 'scheduled' },
    },
    exams: {
      e1: { exam_id: 'e1', class_id: 'c1', teacher_id: 'oldTeacher', status: 'published' },
    },
  });
  store.users.someStudent = { uid: 'someStudent', role: 'student', email: 's@example.test' };
  store.users.someAdmin = { uid: 'someAdmin', role: 'admin', email: 'a@example.test' };
  const fake = fakeFirestore(store);
  const notifyCalls = [];
  await withService(fake, notifyCalls, async () => {
    for (const target of ['someStudent', 'someAdmin']) {
      await assert.rejects(
        () => classService.reassignClass(ADMIN, 'c1', target),
        expectApiError('INVALID_TEACHER_ID', 422)
      );
    }
    assert.equal(fake.store.classes.c1.teacher_id, 'oldTeacher');
    assert.equal(fake.store.meetings.m1.status, 'scheduled');
    assert.equal(fake.store.exams.e1.teacher_id, 'oldTeacher');
    assert.equal(Object.keys(fake.store.audit_logs).length, 0);
    assert.equal(notifyCalls.length, 0);
  });
});

test('archived class rejects 409 CLASS_ARCHIVED with zero writes', async () => {
  const store = seedStore({
    meetings: {
      m1: { meeting_id: 'm1', class_id: 'c1', teacher_id: 'oldTeacher', status: 'scheduled' },
    },
  });
  store.classes.c1.archived_at = Timestamp.now();
  const fake = fakeFirestore(store);
  const notifyCalls = [];
  await withService(fake, notifyCalls, async () => {
    await assert.rejects(
      () => classService.reassignClass(ADMIN, 'c1', 'newTeacher'),
      expectApiError('CLASS_ARCHIVED', 409)
    );
    assert.equal(fake.store.classes.c1.teacher_id, 'oldTeacher');
    assert.equal(fake.store.meetings.m1.status, 'scheduled');
    assert.equal(Object.keys(fake.store.audit_logs).length, 0);
    assert.equal(notifyCalls.length, 0);
  });
});

test('reassigning to the current teacher is a claimed-false no-op: no audit, no pushes, no drain', async () => {
  const fake = fakeFirestore(
    seedStore({
      meetings: {
        m1: { meeting_id: 'm1', class_id: 'c1', teacher_id: 'oldTeacher', status: 'scheduled' },
      },
      exams: {
        e1: { exam_id: 'e1', class_id: 'c1', teacher_id: 'oldTeacher', status: 'draft' },
      },
    })
  );
  const notifyCalls = [];
  await withService(fake, notifyCalls, async () => {
    const result = await classService.reassignClass(ADMIN, 'c1', 'oldTeacher');
    assert.deepEqual(result, {
      class_id: 'c1',
      teacher_id: 'oldTeacher',
      claimed: false,
      complete: true,
      meetings_cancelled: 0,
      exams_transferred: 0,
    });
    assert.equal(fake.store.meetings.m1.status, 'scheduled', 'no drain on a no-op');
    assert.equal(fake.store.exams.e1.teacher_id, 'oldTeacher');
    assert.equal(Object.keys(fake.store.audit_logs).length, 0);
    assert.equal(notifyCalls.length, 0);
  });
});

test('120 scheduled meetings and 120 live exams drain fully across bounded passes', async () => {
  const meetings = {};
  for (let i = 1; i <= 120; i += 1) {
    const id = `m${String(i).padStart(3, '0')}`;
    meetings[id] = {
      meeting_id: id,
      class_id: 'c1',
      teacher_id: 'oldTeacher',
      jitsi_room_name: `secret-${id}`,
      status: 'scheduled',
    };
  }
  const exams = {};
  for (let i = 1; i <= 120; i += 1) {
    const id = `e${String(i).padStart(3, '0')}`;
    exams[id] = {
      exam_id: id,
      class_id: 'c1',
      teacher_id: 'oldTeacher',
      status: i % 2 === 0 ? 'published' : 'draft',
    };
  }
  const fake = fakeFirestore(seedStore({ meetings, exams }));
  const notifyCalls = [];

  await withService(fake, notifyCalls, async () => {
    const result = await classService.reassignClass(ADMIN, 'c1', 'newTeacher');
    assert.equal(result.meetings_cancelled, 120);
    assert.equal(result.exams_transferred, 120);

    for (const meeting of Object.values(fake.store.meetings)) {
      assert.equal(meeting.status, 'cancelled');
    }
    for (const exam of Object.values(fake.store.exams)) {
      assert.equal(exam.teacher_id, 'newTeacher');
    }

    const classPushes = notifyCalls.filter((c) => c.fn === 'notifyClass');
    const userPushes = notifyCalls.filter((c) => c.fn === 'notifyUser');
    assert.equal(classPushes.length, 120);
    assert.equal(new Set(classPushes.map((c) => c.payload.meetingId)).size, 120);
    assert.equal(userPushes.length, 2, 'teacher pushes stay exactly-once at scale');

    assert.equal(auditEntries(fake, 'class.reassign').length, 1);
    const cascades = auditEntries(fake, 'class.cascade');
    assert.ok(cascades.length >= 2, 'multiple bounded passes each co-wrote a summary');
    assert.equal(
      cascades.reduce((sum, e) => sum + e.summary.meetings_cancelled, 0),
      120
    );
    assert.equal(
      cascades.reduce((sum, e) => sum + e.summary.exams_transferred, 0),
      120
    );
    for (const entry of cascades) {
      assert.ok(entry.summary.meetings_cancelled <= 50);
      assert.ok(entry.summary.exams_transferred <= 50);
      assert.equal(entry.summary.exams_closed, 0);
    }
  });
});

// --- WR-01: the drain re-validates the claim it was authorized by ------------

test('a drain superseded by a later claim aborts without transferring stale ownership', async () => {
  const fake = fakeFirestore(
    seedStore({
      meetings: {
        m1: { meeting_id: 'm1', class_id: 'c1', teacher_id: 'oldTeacher', status: 'scheduled' },
      },
      exams: {
        e1: { exam_id: 'e1', class_id: 'c1', teacher_id: 'oldTeacher', status: 'draft' },
        e2: { exam_id: 'e2', class_id: 'c1', teacher_id: 'oldTeacher', status: 'published' },
      },
    }),
    {
      beforeTransaction: (index, store) => {
        // A later reassign (newTeacher -> thirdTeacher) commits its claim
        // between our claim (transaction 1) and our first drain pass.
        if (index === 2) store.classes.c1.teacher_id = 'thirdTeacher';
      },
    }
  );
  const notifyCalls = [];

  await withService(fake, notifyCalls, async () => {
    const result = await classService.reassignClass(ADMIN, 'c1', 'newTeacher');

    assert.equal(result.claimed, true);
    assert.equal(result.meetings_cancelled, 0);
    assert.equal(result.exams_transferred, 0);

    // The superseded drain wrote nothing: the newer owner's claim owns the
    // remaining work, and the old teacher's documents are never re-homed to a
    // teacher who no longer owns the class.
    assert.equal(fake.store.exams.e1.teacher_id, 'oldTeacher');
    assert.equal(fake.store.exams.e2.teacher_id, 'oldTeacher');
    assert.equal(fake.store.meetings.m1.status, 'scheduled');
    assert.equal(auditEntries(fake, 'class.cascade').length, 0);
  });
});

// --- WR-02: a partial drain is resumable and never reports success -----------

test('a failed reassign drain leaves a resumable marker; a repeat call drains it without re-pushing', async () => {
  let failures = 1;
  const fake = fakeFirestore(
    seedStore({
      meetings: {
        m1: { meeting_id: 'm1', class_id: 'c1', teacher_id: 'oldTeacher', status: 'scheduled' },
      },
      exams: {
        e1: { exam_id: 'e1', class_id: 'c1', teacher_id: 'oldTeacher', status: 'draft' },
        e2: { exam_id: 'e2', class_id: 'c1', teacher_id: 'oldTeacher', status: 'published' },
      },
    }),
    {
      beforeTransaction: (index) => {
        // Transaction 1 is the claim; fail the first drain pass once.
        if (index === 2 && failures > 0) {
          failures -= 1;
          throw new Error('transient firestore failure');
        }
      },
    }
  );
  const notifyCalls = [];

  await withService(fake, notifyCalls, async () => {
    await assert.rejects(
      () => classService.reassignClass(ADMIN, 'c1', 'newTeacher'),
      /transient firestore failure/
    );

    // The claim committed and the marker records the unfinished drain.
    assert.equal(fake.store.classes.c1.teacher_id, 'newTeacher');
    assert.deepEqual(fake.store.classes.c1.cascade_pending, {
      kind: 'reassign',
      from_teacher_id: 'oldTeacher',
    });
    assert.equal(fake.store.exams.e1.teacher_id, 'oldTeacher');
    const pushesAfterFailure = notifyCalls.length;

    // Reassigning to the current teacher is normally a no-op, but the marker
    // makes this repeat resume the drain.
    const retried = await classService.reassignClass(ADMIN, 'c1', 'newTeacher');
    assert.equal(retried.claimed, false);
    assert.equal(retried.complete, true);
    assert.equal(retried.meetings_cancelled, 1);
    assert.equal(retried.exams_transferred, 2);
    assert.equal(fake.store.exams.e1.teacher_id, 'newTeacher');
    assert.equal(fake.store.exams.e2.teacher_id, 'newTeacher');
    assert.equal(fake.store.meetings.m1.status, 'cancelled');
    assert.equal(fake.store.classes.c1.cascade_pending, null, 'marker cleared on completion');
    // Only the meeting-cancelled push of the resumed pass is new; the claim
    // notifications are never repeated.
    assert.equal(notifyCalls.length, pushesAfterFailure + 1);
    assert.equal(notifyCalls.at(-1).payload.kind, 'meeting-cancelled');
  });
});

// --- 11-02: forced transaction retry on the reassign claim ------------------

test('a forced transaction retry on the reassign claim still commits exactly one audit row and one push per teacher', async () => {
  const fake = fakeFirestore(
    seedStore({
      meetings: {
        m1: {
          meeting_id: 'm1',
          class_id: 'c1',
          teacher_id: 'oldTeacher',
          jitsi_room_name: 'secret-room-1',
          status: 'scheduled',
        },
      },
      exams: {
        e1: { exam_id: 'e1', class_id: 'c1', teacher_id: 'oldTeacher', status: 'draft' },
        e2: { exam_id: 'e2', class_id: 'c1', teacher_id: 'oldTeacher', status: 'published' },
      },
    })
  );
  let hookFires = 0;
  fake.setRetryHook(() => {
    hookFires += 1;
  });
  const notifyCalls = [];

  await withService(fake, notifyCalls, async () => {
    const result = await classService.reassignClass(ADMIN, 'c1', 'newTeacher');

    assert.equal(hookFires, 1, 'attempt 0 must be discarded and the claim callback re-run once');
    assert.equal(result.class_id, 'c1');
    assert.equal(result.teacher_id, 'newTeacher');
    assert.equal(result.meetings_cancelled, 1);
    assert.equal(result.exams_transferred, 2);
    assert.equal(fake.store.classes.c1.teacher_id, 'newTeacher');
    assert.equal(fake.store.meetings.m1.status, 'cancelled');
    assert.equal(fake.store.exams.e1.teacher_id, 'newTeacher');
    assert.equal(fake.store.exams.e2.teacher_id, 'newTeacher');

    const reassigns = auditEntries(fake, 'class.reassign');
    assert.equal(reassigns.length, 1, 'a retried reassign claim must not write a second audit row');
    assert.equal(reassigns[0].target_id, 'c1');
    assert.deepEqual(reassigns[0].summary, {
      from_teacher_id: 'oldTeacher',
      to_teacher_id: 'newTeacher',
    });

    // Single-run multiset: one meeting-cancelled class push and exactly one
    // teacher-reassigned user push per teacher, no duplicated class push.
    const classPushes = notifyCalls.filter((c) => c.fn === 'notifyClass');
    const userPushes = notifyCalls.filter((c) => c.fn === 'notifyUser');
    assert.equal(classPushes.length, 1);
    assert.equal(classPushes[0].payload.kind, 'meeting-cancelled');
    assert.equal(classPushes[0].payload.meetingId, 'm1');
    assert.equal(userPushes.length, 2);
    assert.deepEqual(userPushes.map((c) => c.uid).sort(), ['newTeacher', 'oldTeacher']);
    for (const push of userPushes) {
      assert.equal(push.payload.kind, 'teacher-reassigned');
      assert.equal(push.payload.classId, 'c1');
    }
  });
});
