'use strict';

// Unit tests for the server-authoritative exam window and grading logic.
// The Firestore handle and the clock are injected fakes: no network, no
// emulator, no credentials. Run with `npm --prefix functions test`.

const { afterEach, test } = require('node:test');
const assert = require('node:assert/strict');
const { isWithinWindow } = require('../src/utils/time');
const examService = require('../src/services/examService');

const START = 1_000_000;
const DURATION = 30;
const GRACE = 60_000;
const DEADLINE = START + DURATION * 60_000 + GRACE;
const ENROLLED = 'uid1';

function makeExam() {
  return {
    exam_id: 'ex1',
    class_id: 'c1',
    teacher_id: 'teacher1',
    title: 'Unit Exam',
    start_time: { toMillis: () => START }, // Timestamp-shaped fake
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
  };
}

function makeFakeFirestore({ exam = makeExam(), classDoc, existing = null } = {}) {
  const docs = {
    'exams/ex1': exam,
    'classes/c1': classDoc ?? {
      class_id: 'c1',
      teacher_id: 'teacher1',
      student_ids: [ENROLLED],
    },
    'submissions/ex1_uid1': existing,
  };
  const writes = [];

  function docRef(path) {
    return {
      __path: path,
      get: async () => ({
        exists: docs[path] != null,
        data: () => (docs[path] != null ? docs[path] : undefined),
      }),
    };
  }

  const db = {
    collection(name) {
      return {
        doc(id) {
          return docRef(`${name}/${id}`);
        },
      };
    },
    runTransaction(fn) {
      const t = {
        get: async (ref) => ref.get(),
        set: (ref, data) => {
          writes.push({ path: ref.__path, data });
        },
      };
      return fn(t);
    },
  };
  return { db, writes };
}

function useInjectedDeps(db, now) {
  examService.__setFirestoreProvider(() => db);
  examService.__setNowProvider(() => now);
}

afterEach(() => {
  examService.__resetProviders();
});

test('submitExam grades from server-held answers and ignores a client score', async () => {
  const { db, writes } = makeFakeFirestore();
  useInjectedDeps(db, START + 1000);

  const result = await examService.submitExam(ENROLLED, 'ex1', {
    q1: 2, // correct -> full marks
    q2: 1, // wrong -> zero
    submitted_at: 0, // client time must be ignored
    marks_obtained: 999, // client score must be ignored
  });

  assert.equal(writes.length, 1);
  assert.equal(writes[0].path, 'submissions/ex1_uid1'); // deterministic ID
  const saved = writes[0].data;
  assert.equal(saved.submission_id, 'ex1_uid1');
  assert.equal(saved.exam_id, 'ex1');
  assert.equal(saved.student_id, ENROLLED);
  assert.equal(saved.marks_obtained, 5, 'grade must come from server answers, not the client');
  assert.equal(saved.auto_submitted, false);
  assert.ok(saved.submitted_at, 'submitted_at must be written by the server');
  assert.equal(typeof saved.submitted_at, 'object'); // FieldValue sentinel, not a client number
  assert.equal(result.marks_obtained, 5);
  assert.equal(result.auto_submitted, false);
});

test('WR-05: submitExam stores only whitelisted answers for real questions and grades from them', async () => {
  const { db, writes } = makeFakeFirestore();
  useInjectedDeps(db, START + 1000);

  const result = await examService.submitExam(ENROLLED, 'ex1', {
    q1: 2, // correct, in range -> kept
    q2: 99, // out of range -> dropped
    q99: 0, // unknown question -> dropped
    hacked: { nested: 'evil' }, // smuggled object -> dropped
    marks_obtained: 999,
  });

  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].data.answers, { q1: 2 }, 'stored answers are the draft whitelist');
  assert.deepEqual(result.answers, { q1: 2 });
  assert.equal(result.marks_obtained, 5, 'marks are unchanged by projection');
  assert.equal(JSON.stringify(writes[0].data).includes('evil'), false);
});

