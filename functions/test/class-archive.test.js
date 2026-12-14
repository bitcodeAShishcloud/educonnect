'use strict';

// 09-02 Task 1 (tracer, TDD RED): class archive as a claim-once soft
// transition. Unit-style with a local fake Firestore (runTransaction +
// where/limit queries) and the injected notifier seam. No emulator, network or
// credential is involved.
//
// The fake serializes transactions: real Firestore aborts and retries one of
// two transactions that read the same document, so the committed order is
// always sequential. Modelling that here is what lets the concurrent-claim
// proof assert a single winner instead of two optimistic claims.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Timestamp } = require('firebase-admin/firestore');

// Guarded require: the RED run must fail on the targeted assertion (the
// archive entry point does not exist yet), not on a module-load crash.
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
  let txQueue = Promise.resolve();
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
    runTransaction(updateFunction) {
      const run = async () => {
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
      };
      const next = txQueue.then(run, run);
      txQueue = next.then(
        () => undefined,
        () => undefined
      );
      return next;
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
  assert.equal(typeof classService.archiveClass, 'function');
  if (typeof classService.__setNotifierProvider === 'function') {
    classService.__setNotifierProvider(() => recordingNotifier(notifyCalls));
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
      t1: { uid: 't1', role: 'teacher', email: 't1@example.test' },
    },
    classes: {
      c1: {
        class_id: 'c1',
        batch_name: 'Batch A',
        teacher_id: 't1',
        student_ids: ['s1', 's2'],
      },
    },
    meetings: {},
    exams: {},
    submissions: {},
    exam_drafts: {},
    exam_attempts: {},
    audit_logs: {},
    ...extra,
  };
}

function auditEntries(fake, action) {
  return Object.values(fake.store.audit_logs ?? {}).filter((row) => row.action === action);
}

