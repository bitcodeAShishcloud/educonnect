---
phase: 15-valkey-caching-layer
verified: 2026-12-23T02:35:00Z
status: passed
score: 6/6 must-haves verified
covered_files:
  - ".env.example"
  - ".planning/phases/15-valkey-caching-layer/15-01-PLAN.md"
  - ".planning/phases/15-valkey-caching-layer/15-01-SUMMARY.md"
  - ".planning/phases/15-valkey-caching-layer/15-02-PLAN.md"
  - ".planning/phases/15-valkey-caching-layer/15-02-SUMMARY.md"
  - ".planning/phases/15-valkey-caching-layer/15-03-PLAN.md"
  - ".planning/phases/15-valkey-caching-layer/15-03-SUMMARY.md"
  - ".planning/phases/15-valkey-caching-layer/15-04-PLAN.md"
  - ".planning/phases/15-valkey-caching-layer/15-04-SUMMARY.md"
  - "FIREBASE.md"
  - "app/lib/features/teacher/roster_screen.dart"
  - "app/test/teacher_screens_test.dart"
  - "docs/BUILD.md"
  - "docs/CACHING.md"
  - "docs/SETUP.md"
  - "docs/TEST-RESULTS.md"
  - "functions/package-lock.json"
  - "functions/package.json"
  - "functions/server.js"
  - "functions/src/config/cache.js"
  - "functions/src/constants/cacheKeys.js"
  - "functions/src/routes/adminRoutes.js"
  - "functions/src/routes/authRoutes.js"
  - "functions/src/routes/studentRoutes.js"
  - "functions/src/routes/teacherRoutes.js"
  - "functions/src/services/cacheService.js"
  - "functions/src/services/claimsService.js"
  - "functions/src/services/classReadService.js"
  - "functions/src/services/classService.js"
  - "functions/src/services/examService.js"
  - "functions/src/services/firestoreService.js"
  - "functions/src/services/meetingService.js"
  - "functions/src/services/permissionService.js"
  - "functions/test/cache-adversarial.test.js"
  - "functions/test/cache-config.test.js"
  - "functions/test/cache-docs.test.js"
  - "functions/test/cache-invalidation.test.js"
  - "functions/test/cache-policy.test.js"
  - "functions/test/cache-routes.test.js"
  - "functions/test/cache-service.test.js"
  - "functions/test/cache-test-helpers.js"
  - "functions/test/deploy-root.test.js"
  - "functions/test/scaffold.test.js"
  - "package-lock.json"
  - "package.json"
  - "public/build-info.json"
covered_digest: "v4:sha256:27a56cf28e9ff2d15760ee992c79bc6700293ef2578b142dc85bf2bbbf8a8576"
behavior_unverified: 0
overrides_applied: 0
deferred:
  - truth: "Altare injects REDIS_URL for a live Valkey 8 Always Free instance (64 MB, rediss:// TLS, same region); the app connects with certificate verification enabled (optional REDIS_TLS_CA for a private CA) and survives a real cache outage without failing requests."
    addressed_in: "Operator live Valkey UAT (docs/CACHING.md §7; docs/TEST-RESULTS.md §v1.2 deferred operator UAT)"
    evidence: "No live Altare app, Valkey instance, REDIS_URL or TLS CA exists in this environment. A local test sample is explicitly labeled as such in docs/CACHING.md and is NOT a live Altare measurement."
  - truth: "The managed Valkey instance has allkeys-lru eviction configured (confirm in the provider console) and production hit/miss/error counters are sampled over a stated per-instance window to document a live hit ratio; a revoked teacher remains 403 and a demoted admin remains 401 TOKEN_STALE against the live system, and a real device confirms the teacher roster uses the cached GET /api/teacher/classes path."
    addressed_in: "Operator console, production stats sampling and device UAT"
    evidence: "Eviction policy is provider-managed and cannot be read in code. Counters are per-process and reset on cold start/deploy/scale with no cross-instance aggregation, so a live production hit ratio cannot be produced here; docs/CACHING.md documents the measurement caveat and operator checklist. Adversarial revoke/demotion and roster behavior are proven only with fakes/unit/widget tests."
  - truth: "The Functions integration emulator suites are green against the current HEAD."
    addressed_in: "Milestone closeout verification backlog (docs/TEST-RESULTS.md §Functions integration emulator suites)"
    evidence: "The 19 integration files were not re-run in the v1.2 closeout (last observed green baseline Phase 11, 2026-12-14, 19 files / 88 tests; two files changed in Phase 14). Phase 15 cache/adversarial suites are unit suites with in-memory fake Firestore/Redis seams."
---

# Phase 15: Valkey Caching Layer Verification Report