test('submitExam rejects an early submission with 422 and writes nothing', async () => {
  const { db, writes } = makeFakeFirestore();
  useInjectedDeps(db, START - 1);

  await assert.rejects(
    () => examService.submitExam(ENROLLED, 'ex1', { q1: 2 }),
    (err) => err.code === 'OUTSIDE_WINDOW' && err.status === 422
  );
  assert.equal(writes.length, 0);
});

test('submitExam rejects a draft exam with 404 and writes nothing', async () => {
  const { db, writes } = makeFakeFirestore({ exam: { ...makeExam(), status: 'draft' } });
  useInjectedDeps(db, START + 1000);

  await assert.rejects(
    () => examService.submitExam(ENROLLED, 'ex1', { q1: 2 }),
    (err) => err.code === 'NOT_FOUND' && err.status === 404
  );
  assert.equal(writes.length, 0, 'a draft must never produce a graded submission');
});

test('submitExam rejects a submission past deadline plus grace with 422', async () => {
  const { db, writes } = makeFakeFirestore();
  useInjectedDeps(db, DEADLINE + 1);

  await assert.rejects(
    () => examService.submitExam(ENROLLED, 'ex1', { q1: 2 }),
    (err) => err.code === 'OUTSIDE_WINDOW' && err.status === 422
  );
  assert.equal(writes.length, 0);
});

test('submitExam replays the saved grade for a duplicate and creates no second document', async () => {
  const { db, writes } = makeFakeFirestore({
    existing: {
      submission_id: 'ex1_uid1',
      exam_id: 'ex1',
      student_id: ENROLLED,
      answers: { q1: 0 },
      marks_obtained: 10,
      auto_submitted: true,
    },
  });
  useInjectedDeps(db, START + 1000);

  const result = await examService.submitExam(ENROLLED, 'ex1', { q1: 2 });

  assert.equal(writes.length, 0, 'a duplicate must not create a second document');
  assert.equal(result.marks_obtained, 10, 'the saved grade is replayed, not recomputed');
  assert.equal(result.auto_submitted, true);
});

test('publishExam claims the status in a transaction and notifies only once', async () => {
  let status = 'draft';
  const updates = [];
  const ref = { __path: 'exams/ex1' };
  const db = {
    collection: () => ({ doc: () => ref }),
    runTransaction: async (fn) => {
      const tx = {
        get: async () => ({
          exists: true,
          data: () => ({
            exam_id: 'ex1',
            class_id: 'c1',
            teacher_id: 'teacher1',
            status,
          }),
        }),
        update: (_ref, patch) => {
          updates.push(patch);
          status = patch.status;
        },
      };
      return fn(tx);
    },
  };
  examService.__setFirestoreProvider(() => db);
  const notifications = [];
  const notifier = async () => {
    notifications.push(1);
  };
  const actor = {
    actorUid: 'teacher1',
    actorRole: 'teacher',
    actorEmail: null,
    teacherUid: 'teacher1',
    override: false,
  };

  await examService.publishExam('ex1', notifier, actor);
  await examService.publishExam('ex1', notifier, actor);

  assert.equal(updates.length, 1, 'only one caller wins the status claim');
  assert.equal(notifications.length, 1, 're-publish must not send a second push');
  assert.equal(status, 'published');
});

test('WR-02: publishExam still returns success when the post-commit push throws', async () => {
  let status = 'draft';
  const ref = { __path: 'exams/ex1' };
  const db = {
    collection: () => ({ doc: () => ref }),
    runTransaction: async (fn) => {
      const tx = {
        get: async () => ({
          exists: true,
          data: () => ({
            exam_id: 'ex1',
            class_id: 'c1',
            teacher_id: 'teacher1',
            status,
          }),
        }),
        update: (_ref, patch) => {
          status = patch.status;
        },
      };
      return fn(tx);
    },
  };
  examService.__setFirestoreProvider(() => db);
  const actor = {
    actorUid: 'teacher1',
    actorRole: 'teacher',
    actorEmail: null,
    teacherUid: 'teacher1',
    override: false,
  };

  const result = await examService.publishExam(
    'ex1',
    async () => {
      throw new Error('FCM unavailable');
    },
    actor
  );
  assert.deepEqual(result, { exam_id: 'ex1', status: 'published' });
  assert.equal(status, 'published', 'the committed claim stands despite the push failure');
});