test('archiveClass claims the class, cancels scheduled meetings, closes published exams and preserves drafts, history and results', async () => {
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
        m2: {
          meeting_id: 'm2',
          class_id: 'c1',
          teacher_id: 't1',
          jitsi_room_name: 'secret-room-2',
          status: 'ongoing',
        },
        m3: {
          meeting_id: 'm3',
          class_id: 'c1',
          teacher_id: 't1',
          jitsi_room_name: 'secret-room-3',
          status: 'ended',
        },
      },
      exams: {
        e1: { exam_id: 'e1', class_id: 'c1', teacher_id: 't1', status: 'published' },
        e2: { exam_id: 'e2', class_id: 'c1', teacher_id: 't1', status: 'draft' },
        e3: { exam_id: 'e3', class_id: 'c1', teacher_id: 't1', status: 'closed' },
      },
      submissions: {
        'e1_s1': {
          submission_id: 'e1_s1',
          exam_id: 'e1',
          student_id: 's1',
          answers: { q1: 0 },
          marks_obtained: 5,
        },
      },
      exam_drafts: {
        'e2_s1': { student_id: 's1', answers: { q1: 1 } },
      },
      exam_attempts: {
        'e1_s2': { attempt_id: 'e1_s2', exam_id: 'e1', student_id: 's2', deadline: 1234 },
      },
    })
  );
  const preservedBefore = {
    submissions: structuredClone(fake.store.submissions),
    exam_drafts: structuredClone(fake.store.exam_drafts),
    exam_attempts: structuredClone(fake.store.exam_attempts),
    classes: structuredClone(fake.store.classes),
  };
  const notifyCalls = [];

  await withService(fake, notifyCalls, async () => {
    const result = await classService.archiveClass(ADMIN, 'c1');

    assert.deepEqual(result, {
      class_id: 'c1',
      archived: true,
      claimed: true,
      complete: true,
      meetings_cancelled: 1,
      exams_closed: 1,
    });

    // The class survives with the additive marker; ownership/membership stay.
    assert.equal(fake.store.classes.c1.teacher_id, 't1');
    assert.deepEqual(fake.store.classes.c1.student_ids, ['s1', 's2']);
    assert.ok(fake.store.classes.c1.archived_at instanceof Timestamp);
    assert.equal(fake.store.classes.c1.archived_by, 'admin-1');

    // Only scheduled meetings cancel; ongoing/ended are never force-ended.
    assert.equal(fake.store.meetings.m1.status, 'cancelled');
    assert.ok(fake.store.meetings.m1.cancelled_at instanceof Timestamp);
    assert.equal(fake.store.meetings.m2.status, 'ongoing');
    assert.equal(fake.store.meetings.m3.status, 'ended');

    // Only published exams close; drafts stay draft, history keeps closed_at.
    assert.equal(fake.store.exams.e1.status, 'closed');
    assert.ok(fake.store.exams.e1.closed_at instanceof Timestamp);
    assert.equal(fake.store.exams.e2.status, 'draft');
    assert.equal(fake.store.exams.e3.status, 'closed');

    // Results, drafts and attempts are byte-for-byte untouched.
    assert.deepEqual(fake.store.submissions, preservedBefore.submissions);
    assert.deepEqual(fake.store.exam_drafts, preservedBefore.exam_drafts);
    assert.deepEqual(fake.store.exam_attempts, preservedBefore.exam_attempts);

    // Exactly one claim entry; productive passes add cascade summaries.
    const archives = auditEntries(fake, 'class.archive');
    assert.equal(archives.length, 1);
    assert.equal(archives[0].target_type, 'class');
    assert.equal(archives[0].target_id, 'c1');
    assert.deepEqual(archives[0].summary, { class_id: 'c1' });

    const cascades = auditEntries(fake, 'class.cascade');
    assert.ok(cascades.length >= 1);
    assert.equal(
      cascades.reduce((sum, entry) => sum + entry.summary.meetings_cancelled, 0),
      1
    );
    assert.equal(cascades.reduce((sum, entry) => sum + entry.summary.exams_closed, 0), 1);
    for (const entry of cascades) {
      assert.equal(entry.summary.exams_transferred, 0);
    }

    // Notifier: one meeting-cancelled per cancelled meeting, one class-archived
    // fan-out to students and one to the teacher, all secret-free.
    const classPushes = notifyCalls.filter((call) => call.fn === 'notifyClass');
    const userPushes = notifyCalls.filter((call) => call.fn === 'notifyUser');
    assert.equal(classPushes.length, 2);
    assert.equal(userPushes.length, 1);

    const cancelledPush = classPushes.find((call) => call.payload.kind === 'meeting-cancelled');
    assert.deepEqual(Object.keys(cancelledPush.payload).sort(), [
      'classId',
      'kind',
      'meetingId',
    ]);
    assert.equal(cancelledPush.payload.meetingId, 'm1');

    const archivedClassPush = classPushes.find((call) => call.payload.kind === 'class-archived');
    assert.deepEqual(Object.keys(archivedClassPush.payload).sort(), ['classId', 'kind']);
    assert.equal(archivedClassPush.payload.classId, 'c1');

    assert.equal(userPushes[0].uid, 't1');
    assert.deepEqual(Object.keys(userPushes[0].payload).sort(), ['classId', 'kind']);
    assert.equal(userPushes[0].payload.kind, 'class-archived');

    const serialized = JSON.stringify(notifyCalls);
    assert.ok(!serialized.includes('secret-room'), 'no room name in any payload');
    assert.ok(!serialized.includes('@example.test'), 'no email in any payload');
  });
});

test('a repeat archive is a claimed-false no-op with no audit row and no push', async () => {
  const fake = fakeFirestore(
    seedStore({
      meetings: {
        m1: { meeting_id: 'm1', class_id: 'c1', teacher_id: 't1', status: 'scheduled' },
      },
      exams: {
        e1: { exam_id: 'e1', class_id: 'c1', teacher_id: 't1', status: 'published' },
      },
    })
  );
  const notifyCalls = [];

  await withService(fake, notifyCalls, async () => {
    const first = await classService.archiveClass(ADMIN, 'c1');
    assert.equal(first.claimed, true);
    const callsAfterFirst = notifyCalls.length;
    const auditAfterFirst = Object.keys(fake.store.audit_logs).length;

    const second = await classService.archiveClass(ADMIN, 'c1');
    assert.deepEqual(second, {
      class_id: 'c1',
      archived: true,
      claimed: false,
      complete: true,
      meetings_cancelled: 0,
      exams_closed: 0,
    });

    assert.equal(Object.keys(fake.store.audit_logs).length, auditAfterFirst);
    assert.equal(notifyCalls.length, callsAfterFirst);
    assert.equal(auditEntries(fake, 'class.archive').length, 1);
  });
});

