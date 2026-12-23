---
phase: 15-valkey-caching-layer
plan: 04
subsystem: docs-verification
tags: [caching-runbook, env-docs, web-bundle, verification]
depends_on: [15-01, 15-02, 15-03]
requires:
  - phase: 12
    provides: committed public/ deploy bundle + origin-only build script contract
provides:
  - docs/CACHING.md operator runbook (Valkey setup, TLS stance, allow-list/TTLs, invalidation matrix, fail-open/250 ms, stats shape, measurement window, UAT checklist)
  - placeholder-only REDIS_URL/REDIS_TLS_CA in .env.example plus FIREBASE.md §10 and SETUP/BUILD pointers
  - cache-docs doc-contract tests
  - rebuilt committed web bundle against https://educonnect.go.altare.global
  - final full-suite verification (backend 419 pass, Flutter 431 pass)

# Actuals (#2632)
actuals:
  tasks: 7
  commits: 2

requirements-completed: [CACHE-01, CACHE-02, CACHE-03, CACHE-04]

# Coverage metadata (#1602)
coverage:
  - id: D1
    description: "docs/CACHING.md documents Valkey 8 Always Free (64 MB, TLS rediss://, same region, allkeys-lru console confirmation), REDIS_URL/REDIS_TLS_CA + verification stance, exact four-namespace allow-list/TTLs (30/60 s, 5 s negative list TTL), never-cached authority/secrets, invalidation matrix, fail-open/250 ms/single-flight/error listener, admin stats JSON shape, per-process measurement window and clearly labeled local sample, operator UAT checklist"
    requirement: CACHE-03
    verification:
      - kind: unit
        ref: "functions/test/cache-docs.test.js (7 pass) + existing deploy-docs.test.js (6 pass)"
        status: pass
    human_judgment: false
  - id: D2
    description: ".env.example gains placeholder-only REDIS_URL= and REDIS_TLS_CA= lines; FIREBASE.md §10 keeps all doc-contract needles/date and adds the Phase 15 env note; docs/SETUP.md and docs/BUILD.md point to docs/CACHING.md; no private key or credential-bearing Redis URL committed"
    requirement: CACHE-02
    verification:
      - kind: unit
        ref: "functions/test/cache-docs.test.js + deploy-docs.test.js (13 pass together)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Committed Flutter web bundle rebuilt through scripts/build-web.sh against https://educonnect.go.altare.global after the roster client change; build-info fresh and origin/loopback checks pass"
    requirement: CACHE-01
    verification:
      - kind: build
        ref: "API_BASE_URL=https://educonnect.go.altare.global FLUTTER_BIN=/home/oncehuman/flutter-350/bin/flutter scripts/build-web.sh (exit 0; public/build-info.json commit 0959f3a, built_at 2026-12-23T01:58:43Z); main.dart.js origin count 2, loopback count 0"
        status: pass
    human_judgment: false
  - id: D4
    description: "Full backend and Flutter suites pass on the final tree including the rebuilt bundle"
    requirement: CACHE-04
    verification:
      - kind: unit
        ref: "npm --prefix functions test (419 pass / 0 fail after bundle rebuild)"
        status: pass
      - kind: widget
        ref: "cd app && /home/oncehuman/flutter-350/bin/flutter test (431 pass / 0 fail)"
        status: pass
    human_judgment: false

duration: 30min
completed: 2026-12-23
status: complete
---

# Phase 15: Valkey Caching Layer — Plan 04 Summary

**Cache runbook + env docs, doc-contract tests, rebuilt web bundle and full verification**

## Performance

- **Duration:** ~30 min
- **Completed:** 2026-12-23
- **Tasks:** 7
- **Files modified:** 5 docs/env files, 1 new doc test, committed `public/` bundle, planning/state artifacts

