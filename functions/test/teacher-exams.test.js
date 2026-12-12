'use strict';

// 04-06 Task 2 (TDD RED): the additive GET /api/teacher/exams route must return
// a metadata-only projection and enforce ownership from the verified token.
// Local Express app + injected Firestore: no emulator, FCM or credential.

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { ApiError, requireRole, errorHandler } = require('../src/middleware');
const { createTeacherRouter } = require('../src/routes/teacherRoutes');
const examService = require('../src/services/examService');

const START = 1_000_000;

function exam(id, teacherId, extra = {}) {
  return {
    exam_id: id,
    class_id: `c-${id}`,
    teacher_id: teacherId,
    title: `Exam ${id}`,
    start_time: { toMillis: () => START },
    duration_minutes: 30,
    total_marks: 10,
    status: 'published',
    questions: [
      {
        id: 'q1',
        question_text: 'secret question',
        options: ['a', 'b'],
        correct_option_index: 1,
        marks: 10,
      },
    ],
    answer_key: 'DO-NOT-LEAK',
    ...extra,
  };
}

function fakeFirestore(exams) {
  const calls = [];
  function ordered(list) {
    return {
      async get() {
        return {
          docs: list.map((data) => ({ data: () => ({ ...data }) })),
        };
      },
    };
  }
  return {
    calls,
    collection(name) {
      calls.push({ kind: 'collection', name });
      return {
        where(field, op, value) {
          calls.push({ kind: 'where', field, op, value });
          return {
            orderBy(field2, direction) {
              calls.push({ kind: 'orderBy', field: field2, direction });
              return ordered(exams.filter((item) => item[field] === value));
            },
          };
        },
        orderBy(field, direction) {
          calls.push({ kind: 'orderBy', field, direction });
          return ordered(exams);
        },
      };
    },
  };
}

function withProvider(fake, fn) {
  examService.__setFirestoreProvider(() => fake);
  return Promise.resolve().then(fn).finally(() => examService.__resetProviders());
}

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const token = /^Bearer\s+(\S+)$/i.exec(req.get('Authorization') || '')?.[1];
    if (!token) return next(new ApiError('UNAUTHENTICATED', 401, 'Missing token'));
    const role =
      token === 'admin-token'
        ? 'admin'
        : token === 'student-token'
          ? 'student'
          : 'teacher';
    const uid = token === 'teacher2-token' ? 'teacher2' : 'teacher1';
    req.user = { uid, role };
    return next();
  });
  // Mirrors the app.js mount: the public URL is /api/teacher/exams.
  app.use('/teacher', requireRole(['teacher', 'admin']), createTeacherRouter());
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

function request(base, token) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  return fetch(`${base}/teacher/exams`, { headers });
}

test('GET /teacher/exams returns metadata only — no questions and no answer key', async () => {
  const fake = fakeFirestore([exam('ex1', 'teacher1')]);
  await withProvider(fake, async () => {
    await withServer(async (base) => {
      const res = await request(base, 'teacher-token');
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.length, 1);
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
      assert.equal(body[0].examId, 'ex1');
      assert.equal(body[0].start_time, START);
      const raw = JSON.stringify(body);
      assert.equal(raw.includes('questions'), false);
      assert.equal(raw.includes('correct_option_index'), false);
      assert.equal(raw.includes('DO-NOT-LEAK'), false);
    });
  });
});

test('GET /teacher/exams is ownership-scoped from the verified token; admin sees all', async () => {
  const fake = fakeFirestore([
    exam('ex1', 'teacher1'),
    exam('ex2', 'teacher2'),
  ]);
  await withProvider(fake, async () => {
    await withServer(async (base) => {
      const t1 = await (await request(base, 'teacher-token')).json();
      assert.deepEqual(
        t1.map((item) => item.examId),
        ['ex1']
      );
      const t2 = await (await request(base, 'teacher2-token')).json();
      assert.deepEqual(
        t2.map((item) => item.examId),
        ['ex2']
      );
      const admin = await (await request(base, 'admin-token')).json();
      assert.deepEqual(
        admin.map((item) => item.examId).sort(),
        ['ex1', 'ex2']
      );
      assert.ok(
        fake.calls.some((call) => call.kind === 'where' && call.value === 'teacher1'),
        'a teacher query must be filtered by the verified uid'
      );
    });
  });
});

test('GET /teacher/exams returns [] for an empty result, not an error', async () => {
  await withProvider(fakeFirestore([]), async () => {
    await withServer(async (base) => {
      const res = await request(base, 'teacher-token');
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), []);
    });
  });
});

test('the new route inherits the mount-time requireRole guard', async () => {
  await withProvider(fakeFirestore([]), async () => {
    await withServer(async (base) => {
      assert.equal((await request(base, undefined)).status, 401);
      assert.equal((await request(base, 'student-token')).status, 403);
    });
  });
});