test('archiveClass on a missing class rejects 404 NOT_FOUND with zero writes', async () => {
  const fake = fakeFirestore(seedStore());
  const notifyCalls = [];
  await withService(fake, notifyCalls, async () => {
    await assert.rejects(
      () => classService.archiveClass(ADMIN, 'missing-class'),
      (err) => {
        assert.equal(err.code, 'NOT_FOUND');
        assert.equal(err.status, 404);
        return true;
      }
    );
    assert.equal(Object.keys(fake.store.audit_logs).length, 0);
    assert.equal(notifyCalls.length, 0);
  });
});

test('firestore.indexes.json declares class_id+status composites for meetings and exams', () => {
  const indexPath = path.join(__dirname, '..', '..', 'firestore.indexes.json');
  const config = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  const indexes = config.indexes ?? [];
  const findComposite = (collectionGroup) =>
    indexes.find(
      (index) =>
        index.collectionGroup === collectionGroup &&
        index.queryScope === 'COLLECTION' &&
        Array.isArray(index.fields) &&
        index.fields.length === 2 &&
        index.fields[0].fieldPath === 'class_id' &&
        index.fields[0].order === 'ASCENDING' &&
        index.fields[1].fieldPath === 'status' &&
        index.fields[1].order === 'ASCENDING'
    );
  assert.ok(findComposite('meetings'), 'meetings(class_id ASC, status ASC) must exist');
  assert.ok(findComposite('exams'), 'exams(class_id ASC, status ASC) must exist');

  // CR-01: the reassign drain filters class_id + teacher_id + status in ONE
  // query. Firestore's index merging covers equality filters only, never the
  // `in` on status, so this exact three-field composite must be declared.
  const reassignDrainIndex = indexes.find(
    (index) =>
      index.collectionGroup === 'exams' &&
      index.queryScope === 'COLLECTION' &&
      Array.isArray(index.fields) &&
      index.fields.length === 3 &&
      index.fields[0].fieldPath === 'class_id' &&
      index.fields[0].order === 'ASCENDING' &&
      index.fields[1].fieldPath === 'teacher_id' &&
      index.fields[1].order === 'ASCENDING' &&
      index.fields[2].fieldPath === 'status' &&
      index.fields[2].order === 'ASCENDING'
  );
  assert.ok(
    reassignDrainIndex,
    'exams(class_id ASC, teacher_id ASC, status ASC) must exist for the reassign drain'
  );

  // Tie the declaration to the real query source so a changed query cannot
  // leave a stale index claiming coverage it no longer provides.
  const classSource = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'services', 'classService.js'),
    'utf8'
  );
  assert.match(
    classSource,
    /\.where\('class_id',\s*'==',\s*classId\)\s*\.where\('teacher_id',\s*'==',\s*drainFrom\)\s*\.where\('status',\s*'in',\s*\['draft',\s*'published'\]\)/
  );
});

// --- Task 2: archived-class 409 guards on every write path -------------------

function expectApiError(code, status) {
  return (err) => {
    assert.equal(err.code, code);
    assert.equal(err.status, status);
    return true;
  };
}

const meetingService = require('../src/services/meetingService');
const examService = require('../src/services/examService');

function archivedStore(extra = {}) {
  const store = seedStore(extra);
  store.classes.c1.archived_at = Timestamp.now();
  return store;
}

async function withArchivedServices(fake, notifyCalls, fn) {
  __setFirestoreProvider(() => fake);
  meetingService.__setFirestoreProvider(() => fake);
  examService.__setFirestoreProvider(() => fake);
  const notify = async (classId, payload) => {
    notifyCalls.push({ fn: 'notify', classId, payload: { ...payload } });
  };
  meetingService.__setNotifierProvider(notify);
  examService.__setNotifierProvider(notify);
  try {
    await fn();
  } finally {
    __resetFirestoreProvider();
    meetingService.__resetProviders();
    examService.__resetProviders();
  }
}

