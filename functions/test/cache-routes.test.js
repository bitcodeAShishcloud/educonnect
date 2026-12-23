'use strict';

// Phase 15 (CACHE-01/02/04): route-level cache-aside, allow-list scope and
// admin stats verification. Local Express app + in-memory Firestore/Redis
// doubles: no emulator, Valkey, FCM or credentials are involved.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Timestamp } = require('firebase-admin/firestore');
const {
  makeFakeFirestore,
  makeFakeRedis,
  withCache,
  withDisabledCache,
  installFirestore,
  resetFirestoreProviders,
  withApp,
  api,
} = require('./cache-test-helpers');
const cacheService = require('../src/services/cacheService');

const T0 = Timestamp.fromMillis(1_000_000);
const T1 = Timestamp.fromMillis(2_000_000);
const T2 = Timestamp.fromMillis(3_000_000);

function key(namespace, scope) {
  return `edu:v1:proj-test:${namespace}:${scope}`;
}

function fixture() {
  return {
    users: {
      'student-1': { uid: 'student-1', role: 'student', email: 'student-1@example.test' },
      'student-2': { uid: 'student-2', role: 'student', email: 'student-2@example.test' },
      'teacher-1': { uid: 'teacher-1', role: 'teacher', email: 'teacher-1@example.test' },
      'teacher-2': { uid: 'teacher-2', role: 'teacher', email: 'teacher-2@example.test' },
      'admin-1': { uid: 'admin-1', role: 'admin', email: 'admin-1@example.test' },
    },
    classes: {
      c1: {
        class_id: 'c1',
        batch_name: 'Batch One',
        teacher_id: 'teacher-1',
        student_ids: ['student-1'],
        created_at: T0,
        // Extra stored fields must never cross the class projection.
        secret_room: 'top-secret-room',
        internal_note: 'not-for-clients',
      },
      c2: {
        class_id: 'c2',
        batch_name: 'Batch Two',
        teacher_id: 'teacher-2',
        student_ids: ['student-2'],
        archived_at: T1,
        created_at: T0,
      },
      c3: {
        class_id: 'c3',
        batch_name: 'Batch Three',
        teacher_id: 'teacher-1',
        student_ids: [],
        created_at: T0,
      },
    },
    exams: {
      e1: {
        exam_id: 'e1',
        class_id: 'c1',
        teacher_id: 'teacher-1',
        title: 'Published Exam',
        start_time: T1,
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
      },
      e2: {
        exam_id: 'e2',
        class_id: 'c1',
        teacher_id: 'teacher-1',
        title: 'Draft Exam',
        start_time: T1,
        duration_minutes: 30,
        total_marks: 10,
        status: 'draft',
        questions: [],
      },
      e3: {
        exam_id: 'e3',
        class_id: 'c2',
        teacher_id: 'teacher-2',
        title: 'Other Class Exam',
        start_time: T2,
        duration_minutes: 20,
        total_marks: 5,
        status: 'published',
        questions: [],
      },
    },
    meetings: {
      m1: {
        meeting_id: 'm1',
        class_id: 'c1',
        teacher_id: 'teacher-1',
        title: 'Live Class',
        scheduled_time: T1,
        jitsi_room_name: 'secret-jitsi-room-name',
        status: 'scheduled',
      },
      m2: {
        meeting_id: 'm2',
        class_id: 'c2',
        teacher_id: 'teacher-2',
        title: 'Other Live Class',
        scheduled_time: T2,
        jitsi_room_name: 'other-secret-room-name',
        status: 'scheduled',
      },
    },
  };
}

async function withRoutes(redis, fn, options = {}) {
  const db = makeFakeFirestore(fixture());
  const run = async () => {
    installFirestore(db);
    try {
      return await withApp(options, (ctx) => fn({ db, redis, ...ctx }));
    } finally {
      resetFirestoreProviders();
    }
  };
  if (redis === null) {
    return withDisabledCache(run);
  }
  return withCache(redis, run);
}

