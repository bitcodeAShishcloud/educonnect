---
phase: 15-valkey-caching-layer
plan: 01
subsystem: backend-cache
tags: [valkey, redis, fail-open, allow-list, single-flight, negative-cache]
depends_on: []
requires:
  - phase: 12
    provides: shipped single-altare deploy layout and Node 24 runtime
provides:
  - exact redis 6.4.0 pin in root and functions manifests + lockfiles with dep-list parity tests
  - lazy fail-open Valkey/Redis config (rediss:// TLS verification, optional REDIS_TLS_CA, bounded reconnect, error listener before connect)
  - four-namespace cache allow-list (student-exams 30 s, student-meetings 30 s, teacher-classes 60 s, dashboard 60 s) with 5 s negative TTL for empty lists
  - cacheService cache-aside getOrLoad (per-key single-flight, 250 ms timeout, fail-open stats, invalidation helpers)
  - graceful cache close on server shutdown

# Actuals (#2632)
actuals:
  tasks: 6
  commits: 1

requirements-completed: [CACHE-01, CACHE-02, CACHE-03, CACHE-04]

# Coverage metadata (#1602)
coverage:
  - id: D1
    description: "redis 6.4.0 exact pin in root/functions manifests + lockfiles; deploy/scaffold parity tests expect 5 deps"
    requirement: CACHE-01
    verification:
      - kind: unit
        ref: "functions/test/deploy-root.test.js + scaffold.test.js (full backend 419 pass)"
        status: pass
    human_judgment: false
  - id: D2
    description: "parseCacheConfig disables silently when REDIS_URL is absent/blank, rejects invalid URLs/schemes without echoing secrets, verifies TLS certificates with rediss://, supports optional REDIS_TLS_CA, lazy client with error listener before connect, bounded reconnect, idempotent close"
    requirement: CACHE-02
    verification:
      - kind: unit
        ref: "functions/test/cache-config.test.js (10 pass)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Only four namespaces/TTLs exist in CACHE_ALLOWLIST (30/60 s, negative 5 s for list []), key format edu:v1:<projectId>:<namespace>:<encodeURIComponent(scope)>, forbidden authority/profile/answer-key terms absent"
    requirement: CACHE-01
    verification:
      - kind: unit
        ref: "functions/test/cache-service.test.js (19 pass) + cache-policy.test.js structural allow-list checks (7 pass)"
        status: pass
    human_judgment: false
  - id: D4
    description: "getOrLoad hit/miss/TTL/negative TTL, per-key single-flight coalescing, fail-open GET/SET/DEL/timeout (250 ms), loader errors never cached, snake_case stats/hit_ratio/by_route/by_namespace/window_started_at, invalidation helpers skip Firestore when disabled"
    requirement: CACHE-02
    verification:
      - kind: unit
        ref: "functions/test/cache-service.test.js (19 pass)"
        status: pass
    human_judgment: false
  - id: D5
    description: "server.js closes the HTTP server and awaits closeCache() on SIGTERM/SIGINT without changing import-time no-network behavior"
    requirement: CACHE-02
    verification:
      - kind: unit
        ref: "functions/server.js + server shutdown tests in full backend suite (419 pass)"
        status: pass
    human_judgment: false

duration: 40min
completed: 2026-12-23
status: complete
---

# Phase 15: Valkey Caching Layer — Plan 01 Summary

**Valkey cache foundation: pinned client, lazy fail-open config, closed allow-list and cache-aside service**

## Performance

- **Duration:** ~40 min
- **Completed:** 2026-12-23
- **Tasks:** 6
- **Files modified:** root + functions manifests/lockfiles, 4 new source files, server shutdown, 3 new test files

## Accomplishments
- Pinned exact `redis@6.4.0` in both root and `functions/package.json` manifests and regenerated both lockfiles; updated the hardcoded dep-pin lists in `deploy-root.test.js` / `scaffold.test.js` (4 → 5) while keeping root/functions dependency parity.
- `functions/src/config/cache.js`: pure `parseCacheConfig` with silent disable when `REDIS_URL` is absent/blank, safe one-time warning on invalid URL/scheme/host (never echoes value/password), `rediss://` TLS verification by default (`rejectUnauthorized: true`, optional `REDIS_TLS_CA` PEM pinning), project-id resolution, lazy node-redis client (`connectTimeout ~1000 ms`, bounded reconnect, `disableOfflineQueue: true`, `error` listener attached before `connect()`), `getRedisClient`, idempotent `closeCache`, and test seams. No network at module import.
- `functions/src/constants/cacheKeys.js`: the closed four-namespace allow-list with exact TTLs (`student-exams` 30 s, `student-meetings` 30 s, `teacher-classes` 60 s, `dashboard` 60 s), `NEGATIVE_TTL_SECONDS = 5` for empty list results only, key builder `edu:v1:<projectId>:<namespace>:<encodeURIComponent(scope)>`, and programmer-error rejection for unknown namespaces/empty or oversized scopes.
- `functions/src/services/cacheService.js`: `getOrLoad` cache-aside with 250 ms bounded operations, fail-open GET/SET/DEL/timeout handling, per-key single-flight coalescing, empty-`[]` negative cache (list namespaces only), corrupt-JSON delete/reload, per-process snake_case stats (`hits`, `misses`, `errors`, `coalesced`, `negative_hits`, `hit_ratio` rounded 4 decimals, `by_route`, `by_namespace`, `window_started_at`), and invalidation helpers that no-op immediately when disabled so no extra Firestore reads occur.
- `functions/server.js` captures the listening server and closes both the server and cache client on `SIGTERM`/`SIGINT`.

## Task Commits

1. **Task 1: cache foundation** — `0959f3a` (shared `feat(15)` commit)

## Files Created/Modified
- `package.json`, `package-lock.json`, `functions/package.json`, `functions/package-lock.json` — exact `redis@6.4.0` pin
- `functions/src/config/cache.js` — lazy config/client/TLS/tests seams
- `functions/src/constants/cacheKeys.js` — allow-list, TTLs, key builder
- `functions/src/services/cacheService.js` — cache-aside service, stats, invalidation helpers
- `functions/server.js` — graceful shutdown
- `functions/test/cache-config.test.js` (10 pass), `cache-service.test.js` (19 pass), `cache-policy.test.js` (7 pass)
- `functions/test/deploy-root.test.js`, `scaffold.test.js` — updated dep pin lists

## Decisions Made
- TLS verification stays on by default; `REDIS_TLS_CA` only adds a CA pin and never disables verification.
- Negative caching applies only to empty arrays in the three list namespaces; dashboard objects are never negative-cached.
- Disabled cache mode calls loaders directly and skips invalidation Firestore lookups entirely.

## Deviations from Plan

None - plan executed as written.

## Issues Encountered
- No live Valkey/TLS environment here: behavior is proven with injected in-memory clients and the real-config erroring-client seam; live Altare Valkey/TLS remains operator UAT.

## Next Phase Readiness
- Route rollout and invalidation wiring continue in Plan 15-02.
- Backend suite baseline for this tree: 419 pass / 0 fail after all Phase 15 backend tests.

---
*Phase: 15-valkey-caching-layer*
*Completed: 2026-12-23*
