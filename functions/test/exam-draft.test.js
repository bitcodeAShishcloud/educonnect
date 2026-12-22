'use strict';

// 04-08 Task 1 (TDD RED): the student metadata exam list, the server-written
// owner-scoped draft route and the non-authoritative autoSubmitted hint.
// Local Express app + injected Firestore/clock: no emulator, FCM or credentials.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { ApiError, requireRole, errorHandler } = require('../src/middleware');
const { createStudentRouter } = require('../src/routes/studentRoutes');
const { createExamRouter } = require('../src/routes/examRoutes');
const examService = require('../src/services/examService');

const START = 1_000_000;
const ENROLLED = 'uid1';
const OTHER = 'uid2';

function exam(id, extra = {}) {
  return {
    exam_id: id,
    class_id: 'c1',
    teacher_id: 'teacher1',
    title: `Exam ${id}`,
    start_time: { toMillis: () => START },
    duration_minutes: 30,
    total_marks: 10,
    status: 'published',
    questions: [
      {
        id: 'q1',
        question_text: 'secret question',
        options: ['a', 'b', 'c'],
        correct_option_index: 2,
        marks: 5,
      },
      {
        id: 'q2',
        question_text: 'another secret',
        options: ['a', 'b', 'c'],
        correct_option_index: 0,
        marks: 5,
      },
    ],
    answer_key: 'DO-NOT-LEAK',
    ...extra,
  };
}

// Small in-memory Firestore seam. Every write is recorded with its collection
// and document id so the tests can prove determinism and fail-closed routing.
function makeFake({ exams = [], classes = [], submissions = {} } = {}) {
  const writes = [];
  const raw = {
    exams: new Map(exams.map((item) => [item.exam_id, item])),
    classes: new Map(classes.map((item) => [item.class_id, item])),
    exam_drafts: new Map(),
    // Attempt-first authorization reads this collection on every student
    // path; an empty map keeps the legacy gates in these tests.
    exam_attempts: new Map(),
    submissions: new Map(Object.entries(submissions)),
  };

  // A set is durable in the fake store as well as recorded, so an idempotent
  // replay sees the saved grade exactly as a real Firestore transaction would.
  function put(collection, id, data) {
    raw[collection].set(id, { ...data });
    writes.push({ collection, id, data: { ...data } });
  }

  function docRef(collection, id) {
    return {
      __collection: collection,
      __id: id,
      async get() {
        const data = raw[collection].get(id);
        return { exists: data != null, data: () => data };
      },
      set(data) {
        put(collection, id, data);
      },
    };
  }

  function matchesField(data, field, op, value) {
    if (op !== '==' && op !== 'array-contains' && op !== 'in') {
      throw new Error(`unsupported query operator ${op}`);
    }
    if (op === 'array-contains') {
      return Array.isArray(data[field]) && data[field].includes(value);
    }
    if (op === 'in') {
      return Array.isArray(value) && value.includes(data[field]);
    }
    return data[field] === value;
  }

  function query(collection, predicate) {
    const ordered = {
      where(field, op, value) {
        return query(collection, (data) =>
          predicate(data) && matchesField(data, field, op, value)
        );
      },
      orderBy() {
        return ordered;
      },
      async get() {
        return {
          docs: [...raw[collection].entries()]
            .filter(([, data]) => predicate(data))
            .map(([id, data]) => ({ id, data: () => ({ ...data }) })),
        };
      },
    };
    return ordered;
  }

  const db = {
    collection(name) {
      return {
        doc: (id) => docRef(name, id),
        where(field, op, value) {
          return query(name, (data) => matchesField(data, field, op, value));
        },
        orderBy: () => query(name, () => true),
      };
    },
    runTransaction(fn) {
      const tx = {
        get: async (ref) => ref.get(),
        set: (ref, data) => {
          put(ref.__collection, ref.__id, data);
        },
      };
      return fn(tx);
    },
  };
  return { db, writes };
}

const ENROLLED_CLASSES = [{ class_id: 'c1', student_ids: [ENROLLED] }];

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const token = /^Bearer\s+(\S+)$/i.exec(req.get('Authorization') || '')?.[1];
    if (!token) return next(new ApiError('UNAUTHENTICATED', 401, 'Missing token'));
    req.user =
      token === 'student2-token'
        ? { uid: OTHER, role: 'student' }
        : token === 'teacher-token'
          ? { uid: 'teacher1', role: 'teacher' }
          : { uid: ENROLLED, role: 'student' };
    return next();
  });
  // Mirrors app.js: the public URLs are /api/student/exams and /api/exams/*.
  app.use('/student', requireRole(['student']), createStudentRouter());
  app.use('/exams', requireRole(['student']), createExamRouter());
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