test('createMeeting refuses an archived class with 409 CLASS_ARCHIVED for the owning teacher and an admin on-behalf, writing nothing', async () => {
  const fake = fakeFirestore(archivedStore());
  const notifyCalls = [];
  await withArchivedServices(fake, notifyCalls, async () => {
    const contexts = [
      { actorUid: 't1', teacherUid: 't1', actorRole: 'teacher' },
      {
        actorUid: 'admin-1',
        teacherUid: 't1',
        actorRole: 'admin',
        actorEmail: 'admin@example.test',
        override: true,
      },
    ];
    for (const ctx of contexts) {
      await assert.rejects(
        () =>
          meetingService.createMeeting(ctx, {
            class_id: 'c1',
            title: 'Nope',
            scheduled_time: Date.now() + 60_000,
          }),
        expectApiError('CLASS_ARCHIVED', 409)
      );
    }
    assert.equal(Object.keys(fake.store.meetings).length, 0);
    assert.equal(Object.keys(fake.store.audit_logs).length, 0);
    assert.equal(notifyCalls.length, 0);
  });
});

test('createExam refuses an archived class with 409 CLASS_ARCHIVED and writes nothing', async () => {
  const fake = fakeFirestore(archivedStore());
  const notifyCalls = [];
  await withArchivedServices(fake, notifyCalls, async () => {
    await assert.rejects(
      () =>
        examService.createExam(
          { actorUid: 't1', teacherUid: 't1', actorRole: 'teacher' },
          {
            class_id: 'c1',
            title: 'Blocked',
            duration_minutes: 30,
            questions: [
              {
                id: 'q1',
                question_text: 'Q1',
                options: ['a', 'b'],
                correct_option_index: 0,
                marks: 1,
              },
            ],
          }
        ),
      expectApiError('CLASS_ARCHIVED', 409)
    );
    assert.equal(Object.keys(fake.store.exams).length, 0);
    assert.equal(Object.keys(fake.store.audit_logs).length, 0);
    assert.equal(notifyCalls.length, 0);
  });
});

test('publishExam refuses a draft in an archived class but keeps the already-published no-op', async () => {
  const fake = fakeFirestore(
    archivedStore({
      exams: {
        draft1: { exam_id: 'draft1', class_id: 'c1', teacher_id: 't1', status: 'draft' },
        live1: { exam_id: 'live1', class_id: 'c1', teacher_id: 't1', status: 'published' },
      },
    })
  );
  const notifyCalls = [];
  await withArchivedServices(fake, notifyCalls, async () => {
    const ctx = { actorUid: 't1', teacherUid: 't1', actorRole: 'teacher' };
    await assert.rejects(
      () => examService.publishExam('draft1', undefined, ctx),
      expectApiError('CLASS_ARCHIVED', 409)
    );
    assert.equal(fake.store.exams.draft1.status, 'draft');

    const noop = await examService.publishExam('live1', undefined, ctx);
    assert.deepEqual(noop, { exam_id: 'live1', status: 'published' });
    assert.equal(Object.keys(fake.store.audit_logs).length, 0);
    assert.equal(notifyCalls.length, 0);
  });
});

// --- Task 3: idempotent repeat and concurrent archive at scale ---------------

