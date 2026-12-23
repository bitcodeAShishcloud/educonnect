'use strict';

// Phase 15 (CACHE-01..04): fail-open cache-aside service with a closed
// allow-list, in-process single-flight, negative caching for empty lists,
// snake_case stats and best-effort delete-on-write invalidation.
//
// Every cache dependency is lazy: importing this module performs no network
// I/O and never touches Firestore or Redis. A missing/invalid REDIS_URL means
// every read calls its loader directly and every invalidation helper returns
// before doing any Firestore read.

const {
  CACHE_NAMESPACES,
  CACHE_ALLOWLIST,
  NEGATIVE_TTL_SECONDS,
  buildCacheKey,
} = require('../constants/cacheKeys');
const { getCacheConfig, getRedisClient } = require('../config/cache');

const DEFAULT_TIMEOUT_MS = 250;
const LIST_NAMESPACES = new Set([
  'student-exams',
  'student-meetings',
  'teacher-classes',
]);

// --- module state (per process, reset on cold start / tests) ---------------

function createInitialStats() {
  return {
    hits: 0,
    misses: 0,
    errors: 0,
    coalesced: 0,
    negative_hits: 0,
    byRoute: new Map(),
    byNamespace: new Map(),
    windowStartedAt: new Date().toISOString(),
  };
}

let stats = createInitialStats();
const singleFlight = new Map();
let cacheClientProvider = null;
let timeoutMs = DEFAULT_TIMEOUT_MS;

function isAllowedNamespace(namespace) {
  return (
    typeof namespace === 'string' &&
    Object.prototype.hasOwnProperty.call(CACHE_ALLOWLIST, namespace)
  );
}

function normalizeTimeout(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : DEFAULT_TIMEOUT_MS;
}

function hasInjectedProvider() {
  return cacheClientProvider !== null;
}

function isCacheActive() {
  if (hasInjectedProvider()) return true;
  const config = getCacheConfig();
  return Boolean(config && config.enabled);
}

function currentProjectId() {
  const config = getCacheConfig();
  return config && typeof config.projectId === 'string' && config.projectId.length > 0
    ? config.projectId
    : 'educonnect';
}

function safeErrorSummary(err) {
  return {
    name: err && typeof err.name === 'string' ? err.name : 'Error',
    code:
      err && (typeof err.code === 'string' || typeof err.code === 'number')
        ? err.code
        : null,
  };
}

function logCacheFailure(op, meta, err) {
  console.warn('[cache] operation failed; proceeding fail-open', {
    op,
    route: meta && typeof meta.route === 'string' ? meta.route : null,
    namespace: meta && typeof meta.namespace === 'string' ? meta.namespace : null,
    error: safeErrorSummary(err),
  });
}

// --- counters / stats ------------------------------------------------------

function newCounterEntry() {
  return {
    hits: 0,
    misses: 0,
    errors: 0,
    coalesced: 0,
    negative_hits: 0,
  };
}

function entryFor(map, label) {
  if (typeof label !== 'string' || label.length === 0) return null;
  let entry = map.get(label);
  if (!entry) {
    entry = newCounterEntry();
    map.set(label, entry);
  }
  return entry;
}

function incrementCounter(kind, { route, namespace } = {}) {
  if (Object.prototype.hasOwnProperty.call(stats, kind)) {
    stats[kind] += 1;
  }
  const routeEntry = entryFor(stats.byRoute, route);
  if (routeEntry && Object.prototype.hasOwnProperty.call(routeEntry, kind)) {
    routeEntry[kind] += 1;
  }
  const namespaceEntry = entryFor(stats.byNamespace, namespace);
  if (namespaceEntry && Object.prototype.hasOwnProperty.call(namespaceEntry, kind)) {
    namespaceEntry[kind] += 1;
  }
}

function recordHit({ route, namespace, negative = false } = {}) {
  incrementCounter('hits', { route, namespace });
  if (negative) {
    incrementCounter('negative_hits', { route, namespace });
  }
}

function recordMiss({ route, namespace } = {}) {
  incrementCounter('misses', { route, namespace });
}

function recordCoalesced({ route, namespace } = {}) {
  incrementCounter('coalesced', { route, namespace });
}

function recordError({ route, namespace } = {}, err, op = 'operation') {
  incrementCounter('errors', { route, namespace });
  logCacheFailure(op, { route, namespace }, err);
}

function roundRatio(hits, misses) {
  const denominator = hits + misses;
  if (denominator <= 0) return 0;
  return Math.round((hits / denominator) * 10000) / 10000;
}

function snapshotCounters(counters) {
  return {
    hits: counters.hits,
    misses: counters.misses,
    errors: counters.errors,
    coalesced: counters.coalesced,
    negative_hits: counters.negative_hits,
    hit_ratio: roundRatio(counters.hits, counters.misses),
  };
}

function mapToSnapshot(map) {
  const out = {};
  for (const [label, counters] of map.entries()) {
    out[label] = snapshotCounters(counters);
  }
  return out;
}

