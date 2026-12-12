'use strict';

// 07-02 Task 2 (TDD): publish/close exam claims with on-behalf attribution.
// The Firestore handle, clock and notifier are injected fakes: no emulator,
// FCM, credentials or network. Run with `node --test functions/test/exam-close.test.js`.

const { afterEach, test } = require('node:test');
const assert = require('node:assert/strict');
const examService = require('../src/services/examService');

const NOW = 2_000_000_000_000;
const ADMIN_CTX = {
  actorUid: 'admin-1',
  actorRole: 'admin',
  actorEmail: 'admin@example.test',
  teacherUid: 'teacher-1',
  override: true,
};
const TEACHER_CTX = {
  actorUid: 'teacher-1',
  actorRole: 'teacher',
  actorEmail: null,
  teacherUid: 'teacher-1',
  override: false,
};

// --- fake Firestore with a retry seam (same shape as adminRoutes.test.js) ---

function fakeFirestore(initial = {}) {
  // Shallow per-document clone: exam fixtures hold Timestamp-shaped objects
  // with a toMillis function, which structuredClone would reject.
  const store = Object.fromEntries(
    Object.entries(initial).map(([name, docs]) => [
      name,
      Object.fromEntries(
        Object.entries(docs ?? {}).map(([id, data]) => [
          id,
          data && typeof data === 'object' ? { ...data } : data,
        ])
      ),
    ])
  );
  const calls = [];
  let retryHook = null;
  let auditCounter = 0;

  function snapshot(name, id) {
    const data =
      store[name] && Object.prototype.hasOwnProperty.call(store[name], id)
        ? store[name][id]
        : undefined;
    return {
      exists: data !== undefined,
      data: () => (data === undefined ? undefined : { ...data }),
    };
  }

  function docRef(name, id) {
    return {
      _name: name,
      _id: id,
      async get() {
        return snapshot(name, id);
      },
      async set(data) {
        store[name] = store[name] || {};
        store[name][id] = { ...data };
      },
      async update(patch) {
        if (!store[name] || !store[name][id]) {
          throw new Error(`missing document ${name}/${id}`);
        }
        Object.assign(store[name][id], patch);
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
      return {
        doc(id) {
          if (name === 'audit_logs') return docRef(name, `audit-${++auditCounter}`);
          return docRef(name, id);
        },
      };
    },
    async runTransaction(updateFunction) {
      calls.push({ kind: 'runTransaction' });
      let result;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const pending = [];
        const tx = {
          async get(ref) {
            return snapshot(ref._name, ref._id);
          },
          set(ref, data) {
            pending.push(() => {
              store[ref._name] = store[ref._name] || {};
              store[ref._name][ref._id] = { ...data };
            });
          },
          update(ref, data) {
            pending.push(() => Object.assign(store[ref._name][ref._id], data));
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

function examDoc(overrides = {}) {
  return {
    exam_id: 'exam-1',
    class_id: 'class-1',
    teacher_id: 'teacher-1',
    title: 'Close me',
    start_time: { toMillis: () => NOW - 2 * 60 * 60 * 1000 },
    duration_minutes: 30,
    total_marks: 5,
    status: 'published',
    ...overrides,
  };
}

function seeded(exam = examDoc()) {
  return { exams: { 'exam-1': exam }, classes: {}, audit_logs: {} };
}

function useInjectedDeps(fake, now = NOW) {
  examService.__setFirestoreProvider(() => fake);
  examService.__setNowProvider(() => now);
}

afterEach(() => {
  examService.__resetProviders();
});

function auditEntries(fake) {
  return Object.values(fake.store.audit_logs);
}

// --- publish ---------------------------------------------------------------

test('two admin publishes produce exactly one notifier call and one audit entry', async () => {
  const fake = fakeFirestore(seeded(examDoc({ status: 'draft' })));
  useInjectedDeps(fake);
  const notifications = [];
  examService.__setNotifierProvider(async (classId, payload) => {
    notifications.push({ classId, payload });
  });

  const first = await examService.publishExam('exam-1', undefined, ADMIN_CTX);
  const second = await examService.publishExam('exam-1', undefined, ADMIN_CTX);

  assert.deepEqual(first, { exam_id: 'exam-1', status: 'published' });
  assert.deepEqual(second, { exam_id: 'exam-1', status: 'published' });
  assert.equal(notifications.length, 1, 'a repeat publish must not send a second push');
  const audits = auditEntries(fake);
  assert.equal(audits.length, 1, 'a repeat publish must not write a second audit row');
  assert.equal(audits[0].action, 'exam.publish');
  assert.equal(audits[0].actor_uid, 'admin-1');
  assert.equal(audits[0].on_behalf_of, 'teacher-1');
  assert.deepEqual(Object.keys(audits[0].summary), ['status']);
  assert.equal(audits[0].summary.status, 'published');
});

test('publish with a mismatched teacher is 409 TARGET_MISMATCH before any write', async () => {
  const fake = fakeFirestore(seeded(examDoc({ status: 'draft' })));
  useInjectedDeps(fake);
  const notifications = [];
  examService.__setNotifierProvider(async () => {
    notifications.push(1);
  });

  await assert.rejects(
    () =>
      examService.publishExam('exam-1', undefined, { ...ADMIN_CTX, teacherUid: 'teacher-2' }),
    (err) => err.code === 'TARGET_MISMATCH' && err.status === 409
  );
  assert.equal(fake.store.exams['exam-1'].status, 'draft');
  assert.equal(auditEntries(fake).length, 0);
  assert.equal(notifications.length, 0);
});

test('publish after close is 409 INVALID_STATUS and never reopens the exam', async () => {
  const fake = fakeFirestore(seeded());
  useInjectedDeps(fake);
  const notifications = [];
  examService.__setNotifierProvider(async () => {
    notifications.push(1);
  });

  await examService.closeExam('exam-1', ADMIN_CTX);
  const closedAt = fake.store.exams['exam-1'].closed_at;
  assert.equal(auditEntries(fake).length, 1);

  await assert.rejects(
    () => examService.publishExam('exam-1', undefined, ADMIN_CTX),
    (err) => err.code === 'INVALID_STATUS' && err.status === 409
  );
  assert.equal(fake.store.exams['exam-1'].status, 'closed', 'close is terminal');
  assert.equal(fake.store.exams['exam-1'].closed_at, closedAt, 'closed_at must not go stale');
  assert.equal(auditEntries(fake).length, 1, 'the refused publish must not audit');
  assert.equal(notifications.length, 0, 'the refused publish must not notify');

  // And the exam still cannot accumulate a second close audit row.
  await examService.closeExam('exam-1', ADMIN_CTX);
  assert.equal(auditEntries(fake).length, 1);
});

test('a teacher self-publish keeps its behavior and writes no on-behalf audit', async () => {
  const fake = fakeFirestore(seeded(examDoc({ status: 'draft' })));
  useInjectedDeps(fake);
  examService.__setNotifierProvider(async () => {});

  await examService.publishExam('exam-1', undefined, TEACHER_CTX);
  assert.equal(fake.store.exams['exam-1'].status, 'published');
  assert.equal(auditEntries(fake).length, 0, 'teacher self-actions write no audit in Phase 7');
});

// --- close -----------------------------------------------------------------

test('close outside the window stores closed + closed_at, audits both identities and never notifies', async () => {
  const fake = fakeFirestore(seeded());
  useInjectedDeps(fake);
  const notifications = [];
  examService.__setNotifierProvider(async () => {
    notifications.push(1);
  });

  const result = await examService.closeExam('exam-1', ADMIN_CTX);

  assert.deepEqual(result, { exam_id: 'exam-1', status: 'closed' });
  const stored = fake.store.exams['exam-1'];
  assert.equal(stored.status, 'closed');
  assert.ok(stored.closed_at, 'closed_at must be written');

  const audits = auditEntries(fake);
  assert.equal(audits.length, 1);
  assert.equal(audits[0].action, 'exam.close');
  assert.equal(audits[0].actor_uid, 'admin-1');
  assert.equal(audits[0].on_behalf_of, 'teacher-1');
  assert.equal(audits[0].target_type, 'exam');
  assert.equal(audits[0].target_id, 'exam-1');
  assert.deepEqual(Object.keys(audits[0].summary), ['status']);
  assert.equal(audits[0].summary.status, 'closed');
  assert.equal(notifications.length, 0, 'close must never push to students');
});

test('close inside the window is 409 EXAM_WINDOW_ACTIVE with status and audit unchanged', async () => {
  const fake = fakeFirestore(
    seeded(examDoc({ start_time: { toMillis: () => NOW - 5 * 60 * 1000 } }))
  );
  useInjectedDeps(fake);

  await assert.rejects(
    () => examService.closeExam('exam-1', ADMIN_CTX),
    (err) => err.code === 'EXAM_WINDOW_ACTIVE' && err.status === 409
  );
  assert.equal(fake.store.exams['exam-1'].status, 'published');
  assert.equal(fake.store.exams['exam-1'].closed_at, undefined);
  assert.equal(auditEntries(fake).length, 0);
});

test('close on a draft is 409 INVALID_STATUS and writes nothing', async () => {
  const fake = fakeFirestore(seeded(examDoc({ status: 'draft' })));
  useInjectedDeps(fake);

  await assert.rejects(
    () => examService.closeExam('exam-1', ADMIN_CTX),
    (err) => err.code === 'INVALID_STATUS' && err.status === 409
  );
  assert.equal(fake.store.exams['exam-1'].status, 'draft');
  assert.equal(auditEntries(fake).length, 0);
});

test('a second close is 200 with exactly one audit entry total', async () => {
  const fake = fakeFirestore(seeded());
  useInjectedDeps(fake);

  const first = await examService.closeExam('exam-1', ADMIN_CTX);
  const second = await examService.closeExam('exam-1', ADMIN_CTX);

  assert.deepEqual(first, { exam_id: 'exam-1', status: 'closed' });
  assert.deepEqual(second, { exam_id: 'exam-1', status: 'closed' });
  assert.equal(auditEntries(fake).length, 1, 'the repeat close must not write a second audit row');
});

test('close with an unreadable start_time is 409 INVALID_EXAM_STATE', async () => {
  const fake = fakeFirestore(seeded(examDoc({ start_time: 'not-a-timestamp' })));
  useInjectedDeps(fake);

  await assert.rejects(
    () => examService.closeExam('exam-1', ADMIN_CTX),
    (err) => err.code === 'INVALID_EXAM_STATE' && err.status === 409
  );
  assert.equal(fake.store.exams['exam-1'].status, 'published');
  assert.equal(auditEntries(fake).length, 0);
});

test('close with a mismatched teacher is 409 TARGET_MISMATCH and changes nothing', async () => {
  const fake = fakeFirestore(seeded());
  useInjectedDeps(fake);

  await assert.rejects(
    () => examService.closeExam('exam-1', { ...ADMIN_CTX, teacherUid: 'teacher-2' }),
    (err) => err.code === 'TARGET_MISMATCH' && err.status === 409
  );
  assert.equal(fake.store.exams['exam-1'].status, 'published');
  assert.equal(auditEntries(fake).length, 0);
});

test('a forced transaction retry still commits exactly one close audit entry', async () => {
  const fake = fakeFirestore(seeded());
  fake.setRetryHook(() => {
    fake.store.exams['exam-1'].title = 'Renamed concurrently';
  });
  useInjectedDeps(fake);

  await examService.closeExam('exam-1', ADMIN_CTX);
  assert.equal(fake.store.exams['exam-1'].status, 'closed');
  assert.equal(auditEntries(fake).length, 1);
});

// --- metadata --------------------------------------------------------------

test('projectExamMetadata includes teacherId of the stored owner', () => {
  const meta = examService.projectExamMetadata(examDoc());
  assert.equal(meta.teacherId, 'teacher-1');
  const raw = JSON.stringify(meta);
  assert.equal(raw.includes('questions'), false);
  assert.equal(raw.includes('correct_option_index'), false);
});