function scaleStore() {
  const meetings = {};
  for (let i = 1; i <= 120; i += 1) {
    const id = `m${String(i).padStart(3, '0')}`;
    meetings[id] = {
      meeting_id: id,
      class_id: 'c1',
      teacher_id: 't1',
      jitsi_room_name: `secret-${id}`,
      status: 'scheduled',
    };
  }
  meetings.ongoing = {
    meeting_id: 'ongoing',
    class_id: 'c1',
    teacher_id: 't1',
    status: 'ongoing',
  };
  meetings.ended = { meeting_id: 'ended', class_id: 'c1', teacher_id: 't1', status: 'ended' };

  const exams = {};
  for (let i = 1; i <= 120; i += 1) {
    const id = `e${String(i).padStart(3, '0')}`;
    exams[id] = {
      exam_id: id,
      class_id: 'c1',
      teacher_id: 't1',
      status: 'published',
    };
  }
  exams.draftX = { exam_id: 'draftX', class_id: 'c1', teacher_id: 't1', status: 'draft' };
  exams.closedX = { exam_id: 'closedX', class_id: 'c1', teacher_id: 't1', status: 'closed' };

  return seedStore({
    meetings,
    exams,
    submissions: { sub1: { submission_id: 'sub1', exam_id: 'e001', student_id: 's1', marks_obtained: 5 } },
    exam_drafts: { draft1: { student_id: 's1', answers: { q1: 1 } } },
    exam_attempts: { att1: { attempt_id: 'att1', exam_id: 'e001', student_id: 's2', deadline: 999 } },
  });
}

test('120 scheduled meetings and 120 published exams drain fully with zero orphans and preserved siblings', async () => {
  const fake = fakeFirestore(scaleStore());
  const notifyCalls = [];
  const preservedBefore = JSON.stringify({
    meetings: {
      ongoing: fake.store.meetings.ongoing,
      ended: fake.store.meetings.ended,
    },
    exams: { draftX: fake.store.exams.draftX, closedX: fake.store.exams.closedX },
    submissions: fake.store.submissions,
    exam_drafts: fake.store.exam_drafts,
    exam_attempts: fake.store.exam_attempts,
  });

  await withService(fake, notifyCalls, async () => {
    const result = await classService.archiveClass(ADMIN, 'c1');
    assert.equal(result.claimed, true);
    assert.equal(result.meetings_cancelled, 120);
    assert.equal(result.exams_closed, 120);

    // Orphan queries by class_id: nothing scheduled or published remains.
    const scheduled = Object.values(fake.store.meetings).filter(
      (row) => row.class_id === 'c1' && row.status === 'scheduled'
    );
    const published = Object.values(fake.store.exams).filter(
      (row) => row.class_id === 'c1' && row.status === 'published'
    );
    assert.equal(scheduled.length, 0);
    assert.equal(published.length, 0);

    // Siblings around the scale seed are byte-for-byte unchanged.
    const preservedAfter = JSON.stringify({
      meetings: {
        ongoing: fake.store.meetings.ongoing,
        ended: fake.store.meetings.ended,
      },
      exams: { draftX: fake.store.exams.draftX, closedX: fake.store.exams.closedX },
      submissions: fake.store.submissions,
      exam_drafts: fake.store.exam_drafts,
      exam_attempts: fake.store.exam_attempts,
    });
    assert.equal(preservedAfter, preservedBefore);

    // Multi-pass drain: several bounded cascade summaries, exact totals.
    const cascades = auditEntries(fake, 'class.cascade');
    assert.ok(cascades.length >= 3, 'the 120/120 seed needs several bounded passes');
    assert.equal(
      cascades.reduce((sum, entry) => sum + entry.summary.meetings_cancelled, 0),
      120
    );
    assert.equal(cascades.reduce((sum, entry) => sum + entry.summary.exams_closed, 0), 120);
    for (const entry of cascades) {
      assert.ok(entry.summary.meetings_cancelled <= 50);
      assert.ok(entry.summary.exams_closed <= 50);
    }

    // Exactly one meeting-cancelled push per meeting, all unique.
    const cancelledPushes = notifyCalls.filter((c) => c.payload.kind === 'meeting-cancelled');
    assert.equal(cancelledPushes.length, 120);
    assert.equal(new Set(cancelledPushes.map((c) => c.payload.meetingId)).size, 120);
  });
});

