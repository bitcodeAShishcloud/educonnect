'use strict';

// Phase 15 (CACHE-01/02/03/04): cache-aside service unit tests with an in-memory
// fake Redis client. No real Valkey, network or credentials are involved.

const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const cacheService = require('../src/services/cacheService');
const { buildCacheKey } = require('../src/constants/cacheKeys');
const { __resetCacheConfigForTests } = require('../src/config/cache');

const {
  getOrLoad,
  getCacheStats,
  invalidateForUsers,
  invalidateTeacherClasses,
  invalidateDashboard,
  invalidateUserCaches,
  invalidateClassStudents,
  invalidateAllClassAdminCache,
  __setCacheClientProvider,
  __setCacheTimeoutMs,
  __resetCacheForTests,
  DEFAULT_TIMEOUT_MS,
} = cacheService;

const ENV_KEYS = ['REDIS_URL', 'GOOGLE_CLOUD_PROJECT', 'GCLOUD_PROJECT', 'FIREBASE_SERVICE_ACCOUNT_JSON'];
const saved = {};
for (const key of ENV_KEYS) {
  saved[key] = Object.prototype.hasOwnProperty.call(process.env, key) ? process.env[key] : undefined;
}

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  __resetCacheForTests();
  __resetCacheConfigForTests();
});

function setProject(id = 'proj-test') {
  process.env.GOOGLE_CLOUD_PROJECT = id;
}

function enableCache(client) {
  setProject();
  __resetCacheConfigForTests();
  __resetCacheForTests();
  __setCacheClientProvider(client);
}

function disableCache() {
  delete process.env.REDIS_URL;
  delete process.env.GOOGLE_CLOUD_PROJECT;
  delete process.env.GCLOUD_PROJECT;
  delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  __resetCacheConfigForTests();
  __resetCacheForTests();
}

function makeRedis(handlers = {}) {
  const store = new Map();
  const ops = [];
  return {
    store,
    ops,
    async get(key) {
      ops.push({ op: 'get', key });
      if (handlers.get) return handlers.get(key, store);
      return store.has(key) ? store.get(key) : null;
    },
    async set(key, value, options) {
      ops.push({ op: 'set', key, value, options });
      if (handlers.set) return handlers.set(key, value, options, store);
      store.set(key, value);
      return 'OK';
    },
    async del(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      ops.push({ op: 'del', keys: list });
      if (handlers.del) return handlers.del(list, store);
      for (const key of list) store.delete(key);
      return list.length;
    },
  };
}

function key(projectId, namespace, scope) {
  return buildCacheKey({ namespace, scope, projectId });
}

test('disabled cache bypasses the client and calls the loader directly', async () => {
  disableCache();
  let loads = 0;
  const loader = async () => {
    loads += 1;
    return ['v'];
  };
  const first = await getOrLoad({ namespace: 'student-exams', scope: 'u1', route: 'student.exams', loader });
  const second = await getOrLoad({ namespace: 'student-exams', scope: 'u1', route: 'student.exams', loader });
  assert.deepEqual(first, ['v']);
  assert.deepEqual(second, ['v']);
  assert.equal(loads, 2);
  const stats = getCacheStats();
  assert.equal(stats.enabled, false);
  assert.equal(stats.hits, 0);
  assert.equal(stats.misses, 0);
  assert.equal(stats.errors, 0);
  assert.equal(stats.hit_ratio, 0);
  assert.deepEqual(stats.by_route, {});
  assert.deepEqual(stats.by_namespace, {});
  assert.ok(!Number.isNaN(Date.parse(stats.window_started_at)));
});

test('unknown namespaces bypass the cache even when caching is active', async () => {
  const redis = makeRedis();
  enableCache(redis);
  let loads = 0;
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    const result = await getOrLoad({
      namespace: 'answers',
      scope: 'u1',
      route: 'student.answer-key',
      loader: async () => {
        loads += 1;
        return ['secret'];
      },
    });
    assert.deepEqual(result, ['secret']);
  } finally {
    console.warn = originalWarn;
  }
  assert.equal(loads, 1);
  assert.equal(redis.ops.length, 0);
  assert.ok(warnings.length >= 1);
  assert.equal(getCacheStats().hits, 0);
  assert.equal(getCacheStats().misses, 0);
});

