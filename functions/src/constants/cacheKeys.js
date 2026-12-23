'use strict';

// Phase 15 (CACHE-01/02): the ONLY cache namespaces, TTLs and key format.
// Anything outside CACHE_ALLOWLIST is a programmer error and must never be
// cached at runtime (getOrLoad bypasses unknown namespaces instead of widening
// the allow-list).

const CACHE_NAMESPACES = Object.freeze([
  'student-exams',
  'student-meetings',
  'teacher-classes',
  'dashboard',
]);

// Negative cache is only valid for empty list results (`[]`) in the three list
// namespaces; the dashboard (an object) is never negative-cached.
const NEGATIVE_TTL_SECONDS = 5;

const CACHE_ALLOWLIST = Object.freeze({
  'student-exams': Object.freeze({ ttlSeconds: 30, negativeTtlSeconds: NEGATIVE_TTL_SECONDS }),
  'student-meetings': Object.freeze({ ttlSeconds: 30, negativeTtlSeconds: NEGATIVE_TTL_SECONDS }),
  'teacher-classes': Object.freeze({ ttlSeconds: 60, negativeTtlSeconds: NEGATIVE_TTL_SECONDS }),
  dashboard: Object.freeze({ ttlSeconds: 60, negativeTtlSeconds: null }),
});

const MAX_SCOPE_LENGTH = 256;
const KEY_PREFIX = 'edu:v1';

function isAllowedNamespace(namespace) {
  return (
    typeof namespace === 'string' &&
    Object.prototype.hasOwnProperty.call(CACHE_ALLOWLIST, namespace)
  );
}

// `buildCacheKey({ namespace, scope, projectId })` (also accepts positional
// `(namespace, scope, projectId)`). Scope is verified-uid/admin-derived data,
// never a secret; encodeURIComponent keeps separators unambiguous.
function buildCacheKey(first, second, third) {
  let namespace;
  let scope;
  let projectId;
  if (first && typeof first === 'object') {
    ({ namespace, scope, projectId } = first);
  } else {
    namespace = first;
    scope = second;
    projectId = third;
  }

  if (!isAllowedNamespace(namespace)) {
    throw new Error(`unknown cache namespace: ${String(namespace)}`);
  }
  if (typeof scope !== 'string' || scope.trim().length === 0) {
    throw new Error('cache scope must be a non-empty string');
  }
  if (scope.length > MAX_SCOPE_LENGTH) {
    throw new Error(`cache scope exceeds ${MAX_SCOPE_LENGTH} characters`);
  }
  if (projectId === undefined || projectId === null || projectId === '') {
    projectId = 'educonnect';
  }
  if (typeof projectId !== 'string' || projectId.trim().length === 0) {
    throw new Error('cache projectId must be a non-empty string');
  }
  return `${KEY_PREFIX}:${projectId}:${namespace}:${encodeURIComponent(scope)}`;
}

module.exports = {
  CACHE_NAMESPACES,
  CACHE_ALLOWLIST,
  NEGATIVE_TTL_SECONDS,
  buildCacheKey,
};
