'use strict';

// 08-03 Task 1 (TDD RED): the true->false revoke cascade inside the permission
// transaction. Unit-style: the permission-route fake extended with equality
// queries (where/limit/get, also through the transaction) and a fake notifier.
// No emulator, live project, network egress or credential is involved.

const test = require('node:test');
const assert = require('node:assert/strict');
const { Timestamp } = require('firebase-admin/firestore');

const permissionService = require('../src/services/permissionService');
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
      } else if (filter.op === '>=') {
        docs = docs.filter((doc) => doc.data()[filter.field] >= filter.value);
      } else if (filter.op === '<=') {
        docs = docs.filter((doc) => doc.data()[filter.field] <= filter.value);
      } else {
        throw new Error(`unsupported fake query op ${filter.op}`);
      }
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
    const page = docs.slice(0, state.limit);
    return { docs: page, empty: page.length === 0, size: page.length };
  }

  function queryOn(name) {
    const state = { filters: [], order: null, limit: Infinity, after: null };
    const query = {
      _isQuery: true,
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
          async get(target) {
            if (target && target._isQuery) {
              calls.push({ kind: 'tx-get-query', name: target._name });
              return runQuery(target._name, target._state);
            }
            calls.push({ kind: 'tx-get', name: target._name, id: target._id });
            return snapshot(target._name, target._id);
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

async function withProviders(fake, notifyCalls, fn) {
  __setFirestoreProvider(() => fake);
  // Guarded so the RED run fails on assertions (cascade missing), not on a
  // missing setter raising a TypeError before any assertion executes.
  if (typeof permissionService.__setNotifierProvider === 'function') {
    permissionService.__setNotifierProvider(async (classId, payload) => {
      notifyCalls.push({ classId, payload: { ...payload } });
    });
  }
  try {
    await fn();
  } finally {
    __resetFirestoreProvider();
    if (typeof permissionService.__resetNotifierProvider === 'function') {
      permissionService.__resetNotifierProvider();
    }
  }
}

function seedStore(extra = {}) {
  return {
    users: {
      t1: {
        uid: 't1',
        role: 'teacher',
        email: 't1@example.test',
        permissions: { scheduleClasses: true, createExams: true },
      },
    },
    classes: {
      c1: { class_id: 'c1', teacher_id: 't1', student_ids: ['s1'] },
    },
    meetings: {},
    exams: {},
    exam_attempts: {},
    audit_logs: {},
    ...extra,
  };
}

function auditEntries(fake, action) {
  return Object.values(fake.store.audit_logs ?? {}).filter((row) => row.action === action);
}

test('revoking both flags cancels a scheduled class, drafts a fresh exam and closes an attempted one in one transaction', async () => {
  const fake = fakeFirestore(
    seedStore({
      meetings: {
        m1: {
          meeting_id: 'm1',
          class_id: 'c1',
          teacher_id: 't1',
          title: 'Scheduled',
          jitsi_room_name: 'secret-room-1',
          status: 'scheduled',
        },
        m2: {
          meeting_id: 'm2',
          class_id: 'c1',
          teacher_id: 't1',
          title: 'Ongoing',
          jitsi_room_name: 'secret-room-2',
          status: 'ongoing',
        },
        m3: {
          meeting_id: 'm3',
          class_id: 'c1',
          teacher_id: 't1',
          title: 'Already cancelled',
          jitsi_room_name: 'secret-room-3',
          status: 'cancelled',
        },
      },
      exams: {
        e1: { exam_id: 'e1', class_id: 'c1', teacher_id: 't1', status: 'published' },
        e2: { exam_id: 'e2', class_id: 'c1', teacher_id: 't1', status: 'published' },
        e3: { exam_id: 'e3', class_id: 'c1', teacher_id: 't1', status: 'draft' },
        e4: { exam_id: 'e4', class_id: 'c1', teacher_id: 't1', status: 'closed' },
      },
      exam_attempts: {
        e2_s1: { attempt_id: 'e2_s1', exam_id: 'e2', student_id: 's1' },
      },
    })
  );
  const notifyCalls = [];

  await withProviders(fake, notifyCalls, async () => {
    const result = await permissionService.setPermissions(ADMIN, 't1', {
      scheduleClasses: false,
      createExams: false,
    });

    // setPermissions still resolves to the merged permissions map.
    assert.deepEqual(result, { scheduleClasses: false, createExams: false });
    assert.deepEqual(fake.store.users.t1.permissions, {
      scheduleClasses: false,
      createExams: false,
    });

    // Scheduled cancelled with cancelled_at; ongoing untouched; already
    // cancelled untouched.
    assert.equal(fake.store.meetings.m1.status, 'cancelled');
    assert.ok(fake.store.meetings.m1.cancelled_at instanceof Timestamp);
    assert.equal(fake.store.meetings.m2.status, 'ongoing');
    assert.equal(fake.store.meetings.m2.cancelled_at, undefined);
    assert.equal(fake.store.meetings.m3.status, 'cancelled');
    assert.equal(fake.store.meetings.m3.cancelled_at, undefined);

    // No-attempt published exam -> draft; attempted exam -> closed with
    // closed_at; draft/closed exams untouched.
    assert.equal(fake.store.exams.e1.status, 'draft');
    assert.equal(fake.store.exams.e1.closed_at, undefined);
    assert.equal(fake.store.exams.e2.status, 'closed');
    assert.ok(fake.store.exams.e2.closed_at instanceof Timestamp);
    assert.equal(fake.store.exams.e3.status, 'draft');
    assert.equal(fake.store.exams.e4.status, 'closed');
    assert.equal(fake.store.exams.e4.closed_at, undefined);

    // Nothing was deleted.
    assert.ok(fake.store.exam_attempts.e2_s1, 'attempt records are never deleted');

    // Exactly one permission.cascade entry with exact counts, beside the
    // existing permission.update entry.
    const cascades = auditEntries(fake, 'permission.cascade');
    assert.equal(cascades.length, 1);
    assert.deepEqual(cascades[0].summary, {
      meetings_cancelled: 1,
      exams_unpublished: 1,
      exams_closed: 1,
    });
    assert.equal(cascades[0].target_type, 'user');
    assert.equal(cascades[0].target_id, 't1');
    assert.equal(cascades[0].actor_uid, 'admin-1');
    assert.equal(auditEntries(fake, 'permission.update').length, 1);

    // One post-commit secret-free push for the one cancelled meeting.
    assert.equal(notifyCalls.length, 1);
    assert.deepEqual(Object.keys(notifyCalls[0].payload).sort(), [
      'classId',
      'kind',
      'meetingId',
    ]);
    assert.equal(notifyCalls[0].payload.kind, 'meeting-cancelled');
    assert.equal(notifyCalls[0].payload.classId, 'c1');
    assert.equal(notifyCalls[0].payload.meetingId, 'm1');
    assert.equal(notifyCalls[0].classId, 'c1');
  });
});

test('a patch that only grants writes no cascade entry and sends no push', async () => {
  const store = seedStore({
    meetings: {
      m1: {
        meeting_id: 'm1',
        class_id: 'c1',
        teacher_id: 't1',
        jitsi_room_name: 'secret-room-1',
        status: 'scheduled',
      },
    },
    exams: {
      e1: { exam_id: 'e1', class_id: 'c1', teacher_id: 't1', status: 'published' },
    },
  });
  store.users.t1.permissions = { scheduleClasses: false, createExams: false };
  const fake = fakeFirestore(store);
  const notifyCalls = [];

  await withProviders(fake, notifyCalls, async () => {
    const result = await permissionService.setPermissions(ADMIN, 't1', {
      scheduleClasses: true,
      createExams: true,
    });
    assert.deepEqual(result, { scheduleClasses: true, createExams: true });
    assert.equal(fake.store.meetings.m1.status, 'scheduled');
    assert.equal(fake.store.exams.e1.status, 'published');
    assert.equal(auditEntries(fake, 'permission.cascade').length, 0);
    assert.equal(auditEntries(fake, 'permission.update').length, 1);
    assert.equal(notifyCalls.length, 0);
  });
});

test('a forced transaction retry still produces exactly one cascade entry and one push', async () => {
  const fake = fakeFirestore(
    seedStore({
      meetings: {
        m1: {
          meeting_id: 'm1',
          class_id: 'c1',
          teacher_id: 't1',
          jitsi_room_name: 'secret-room-1',
          status: 'scheduled',
        },
      },
      exams: {
        e2: { exam_id: 'e2', class_id: 'c1', teacher_id: 't1', status: 'published' },
      },
      exam_attempts: {
        e2_s1: { attempt_id: 'e2_s1', exam_id: 'e2', student_id: 's1' },
      },
    })
  );
  fake.setRetryHook(() => {});
  const notifyCalls = [];

  await withProviders(fake, notifyCalls, async () => {
    const result = await permissionService.setPermissions(ADMIN, 't1', {
      scheduleClasses: false,
      createExams: false,
    });
    assert.deepEqual(result, { scheduleClasses: false, createExams: false });
    assert.equal(fake.store.meetings.m1.status, 'cancelled');
    assert.equal(fake.store.exams.e2.status, 'closed');
    assert.equal(auditEntries(fake, 'permission.cascade').length, 1);
    assert.equal(auditEntries(fake, 'permission.update').length, 1);
    assert.equal(notifyCalls.length, 1, 'pushes run after commit for the winner only');
  });
});

test('revoking only scheduleClasses leaves exams published and cascades no exam counts', async () => {
  const fake = fakeFirestore(
    seedStore({
      meetings: {
        m1: {
          meeting_id: 'm1',
          class_id: 'c1',
          teacher_id: 't1',
          jitsi_room_name: 'secret-room-1',
          status: 'scheduled',
        },
      },
      exams: {
        e1: { exam_id: 'e1', class_id: 'c1', teacher_id: 't1', status: 'published' },
      },
    })
  );
  const notifyCalls = [];

  await withProviders(fake, notifyCalls, async () => {
    const result = await permissionService.setPermissions(ADMIN, 't1', {
      scheduleClasses: false,
    });
    assert.deepEqual(result, { scheduleClasses: false, createExams: true });
    assert.equal(fake.store.meetings.m1.status, 'cancelled');
    assert.equal(fake.store.exams.e1.status, 'published');
    const cascades = auditEntries(fake, 'permission.cascade');
    assert.equal(cascades.length, 1);
    assert.deepEqual(cascades[0].summary, {
      meetings_cancelled: 1,
      exams_unpublished: 0,
      exams_closed: 0,
    });
    assert.equal(notifyCalls.length, 1);
  });
});

// --- Task 2: idempotent repeats and bounded follow-up batches ---------------

function manyMeetings(count) {
  const meetings = {};
  for (let i = 1; i <= count; i += 1) {
    const id = `m${String(i).padStart(3, '0')}`;
    meetings[id] = {
      meeting_id: id,
      class_id: 'c1',
      teacher_id: 't1',
      jitsi_room_name: `secret-${id}`,
      status: 'scheduled',
    };
  }
  return meetings;
}

test('a repeated identical revoke writes no new cascade entry and sends no new push', async () => {
  const fake = fakeFirestore(
    seedStore({
      meetings: {
        m1: {
          meeting_id: 'm1',
          class_id: 'c1',
          teacher_id: 't1',
          jitsi_room_name: 'secret-room-1',
          status: 'scheduled',
        },
      },
      exams: {
        e1: { exam_id: 'e1', class_id: 'c1', teacher_id: 't1', status: 'published' },
      },
    })
  );
  const notifyCalls = [];

  await withProviders(fake, notifyCalls, async () => {
    const patch = { scheduleClasses: false, createExams: false };
    await permissionService.setPermissions(ADMIN, 't1', patch);
    assert.equal(auditEntries(fake, 'permission.cascade').length, 1);
    assert.equal(notifyCalls.length, 1);

    const again = await permissionService.setPermissions(ADMIN, 't1', patch);
    assert.deepEqual(again, { scheduleClasses: false, createExams: false });
    assert.equal(auditEntries(fake, 'permission.cascade').length, 1, 'no second cascade summary');
    assert.equal(notifyCalls.length, 1, 'no second push');
    assert.equal(fake.store.meetings.m1.status, 'cancelled');
    assert.equal(fake.store.exams.e1.status, 'draft');
  });
});

test('51 scheduled meetings: the transaction batch plus one follow-up pass cancels every meeting exactly once', async () => {
  const fake = fakeFirestore(seedStore({ meetings: manyMeetings(51) }));
  const notifyCalls = [];

  await withProviders(fake, notifyCalls, async () => {
    const result = await permissionService.setPermissions(ADMIN, 't1', {
      scheduleClasses: false,
      createExams: false,
    });
    assert.deepEqual(result, { scheduleClasses: false, createExams: false });

    for (const meeting of Object.values(fake.store.meetings)) {
      assert.equal(meeting.status, 'cancelled');
      assert.ok(meeting.cancelled_at instanceof Timestamp);
    }

    // Exactly one push per meeting, each naming its own meetingId.
    assert.equal(notifyCalls.length, 51);
    assert.equal(new Set(notifyCalls.map((call) => call.payload.meetingId)).size, 51);

    // One cascade entry per pass (50 + 1), counts summing to 51, no pass
    // exceeding CASCADE_LIMIT.
    const cascades = auditEntries(fake, 'permission.cascade');
    assert.equal(cascades.length, 2);
    assert.equal(
      cascades.reduce((sum, entry) => sum + entry.summary.meetings_cancelled, 0),
      51
    );
    for (const entry of cascades) {
      assert.ok(entry.summary.meetings_cancelled <= 50);
      assert.equal(entry.summary.exams_unpublished, 0);
      assert.equal(entry.summary.exams_closed, 0);
    }
  });
});

test('51 published no-attempt exams are all drafted across bounded passes', async () => {
  const exams = {};
  for (let i = 1; i <= 51; i += 1) {
    const id = `e${String(i).padStart(3, '0')}`;
    exams[id] = { exam_id: id, class_id: 'c1', teacher_id: 't1', status: 'published' };
  }
  const fake = fakeFirestore(seedStore({ exams }));
  const notifyCalls = [];

  await withProviders(fake, notifyCalls, async () => {
    await permissionService.setPermissions(ADMIN, 't1', { createExams: false });
    for (const exam of Object.values(fake.store.exams)) {
      assert.equal(exam.status, 'draft');
    }
    const cascades = auditEntries(fake, 'permission.cascade');
    assert.equal(cascades.length, 2);
    assert.equal(
      cascades.reduce((sum, entry) => sum + entry.summary.exams_unpublished, 0),
      51
    );
    assert.equal(notifyCalls.length, 0);
  });
});

test('a meeting concurrently cancelled between passes is counted 0 and pushed 0 times', async () => {
  const fake = fakeFirestore(seedStore({ meetings: manyMeetings(51) }));
  const marker = Timestamp.fromMillis(123456789);
  const notifyCalls = [];
  // Simulate a concurrent cancelMeeting landing after the first pass commits
  // (during its post-commit pushes, before the follow-up pass reads).
  let concurrentDone = false;

  __setFirestoreProvider(() => fake);
  if (typeof permissionService.__setNotifierProvider === 'function') {
    permissionService.__setNotifierProvider(async (classId, payload) => {
      notifyCalls.push({ classId, payload: { ...payload } });
      if (!concurrentDone) {
        concurrentDone = true;
        fake.store.meetings.m051.status = 'cancelled';
        fake.store.meetings.m051.cancelled_at = marker;
      }
    });
  }
  try {
    await permissionService.setPermissions(ADMIN, 't1', { scheduleClasses: false });
  } finally {
    __resetFirestoreProvider();
    if (typeof permissionService.__resetNotifierProvider === 'function') {
      permissionService.__resetNotifierProvider();
    }
  }

  assert.equal(fake.store.meetings.m051.status, 'cancelled');
  assert.equal(
    fake.store.meetings.m051.cancelled_at,
    marker,
    'the follow-up pass must not re-transition a concurrently cancelled meeting'
  );
  assert.equal(notifyCalls.length, 50);
  assert.equal(
    notifyCalls.some((call) => call.payload.meetingId === 'm051'),
    false,
    'the concurrently cancelled meeting is never pushed by the cascade'
  );
  const cascades = auditEntries(fake, 'permission.cascade');
  assert.equal(cascades.length, 1);
  assert.equal(cascades[0].summary.meetings_cancelled, 50);
});

// WR-03: the old hard stop (first pass + 10 follow-ups = 550 meetings)
// could silently strand a prolific teacher's remaining scheduled classes,
// still fully joinable. Continuation now drains until no truncated pass
// remains: 601 meetings — past the old ceiling — all end cancelled.
test('WR-03: 601 scheduled meetings drain completely, past the old 550 hard stop', async () => {
  const fake = fakeFirestore(seedStore({ meetings: manyMeetings(601) }));
  const notifyCalls = [];

  await withProviders(fake, notifyCalls, async () => {
    const result = await permissionService.setPermissions(ADMIN, 't1', {
      scheduleClasses: false,
    });
    assert.deepEqual(result, { scheduleClasses: false, createExams: true });

    for (const meeting of Object.values(fake.store.meetings)) {
      assert.equal(meeting.status, 'cancelled', 'no leftover scheduled meeting may remain');
    }
    assert.equal(notifyCalls.length, 601);
    assert.equal(new Set(notifyCalls.map((call) => call.payload.meetingId)).size, 601);

    const cascades = auditEntries(fake, 'permission.cascade');
    assert.equal(
      cascades.reduce((sum, entry) => sum + entry.summary.meetings_cancelled, 0),
      601,
      'per-pass counts sum to every drained meeting'
    );
    for (const entry of cascades) {
      assert.ok(entry.summary.meetings_cancelled <= 50, 'each transaction stays bounded');
    }
  });
});

// WR-02: pushes run after the revoke commits. A throwing notifier must not
// escape setPermissions (its retry would be a false->false no-op), must not
// skip the remaining meetings in the pass, and must not stop the bounded
// continuation passes — every meeting still ends cancelled.
test('WR-02: push failures are logged per meeting and never abort the cascade or its continuation', async () => {
  const fake = fakeFirestore(seedStore({ meetings: manyMeetings(51) }));
  const attempted = [];

  __setFirestoreProvider(() => fake);
  permissionService.__setNotifierProvider(async (classId, payload) => {
    attempted.push(payload.meetingId);
    throw new Error('FCM unavailable');
  });
  try {
    const result = await permissionService.setPermissions(ADMIN, 't1', {
      scheduleClasses: false,
    });
    assert.deepEqual(result, { scheduleClasses: false, createExams: true });
  } finally {
    __resetFirestoreProvider();
    permissionService.__resetNotifierProvider();
  }

  for (const meeting of Object.values(fake.store.meetings)) {
    assert.equal(meeting.status, 'cancelled', 'continuation passes still drain the backlog');
  }
  assert.equal(attempted.length, 51, 'every meeting push is attempted despite earlier failures');
  assert.equal(new Set(attempted).size, 51);
});