test('miss loads and caches JSON with the namespace TTL; hit skips the loader', async () => {
  const redis = makeRedis();
  enableCache(redis);
  let loads = 0;
  const loader = async () => {
    loads += 1;
    return [{ examId: 'e1', start_time: 10 }];
  };
  const first = await getOrLoad({
    namespace: 'student-exams',
    scope: 'u/1',
    route: 'student.exams',
    loader,
  });
  const cacheKey = 'edu:v1:proj-test:student-exams:u%2F1';
  assert.equal(redis.ops[0].op, 'get');
  assert.equal(redis.ops[0].key, cacheKey);
  assert.equal(redis.ops[1].op, 'set');
  assert.equal(redis.ops[1].key, cacheKey);
  assert.equal(redis.ops[1].value, JSON.stringify(first));
  assert.deepEqual(redis.ops[1].options, { EX: 30 });

  const second = await getOrLoad({
    namespace: 'student-exams',
    scope: 'u/1',
    route: 'student.exams',
    loader,
  });
  assert.deepEqual(second, first);
  assert.equal(loads, 1);

  const stats = getCacheStats();
  assert.equal(stats.enabled, true);
  assert.equal(stats.hits, 1);
  assert.equal(stats.misses, 1);
  assert.equal(stats.errors, 0);
  assert.equal(stats.coalesced, 0);
  assert.equal(stats.hit_ratio, 0.5);
  assert.deepEqual(stats.by_route['student.exams'], {
    hits: 1,
    misses: 1,
    errors: 0,
    coalesced: 0,
    negative_hits: 0,
    hit_ratio: 0.5,
  });
  assert.deepEqual(stats.by_namespace['student-exams'], stats.by_route['student.exams']);
});

test('TTLs are 30/30/60/60s and empty lists negative-cache for 5s only', async () => {
  const cases = [
    ['student-exams', 30, []],
    ['student-meetings', 30, []],
    ['teacher-classes', 60, []],
    ['dashboard', 60, {}],
  ];
  for (const [namespace, ttl, value] of cases) {
    const redis = makeRedis();
    enableCache(redis);
    const loader = async () => value;
    await getOrLoad({ namespace, scope: 's1', route: `route.${namespace}`, loader });
    const setOp = redis.ops.find((op) => op.op === 'set');
    // Dashboard is an object and never negative-cached; empty lists use 5s.
    const expectedTtl = namespace === 'dashboard' ? ttl : 5;
    assert.equal(setOp.options.EX, expectedTtl, `${namespace} TTL`);
    const cached = await getOrLoad({ namespace, scope: 's1', route: `route.${namespace}`, loader });
    assert.deepEqual(cached, value);
    const stats = getCacheStats();
    if (namespace === 'dashboard') {
      assert.equal(stats.negative_hits, 0);
    } else {
      assert.equal(stats.negative_hits, 1);
      assert.equal(stats.hits, 1);
      assert.equal(stats.by_namespace[namespace].negative_hits, 1);
    }
  }
});

test('non-empty list results use the normal TTL, not the negative TTL', async () => {
  const redis = makeRedis();
  enableCache(redis);
  await getOrLoad({
    namespace: 'teacher-classes',
    scope: 't1',
    route: 'teacher.classes',
    loader: async () => [{ class_id: 'c1' }],
  });
  assert.equal(redis.ops.find((op) => op.op === 'set').options.EX, 60);
});

test('a loader error propagates unchanged, is never cached, and clears single-flight', async () => {
  const redis = makeRedis();
  enableCache(redis);
  const boom = new Error('loader exploded');
  let loads = 0;
  await assert.rejects(
    () =>
      getOrLoad({
        namespace: 'student-exams',
        scope: 'u1',
        route: 'student.exams',
        loader: async () => {
          loads += 1;
          throw boom;
        },
      }),
    (err) => err === boom
  );
  assert.equal(loads, 1);
  assert.equal(redis.ops.some((op) => op.op === 'set'), false);
  let stats = getCacheStats();
  assert.equal(stats.misses, 1);
  assert.equal(stats.errors, 0);

  const recovered = await getOrLoad({
    namespace: 'student-exams',
    scope: 'u1',
    route: 'student.exams',
    loader: async () => ['ok'],
  });
  assert.deepEqual(recovered, ['ok']);
  stats = getCacheStats();
  assert.equal(stats.misses, 2);
  assert.equal(redis.ops.filter((op) => op.op === 'set').length, 1);
});

