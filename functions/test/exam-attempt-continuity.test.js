'use strict';

// 08-01 Task 1 (TDD): the server-written exam attempt record.
//
// The attempt is the mid-exam authorization fact: it is written once on the
// first in-window student fetch with the server start time and a deadline
// snapshot, and a closed exam still accepts and grades it. The Firestore
// handle and the clock are injected fakes: no emulator, FCM, credentials or
// network. Run with `node --test functions/test/exam-attempt-continuity.test.js`.

const { afterEach, test } = require('node:test');
const assert = require('node:assert/strict');
const { Timestamp } = require('firebase-admin/firestore');
const examService = require('../src/services/examService');

const START = 2_000_000_000_000;
const DURATION = 30;
const GRACE = 60_000;
const NOW = START + 5 * 60_000; // inside the window
const ENROLLED = 'uid1';

// --- fake Firestore: documents, transactions and an injected clock ---------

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
  const writes = [];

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
    store,
    writes,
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
          writes.push({ name: ref._name, id: ref._id, data });
          pending.push(() => {
            store[ref._name] = store[ref._name] || {};
            store[ref._name][ref._id] = { ...data };
          });
        },
        update(ref, patch) {
          pending.push(() => Object.assign(store[ref._name][ref._id], patch));
        },
      };
      const result = await updateFunction(tx);
      for (const commit of pending) commit();
      return result;
    },
  };
  return fake;
}

function examDoc(overrides = {}) {
  return {
    exam_id: 'ex1',
    class_id: 'c1',
    teacher_id: 'teacher1',
    title: 'Continuity Exam',
    start_time: { toMillis: () => START },
    duration_minutes: DURATION,
    total_marks: 8,
    status: 'published',
    questions: [
      {
        id: 'q1',
        question_text: 'Q1',
        options: ['a', 'b', 'c'],
        correct_option_index: 2,
        marks: 5,
      },
      {
        id: 'q2',
        question_text: 'Q2',
        options: ['a', 'b', 'c'],
        correct_option_index: 0,
        marks: 3,
      },
    ],
    ...overrides,
  };
}

function attemptDoc(deadlineMillis, overrides = {}) {
  return {
    attempt_id: `${'ex1'}_${ENROLLED}`,
    exam_id: 'ex1',
    student_id: ENROLLED,
    class_id: 'c1',
    started_at: Timestamp.fromMillis(NOW - 1000),
    deadline: Timestamp.fromMillis(deadlineMillis),
    ...overrides,
  };
}

function seeded(exam = examDoc(), attempts = {}) {
  return {
    exams: { ex1: exam },
    classes: {
      c1: { class_id: 'c1', teacher_id: 'teacher1', student_ids: [ENROLLED] },
    },
    exam_attempts: attempts,
    submissions: {},
  };
}

function useInjectedDeps(fake, getNow) {
  examService.__setFirestoreProvider(() => fake);
  examService.__setNowProvider(getNow);
}

afterEach(() => {
  examService.__resetProviders();
});

// --- attempt creation: write-once with an exact deadline snapshot ----------

test('first in-window fetch writes one attempt with an exact deadline; a second fetch never re-stamps it', async () => {
  const fake = fakeFirestore(seeded());
  let now = NOW;
  useInjectedDeps(fake, () => now);

  const projection = await examService.getExamForStudent(ENROLLED, 'ex1');
  assert.equal(projection.examId, 'ex1');

  const first = fake.store.exam_attempts['ex1_uid1'];
  assert.ok(first, 'the first in-window fetch must write the attempt');
  assert.equal(first.attempt_id, 'ex1_uid1');
  assert.equal(first.exam_id, 'ex1');
  assert.equal(first.student_id, ENROLLED, 'the student id is the verified uid');
  assert.equal(first.class_id, 'c1');
  assert.equal(first.started_at.toMillis(), NOW, 'started_at is the server clock');
  assert.equal(
    first.deadline.toMillis() - first.started_at.toMillis(),
    DURATION * 60_000 + GRACE,
    'deadline is started_at + duration + the locked 60s grace'
  );

  now = NOW + 5000;
  await examService.getExamForStudent(ENROLLED, 'ex1');
  const second = fake.store.exam_attempts['ex1_uid1'];
  assert.deepEqual(second.started_at, first.started_at, 'started_at is write-once');
  assert.deepEqual(second.deadline, first.deadline, 'deadline is write-once');
  assert.equal(fake.writes.length, 1, 'the second fetch must not write again');
});

// WR-01: the exam document is the shared read/write set between a first
// fetch (ensureAttempt) and an unpublish. Simulate the unpublish landing
// after the published/enrollment gates read the exam but before the attempt
// transaction reads fresh state: mutating the stored status at the class
// read (the last gate before ensureAttempt) stands in for that commit.
function raceStatusAtClassRead(fake, status) {
  const original = fake.collection.bind(fake);
  fake.collection = (name) => {
    const collection = original(name);
    if (name !== 'classes') return collection;
    const originalDoc = collection.doc.bind(collection);
    collection.doc = (id) => {
      const ref = originalDoc(id);
      const originalGet = ref.get.bind(ref);
      ref.get = async () => {
        fake.store.exams.ex1.status = status;
        return originalGet();
      };
      return ref;
    };
    return collection;
  };
}