**Phase Goal:** A managed Valkey 8 Always Free instance (64 MB, TLS `rediss://`, `allkeys-lru`, same region) serves a small allow-list of non-authoritative reads cache-aside with TTLs and delete-on-write invalidation, a cache outage never fails an API request, and the hit ratio is documented — without ever caching the caller profile/permissions or exam authority.
**Verified:** 2026-12-23T02:35:00Z
**Status:** passed (in-repo caching layer; live Valkey/TLS/hit-ratio and device UAT deferred, NOT claimed verified)

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Only four allow-listed non-authoritative namespaces/TTLs exist (`student-exams` 30 s, `student-meetings` 30 s, `teacher-classes` 60 s, `dashboard` 60 s; negative TTL 5 s for empty list arrays only); caller profile/permissions and all exam authority/secrets are never cached; `redis@6.4.0` is pinned with root/functions parity. | ✓ VERIFIED | `cache-config.test.js` (10), `cache-service.test.js` (19), `cache-policy.test.js` (7) pass inside backend 419/419; `cacheKeys.js` exports the closed allow-list/key format; `cache-config.js` parses `REDIS_URL`/optional `REDIS_TLS_CA` with TLS verification and fail-open lazy client/error listener. |
| 2 | Four allow-listed reads (`student/exams`, `student/meetings`, new `teacher/classes`, `admin/dashboard`) are served cache-aside under verified identity scopes, delete-on-write invalidation fires on the owning write paths, and admin-only `GET /api/admin/cache/stats` is never cached. | ✓ VERIFIED | `classReadService.js`/route wiring/invalidation hooks; `cache-routes.test.js` (6) proves repeated reads skip Firestore, scope poisoning/query ids cannot alter scope, projections exclude forbidden fields, stats route 401/403 and exact shape; `cache-invalidation.test.js` (7) covers exam/meeting/class/role/permission/bootstrap invalidation and disabled mode skipping extra reads. |
| 3 | A cache outage/slow cache never fails an API request (fail-open, ~250 ms bound), and a revoked teacher/demoted admin still fails closed without relying on cache invalidation; an erroring client never crashes the process. | ✓ VERIFIED | `cacheService.js` single-flight/negative-cache/250 ms timeouts/fail-open stats; `cache-adversarial.test.js` (7) proves revoked teacher 403 `PERMISSION_REQUIRED`, demoted admin 401 `TOKEN_STALE` before cache access, GET/SET failures/hangs fail open, error listener handles error events, cached values contain no forbidden secrets, corrupt JSON is deleted/reloaded. |
| 4 | Flutter teacher roster reads the cached `GET teacher/classes` API path with strict parse and typed `502 INVALID_RESPONSE`, no request when uid is missing, no auto-retry, and keeps the defensive own-uid filter/UI copy. | ✓ VERIFIED | `app/lib/features/teacher/roster_screen.dart` migration; `teacher_screens_test.dart` targeted 18 pass; full Flutter suite 432/432 pass (exit 0) including provider/widget checks. |
| 5 | `docs/CACHING.md` runbook, placeholder-only env vars, and pointers from `FIREBASE.md`/SETUP/BUILD are doc-contract tested and contain no credential/private-key material. | ✓ VERIFIED | `cache-docs.test.js` (7) and `deploy-docs.test.js` (6) pass; `.env.example` has placeholder-only `REDIS_URL=`/`REDIS_TLS_CA=`; `docs/CACHING.md` documents allow-list, fail-open, stats shape, per-process measurement window and operator UAT checklist. |
| 6 | The committed web bundle was rebuilt through `scripts/build-web.sh` after the roster change, backend/Flutter suites and analyzer are clean on the final tree, and no loopback default URL is baked into the bundle. | ✓ VERIFIED | `4e97e96` rebuilt `public/` at `dfa3fe0` (build script exit 0, 285.5 s); `public/build-info.json` records Altare origin and `built_at: 2026-12-23T02:23:08Z`; `main.dart.js` origin count = 2, loopback count = 0; `flutter analyze` clean; backend 419/419 and Flutter 432/432 pass. |