test('concurrent misses for one key coalesce into a single loader call', async () => {
  const redis = makeRedis();
  enableCache(redis);
  let loads = 0;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const loader = async () => {
    loads += 1;
    await gate;
    return [{ id: 1 }];
  };
  const p1 = getOrLoad({ namespace: 'student-exams', scope: 'u1', route: 'student.exams', loader });
  const p2 = getOrLoad({ namespace: 'student-exams', scope: 'u1', route: 'student.exams', loader });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(loads, 1);
  release();
  const [a, b] = await Promise.all([p1, p2]);
  assert.deepEqual(a, [{ id: 1 }]);
  assert.equal(b, a);
  const stats = getCacheStats();
  assert.equal(stats.coalesced, 1);
  assert.equal(stats.misses, 2);
  assert.equal(stats.hits, 0);
  assert.equal(loads, 1);
  assert.equal(redis.ops.filter((op) => op.op === 'set').length, 1);
});

test('different keys do not coalesce', async () => {
  const redis = makeRedis();
  enableCache(redis);
  let loads = 0;
  const loader = async () => {
    loads += 1;
    return [loads];
  };
  const [a, b] = await Promise.all([
    getOrLoad({ namespace: 'student-exams', scope: 'u1', route: 'student.exams', loader }),
    getOrLoad({ namespace: 'student-exams', scope: 'u2', route: 'student.exams', loader }),
  ]);
  assert.deepEqual(a, [1]);
  assert.deepEqual(b, [2]);
  assert.equal(getCacheStats().coalesced, 0);
});

test('GET failure fails open, counts an error, and still attempts SET', async () => {
  const redis = makeRedis({
    get: async () => {
      throw new Error('connection refused');
    },
  });
  enableCache(redis);
  let loads = 0;
  const result = await getOrLoad({
    namespace: 'student-exams',
    scope: 'u1',
    route: 'student.exams',
    loader: async () => {
      loads += 1;
      return ['fresh'];
    },
  });
  assert.deepEqual(result, ['fresh']);
  assert.equal(loads, 1);
  assert.equal(redis.ops.filter((op) => op.op === 'set').length, 1);
  const stats = getCacheStats();
  assert.equal(stats.errors, 1);
  assert.equal(stats.misses, 1);
  assert.equal(stats.by_route['student.exams'].errors, 1);
});

test('SET failure fails open and returns the loaded value', async () => {
  const redis = makeRedis({
    set: async () => {
      throw new Error('write refused');
    },
  });
  enableCache(redis);
  let loads = 0;
  const loader = async () => {
    loads += 1;
    return [{ id: loads }];
  };
  const first = await getOrLoad({ namespace: 'student-meetings', scope: 'u1', route: 'student.meetings', loader });
  assert.deepEqual(first, [{ id: 1 }]);
  const second = await getOrLoad({ namespace: 'student-meetings', scope: 'u1', route: 'student.meetings', loader });
  assert.deepEqual(second, [{ id: 2 }]);
  assert.equal(loads, 2);
  assert.equal(getCacheStats().errors, 2);
});

test('corrupt cached JSON is deleted, counted as an error, and reloaded', async () => {
  const redis = makeRedis();
  redis.store.set(key('proj-test', 'student-exams', 'u1'), '{not-json');
  enableCache(redis);
  let loads = 0;
  const result = await getOrLoad({
    namespace: 'student-exams',
    scope: 'u1',
    route: 'student.exams',
    loader: async () => {
      loads += 1;
      return ['reloaded'];
    },
  });
  assert.deepEqual(result, ['reloaded']);
  assert.equal(loads, 1);
  assert.ok(redis.ops.some((op) => op.op === 'del' && op.keys.includes(key('proj-test', 'student-exams', 'u1'))));
  assert.equal(JSON.parse(redis.store.get(key('proj-test', 'student-exams', 'u1')))[0], 'reloaded');
  const stats = getCacheStats();
  assert.equal(stats.errors, 1);
  assert.equal(stats.misses, 1);
  assert.equal(stats.hits, 0);
});

