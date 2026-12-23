'use strict';

// Phase 15 (CACHE-01..04): adversarial proofs that caching can never grant
// authority, leak caller/exam/room secrets, or turn a cache outage into an API
// failure. Local in-memory Firestore/Redis doubles only: no credentials,
// Valkey, emulator or external network.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { Timestamp } = require('firebase-admin/firestore');
const {
  makeFakeFirestore,
  makeFakeRedis,
  withCache,
  installFirestore,
  resetFirestoreProviders,
  withApp,
  api,
} = require('./cache-test-helpers');
const cacheService = require('../src/services/cacheService');
const {
  closeCache,
  __setRedisClientFactory,
  __resetCacheConfigForTests,
} = require('../src/config/cache');

const T0 = Timestamp.fromMillis(1_000_000);
const T1 = Timestamp.fromMillis(2_000_000);

function key(namespace, scope) {
  return `edu:v1:proj-test:${namespace}:${scope}`;
}

function fixture() {
  return {
    users: {
      'student-1': {
        uid: 'student-1',
        role: 'student',
        email: 'student-1@example.test',
        permissions: {},
        fcm_tokens: ['private-fcm-token'],
        assigned_products: ['secret-product'],
      },
      'student-2': { uid: 'student-2', role: 'student', email: 'student-2@example.test' },
      'teacher-1': {
        uid: 'teacher-1',
        role: 'teacher',
        email: 'teacher-1@example.test',
        permissions: { scheduleClasses: true, createExams: true },
        fcm_tokens: ['teacher-fcm-token'],
      },
      'teacher-2': {
        uid: 'teacher-2',
        role: 'teacher',
        email: 'teacher-2@example.test',
        permissions: {},
      },
      'admin-1': {
        uid: 'admin-1',
        role: 'admin',
        email: 'admin-1@example.test',
        permissions: {},
        customClaims: { role: 'admin' },
      },
    },
    classes: {
      c1: {
        class_id: 'c1',
        batch_name: 'Batch One',
        teacher_id: 'teacher-1',
        student_ids: ['student-1'],
        created_at: T0,
        secret_room: 'private-room',
        internal_note: 'private-note',
      },
      c2: {
        class_id: 'c2',
        batch_name: 'Batch Two',
        teacher_id: 'teacher-2',
        student_ids: ['student-2'],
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
        total_marks: 5,
        status: 'published',
        questions: [
          {
            id: 'q1',
            question_text: 'secret question text',
            options: ['A', 'B'],
            correct_option_index: 1,
            marks: 5,
          },
        ],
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
    },
    audit_logs: {},
  };
}

async function withAdversarialApp(db, redis, fn, options = {}) {
  return withCache(redis, async () => {
    installFirestore(db);
    try {
      return await withApp(options, (ctx) => fn(ctx));
    } finally {
      resetFirestoreProviders();
    }
  });
}

test('a warm teacher roster never authorizes a revoked permission (fresh guard returns 403)', async () => {
  const db = makeFakeFirestore(fixture());
  const redis = makeFakeRedis();
  await withAdversarialApp(db, redis, async ({ base, profiles }) => {
    const warm = await api(base, 'GET', '/teacher/classes', { token: 'teacher-token' });
    assert.equal(warm.status, 200);
    assert.ok(redis.store.has(key('teacher-classes', 'teacher-1')), 'roster is warm');

    // Revoke the per-teacher permission while the token role stays teacher.
    profiles['teacher-1'].permissions.scheduleClasses = false;

    const blocked = await api(base, 'POST', '/teacher/meetings', {
      token: 'teacher-token',
      body: {
        class_id: 'c1',
        title: 'Must not be scheduled',
        scheduled_time: Date.now() + 60_000,
      },
    });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.error.code, 'PERMISSION_REQUIRED');
    assert.equal(db.store.meetings.size, 1, 'no new meeting was written');
    assert.ok(redis.store.has(key('teacher-classes', 'teacher-1')), 'cache stays warm but is not authority');
  });
});