## Accomplishments
- Created `docs/CACHING.md` covering:
  - Valkey 8 Always Free setup (64 MB, `rediss://` TLS, same region, `allkeys-lru` console-only confirmation);
  - `REDIS_URL` / optional `REDIS_TLS_CA`, `rejectUnauthorized: true` TLS stance, disabled-when-absent behavior, lazy client + error listener;
  - exact allow-list table (`student-exams` 30 s, `student-meetings` 30 s, `teacher-classes` 60 s, `dashboard` 60 s, 5 s negative TTL for empty lists), key format, projections;
  - never-cached authority/secrets list and delete-on-write invalidation matrix;
  - fail-open/250 ms timeout/single-flight/coalesced behavior;
  - admin-only never-cached `/api/admin/cache/stats` exact JSON shape and hit-ratio formula;
  - **stated per-process measurement window** (resets on cold start/deploy/scale, no cross-instance aggregation) plus a clearly labeled local test sample that is **not** a live Altare measurement;
  - operator UAT checklist (Altare injects `REDIS_URL`, confirm `allkeys-lru`, warm/cached read smoke, stats sampling, revoke/demotion adversarial checks, real-device roster check).
- Updated `.env.example` with placeholder-only `REDIS_URL=` / `REDIS_TLS_CA=`; added the Phase 15 env note to `FIREBASE.md` §10 (all doc-contract needles and footer date preserved); added pointers in `docs/SETUP.md` and `docs/BUILD.md`.
- Added `functions/test/cache-docs.test.js` (7 pass) asserting allow-list/TTLs/fail-open/250 ms/stats shape/measurement window/client/never-cached coverage and no private keys or credential-bearing Redis URLs; existing `deploy-docs.test.js` stays green.
- Rebuilt the committed web bundle with `scripts/build-web.sh`:
  - `public/build-info.json`: `api_base_url: https://educonnect.go.altare.global`, `commit: 0959f3a`, `built_at: 2026-12-23T01:58:43Z`, `app_version: 0.1.0+1`;
  - `public/main.dart.js` origin count = 2; loopback (`localhost:5001` / `127.0.0.1:5001`) count = 0.
- Final verification after the bundle rebuild: backend **419 pass / 0 fail**; Flutter **431 pass / 0 fail**.

## Task Commits

1. **Task 1: implementation, docs, env and tests** — `0959f3a` (`feat(15)`)
2. **Task 1: summaries, roadmap/state closeout and rebuilt web bundle** — this docs commit

## Files Created/Modified
- `docs/CACHING.md` (new), `.env.example`, `FIREBASE.md`, `docs/SETUP.md`, `docs/BUILD.md`
- `functions/test/cache-docs.test.js` (new)
- `public/build-info.json`, `public/main.dart.js`, `public/flutter_bootstrap.js` (rebuilt)
- `.planning/phases/15-valkey-caching-layer/15-0{1..4}-SUMMARY.md`, `.planning/ROADMAP.md`, `.planning/REQUIREMENTS.md`, `.planning/STATE.md`, `.planning/state.json`

## Decisions Made
- Documented the hit-ratio measurement window honestly as per-process and reset-on-cold-start/deploy/scale; the local test sample is explicitly labeled as not a live Altare measurement.
- Kept `FIREBASE.md`'s document-contract footer date unchanged (`2026-12-22`) to preserve existing doc-contract assertions.

## Deviations from Plan

None - plan executed as written.

## Issues Encountered / Deferred UAT
- Live Altare Valkey connection/TLS/CA, `allkeys-lru` console confirmation, production stats sampling over a stated window, and real-device teacher roster verification remain operator UAT (no real Altare credentials/devices in this environment).
- Phase 12 live Altare deploy and Phase 13 live Google provider/device checks also remain deferred operator UAT.

## Next Phase Readiness
- All four Phase 15 plans are complete in code/docs/bundle; run milestone audit + complete + cleanup.
- Do not claim live Valkey/TLS/hit-ratio or device verification until the operator runs the checklist in `docs/CACHING.md` §7.

---
*Phase: 15-valkey-caching-layer*
*Completed: 2026-12-23*
