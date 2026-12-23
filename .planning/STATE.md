---
gsd_state_version: "1.0"
milestone: v1.2
milestone_name: Deploy & Scale (In Progress)
current_phase: 15
current_phase_name: Valkey Caching Layer
status: verifying
stopped_at: Completed Phase 15 (15-01..15-04); ready for milestone audit
last_updated: "2026-12-23T02:00:35.000Z"
last_activity: 2026-12-23
last_activity_desc: Phase 15 code, docs, tests and web bundle complete
state_head: 0959f3ad315b6db98b66bf2251cf4432df01a4b2
progress:
  total_phases: 4
  completed_phases: 4
  total_plans: 18
  completed_plans: 18
  percent: 100
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-12-22)

**Core value:** A teacher can run a live class and an exam for their students, and every student can join and be graded, on any device, without the platform costing a cent to operate.
**Current focus:** Milestone v1.2 audit/closeout — all four phases complete in code; live Altare/Valkey/device UAT deferred

## Current Position

Phase: 15 (Valkey Caching Layer) — COMPLETE
Plan: 4 of 4 complete (15-01..15-04 summaries written)
Status: Backend 419 pass / Flutter 431 pass; docs/CACHING.md + env docs written; public/ rebuilt against https://educonnect.go.altare.global
Last activity: 2026-12-23 — Phase 15 code, docs, tests and web bundle complete

Progress: [██████████] 100%

## Performance Metrics

**Velocity:** v1.0 shipped 26 plans across 5 phases; v1.1 shipped 22 plans across 6 phases (archived 2026-12-14). v1.2: 18 plans executed across 4 phases (all phases complete in code; live/device UAT deferred).

**By Phase (v1.2):**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 12 Altare Deployment Foundation | TBD | TBD | — |
| 13 Google Social Login | TBD | TBD | — |
| 14 Read/Write Hot-Path Fixes | TBD | TBD | — |
| 15 Valkey Caching Layer | TBD | TBD | — |

*Updated after each plan completion*
**Per-Plan Metrics:**

| Plan | Duration | Tasks | Files |
|------|----------|-------|-------|
| Phase 12 P01 | 4min | 2 tasks | 5 files |
| Phase 12 P02 | 2min | 1 tasks | 5 files |
| Phase 12 P03 | 6min | 3 tasks | 5 files |
| Phase 12 P04 | 8min | 1 tasks | 39 files |

## Accumulated Context

### Decisions

Full historical decision log lives in PROJECT.md Key Decisions table and the archived v1.0/v1.1 roadmaps. Carry-forward facts that constrain v1.2:

- The client is untrusted: every privileged write goes through the single Gen 2 Express app; Firestore rules gate only direct reads.
- Fresh-read caller authorization: `users/{uid}` permissions are re-read per request so revocation is instant — never cache the caller profile/permissions or any exam authority.
- No real Firebase credentials in this environment: develop against the emulator suite on `demo-educonnect`.
- No real Firebase credentials or devices in this environment: emulator/in-memory fakes and the local Flutter 3.50.1 toolchain cover unit/widget tests; live Altare/Valkey/Google-provider and real-device checks need operator UAT at milestone close.
- Cursor pagination is an established pattern (announcements, audit log): `limit + 1`, opaque `(ts, id)` cursor, `{items, next_cursor, has_more}`.
- Emulator-first development protects the $0 budget; Blaze budget alerts are not a hard cap (`maxInstances`, 256 MiB).
- [v1.2]: Deploy-first ordering — deployment is the hub (authorized origin for Google popup, `REDIS_URL` from Altare, cache must sit on bounded hot paths); capacity validation deferred to v2 by the user.
- [v1.2]: One Altare app where the Express server serves both the Flutter web build and `/api` is the safe default (Always Free app-slot count is contradictory across Altare docs); Vercel stays as the rollback.
- [v1.2]: `API_BASE_URL` is the Altare origin only — `ApiClient.buildUri` already appends `/api/`; `FIREBASE.md §10` says `.../api` and must be corrected (`/api/api/...` → 404).
- [Phase 12]: stripApiPrefix mode gated a dedicated API router on req.isApiRequest and applied authenticate per API group plus a /auth-scoped auth group, leaving createApp() Cloud Function path unchanged — Pathless authenticate would run for static/SPA requests and unmatched /api paths, causing 401 instead of public static/SPA and JSON 404 responses (plan checker blocker)
- [Phase 12]: Content-hashed basenames alone get immutable Cache-Control; shell/workers/entry/manifest revalidate because the default Flutter web build does not content-hash assets — Blanket immutable would serve stale unhashed assets until v2 PERF-01 adds --web-content-hash (PITFALL 25)
- [Phase 12]: scripts/build-web.sh gates API_BASE_URL on an origin-only regex (no path/query/trailing slash /api suffix or loopback host) before Flutter runs and rejects a bundle with a loopback default or missing origin before replacing public/ — A wrong /api-suffixed env or localhost-baked bundle would double /api or ship a dead loopback URL into the committed public/ bundle
- [Phase 12]: FIREBASE.md §10–§13: Altare deploys from repo root with Node 24/npm start//health and raw-or-base64 FIREBASE_SERVICE_ACCOUNT_JSON; Vercel remains the documented rollback with origin-only API_BASE_URL until live Altare UAT passes — Operator runbook and build script must agree on the root deploy manifest and on ApiClient.buildUri appending /api/ itself
- [Phase 12]: Built and committed the Flutter web bundle against documented example origin https://educonnect.go.altare.global per user instruction while Altare app is not yet created; live deploy, authorized domain, Vercel rollback and UAT remain deferred, and the bundle must be rebuilt if the real Altare app origin differs. — User asked to run plan 12-04 (4/4) and continue; no Altare console access or app exists in this environment, so origin-independent automated work (build + verify + commit public/) was completed with explicit placeholder-origin and deferred-UAT disclosure.
- [Phase 15]: Cache allow-list is exactly four reads (`student-exams`/`student-meetings` 30 s, `teacher-classes`/`dashboard` 60 s, 5 s negative TTL for empty list results); every operation is fail-open with a 250 ms timeout, per-key single-flight, error listener before connect, and post-commit delete-on-write invalidation; caller role/permissions are always freshly checked before any cache read. Teacher roster now reads cached `GET /api/teacher/classes` through `ApiClient`. Stats counters are per-process and reset on cold start/deploy/scale — `docs/CACHING.md` states that measurement window and labels the local sample as not a live Altare measurement.

### Pending Todos

None yet.

### Blockers/Concerns

- Phase 12 live UAT deferred: Altare app not yet created; https://educonnect.go.altare.global/health returns HTTP 404 Cloudflare "This domain isn't set up". Operator must create/configure the Altare app, add the host to Firebase Auth authorized domains, keep Vercel rollback origin-only, rebuild public/ if the real origin differs, push/deploy, and run the 12-04 Task 3 UAT checklist before DEPLOY-01..04 are live-verified.
- Phase 13 live UAT deferred: real-device Google sign-in, deployed web popup, account-conflict link flow and Linux/Windows honest copy require operator device checks.
- Phase 15 live UAT deferred: Altare injects `REDIS_URL` (Valkey 8 Always Free, 64 MB, same region, `rediss://`); confirm `allkeys-lru` in the console, run warm/cached read smoke, sample `/api/admin/cache/stats` over a stated per-instance window, verify revoke/demotion adversarial behavior and real-device teacher roster against `docs/CACHING.md` §7 before claiming live cache measurement.
- Blaze budget alerts are not a hard cap; keep `maxInstances`, 256 MiB and emulator-first development.
- Node 24 pinned for Functions (firebase-admin 14.5.1); verify on a Node 24 host.

## Deferred Items

Items acknowledged and deferred at milestone close, most recent first:

| Category | Item | Status | Deferred At | Milestone |
|----------|------|--------|-------------|-----------|
| uat_gaps | 01/01-UAT.md | testing (2 operator scenarios) | 2026-11-28 | v1.0 |
| uat_gaps | 03/03-UAT.md | testing (10 operator scenarios) | 2026-11-28 | v1.0 |

## Deferred Verification

| Phase | State | Resume |
|-------|-------|--------|
| 15 | Code + docs + tests + rebuilt bundle complete (backend 419 pass, Flutter 431 pass) | Operator UAT per `docs/CACHING.md` §7: live Altare Valkey TLS/CA + `allkeys-lru` console check, production stats sampling window, real-device teacher roster check |

## Session Continuity

Last session: 2026-12-23T02:00:35.000Z
Stopped at: Phase 15 complete (code, docs, tests, rebuilt web bundle); ready for milestone audit
Resume file: None

## Operator Next Steps

- Run `/gsd-audit-milestone` then `/gsd-complete-milestone`; live Altare/Valkey/device UAT remains deferred and must not be claimed as verified.