test('GET /student/exams caches metadata per verified uid and serves repeats without Firestore reads', async () => {
  const redis = makeFakeRedis();
  await withRoutes(redis, async ({ base, db }) => {
    const first = await api(base, 'GET', '/student/exams', { token: 'student-token' });
    assert.equal(first.status, 200);
    assert.deepEqual(first.body, [
      {
        examId: 'e1',
        classId: 'c1',
        teacherId: 'teacher-1',
        title: 'Published Exam',
        start_time: 2_000_000,
        duration_minutes: 30,
        total_marks: 10,
        status: 'published',
      },
    ]);
    // Metadata projection only: never questions/answer keys.
    assert.equal(JSON.stringify(first.body).includes('secret question'), false);
    assert.equal(JSON.stringify(first.body).includes('correct_option_index'), false);
    assert.ok(db.reads > 0);

    const readsAfterMiss = db.reads;
    const second = await api(base, 'GET', '/student/exams', { token: 'student-token' });
    assert.equal(second.status, 200);
    assert.deepEqual(second.body, first.body);
    assert.equal(db.reads, readsAfterMiss, 'cache hit must not touch Firestore');

    assert.ok(
      redis.ops.some(
        (op) => op.op === 'set' && op.key === key('student-exams', 'student-1') && op.options.EX === 30
      )
    );

    // A query parameter cannot change the scope: identity is the verified token.
    const poisoned = await api(base, 'GET', '/student/exams?uid=student-2', {
      token: 'student-token',
    });
    assert.equal(poisoned.status, 200);
    assert.deepEqual(poisoned.body, first.body);
    assert.equal(db.reads, readsAfterMiss);

    // A different verified uid has its own key and sees only its own class.
    const other = await api(base, 'GET', '/student/exams', { token: 'student2-token' });
    assert.equal(other.status, 200);
    assert.deepEqual(other.body.map((row) => row.examId), ['e3']);
    assert.ok(redis.store.has(key('student-exams', 'student-2')));

    const stats = cacheService.getCacheStats();
    assert.equal(stats.misses, 2);
    assert.equal(stats.hits, 2);
    assert.equal(stats.by_route['student.exams'].hits, 2);
    assert.equal(stats.by_route['student.exams'].misses, 2);
    assert.equal(stats.by_namespace['student-exams'].hits, 2);
  });
});

test('GET /student/meetings caches metadata per verified uid without leaking room names', async () => {
  const redis = makeFakeRedis();
  await withRoutes(redis, async ({ base, db }) => {
    const first = await api(base, 'GET', '/student/meetings', { token: 'student-token' });
    assert.equal(first.status, 200);
    assert.deepEqual(first.body, [
      {
        meeting_id: 'm1',
        class_id: 'c1',
        teacher_id: 'teacher-1',
        title: 'Live Class',
        scheduled_time: 2_000_000,
        status: 'scheduled',
      },
    ]);
    assert.equal(JSON.stringify(first.body).includes('jitsi_room_name'), false);
    assert.equal(JSON.stringify(first.body).includes('secret-jitsi-room-name'), false);

    const readsAfterMiss = db.reads;
    const second = await api(base, 'GET', '/student/meetings', { token: 'student-token' });
    assert.equal(second.status, 200);
    assert.deepEqual(second.body, first.body);
    assert.equal(db.reads, readsAfterMiss);

    assert.ok(
      redis.ops.some(
        (op) =>
          op.op === 'set' &&
          op.key === key('student-meetings', 'student-1') &&
          op.options.EX === 30
      )
    );
    const stats = cacheService.getCacheStats();
    assert.equal(stats.hits, 1);
    assert.equal(stats.by_route['student.meetings'].hits, 1);
  });
});