**Score:** 6/6 in-repo must-haves verified. Live Valkey/TLS/hit-ratio/device proofs are deferred, not counted.

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `functions/src/config/cache.js`, `constants/cacheKeys.js`, `services/cacheService.js` | Lazy fail-open client, allow-list, TTLs, single-flight, negative cache, stats | ✓ VERIFIED | 10 + 19 + 7 tests pass; no network at import; bounded timeout/error listener; shutdown close |
| `functions/src/services/classReadService.js`, route wiring, invalidation hooks | Cached reads, admin stats route, delete-on-write invalidation | ✓ VERIFIED | `cache-routes.test.js` (6) + `cache-invalidation.test.js` (7) + `cache-adversarial.test.js` (7) pass |
| `functions/package.json`/lock + root `package.json`/lock | Exact `redis@6.4.0` pin parity | ✓ VERIFIED | `deploy-root.test.js` and `scaffold.test.js` updated and passing |
| `app/lib/features/teacher/roster_screen.dart`, `app/test/teacher_screens_test.dart` | Roster API path + strict parse | ✓ VERIFIED | 18 targeted tests; full Flutter 432 |
| `docs/CACHING.md`, `.env.example`, `docs/SETUP.md`, `docs/BUILD.md`, `FIREBASE.md` | Runbook, placeholders, pointers | ✓ VERIFIED | `cache-docs.test.js` + `deploy-docs.test.js` pass; no secrets |
| `public/build-info.json` + `public/` | Rebuilt web bundle | ✓ VERIFIED | Origin stamp `dfa3fe0` / `2026-12-23T02:23:08Z`; origin/loopback scans pass |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| route handlers | `cacheService.getOrLoad` | Verified uid/scope + namespace/route labels | ✓ WIRED | Route tests prove repeated calls skip Firestore and scope cannot be poisoned |
| owning write services | invalidation helpers | Post-commit delete calls | ✓ WIRED | Invalidation test matrix covers exam/meeting/class/role/permission/bootstrap paths |
| `cache.js` client | slow/erroring Redis | Bounded command timeout + `error` listener | ✓ WIRED | Adversarial tests prove fail-open reads and no crash on error events |
| `roster_screen.dart` | `GET /api/teacher/classes` | `apiClientProvider.getJson('teacher/classes')` | ✓ WIRED | Widget/provider tests exercise real provider path and typed malformed response |
| `scripts/build-web.sh` | `public/` | Flutter release build + stamp | ✓ WIRED | Latest bundle commit `4e97e96`; stamp/scans verified |

### Requirements Coverage

| Requirement | Status | Blocking Issue |
|-------------|--------|----------------|
| CACHE-01: allow-listed non-authoritative reads cache-aside with TTL/invalidation; authority never cached | ✓ SATISFIED (code/tests) | Live Valkey connection/device roster check deferred; not claimed live |
| CACHE-02: cache outage/slow cache never fails an API request (fail-open bounded timeout) | ✓ SATISFIED (code/tests) | Real live outage behavior not exercised against managed Valkey |
| CACHE-03: hit/miss/error counters + documented hit ratio from stated window | ✓ SATISFIED (in-repo/docs) | Production hit ratio sampling deferred; counters are per-process, reset on cold start/deploy/scale, no cross-instance aggregation; local sample explicitly not live |
| CACHE-04 (P2): single-flight, negative caching, per-route metrics | ✓ SATISFIED (code/tests) | Live metrics observation deferred to operator |

**Coverage:** 4/4 requirements satisfied by in-repo tests/docs; live Valkey/TLS/production-measurement residuals listed below.

### Deferred Operator UAT

1. **Live Valkey/TLS** — confirm Altare injects `REDIS_URL` for a Valkey 8 Always Free 64 MB instance in the same region (`rediss://`), verify TLS certificate validation succeeds (optional `REDIS_TLS_CA` if a private CA), and confirm `allkeys-lru` in the provider console (managed config cannot be checked in code).
2. **Production hit-ratio sampling** — run warm/cached read smoke checks and sample admin-only `GET /api/admin/cache/stats` over a stated per-instance window. Remember counters are per-process, reset on cold start/deploy/scale, and are not aggregated across instances; the sample in `docs/CACHING.md` is NOT a live Altare measurement.
3. **Live security/device checks** — re-check revoke/demotion adversarial behavior against a live revoked teacher and demoted admin, and verify on a real device that the teacher roster reads the cached `GET /api/teacher/classes` path.
4. **Integration suites** — re-run the 19 emulator integration files at HEAD; not re-run during this closeout (last green Phase 11 baseline predates Phase 14 edits).

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| — | — | No TODO/FIXME/stub markers; no credential-bearing Redis URLs or private keys in docs/tests/bundle; no claim that local sample is live | ℹ️ Info | None |

## Gaps Summary

No in-repo gaps: the cache allow-list, fail-open client, single-flight/negative caching/stats, route rollout, invalidation matrix, adversarial security proofs, roster migration, docs and rebuilt bundle all pass automated tests. Live Valkey/TLS/`allkeys-lru`/production hit-ratio and device checks remain deferred operator UAT; they are not claimed verified and the local sample is explicitly labeled not live.

---
_Verified: 2026-12-23T02:35:00Z_
_Verifier: the agent (in-repo verification; live Valkey/device UAT deferred)_
