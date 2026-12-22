---
gsd_state_version: "1.0"
milestone: v1.2
milestone_name: Deploy & Scale (In Progress)
current_phase: 12
current_phase_name: Altare Deployment Foundation
status: verifying
stopped_at: Completed 12-04-PLAN.md (bundle built; live Altare deploy/UAT deferred)
last_updated: "2026-12-22T03:26:53.661Z"
last_activity: 2026-12-22
last_activity_desc: Phase 12 execution started
state_head: 5877c26acbf279b18a26e4101b7e1b855570aa47
progress:
  total_phases: 4
  completed_phases: 0
  total_plans: 4
  completed_plans: 4
  percent: 0
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-12-22)

**Core value:** A teacher can run a live class and an exam for their students, and every student can join and be graded, on any device, without the platform costing a cent to operate.
**Current focus:** Phase 12 — Altare Deployment Foundation

## Current Position

Phase: 12 (Altare Deployment Foundation) — EXECUTING
Plan: 4 of 4
Status: Phase complete — ready for verification
Last activity: 2026-12-22 — Phase 12 execution started

Progress: [░░░░░░░░░░] 0%

## Performance Metrics

**Velocity:** v1.0 shipped 26 plans across 5 phases; v1.1 shipped 22 plans across 6 phases (archived 2026-12-14). v1.2: 0 plans executed.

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
- No Flutter/Dart toolchain here: web/mobile UI changes are proven by operator UAT at end of phase.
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

### Pending Todos

None yet.

### Blockers/Concerns

- No Flutter/Dart toolchain in this environment: web build, Google button and autosave changes need operator UAT on a device.
- Altare Always Free app-slot count contradicts across docs (4 server slots / 6 GB / 150% vs one app / 4 GB / 125%) — resolve in the console in Phase 12; the one-app layout works either way.
- `FIREBASE.md §10` currently documents `API_BASE_URL=.../api` — must be fixed to the origin only in Phase 12.
- Google web popup needs no strict COOP header (or `same-origin-allow-popups`) and the Altare host in Firebase authorized domains.
- Valkey `allkeys-lru` + memory-only persistence must be set in the Altare console (CONFIG is managed); decide the TLS certificate stance.
- Blaze budget alerts are not a hard cap; keep `maxInstances`, 256 MiB and emulator-first development.
- Node 24 pinned for Functions (firebase-admin 14.5.1); verify on a Node 24 host.
- Phase 12 live UAT deferred: Altare app not yet created; https://educonnect.go.altare.global/health returns HTTP 404 Cloudflare "This domain isn't set up". Operator must create/configure the Altare app, add the host to Firebase Auth authorized domains, keep Vercel rollback origin-only, rebuild public/ if the real origin differs, push/deploy, and run the 12-04 Task 3 UAT checklist before DEPLOY-01..04 are live-verified.

## Deferred Items

Items acknowledged and deferred at milestone close, most recent first:

| Category | Item | Status | Deferred At | Milestone |
|----------|------|--------|-------------|-----------|
| uat_gaps | 01/01-UAT.md | testing (2 operator scenarios) | 2026-11-28 | v1.0 |
| uat_gaps | 03/03-UAT.md | testing (10 operator scenarios) | 2026-11-28 | v1.0 |

## Deferred Verification

| Phase | State | Resume |
|-------|-------|--------|
| *(none)* | | |

## Session Continuity

Last session: 2026-12-22T03:26:53.555Z
Stopped at: Completed 12-04-PLAN.md (bundle built; live Altare deploy/UAT deferred)
Resume file: None

## Operator Next Steps

- Review the roadmap, then run `/gsd-plan-phase 12` (or `/gsd-discuss-phase 12` first)