test('two concurrent archives produce exactly one claim, one audit row and one notification set; a third is a no-op', async () => {
  const fake = fakeFirestore(
    seedStore({
      meetings: {
        m1: { meeting_id: 'm1', class_id: 'c1', teacher_id: 't1', status: 'scheduled' },
      },
      exams: {
        e1: { exam_id: 'e1', class_id: 'c1', teacher_id: 't1', status: 'published' },
      },
    })
  );
  const notifyCalls = [];

  await withService(fake, notifyCalls, async () => {
    // The fake serializes transactions exactly like Firestore's contention
    // retry: the second claim re-reads the committed marker.
    const results = await Promise.all([
      classService.archiveClass(ADMIN, 'c1'),
      classService.archiveClass(ADMIN, 'c1'),
    ]);
    assert.equal(results.filter((r) => r.claimed).length, 1, 'exactly one winner');
    assert.equal(results.filter((r) => !r.claimed).length, 1);
    const winner = results.find((r) => r.claimed);
    assert.equal(winner.meetings_cancelled, 1);
    assert.equal(winner.exams_closed, 1);

    assert.equal(auditEntries(fake, 'class.archive').length, 1);
    assert.equal(
      notifyCalls.filter((c) => c.fn === 'notifyClass' && c.payload.kind === 'class-archived')
        .length,
      1,
      'one class-archived fan-out'
    );
    assert.equal(
      notifyCalls.filter((c) => c.fn === 'notifyUser' && c.payload.kind === 'class-archived')
        .length,
      1,
      'one class-archived teacher push'
    );
    assert.equal(
      notifyCalls.filter((c) => c.payload.kind === 'meeting-cancelled').length,
      1,
      'the meeting is cancelled exactly once'
    );

    const before = JSON.stringify(fake.store);
    const third = await classService.archiveClass(ADMIN, 'c1');
    assert.equal(third.claimed, false);
    assert.equal(JSON.stringify(fake.store), before, 'a sequential repeat changes nothing');
  });
});

// --- WR-02: a partial cascade is resumable and never reports success ---------