function request(base, path, { token = 'student-token', method = 'GET', body } = {}) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  return fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function draftRequest(base, answers, extra = {}) {
  return request(base, '/exams/draft', {
    method: 'POST',
    // Authority fields in the body must never be forwarded or persisted.
    body: {
      examId: 'ex1',
      answers,
      student_id: OTHER,
      marks_obtained: 999,
      correct_option_index: 0,
      ...extra,
    },
  });
}

function submitRequest(base, extra = {}) {
  return request(base, '/exams/submit', {
    method: 'POST',
    body: {
      examId: 'ex1',
      answers: { q1: 2, q2: 1 },
      marks_obtained: 999,
      ...extra,
    },
  });
}

test('GET /student/exams returns only published exams for enrolled classes with no answer key', async () => {
  const { db } = makeFake({
    classes: [
      { class_id: 'c1', student_ids: [ENROLLED] },
      { class_id: 'c2', student_ids: [OTHER] },
    ],
    exams: [
      exam('ex1', { class_id: 'c1' }),
      exam('ex2', { class_id: 'c2' }),
      exam('ex3', { class_id: 'c1', status: 'draft' }),
    ],
  });
  examService.__setFirestoreProvider(() => db);
  try {
    await withServer(async (base) => {
      const res = await request(base, '/student/exams');
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.deepEqual(
        body.map((item) => item.examId),
        ['ex1']
      );
      assert.deepEqual(Object.keys(body[0]).sort(), [
        'classId',
        'duration_minutes',
        'examId',
        'start_time',
        'status',
        'teacherId',
        'title',
        'total_marks',
      ]);
      const raw = JSON.stringify(body);
      assert.equal(raw.includes('questions'), false);
      assert.equal(raw.includes('correct_option_index'), false);
      assert.equal(raw.includes('DO-NOT-LEAK'), false);
    });
  } finally {
    examService.__resetProviders();
  }
});

test('POST /exams/draft writes exam_drafts/examId_uid with owner, answers and a server timestamp; repeats overwrite the same doc', async () => {
  const { db, writes } = makeFake({
    classes: ENROLLED_CLASSES,
    exams: [exam('ex1')],
  });
  examService.__setFirestoreProvider(() => db);
  try {
    await withServer(async (base) => {
      const first = await draftRequest(base, { q1: 2 });
      assert.equal(first.status, 200);
      const second = await draftRequest(base, { q1: 1 });
      assert.equal(second.status, 200);

      const draftWrites = writes.filter((write) => write.collection === 'exam_drafts');
      assert.equal(draftWrites.length, 2, 'each save is one overwrite, never a second document');
      assert.ok(
        draftWrites.every((write) => write.id === 'ex1_uid1'),
        'all saves target the deterministic examId_uid document'
      );
      const saved = draftWrites[0].data;
      assert.deepEqual(Object.keys(saved).sort(), ['answers', 'student_id', 'updated_at']);
      assert.equal(saved.student_id, ENROLLED);
      assert.deepEqual(saved.answers, { q1: 2 });
      assert.equal(typeof saved.updated_at, 'object', 'updated_at is a server timestamp sentinel');
      assert.equal(draftWrites[1].data.answers.q1, 1, 'the last save wins on the same document');
      const raw = JSON.stringify(draftWrites.map((write) => write.data));
      assert.equal(raw.includes('marks'), false);
      assert.equal(raw.includes('correct_option_index'), false);
      assert.equal(raw.includes(OTHER), false);
    });
  } finally {
    examService.__resetProviders();
  }
});

test('POST /exams/draft for an exam the uid is not enrolled in returns 403 and writes nothing', async () => {
  const { db, writes } = makeFake({
    classes: ENROLLED_CLASSES,
    exams: [exam('ex1')],
  });
  examService.__setFirestoreProvider(() => db);
  try {
    await withServer(async (base) => {
      const res = await request(base, '/exams/draft', {
        token: 'student2-token',
        method: 'POST',
        body: { examId: 'ex1', answers: { q1: 2 } },
      });
      assert.equal(res.status, 403);
      assert.equal((await res.json()).error.code, 'FORBIDDEN');
      assert.equal(writes.filter((write) => write.collection === 'exam_drafts').length, 0);
    });
  } finally {
    examService.__resetProviders();
  }
});