test('GET /teacher/classes scopes by role, projects exact fields and caches teacher/admin keys', async () => {
  const redis = makeFakeRedis();
  await withRoutes(redis, async ({ base, db }) => {
    const teacher = await api(base, 'GET', '/teacher/classes', { token: 'teacher-token' });
    assert.equal(teacher.status, 200);
    assert.deepEqual(
      teacher.body.map((row) => row.class_id),
      ['c1', 'c3']
    );
    for (const row of teacher.body) {
      assert.deepEqual(
        Object.keys(row).sort(),
        ['archived_at', 'batch_name', 'class_id', 'student_ids', 'teacher_id']
      );
      assert.equal(row.teacher_id, 'teacher-1');
      assert.equal('secret_room' in row, false);
      assert.equal('internal_note' in row, false);
    }
    assert.equal(JSON.stringify(teacher.body).includes('top-secret-room'), false);

    const readsAfterTeacherMiss = db.reads;
    const teacherAgain = await api(base, 'GET', '/teacher/classes', { token: 'teacher-token' });
    assert.equal(teacherAgain.status, 200);
    assert.deepEqual(teacherAgain.body, teacher.body);
    assert.equal(db.reads, readsAfterTeacherMiss);
    assert.ok(
      redis.ops.some(
        (op) =>
          op.op === 'set' &&
          op.key === key('teacher-classes', 'teacher-1') &&
          op.options.EX === 60
      )
    );

    const otherTeacher = await api(base, 'GET', '/teacher/classes', { token: 'teacher2-token' });
    assert.equal(otherTeacher.status, 200);
    assert.deepEqual(otherTeacher.body.map((row) => row.class_id), ['c2']);
    assert.ok(otherTeacher.body[0].archived_at, 'archived marker is preserved');
    assert.equal(otherTeacher.body[0].archived_at._seconds, 2000);

    const admin = await api(base, 'GET', '/teacher/classes', { token: 'admin-token' });
    assert.equal(admin.status, 200);
    assert.deepEqual(admin.body.map((row) => row.class_id), ['c1', 'c2', 'c3']);

    const readsAfterAdminMiss = db.reads;
    const adminAgain = await api(base, 'GET', '/teacher/classes', { token: 'admin-token' });
    assert.equal(adminAgain.status, 200);
    assert.deepEqual(adminAgain.body, admin.body);
    assert.equal(db.reads, readsAfterAdminMiss);
    assert.ok(
      redis.ops.some(
        (op) =>
          op.op === 'set' &&
          op.key === key('teacher-classes', 'admin') &&
          op.options.EX === 60
      )
    );

    // /teacher is teacher/admin only; a student token is refused before any cache read.
    const student = await api(base, 'GET', '/teacher/classes', { token: 'student-token' });
    assert.equal(student.status, 403);

    const stats = cacheService.getCacheStats();
    assert.equal(stats.misses, 3);
    assert.equal(stats.hits, 2);
    assert.equal(stats.by_route['teacher.classes'].misses, 3);
    assert.equal(stats.by_route['teacher.classes'].hits, 2);
  });
});

test('GET /admin/dashboard caches aggregate counts and refreshes after invalidation', async () => {
  const redis = makeFakeRedis();
  await withRoutes(redis, async ({ base, db }) => {
    const first = await api(base, 'GET', '/admin/dashboard', { token: 'admin-token' });
    assert.equal(first.status, 200);
    assert.deepEqual(first.body, { users: 5, meetings: 2, exams: 3 });
    assert.ok(db.reads > 0);
    const readsAfterMiss = db.reads;

    const second = await api(base, 'GET', '/admin/dashboard', { token: 'admin-token' });
    assert.equal(second.status, 200);
    assert.deepEqual(second.body, first.body);
    assert.equal(db.reads, readsAfterMiss);
    assert.ok(
      redis.ops.some(
        (op) =>
          op.op === 'set' && op.key === key('dashboard', 'admin') && op.options.EX === 60
      )
    );

    // Simulate a new exam after delete-on-write invalidation.
    db.store.exams.set('e4', {
      exam_id: 'e4',
      class_id: 'c1',
      teacher_id: 'teacher-1',
      title: 'New',
      status: 'draft',
    });
    redis.store.delete(key('dashboard', 'admin'));
    const refreshed = await api(base, 'GET', '/admin/dashboard', { token: 'admin-token' });
    assert.equal(refreshed.status, 200);
    assert.deepEqual(refreshed.body, { users: 5, meetings: 2, exams: 4 });

    const stats = cacheService.getCacheStats();
    assert.equal(stats.misses, 2);
    assert.equal(stats.hits, 1);
    assert.equal(stats.by_route['admin.dashboard'].misses, 2);
  });
});