test('WR-01: a first fetch racing an unpublish writes no attempt and reports not-found', async () => {
  const fake = fakeFirestore(seeded());
  raceStatusAtClassRead(fake, 'draft');
  useInjectedDeps(fake, () => NOW);

  await assert.rejects(
    () => examService.getExamForStudent(ENROLLED, 'ex1'),
    (err) => err.code === 'NOT_FOUND' && err.status === 404
  );
  assert.deepEqual(fake.store.exam_attempts, {}, 'no phantom attempt under a draft exam');
});

test('WR-01: a first fetch racing a close still records its attempt (Pitfall 8)', async () => {
  const fake = fakeFirestore(seeded());
  raceStatusAtClassRead(fake, 'closed');
  useInjectedDeps(fake, () => NOW);

  const projection = await examService.getExamForStudent(ENROLLED, 'ex1');
  assert.equal(projection.examId, 'ex1');
  assert.ok(
    fake.store.exam_attempts['ex1_uid1'],
    'a close must not abort an in-flight first fetch'
  );
});

test('a fetch before start_time is 422 OUTSIDE_WINDOW and writes no attempt', async () => {
  const fake = fakeFirestore(seeded());
  useInjectedDeps(fake, () => START - 1);

  await assert.rejects(
    () => examService.getExamForStudent(ENROLLED, 'ex1'),
    (err) => err.code === 'OUTSIDE_WINDOW' && err.status === 422
  );
  assert.deepEqual(fake.store.exam_attempts, {});
});

test('a fetch for a draft exam, an after-window exam or a non-enrolled student writes no attempt', async () => {
  // Draft: the exam is reported as missing and no attempt is recorded.
  const draftFake = fakeFirestore(seeded(examDoc({ status: 'draft' })));
  useInjectedDeps(draftFake, () => NOW);
  await assert.rejects(
    () => examService.getExamForStudent(ENROLLED, 'ex1'),
    (err) => err.code === 'NOT_FOUND' && err.status === 404
  );
  assert.deepEqual(draftFake.store.exam_attempts, {});

  // After the window: the read succeeds but no attempt is recorded.
  const lateFake = fakeFirestore(seeded());
  useInjectedDeps(
    lateFake,
    () => START + DURATION * 60_000 + GRACE + 1
  );
  await examService.getExamForStudent(ENROLLED, 'ex1');
  assert.deepEqual(lateFake.store.exam_attempts, {});

  // Not enrolled: 403 and no attempt.
  const outsiderFake = fakeFirestore({
    ...seeded(),
    classes: { c1: { class_id: 'c1', teacher_id: 'teacher1', student_ids: [] } },
  });
  useInjectedDeps(outsiderFake, () => NOW);
  await assert.rejects(
    () => examService.getExamForStudent(ENROLLED, 'ex1'),
    (err) => err.code === 'FORBIDDEN' && err.status === 403
  );
  assert.deepEqual(outsiderFake.store.exam_attempts, {});
});

// --- a closed exam still accepts and grades the attempt --------------------

test('a closed exam accepts and grades a live attempt from the server-held answer key', async () => {
  const fake = fakeFirestore(
    seeded(examDoc({ status: 'closed' }), {
      ex1_uid1: attemptDoc(NOW + 60_000),
    })
  );
  useInjectedDeps(fake, () => NOW);

  const result = await examService.submitExam(ENROLLED, 'ex1', { q1: 2, q2: 1 });
  assert.equal(result.marks_obtained, 5, 'marks come from the server key, not the body');
  assert.equal(fake.store.submissions['ex1_uid1'].marks_obtained, 5);
});

test('a closed exam rejects an expired attempt with 404 and writes no submission', async () => {
  const fake = fakeFirestore(
    seeded(examDoc({ status: 'closed' }), {
      ex1_uid1: attemptDoc(NOW - 1),
    })
  );
  useInjectedDeps(fake, () => NOW);

  await assert.rejects(
    () => examService.submitExam(ENROLLED, 'ex1', { q1: 2 }),
    (err) => err.code === 'NOT_FOUND' && err.status === 404
  );
  assert.deepEqual(fake.store.submissions, {});
});

// --- resume after close: sanitized read, no answer key ---------------------

test('a live attempt holder re-reads the sanitized exam after close', async () => {
  const fake = fakeFirestore(
    seeded(examDoc({ status: 'closed' }), {
      ex1_uid1: attemptDoc(NOW + 60_000),
    })
  );
  useInjectedDeps(fake, () => NOW);

  const projection = await examService.getExamForStudent(ENROLLED, 'ex1');
  assert.equal(projection.questions.length, 2);
  for (const question of projection.questions) {
    assert.equal(
      Object.prototype.hasOwnProperty.call(question, 'correct_option_index'),
      false,
      'the resume projection must never expose an answer key'
    );
  }
  assert.equal(projection.serverTime, NOW, 'serverTime comes from the injected clock');

  // A closed exam without an attempt stays not-found for everyone else.
  const strangerFake = fakeFirestore(seeded(examDoc({ status: 'closed' })));
  useInjectedDeps(strangerFake, () => NOW);
  await assert.rejects(
    () => examService.getExamForStudent(ENROLLED, 'ex1'),
    (err) => err.code === 'NOT_FOUND' && err.status === 404
  );
});