test('a failed archive drain leaves a resumable marker; a repeat archive drains it without re-notifying', async () => {
  let failures = 1;
  const fake = fakeFirestore(
    seedStore({
      meetings: {
        m1: { meeting_id: 'm1', class_id: 'c1', teacher_id: 't1', status: 'scheduled' },
      },
      exams: {
        e1: { exam_id: 'e1', class_id: 'c1', teacher_id: 't1', status: 'published' },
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
      () => classService.archiveClass(ADMIN, 'c1'),
      /transient firestore failure/
    );

    // The claim committed and the marker records the unfinished drain.
    assert.ok(fake.store.classes.c1.archived_at instanceof Timestamp);
    assert.deepEqual(fake.store.classes.c1.cascade_pending, { kind: 'archive' });
    // The archive notification went out with the claim, before the failure.
    assert.equal(
      notifyCalls.filter((c) => c.payload.kind === 'class-archived').length,
      2,
      'student fan-out plus teacher push, sent once'
    );
    const pushesAfterFailure = notifyCalls.length;

    // A repeat archive resumes the marker's drain instead of no-opping.
    const retried = await classService.archiveClass(ADMIN, 'c1');
    assert.equal(retried.claimed, false);
    assert.equal(retried.complete, true);
    assert.equal(retried.meetings_cancelled, 1);
    assert.equal(retried.exams_closed, 1);
    assert.equal(fake.store.meetings.m1.status, 'cancelled');
    assert.equal(fake.store.exams.e1.status, 'closed');
    assert.equal(fake.store.classes.c1.cascade_pending, null, 'marker cleared on completion');
    // Only the meeting-cancelled push of the resumed pass is new.
    assert.equal(notifyCalls.length, pushesAfterFailure + 1);
    assert.equal(notifyCalls.at(-1).payload.kind, 'meeting-cancelled');
  });
});

test('an archived class refuses meeting joins and exam starts for members while a live attempt still finishes', async () => {
  const start = Timestamp.fromMillis(Date.now() - 60 * 1000);
  const fake = fakeFirestore(
    archivedStore({
      meetings: {
        ongoing: {
          meeting_id: 'ongoing',
          class_id: 'c1',
          teacher_id: 't1',
          jitsi_room_name: 'secret-ongoing',
          status: 'ongoing',
        },
      },
      exams: {
        live: {
          exam_id: 'live',
          class_id: 'c1',
          teacher_id: 't1',
          status: 'published',
          start_time: start,
          duration_minutes: 30,
          total_marks: 5,
          questions: [
            {
              id: 'q1',
              question_text: 'Q1',
              options: ['a', 'b'],
              correct_option_index: 0,
              marks: 5,
            },
          ],
        },
      },
      exam_attempts: {
        live_s1: {
          attempt_id: 'live_s1',
          exam_id: 'live',
          student_id: 's1',
          class_id: 'c1',
          deadline: Timestamp.fromMillis(Date.now() + 10 * 60 * 1000),
        },
      },
    })
  );
  const notifyCalls = [];

  await withArchivedServices(fake, notifyCalls, async () => {
    // Membership survives the archive, but the room secret never does.
    await assert.rejects(
      () => meetingService.getJoinInfo('s1', 'ongoing', 'student'),
      expectApiError('CLASS_ARCHIVED', 409)
    );

    // A recorded attempt keeps the attempt-first path...
    const projection = await examService.getExamForStudent('s1', 'live');
    assert.equal(projection.examId, 'live');
    const submitted = await examService.submitExam('s1', 'live', { q1: 0 });
    assert.equal(submitted.marks_obtained, 5);

    // ...while a member with no attempt can neither start, autosave nor submit.
    for (const call of [
      () => examService.getExamForStudent('s2', 'live'),
      () => examService.saveDraft('s2', 'live', { q1: 0 }),
      () => examService.submitExam('s2', 'live', { q1: 0 }),
    ]) {
      await assert.rejects(call, expectApiError('CLASS_ARCHIVED', 409));
    }
    assert.equal(fake.store.exam_attempts.live_s2, undefined, 'no attempt is written');
    assert.equal(fake.store.exam_drafts.live_s2, undefined, 'no draft is written');
    assert.equal(fake.store.submissions.live_s2, undefined, 'no submission is written');
  });
});

// --- 11-02: forced transaction retry on the archive claim -------------------

test('a forced transaction retry on the archive claim still commits exactly one audit row and the single-run notification set', async () => {
  const fake = fakeFirestore(
    seedStore({
      meetings: {
        m1: { meeting_id: 'm1', class_id: 'c1', teacher_id: 't1', status: 'scheduled' },
      },
      exams: {
        e1: { exam_id: 'e1', class_id: 'c1', teacher_id: 't1', status: 'published' },
      },
    })
  );
  let hookFires = 0;
  fake.setRetryHook(() => {
    hookFires += 1;
  });
  const notifyCalls = [];

  await withService(fake, notifyCalls, async () => {
    const result = await classService.archiveClass(ADMIN, 'c1');

    assert.equal(hookFires, 1, 'attempt 0 must be discarded and the claim callback re-run once');
    assert.deepEqual(result, {
      class_id: 'c1',
      archived: true,
      claimed: true,
      complete: true,
      meetings_cancelled: 1,
      exams_closed: 1,
    });
    assert.ok(fake.store.classes.c1.archived_at instanceof Timestamp);
    assert.equal(fake.store.classes.c1.archived_by, 'admin-1');
    assert.equal(fake.store.meetings.m1.status, 'cancelled');
    assert.equal(fake.store.exams.e1.status, 'closed');

    const archives = auditEntries(fake, 'class.archive');
    assert.equal(archives.length, 1, 'a retried archive claim must not write a second audit row');
    assert.equal(archives[0].target_id, 'c1');
    const cascades = auditEntries(fake, 'class.cascade');
    assert.equal(
      cascades.reduce((sum, entry) => sum + entry.summary.meetings_cancelled, 0),
      1
    );
    assert.equal(cascades.reduce((sum, entry) => sum + entry.summary.exams_closed, 0), 1);

    // Single-run multiset: one meeting-cancelled class push, one
    // class-archived class push, one class-archived teacher push.
    const classPushes = notifyCalls.filter((call) => call.fn === 'notifyClass');
    const userPushes = notifyCalls.filter((call) => call.fn === 'notifyUser');
    assert.equal(classPushes.length, 2);
    assert.deepEqual(
      classPushes.map((c) => c.payload.kind).sort(),
      ['class-archived', 'meeting-cancelled']
    );
    assert.equal(userPushes.length, 1);
    assert.equal(userPushes[0].uid, 't1');
    assert.equal(userPushes[0].payload.kind, 'class-archived');
  });
});