test('GET /admin/cache/stats is admin-only, has the exact shape and is never cached', async () => {
  const redis = makeFakeRedis();
  await withRoutes(redis, async ({ base }) => {
    const noToken = await api(base, 'GET', '/admin/cache/stats');
    assert.equal(noToken.status, 401);

    const student = await api(base, 'GET', '/admin/cache/stats', { token: 'student-token' });
    assert.equal(student.status, 403);

    const teacher = await api(base, 'GET', '/admin/cache/stats', { token: 'teacher-token' });
    assert.equal(teacher.status, 403);

    // One miss and one hit on the allow-listed dashboard route.
    await api(base, 'GET', '/admin/dashboard', { token: 'admin-token' });
    await api(base, 'GET', '/admin/dashboard', { token: 'admin-token' });
    const opsBeforeStats = redis.ops.length;

    const first = await api(base, 'GET', '/admin/cache/stats', { token: 'admin-token' });
    assert.equal(first.status, 200);
    assert.deepEqual(Object.keys(first.body).sort(), [
      'by_namespace',
      'by_route',
      'coalesced',
      'enabled',
      'errors',
      'hit_ratio',
      'hits',
      'misses',
      'negative_hits',
      'window_started_at',
    ]);
    assert.equal(first.body.enabled, true);
    assert.equal(first.body.hits, 1);
    assert.equal(first.body.misses, 1);
    assert.equal(first.body.errors, 0);
    assert.equal(first.body.coalesced, 0);
    assert.equal(first.body.negative_hits, 0);
    assert.equal(first.body.hit_ratio, 0.5);
    assert.ok(!Number.isNaN(Date.parse(first.body.window_started_at)));
    assert.deepEqual(first.body.by_route['admin.dashboard'], {
      hits: 1,
      misses: 1,
      errors: 0,
      coalesced: 0,
      negative_hits: 0,
      hit_ratio: 0.5,
    });
    assert.deepEqual(first.body.by_namespace.dashboard, first.body.by_route['admin.dashboard']);
    assert.equal('admin.cache/stats' in first.body.by_route, false);
    assert.equal(redis.ops.length, opsBeforeStats, 'stats route must not touch Redis');

    const second = await api(base, 'GET', '/admin/cache/stats', { token: 'admin-token' });
    assert.equal(second.status, 200);
    assert.deepEqual(second.body, first.body);
    assert.equal(redis.ops.length, opsBeforeStats);
    assert.equal(redis.ops.some((op) => String(op.key ?? '').includes('cache')), false);
  });
});

test('with cache disabled (no REDIS_URL), allow-listed routes load fresh and report disabled stats', async () => {
  await withRoutes(null, async ({ base, db }) => {
    const first = await api(base, 'GET', '/student/exams', { token: 'student-token' });
    assert.equal(first.status, 200);
    assert.equal(first.body.length, 1);
    const readsAfterFirst = db.reads;
    const second = await api(base, 'GET', '/student/exams', { token: 'student-token' });
    assert.equal(second.status, 200);
    assert.deepEqual(second.body, first.body);
    assert.ok(db.reads > readsAfterFirst, 'disabled cache must call the loader again');

    const stats = await api(base, 'GET', '/admin/cache/stats', { token: 'admin-token' });
    assert.equal(stats.status, 200);
    assert.equal(stats.body.enabled, false);
    assert.equal(stats.body.hits, 0);
    assert.equal(stats.body.misses, 0);
    assert.deepEqual(stats.body.by_route, {});
    assert.deepEqual(stats.body.by_namespace, {});
  });
});