function getCacheStats() {
  return {
    enabled: isCacheActive(),
    hits: stats.hits,
    misses: stats.misses,
    errors: stats.errors,
    coalesced: stats.coalesced,
    negative_hits: stats.negative_hits,
    hit_ratio: roundRatio(stats.hits, stats.misses),
    by_route: mapToSnapshot(stats.byRoute),
    by_namespace: mapToSnapshot(stats.byNamespace),
    window_started_at: stats.windowStartedAt,
  };
}

// --- client / timeout plumbing --------------------------------------------

async function resolveClient() {
  if (cacheClientProvider !== null) {
    if (typeof cacheClientProvider === 'function') {
      return await cacheClientProvider();
    }
    return cacheClientProvider;
  }
  return getRedisClient();
}

class CacheTimeoutError extends Error {
  constructor() {
    super('cache operation timed out');
    this.name = 'CacheTimeoutError';
    this.code = 'CACHE_TIMEOUT';
  }
}

// Every abandoned promise keeps a rejection handler attached via the
// then(..., ...) below, so a late failure never becomes an unhandled rejection.
function withTimeout(promiseLike, ms) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new CacheTimeoutError());
    }, ms);
    if (timer && typeof timer.unref === 'function') {
      timer.unref();
    }
    Promise.resolve(promiseLike).then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function runCacheOp(fn) {
  return withTimeout(
    (async () => {
      const client = await resolveClient();
      if (!client || typeof client !== 'object') {
        const err = new Error('cache client unavailable');
        err.code = 'CACHE_CLIENT_UNAVAILABLE';
        throw err;
      }
      return fn(client);
    })(),
    timeoutMs
  );
}

function ttlForResult(namespace, value) {
  const entry = CACHE_ALLOWLIST[namespace];
  if (!entry) return null;
  if (
    LIST_NAMESPACES.has(namespace) &&
    Array.isArray(value) &&
    value.length === 0
  ) {
    return entry.negativeTtlSeconds ?? NEGATIVE_TTL_SECONDS;
  }
  return entry.ttlSeconds;
}

function isEmptyNegativeValue(namespace, value) {
  return (
    LIST_NAMESPACES.has(namespace) &&
    Array.isArray(value) &&
    value.length === 0
  );
}

// --- cache-aside read ------------------------------------------------------

async function getOrLoad(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const { namespace, scope, route, loader } = opts;

  if (typeof loader !== 'function') {
    throw new TypeError('getOrLoad requires a loader function');
  }

  if (!isAllowedNamespace(namespace)) {
    console.warn('[cache] unknown namespace; bypassing cache', {
      namespace: typeof namespace === 'string' ? namespace : typeof namespace,
    });
    return loader();
  }

  if (!isCacheActive()) {
    return loader();
  }

  const projectId = currentProjectId();
  // buildCacheKey rejects empty/oversized scopes with a programmer error.
  const key = buildCacheKey({ namespace, scope, projectId });
  const metricRoute = typeof route === 'string' && route.length > 0 ? route : namespace;
  const metric = { route: metricRoute, namespace };

  let raw = null;
  try {
    raw = await runCacheOp((client) => {
      if (typeof client.get !== 'function') {
        const err = new Error('cache client get unavailable');
        err.code = 'CACHE_COMMAND_UNAVAILABLE';
        throw err;
      }
      return client.get(key);
    });
  } catch (err) {
    recordError(metric, err, 'get');
  }

  if (raw !== null && raw !== undefined) {
    let parsed;
    let parseFailed = false;
    try {
      parsed = JSON.parse(String(raw));
    } catch (err) {
      parseFailed = true;
      recordError(metric, err, 'parse');
      // Corrupt values are removed best-effort, then treated as a miss.
      try {
        await runCacheOp((client) => client.del(key));
      } catch (_delErr) {
        // Fail-open: the corrupt value can still expire by TTL.
      }
    }
    if (!parseFailed) {
      recordHit({
        route: metricRoute,
        namespace,
        negative: isEmptyNegativeValue(namespace, parsed),
      });
      return parsed;
    }
  }

  // Miss (including failed GET): load through per-key single-flight.
  recordMiss(metric);

  const inFlight = singleFlight.get(key);
  if (inFlight) {
    recordCoalesced(metric);
    return inFlight;
  }

  const loadPromise = (async () => {
    const fresh = await loader();
    try {
      const ttl = ttlForResult(namespace, fresh);
      if (ttl !== null) {
        const serialized = JSON.stringify(fresh);
        if (serialized !== undefined) {
          await runCacheOp((client) => {
            if (typeof client.set !== 'function') {
              const err = new Error('cache client set unavailable');
              err.code = 'CACHE_COMMAND_UNAVAILABLE';
              throw err;
            }
            return client.set(key, serialized, { EX: ttl });
          });
        }
      }
    } catch (err) {
      // A failed SET never changes the loaded result.
      recordError(metric, err, 'set');
    }
    return fresh;
  })();

  singleFlight.set(key, loadPromise);
  try {
    return await loadPromise;
  } finally {
    if (singleFlight.get(key) === loadPromise) {
      singleFlight.delete(key);
    }
  }
}

// --- delete-on-write invalidation -----------------------------------------