test('a demoted admin token gets 401 TOKEN_STALE before any warm admin cache is read', async () => {
  const db = makeFakeFirestore(fixture());
  const redis = makeFakeRedis();
  await withAdversarialApp(db, redis, async ({ base, profiles }) => {
    const warm = await api(base, 'GET', '/admin/dashboard', { token: 'admin-token' });
    assert.equal(warm.status, 200);
    assert.ok(redis.store.has(key('dashboard', 'admin')));
    const opsAfterWarm = redis.ops.length;

    // The Auth claim still says admin, but the fresh profile now says teacher.
    profiles['admin-1'].role = 'teacher';

    const dashboard = await api(base, 'GET', '/admin/dashboard', { token: 'admin-token' });
    assert.equal(dashboard.status, 401);
    assert.equal(dashboard.body.error.code, 'TOKEN_STALE');

    const stats = await api(base, 'GET', '/admin/cache/stats', { token: 'admin-token' });
    assert.equal(stats.status, 401);
    assert.equal(stats.body.error.code, 'TOKEN_STALE');

    assert.equal(redis.ops.length, opsAfterWarm, 'auth guards reject before touching cached data');
  });
});

test('GET and SET failures on every allow-listed route fail open with 200 responses', async () => {
  const db = makeFakeFirestore(fixture());
  const redis = makeFakeRedis({
    get: async () => {
      throw new Error('connect ECONNREFUSED cache.example.test:6380');
    },
    set: async () => {
      throw new Error('write refused');
    },
  });
  await withAdversarialApp(db, redis, async ({ base }) => {
    const cases = [
      ['/student/exams', 'student-token'],
      ['/student/meetings', 'student-token'],
      ['/teacher/classes', 'teacher-token'],
      ['/admin/dashboard', 'admin-token'],
    ];
    for (const [path, token] of cases) {
      const response = await api(base, 'GET', path, { token });
      assert.equal(response.status, 200, `${path} still answers when Redis is down`);
      assert.ok(response.body !== null && response.body !== undefined);
      assert.equal(JSON.stringify(response.body).includes('ECONNREFUSED'), false);
      assert.equal(JSON.stringify(response.body).includes('write refused'), false);
    }
    const stats = cacheService.getCacheStats();
    assert.equal(stats.hits, 0);
    assert.equal(stats.misses, 4);
    assert.ok(stats.errors >= 8, 'GET and SET errors were both counted fail-open');
  });
});

test('a hanging Redis GET/SET times out at the bounded 250ms default seam and returns loader data', async () => {
  const db = makeFakeFirestore(fixture());
  const redis = makeFakeRedis({
    get: () => new Promise(() => {}),
    set: () => new Promise(() => {}),
  });
  await withAdversarialApp(db, redis, async ({ base }) => {
    cacheService.__setCacheTimeoutMs(15);
    const started = Date.now();
    const response = await api(base, 'GET', '/student/exams', { token: 'student-token' });
    assert.equal(response.status, 200);
    assert.equal(response.body.length, 1);
    assert.equal(response.body[0].examId, 'e1');
    assert.ok(Date.now() - started < 1000, 'request is not held by a hanging Redis');
    const stats = cacheService.getCacheStats();
    assert.equal(stats.misses, 1);
    assert.ok(stats.errors >= 2, 'GET and SET timeout errors were counted');
  });
});