test('a slow GET times out at 250ms default and fails open', async () => {
  assert.equal(DEFAULT_TIMEOUT_MS, 250);
  const redis = makeRedis({
    get: () => new Promise(() => {}),
  });
  enableCache(redis);
  __setCacheTimeoutMs(10);
  const started = Date.now();
  const result = await getOrLoad({
    namespace: 'student-exams',
    scope: 'u1',
    route: 'student.exams',
    loader: async () => ['fast-load'],
  });
  assert.deepEqual(result, ['fast-load']);
  assert.ok(Date.now() - started < 1000);
  assert.equal(getCacheStats().errors, 1);
});

test('late rejections from timed-out operations never become unhandled rejections', async () => {
  const redis = makeRedis({
    get: () => new Promise((_resolve, reject) => setTimeout(() => reject(new Error('late failure')), 30)),
  });
  enableCache(redis);
  __setCacheTimeoutMs(5);
  const unhandled = [];
  const listener = (err) => unhandled.push(err);
  process.on('unhandledRejection', listener);
  try {
    const result = await getOrLoad({
      namespace: 'student-meetings',
      scope: 'u1',
      route: 'student.meetings',
      loader: async () => ['ok'],
    });
    assert.deepEqual(result, ['ok']);
    await new Promise((resolve) => setTimeout(resolve, 80));
  } finally {
    process.off('unhandledRejection', listener);
  }
  assert.deepEqual(unhandled, []);
});

test('a hanging SET times out fail-open and returns the loader result', async () => {
  const redis = makeRedis({
    get: async () => null,
    set: () => new Promise(() => {}),
  });
  enableCache(redis);
  __setCacheTimeoutMs(10);
  const result = await getOrLoad({
    namespace: 'dashboard',
    scope: 'admin',
    route: 'admin.dashboard',
    loader: async () => ({ users: 1, meetings: 2, exams: 3 }),
  });
  assert.deepEqual(result, { users: 1, meetings: 2, exams: 3 });
  assert.equal(getCacheStats().errors, 1);
});