function normalizeUidList(uids) {
  const list = Array.isArray(uids) ? uids : [uids];
  const out = [];
  const seen = new Set();
  for (const uid of list) {
    if (typeof uid !== 'string' || uid.length === 0) continue;
    if (uid.length > 256) continue;
    if (!seen.has(uid)) {
      seen.add(uid);
      out.push(uid);
    }
  }
  return out;
}

function normalizeNamespaces(namespaces) {
  const list = Array.isArray(namespaces) ? namespaces : [namespaces];
  return [...new Set(list.filter((ns) => isAllowedNamespace(ns)))];
}

async function deleteKeys(keys, namespaces = []) {
  const unique = [...new Set(keys.filter((key) => typeof key === 'string' && key.length > 0))];
  if (unique.length === 0) return;
  try {
    await runCacheOp((client) => {
      if (typeof client.del !== 'function') {
        const err = new Error('cache client del unavailable');
        err.code = 'CACHE_COMMAND_UNAVAILABLE';
        throw err;
      }
      // node-redis 6 DEL takes one variadic argument (string or array).
      return client.del(unique);
    });
  } catch (err) {
    // Invalidation failures are swallowed and counted; DEL errors increment
    // errors once globally and on any attributed namespace entry.
    stats.errors += 1;
    const namespacesList = [...new Set(
      namespaces.filter((ns) => typeof ns === 'string' && isAllowedNamespace(ns))
    )];
    for (const namespace of namespacesList) {
      const entry = entryFor(stats.byNamespace, namespace);
      if (entry) entry.errors += 1;
    }
    logCacheFailure('del', { namespace: namespacesList[0] ?? null }, err);
  }
}

async function invalidateForUsers(uids, namespaces) {
  if (!isCacheActive()) return;
  try {
    const uidList = normalizeUidList(uids);
    const namespaceList = normalizeNamespaces(namespaces);
    if (uidList.length === 0 || namespaceList.length === 0) return;
    const projectId = currentProjectId();
    const keys = [];
    for (const uid of uidList) {
      for (const namespace of namespaceList) {
        try {
          keys.push(buildCacheKey({ namespace, scope: uid, projectId }));
        } catch (_err) {
          // Skip programmer-error scopes in best-effort invalidation.
        }
      }
    }
    await deleteKeys(keys, namespaceList);
  } catch (_err) {
    // Never throw from invalidation.
  }
}

async function invalidateTeacherClasses(uids) {
  if (!isCacheActive()) return;
  await invalidateForUsers(uids, ['teacher-classes']);
}

async function invalidateDashboard() {
  if (!isCacheActive()) return;
  try {
    const key = buildCacheKey({
      namespace: 'dashboard',
      scope: 'admin',
      projectId: currentProjectId(),
    });
    await deleteKeys([key], ['dashboard']);
  } catch (_err) {
    // Never throw from invalidation.
  }
}

async function invalidateUserCaches(uid) {
  if (!isCacheActive()) return;
  await invalidateForUsers(uid, ['student-exams', 'student-meetings', 'teacher-classes']);
}

async function invalidateAllClassAdminCache() {
  if (!isCacheActive()) return;
  try {
    const key = buildCacheKey({
      namespace: 'teacher-classes',
      scope: 'admin',
      projectId: currentProjectId(),
    });
    await deleteKeys([key], ['teacher-classes']);
  } catch (_err) {
    // Never throw from invalidation.
  }
}

async function readClassForInvalidation(classId, options) {
  if (options && Array.isArray(options.knownStudentIds)) {
    return options.knownStudentIds;
  }
  const firestore =
    options && options.firestore
      ? options.firestore
      : require('./firestoreService').db();
  if (!firestore || typeof firestore.collection !== 'function') return [];
  const snap = await firestore.collection('classes').doc(classId).get();
  if (!snap || snap.exists === false) return [];
  const data =
    typeof snap.data === 'function' && (snap.exists === true || snap.exists === undefined)
      ? snap.data()
      : null;
  if (!data || typeof data !== 'object') return [];
  return Array.isArray(data.student_ids) ? data.student_ids : [];
}

async function invalidateClassStudents(classId, namespaces, options) {
  if (!isCacheActive()) return;
  if (typeof classId !== 'string' || classId.length === 0) return;
  try {
    const studentIds = await readClassForInvalidation(classId, options);
    await invalidateForUsers(studentIds, namespaces);
  } catch (_err) {
    // Best-effort post-commit lookup: failures are swallowed.
  }
}

// --- test seams ------------------------------------------------------------

function __setCacheClientProvider(provider) {
  if (provider === null || provider === undefined) {
    cacheClientProvider = null;
  } else if (typeof provider === 'function' || typeof provider === 'object') {
    cacheClientProvider = provider;
  } else {
    cacheClientProvider = null;
  }
}

function __setCacheTimeoutMs(ms) {
  timeoutMs =
    typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? ms : DEFAULT_TIMEOUT_MS;
}

function __resetCacheForTests() {
  stats = createInitialStats();
  singleFlight.clear();
  cacheClientProvider = null;
  timeoutMs = DEFAULT_TIMEOUT_MS;
}

module.exports = {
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
  CACHE_NAMESPACES,
};