test('autoSubmitted is copied to auto_submitted only after the window check and never changes marks', async () => {
  const { db, writes } = makeFake({
    classes: ENROLLED_CLASSES,
    exams: [exam('ex1')],
  });
  examService.__setFirestoreProvider(() => db);
  examService.__setNowProvider(() => START + 1000);
  try {
    await withServer(async (base) => {
      const res = await submitRequest(base, { autoSubmitted: true });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.marks_obtained, 5, 'marks come from server-held answers only');
      assert.equal(body.auto_submitted, true, 'the hint is copied after validation');

      const saved = writes.filter((write) => write.collection === 'submissions');
      assert.equal(saved.length, 1);
      assert.equal(saved[0].data.auto_submitted, true);
      assert.equal(saved[0].data.marks_obtained, 5);

      // A replay keeps the saved result: the hint cannot rewrite a grade.
      await submitRequest(base, { autoSubmitted: false });
      assert.equal(
        writes.filter((write) => write.collection === 'submissions').length,
        1,
        'the deterministic submission id stays idempotent'
      );
    });
  } finally {
    examService.__resetProviders();
  }
});

test('WR-05: listSubmissions projects fields and re-whitelists stored answers instead of returning raw docs', async () => {
  const { db } = makeFake({
    exams: [exam('ex1')],
    classes: ENROLLED_CLASSES,
    submissions: {
      ex1_uid1: {
        submission_id: 'ex1_uid1',
        exam_id: 'ex1',
        student_id: ENROLLED,
        answers: { q1: 2, q2: 99, smuggled: { nested: true } },
        marks_obtained: 5,
        submitted_at: { toMillis: () => START + 5000 },
        auto_submitted: true,
        // Legacy/smuggled stored fields must never cross to the client.
        answer_key: 'DO-NOT-LEAK',
        correct_option_index: 2,
        role: 'admin',
      },
    },
  });
  examService.__setFirestoreProvider(() => db);
  try {
    const rows = await examService.listSubmissions('ex1', {
      uid: 'teacher1',
      role: 'teacher',
    });
    assert.equal(rows.length, 1);
    assert.deepEqual(Object.keys(rows[0]).sort(), [
      'answers',
      'auto_submitted',
      'exam_id',
      'marks_obtained',
      'student_id',
      'submission_id',
      'submitted_at',
    ]);
    assert.deepEqual(rows[0].answers, { q1: 2 }, 'only in-range answers for real questions survive');
    assert.equal(rows[0].marks_obtained, 5);
    assert.equal(rows[0].auto_submitted, true);
    assert.equal(JSON.stringify(rows).includes('DO-NOT-LEAK'), false);
    assert.equal(JSON.stringify(rows).includes('smuggled'), false);
  } finally {
    examService.__resetProviders();
  }
});

test('an autoSubmitted hint cannot open the exam window early', async () => {
  const { db, writes } = makeFake({
    classes: ENROLLED_CLASSES,
    exams: [exam('ex1')],
  });
  examService.__setFirestoreProvider(() => db);
  examService.__setNowProvider(() => START - 1);
  try {
    await withServer(async (base) => {
      const res = await submitRequest(base, { autoSubmitted: true });
      assert.equal(res.status, 422);
      assert.equal((await res.json()).error.code, 'OUTSIDE_WINDOW');
      assert.equal(writes.filter((write) => write.collection === 'submissions').length, 0);
    });
  } finally {
    examService.__resetProviders();
  }
});

test('a non-boolean autoSubmitted hint is treated as false', async () => {
  const { db, writes } = makeFake({
    classes: ENROLLED_CLASSES,
    exams: [exam('ex1')],
  });
  examService.__setFirestoreProvider(() => db);
  examService.__setNowProvider(() => START + 1000);
  try {
    await withServer(async (base) => {
      const res = await submitRequest(base, { autoSubmitted: 'true' });
      assert.equal(res.status, 200);
      assert.equal((await res.json()).auto_submitted, false);
      assert.equal(writes[0].data.auto_submitted, false);
    });
  } finally {
    examService.__resetProviders();
  }
});

test('GET /student/exams/:examId still carries serverTime for the countdown offset', async () => {
  const { db } = makeFake({
    classes: ENROLLED_CLASSES,
    exams: [exam('ex1')],
  });
  examService.__setFirestoreProvider(() => db);
  try {
    await withServer(async (base) => {
      const res = await request(base, '/student/exams/ex1');
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.start_time, START);
      assert.equal(typeof body.serverTime, 'number');
      assert.equal('correct_option_index' in body, false);
    });
  } finally {
    examService.__resetProviders();
  }
});

test('student and exam routes inherit the mount-time requireRole guard', async () => {
  await withServer(async (base) => {
    assert.equal((await request(base, '/student/exams', { token: null })).status, 401);
    assert.equal((await request(base, '/student/exams', { token: 'teacher-token' })).status, 403);
    assert.equal((await request(base, '/exams/draft', { token: null, method: 'POST', body: {} })).status, 401);
  });
});