test('an erroring real-config client emits error events and rejects commands without crashing routes', async () => {
  const envKeys = [
    'REDIS_URL',
    'REDIS_TLS_CA',
    'GOOGLE_CLOUD_PROJECT',
    'GCLOUD_PROJECT',
    'FIREBASE_SERVICE_ACCOUNT_JSON',
  ];
  const saved = {};
  for (const name of envKeys) {
    saved[name] = Object.prototype.hasOwnProperty.call(process.env, name)
      ? process.env[name]
      : undefined;
    delete process.env[name];
  }
  process.env.REDIS_URL = 'rediss://cache.example.test:6380';
  process.env.GOOGLE_CLOUD_PROJECT = 'proj-test';
  __resetCacheConfigForTests();
  cacheService.__resetCacheForTests();
  __setRedisClientFactory(() => {
    class ErroringClient extends EventEmitter {
      constructor() {
        super();
        this.isOpen = false;
      }
      async connect() {
        this.isOpen = true;
        // Emitted after the config module attaches its listener. Without that
        // listener this unhandled 'error' event would crash the test process.
        this.emit('error', new Error('connection refused by Valkey'));
      }
      async get() {
        this.emit('error', new Error('socket closed'));
        throw new Error('socket closed');
      }
      async set() {
        throw new Error('socket closed');
      }
      async del() {
        throw new Error('socket closed');
      }
      async quit() {
        this.isOpen = false;
      }
    }
    return new ErroringClient();
  });

  const db = makeFakeFirestore(fixture());
  installFirestore(db);
  try {
    await withApp({}, async ({ base }) => {
      const response = await api(base, 'GET', '/student/exams', { token: 'student-token' });
      assert.equal(response.status, 200);
      assert.equal(response.body[0].examId, 'e1');
      const stats = cacheService.getCacheStats();
      assert.equal(stats.enabled, true);
      assert.ok(stats.errors >= 2);
    });
  } finally {
    await closeCache();
    resetFirestoreProviders();
    cacheService.__resetCacheForTests();
    __resetCacheConfigForTests();
    for (const name of envKeys) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
  }
});

test('cached keys and values never contain caller profile, permissions, exam secrets or room names', async () => {
  const db = makeFakeFirestore(fixture());
  const redis = makeFakeRedis();
  await withAdversarialApp(db, redis, async ({ base }) => {
    for (const [path, token] of [
      ['/student/exams', 'student-token'],
      ['/student/meetings', 'student-token'],
      ['/teacher/classes', 'teacher-token'],
      ['/admin/dashboard', 'admin-token'],
    ]) {
      const response = await api(base, 'GET', path, { token });
      assert.equal(response.status, 200, path);
    }
    const stats = await api(base, 'GET', '/admin/cache/stats', { token: 'admin-token' });
    assert.equal(stats.status, 200);

    const stored = [...redis.store.entries()];
    assert.equal(stored.length, 4, 'exactly the four allow-listed keys are cached');
    const allowed = new Set(['student-exams', 'student-meetings', 'teacher-classes', 'dashboard']);
    const forbiddenValueTerms = [
      'correct_option_index',
      'question_text',
      'secret question text',
      'secret-jitsi-room-name',
      'jitsi_room_name',
      'private-room',
      'private-note',
      'fcm_tokens',
      'private-fcm-token',
      'assigned_products',
      'permissions',
      'customClaims',
      'password',
    ];
    for (const [cacheKey, value] of stored) {
      assert.match(cacheKey, /^edu:v1:proj-test:[^:]+:/);
      const namespace = cacheKey.split(':')[3];
      assert.ok(allowed.has(namespace), `unexpected cached namespace ${namespace}`);
      for (const forbidden of forbiddenValueTerms) {
        assert.equal(
          String(value).toLowerCase().includes(forbidden.toLowerCase()),
          false,
          `cached ${namespace} value leaked ${forbidden}`
        );
      }
    }
    assert.ok(redis.store.has(key('student-exams', 'student-1')));
    assert.ok(redis.store.has(key('student-meetings', 'student-1')));
    assert.ok(redis.store.has(key('teacher-classes', 'teacher-1')));
    assert.ok(redis.store.has(key('teacher-classes', 'teacher-2')) === false);
    assert.ok(redis.store.has(key('dashboard', 'admin')));
  });
});

test('corrupt cached JSON is deleted, counted as an error and reloaded at the route boundary', async () => {
  const db = makeFakeFirestore(fixture());
  const redis = makeFakeRedis();
  await withAdversarialApp(db, redis, async ({ base }) => {
    const cacheKey = key('student-exams', 'student-1');
    redis.store.set(cacheKey, '{not valid json');
    const response = await api(base, 'GET', '/student/exams', { token: 'student-token' });
    assert.equal(response.status, 200);
    assert.equal(response.body[0].examId, 'e1');
    assert.doesNotThrow(() => JSON.parse(redis.store.get(cacheKey)));
    assert.equal(JSON.parse(redis.store.get(cacheKey))[0].examId, 'e1');
    const stats = cacheService.getCacheStats();
    assert.equal(stats.hits, 0);
    assert.equal(stats.misses, 1);
    assert.equal(stats.errors, 1);
  });
});