test('isWithinWindow uses inclusive bounds with a server-only 60s grace', () => {
  assert.equal(isWithinWindow(START - 1, START, DURATION, GRACE), false);
  assert.equal(isWithinWindow(START, START, DURATION, GRACE), true);
  assert.equal(isWithinWindow(DEADLINE, START, DURATION, GRACE), true);
  assert.equal(isWithinWindow(DEADLINE + 1, START, DURATION, GRACE), false);
  // The default grace is 60s; no caller-supplied grace widens the window.
  assert.equal(isWithinWindow(START + DURATION * 60_000 + 60_000, START, DURATION), true);
  assert.equal(isWithinWindow(START + DURATION * 60_000 + 60_001, START, DURATION), false);
});

// --- 04-06 Task 2: metadata-only teacher exam list -------------------------

test('projectExamMetadata builds a new object and drops questions and answer key', () => {
  const source = {
    ...makeExam(),
    answer_key: 'DO-NOT-LEAK',
    student_ids: ['uid1'],
  };
  const meta = examService.projectExamMetadata(source);

  assert.deepEqual(Object.keys(meta).sort(), [
    'classId',
    'duration_minutes',
    'examId',
    'start_time',
    'status',
    'teacherId',
    'title',
    'total_marks',
  ]);
  assert.equal(meta.examId, 'ex1');
  assert.equal(meta.classId, 'c1');
  assert.equal(meta.start_time, START);
  assert.equal(meta.status, 'published');
  const raw = JSON.stringify(meta);
  assert.equal(raw.includes('questions'), false);
  assert.equal(raw.includes('correct_option_index'), false);
  assert.equal(raw.includes('DO-NOT-LEAK'), false);

  // A NEW object field by field: mutating the projection cannot touch the doc.
  meta.title = 'changed';
  assert.equal(source.title, 'Unit Exam');
});

function examListFirestore(exams) {
  return {
    collection(name) {
      assert.equal(name, 'exams');
      return {
        where(field, op, value) {
          assert.equal(op, '==');
          assert.equal(field, 'teacher_id');
          return {
            orderBy() {
              return {
                async get() {
                  return {
                    docs: exams
                      .filter((item) => item.teacher_id === value)
                      .map((item) => ({ data: () => ({ ...item }) })),
                  };
                },
              };
            },
          };
        },
        orderBy() {
          return {
            async get() {
              return {
                docs: exams.map((item) => ({ data: () => ({ ...item }) })),
              };
            },
          };
        },
      };
    },
  };
}

test('listTeacherExams scopes a teacher to owned exams and an admin to all', async () => {
  const exams = [
    { ...makeExam(), exam_id: 'ex1', teacher_id: 'teacher1' },
    { ...makeExam(), exam_id: 'ex2', teacher_id: 'teacher2' },
  ];
  examService.__setFirestoreProvider(() => examListFirestore(exams));
  try {
    const teacher = await examService.listTeacherExams({
      uid: 'teacher1',
      role: 'teacher',
    });
    assert.deepEqual(
      teacher.map((item) => item.examId),
      ['ex1']
    );
    const admin = await examService.listTeacherExams({ uid: 'admin', role: 'admin' });
    assert.deepEqual(
      admin.map((item) => item.examId).sort(),
      ['ex1', 'ex2']
    );
    for (const item of [...teacher, ...admin]) {
      assert.equal('questions' in item, false);
      assert.equal('correct_option_index' in item, false);
    }
  } finally {
    examService.__resetProviders();
  }
});

test('listTeacherExams returns an empty list when the teacher owns nothing', async () => {
  examService.__setFirestoreProvider(() => examListFirestore([]));
  try {
    const result = await examService.listTeacherExams({
      uid: 'teacher9',
      role: 'teacher',
    });
    assert.deepEqual(result, []);
  } finally {
    examService.__resetProviders();
  }
});