test('stats expose the exact snake_case shape with rounded hit ratio', async () => {
  const redis = makeRedis();
  enableCache(redis);
  const loader = async () => ['x'];
  await getOrLoad({ namespace: 'student-exams', scope: 'u1', route: 'student.exams', loader });
  const hit = await getOrLoad({ namespace: 'student-exams', scope: 'u1', route: 'student.exams', loader });
  assert.deepEqual(hit, ['x']);
  await assert.rejects(() =>
    getOrLoad({
      namespace: 'student-exams',
      scope: 'u2',
      route: 'student.exams',
      loader: async () => {
        throw new Error('fail');
      },
    })
  );
  const stats = getCacheStats();
  assert.deepEqual(Object.keys(stats).sort(), [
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
  assert.equal(stats.hits, 1);
  assert.equal(stats.misses, 2);
  assert.equal(stats.hit_ratio, 0.3333);
  assert.deepEqual(Object.keys(stats.by_route['student.exams']).sort(), [
    'coalesced',
    'errors',
    'hit_ratio',
    'hits',
    'misses',
    'negative_hits',
  ]);
  assert.equal(stats.by_route['student.exams'].hit_ratio, 0.3333);
  assert.equal(stats.by_namespace['student-exams'].hit_ratio, 0.3333);
  assert.equal(getCacheStats().window_started_at, stats.window_started_at);
  __resetCacheForTests();
  assert.equal(getCacheStats().window_started_at !== undefined, true);
  assert.equal(getCacheStats().hits, 0);
});

test('invalidation helpers delete exact per-user/namespace keys', async () => {
  const redis = makeRedis();
  enableCache(redis);
  const u1Exams = key('proj-test', 'student-exams', 'u1');
  const u1Meetings = key('proj-test', 'student-meetings', 'u1');
  const u2Exams = key('proj-test', 'student-exams', 'u2');
  const t1Classes = key('proj-test', 'teacher-classes', 't1');
  const adminClasses = key('proj-test', 'teacher-classes', 'admin');
  const adminDashboard = key('proj-test', 'dashboard', 'admin');
  for (const k of [u1Exams, u1Meetings, u2Exams, t1Classes, adminClasses, adminDashboard]) {
    redis.store.set(k, '[]');
  }

  await invalidateForUsers(['u1', 'u1'], ['student-exams', 'student-meetings']);
  assert.equal(redis.store.has(u1Exams), false);
  assert.equal(redis.store.has(u1Meetings), false);
  assert.equal(redis.store.has(u2Exams), true);
  const firstDel = redis.ops.filter((op) => op.op === 'del').at(-1);
  assert.deepEqual([...firstDel.keys].sort(), [u1Exams, u1Meetings].sort());

  await invalidateForUsers(['u1'], ['not-a-namespace']);
  assert.equal(redis.ops.filter((op) => op.op === 'del').length, 1, 'unknown namespaces never delete');

  await invalidateTeacherClasses(['t1']);
  assert.equal(redis.store.has(t1Classes), false);
  assert.equal(redis.store.has(adminClasses), true);

  await invalidateAllClassAdminCache();
  assert.equal(redis.store.has(adminClasses), false);

  await invalidateDashboard();
  assert.equal(redis.store.has(adminDashboard), false);

  redis.store.set(u1Exams, '[]');
  redis.store.set(u1Meetings, '[]');
  await invalidateUserCaches('u1');
  assert.equal(redis.store.has(u1Exams), false);
  assert.equal(redis.store.has(u1Meetings), false);
});

test('invalidation helpers are immediate no-ops when the cache is disabled', async () => {
  disableCache();
  const firestore = {
    collection() {
      throw new Error('disabled invalidation must not read Firestore');
    },
  };
  await invalidateForUsers(['u1'], ['student-exams']);
  await invalidateTeacherClasses(['t1']);
  await invalidateDashboard();
  await invalidateUserCaches('u1');
  await invalidateAllClassAdminCache();
  await invalidateClassStudents('c1', ['student-exams'], { firestore });
  assert.equal(getCacheStats().errors, 0);
});

test('invalidateClassStudents reuses known student ids or reads the class document', async () => {
  const redis = makeRedis();
  enableCache(redis);
  const studentKey = key('proj-test', 'student-exams', 's1');
  const meetingsKey = key('proj-test', 'student-meetings', 's2');
  redis.store.set(studentKey, '[]');
  redis.store.set(meetingsKey, '[]');

  let docReads = 0;
  const firestore = {
    collection(name) {
      assert.equal(name, 'classes');
      return {
        doc(id) {
          assert.equal(id, 'c1');
          return {
            async get() {
              docReads += 1;
              return { exists: true, data: () => ({ class_id: 'c1', student_ids: ['s1', 's2'] }) };
            },
          };
        },
      };
    },
  };
  await invalidateClassStudents('c1', ['student-exams', 'student-meetings'], { firestore });
  assert.equal(docReads, 1);
  assert.equal(redis.store.has(studentKey), false);
  assert.equal(redis.store.has(meetingsKey), false);

  redis.store.set(studentKey, '[]');
  await invalidateClassStudents('c1', ['student-exams'], {
    firestore,
    knownStudentIds: ['s1'],
  });
  assert.equal(docReads, 1, 'known student ids avoid any Firestore read');
  assert.equal(redis.store.has(studentKey), false);
});

test('DEL failures are swallowed and counted', async () => {
  const redis = makeRedis({
    del: async () => {
      throw new Error('del refused');
    },
  });
  enableCache(redis);
  await invalidateForUsers(['u1'], ['student-exams']);
  const stats = getCacheStats();
  assert.equal(stats.errors, 1);
  assert.equal(stats.by_namespace['student-exams'].errors, 1);
});
