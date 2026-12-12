'use strict';

// 07-02 Task 1 (TDD): admin-on-behalf exam create. Unit-style route tests:
// a fake Firestore with a runTransaction retry seam, a local Express app with
// the same requireRole mounts as app.js, and an injectable target-profile
// reader. No emulator, live project, network egress or credential is involved.

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const {
  ApiError,
  requireRole,
  errorHandler,
  __setTargetProfileReader,
  __resetTargetProfileReader,
} = require('../src/middleware');
const { createAdminRouter } = require('../src/routes/adminRoutes');
const { createTeacherRouter } = require('../src/routes/teacherRoutes');
const {
  __setFirestoreProvider,
  __resetProviders,
} = require('../src/services/examService');

// --- fake Firestore with the retry hook (same seam as adminRoutes.test.js) ---

function fakeFirestore(initial = {}) {
  const store = structuredClone(initial);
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
        calls.push({ kind: 'doc-get', name, id });
        return snapshot(name, id);
      },
      async set(data) {
        calls.push({ kind: 'set', name, id, data });
        store[name] = store[name] || {};
        store[name][id] = { ...data };
      },
      async update(patch) {
        calls.push({ kind: 'doc-update', name, id, patch });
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
          // audit_logs documents are auto-id: each call must be a distinct
          // document so a committed row is never overwritten by a later one.
          if (name === 'audit_logs') return docRef(name, `audit-${++auditCounter}`);
          return docRef(name, id);
        },
        async get() {
          const docs = Object.entries(store[name] || {}).map(([id, data]) => ({
            id,
            data: () => ({ ...data }),
          }));
          return { docs };
        },
      };
    },
    async runTransaction(updateFunction) {
      calls.push({ kind: 'runTransaction' });
      let result;
      // Emulate Firestore's callback retry: the first attempt is discarded and
      // the callback re-runs against the committed state.
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const pending = [];
        const tx = {
          async get(ref) {
            calls.push({ kind: 'tx-get', name: ref._name, id: ref._id });
            return snapshot(ref._name, ref._id);
          },
          set(ref, data) {
            calls.push({ kind: 'tx-set', name: ref._name, id: ref._id, data });
            pending.push(() => {
              store[ref._name] = store[ref._name] || {};
              store[ref._name][ref._id] = { ...data };
            });
          },
          update(ref, data) {
            calls.push({ kind: 'tx-update', name: ref._name, id: ref._id, data });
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

function profiles() {
  return {
    'teacher-1': { uid: 'teacher-1', email: 't1@example.test', role: 'teacher' },
    'teacher-2': { uid: 'teacher-2', email: 't2@example.test', role: 'teacher' },
    'student-1': { uid: 'student-1', email: 's1@example.test', role: 'student' },
  };
}

async function withHarness(fake, seedProfiles, fn) {
  __setFirestoreProvider(() => fake);
  __setTargetProfileReader(async (uid) => seedProfiles[uid] ?? null);
  try {
    return await fn();
  } finally {
    __resetProviders();
    __resetTargetProfileReader();
  }
}

function makeApp() {
  const app = express();
  app.use(express.json());
  // The real app.js runs authenticate() + authorizePrivileged(); this stub
  // keeps the same contract (req.user + req.caller) so the mount guard and the
  // context resolver are exercised, never bypassed.
  app.use((req, _res, next) => {
    const token = /^Bearer\s+(\S+)$/i.exec(req.get('Authorization') || '')?.[1];
    if (!token) return next(new ApiError('UNAUTHENTICATED', 401, 'Missing token'));
    if (token === 'admin-token') {
      req.user = { uid: 'admin-1', role: 'admin' };
      req.caller = {
        uid: 'admin-1',
        role: 'admin',
        email: 'admin@example.test',
        permissions: {}, // an empty map must still enable on-behalf
      };
    } else {
      req.user = { uid: 'teacher-1', role: 'teacher' };
      req.caller = {
        uid: 'teacher-1',
        role: 'teacher',
        email: 'teacher-1@example.test',
        permissions: { createExams: true },
      };
    }
    return next();
  });
  app.use('/admin', requireRole(['admin']), createAdminRouter());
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

function request(base, method, path, token, body) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return fetch(`${base}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

function seededState() {
  return {
    users: {},
    classes: {
      'class-1': {
        class_id: 'class-1',
        batch_name: 'Batch A',
        teacher_id: 'teacher-1',
        student_ids: [],
      },
      'class-2': {
        class_id: 'class-2',
        batch_name: 'Batch B',
        teacher_id: 'teacher-2',
        student_ids: [],
      },
    },
    exams: {},
    audit_logs: {},
  };
}

function examBody(overrides = {}) {
  return {
    class_id: 'class-1',
    title: 'Admin-created exam',
    start_time: Date.now() + 60_000,
    duration_minutes: 30,
    total_marks: 5,
    questions: [
      {
        id: 'q1',
        question_text: 'Q1?',
        options: ['a', 'b'],
        correct_option_index: 0,
        marks: 5,
      },
    ],
    ...overrides,
  };
}

// --- Task 1: on-behalf exam create ------------------------------------------

test('admin exam create is owned by the selected teacher with one attributed audit entry', async () => {
  const fake = fakeFirestore(seededState());
  await withHarness(fake, profiles(), async () => {
    await withServer(async (base) => {
      const res = await request(base, 'POST', '/admin/on-behalf/exams', 'admin-token', {
        teacher_id: 'teacher-1',
        ...examBody(),
      });
      assert.equal(res.status, 200);
      const exam = await res.json();
      assert.equal(exam.teacher_id, 'teacher-1', 'ownership is the teacher, never the admin');
      assert.notEqual(exam.teacher_id, 'admin-1');
      assert.equal(exam.status, 'draft');

      const stored = Object.values(fake.store.exams);
      assert.equal(stored.length, 1);
      assert.equal(stored[0].teacher_id, 'teacher-1');
      assert.equal(stored[0].questions[0].correct_option_index, 0, 'answers stay server-held');

      const audits = Object.values(fake.store.audit_logs);
      assert.equal(audits.length, 1);
      const entry = audits[0];
      assert.equal(entry.actor_uid, 'admin-1');
      assert.equal(entry.actor_role, 'admin');
      assert.equal(entry.on_behalf_of, 'teacher-1');
      assert.equal(entry.action, 'exam.create');
      assert.equal(entry.target_type, 'exam');
      assert.equal(entry.target_id, exam.exam_id);
      assert.deepEqual(Object.keys(entry.summary), ['class_id']);
      assert.equal(entry.summary.class_id, 'class-1');
      assert.ok(!JSON.stringify(entry.summary).includes('Admin-created exam'));
      assert.ok(!JSON.stringify(entry.summary).includes('Q1?'));
    });
  });
});

test('on-behalf exam create rejects a missing target with 404 and a student target with 422', async () => {
  const fake = fakeFirestore(seededState());
  await withHarness(fake, profiles(), async () => {
    await withServer(async (base) => {
      const missing = await request(base, 'POST', '/admin/on-behalf/exams', 'admin-token', {
        teacher_id: 'ghost',
        ...examBody(),
      });
      assert.equal(missing.status, 404);
      assert.equal((await missing.json()).error.code, 'TARGET_NOT_FOUND');

      const student = await request(base, 'POST', '/admin/on-behalf/exams', 'admin-token', {
        teacher_id: 'student-1',
        ...examBody(),
      });
      assert.equal(student.status, 422);
      assert.equal((await student.json()).error.code, 'INVALID_TEACHER_ID');

      assert.deepEqual(Object.keys(fake.store.exams), []);
      assert.deepEqual(Object.keys(fake.store.audit_logs), []);
    });
  });
});

test("on-behalf exam create in another teacher's class is 409 and writes nothing", async () => {
  const fake = fakeFirestore(seededState());
  await withHarness(fake, profiles(), async () => {
    await withServer(async (base) => {
      const res = await request(base, 'POST', '/admin/on-behalf/exams', 'admin-token', {
        teacher_id: 'teacher-1',
        ...examBody({ class_id: 'class-2' }), // owned by teacher-2
      });
      assert.equal(res.status, 409);
      assert.equal((await res.json()).error.code, 'CLASS_TEACHER_MISMATCH');
      assert.deepEqual(Object.keys(fake.store.exams), []);
      assert.deepEqual(Object.keys(fake.store.audit_logs), []);
    });
  });
});

test('on-behalf exam create rejects duplicate question ids', async () => {
  const fake = fakeFirestore(seededState());
  await withHarness(fake, profiles(), async () => {
    await withServer(async (base) => {
      const question = {
        id: 'q1',
        question_text: 'Q?',
        options: ['a', 'b'],
        correct_option_index: 0,
        marks: 2,
      };
      const duplicate = await request(base, 'POST', '/admin/on-behalf/exams', 'admin-token', {
        teacher_id: 'teacher-1',
        ...examBody({ questions: [question, { ...question }] }),
      });
      assert.equal(duplicate.status, 422);
      assert.equal((await duplicate.json()).error.code, 'INVALID_QUESTION');
      assert.deepEqual(Object.keys(fake.store.exams), []);
      assert.deepEqual(Object.keys(fake.store.audit_logs), []);
    });
  });
});

test('the teacher self-route creates an owned exam and writes no audit entry', async () => {
  const fake = fakeFirestore(seededState());
  await withHarness(fake, profiles(), async () => {
    await withServer(async (base) => {
      const res = await request(base, 'POST', '/teacher/exams', 'teacher-token', examBody());
      assert.equal(res.status, 200);
      const exam = await res.json();
      assert.equal(exam.teacher_id, 'teacher-1');
      assert.equal(Object.keys(fake.store.exams).length, 1);
      assert.deepEqual(Object.keys(fake.store.audit_logs), []);
    });
  });
});

test('on-behalf exam create still validates questions before any write', async () => {
  const fake = fakeFirestore(seededState());
  await withHarness(fake, profiles(), async () => {
    await withServer(async (base) => {
      const res = await request(base, 'POST', '/admin/on-behalf/exams', 'admin-token', {
        teacher_id: 'teacher-1',
        ...examBody({ questions: [] }),
      });
      assert.equal(res.status, 422);
      assert.equal((await res.json()).error.code, 'INVALID_QUESTIONS');
      assert.deepEqual(Object.keys(fake.store.exams), []);
      assert.deepEqual(Object.keys(fake.store.audit_logs), []);
    });
  });
});

test('on-behalf exam create rejects an empty correct option', async () => {
  const fake = fakeFirestore(seededState());
  await withHarness(fake, profiles(), async () => {
    await withServer(async (base) => {
      const emptyAnswer = await request(base, 'POST', '/admin/on-behalf/exams', 'admin-token', {
        teacher_id: 'teacher-1',
        ...examBody({
          // Two non-empty options exist, but the SELECTED one is empty.
          questions: [
            {
              id: 'q1',
              question_text: 'Q?',
              options: ['a', 'b', ''],
              correct_option_index: 2,
              marks: 2,
            },
          ],
        }),
      });
      assert.equal(emptyAnswer.status, 422);
      assert.equal((await emptyAnswer.json()).error.code, 'INVALID_QUESTION');
      assert.deepEqual(Object.keys(fake.store.exams), []);
      assert.deepEqual(Object.keys(fake.store.audit_logs), []);
    });
  });
});

test('a forced transaction retry still commits exactly one audit entry', async () => {
  const fake = fakeFirestore(seededState());
  fake.setRetryHook(() => {
    // A concurrent writer commits between the two callback attempts.
    fake.store.classes['class-1'].batch_name = 'Renamed';
  });
  await withHarness(fake, profiles(), async () => {
    await withServer(async (base) => {
      const res = await request(base, 'POST', '/admin/on-behalf/exams', 'admin-token', {
        teacher_id: 'teacher-1',
        ...examBody(),
      });
      assert.equal(res.status, 200);
      assert.equal(Object.keys(fake.store.exams).length, 1);
      assert.equal(Object.keys(fake.store.audit_logs).length, 1);
    });
  });
});

test('the stored total_marks is derived from the questions, not the request body', async () => {
  const fake = fakeFirestore(seededState());
  await withHarness(fake, profiles(), async () => {
    await withServer(async (base) => {
      const res = await request(base, 'POST', '/admin/on-behalf/exams', 'admin-token', {
        teacher_id: 'teacher-1',
        ...examBody({ total_marks: 999 }),
      });
      assert.equal(res.status, 200);
      const stored = Object.values(fake.store.exams)[0];
      assert.equal(stored.total_marks, 5, 'the advertised total is the sum of question marks');
    });
  });
});
