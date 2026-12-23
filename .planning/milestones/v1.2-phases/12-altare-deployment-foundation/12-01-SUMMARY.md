---
phase: 12-altare-deployment-foundation
plan: 01
subsystem: infra
tags: [express, static-serving, spa-fallback, cache-control, firebase-admin, service-account, startup-validation]

# Dependency graph
requires:
  - phase: 11-backend-hardening
    provides: Express app assembly with pathless authenticate and role-group mounts; modular Firebase Admin config
provides:
  - Single-origin Express host for /health, /api/* and the Flutter web bundle with per-API-group authenticate
  - API JSON 404 guard that runs after API mounts and before static/SPA serving
  - Cache policy: revalidating shell/workers/manifest files, immutable only on content-hashed asset names, Service-Worker-Allowed / on both workers, no COOP header
  - Loud FIREBASE_SERVICE_ACCOUNT_JSON validation (raw or base64) exported as parseServiceAccountEnv, no silent ADC fallback
  - Plain-Node boot precondition refusing to bind without a service account or emulator host
affects: [12-02, 12-03, 12-04, phase-13-google-auth, phase-14-caching]

# Actuals (#2632)
actuals:
  tokens: 8589
  tasks: 2
  commits: 2

# Tech tracking
tech-stack:
  added: []
  patterns:
    - API-request-gated Express router with per-group authenticate middleware
    - express.static setHeaders cache policy + named-splat SPA fallback (Express 5)
    - Pure env parser with loud startup validation and secret-free errors

key-files:
  created:
    - functions/test/static-serving.test.js
    - functions/test/firebase-config.test.js
  modified:
    - functions/app.js
    - functions/server.js
    - functions/src/config/firebase.js

key-decisions:
  - "Kept createApp() with no options behaviorally identical for the Gen 2 Cloud Function; stripApiPrefix mode gates a dedicated API router with next('router') for non-API paths"
  - "Authenticate is applied per API group (and to the /auth-scoped auth group) instead of pathlessly; unmatched /api paths return 404 JSON without a token"
  - "Flutter's default web build does not content-hash assets, so immutable Cache-Control is limited to content-hashed basenames and everything else revalidates"

patterns-established:
  - "Static/SPA + API same-origin assembly: stripApiPrefix -> /health -> cors/json -> API router -> API 404 guard -> static -> SPA fallback -> errorHandler"
  - "Startup credential validation: pure parser throws naming the env var/field only, never echoing the raw value or key material"

requirements-completed: [DEPLOY-01, DEPLOY-02]

# Coverage metadata (#1602)
coverage:
  - id: D1
    description: "Single-origin Express app serves /health {ok:true}, /api/* with JSON 404 for unknown paths (never SPA HTML), and the SPA shell for static files/deep links without requiring a token, while every API group still requires authenticate"
    requirement: DEPLOY-02
    verification:
      - kind: unit
        ref: "functions/test/static-serving.test.js"
        status: pass
    human_judgment: false
  - id: D2
    description: "Cache headers revalidate index.html/main.dart.js/flutter_bootstrap.js/both service workers/version.json/manifest.json, both workers carry Service-Worker-Allowed: /, only hashed asset names are immutable, and no COOP header is set"
    requirement: DEPLOY-02
    verification:
      - kind: unit
        ref: "functions/test/static-serving.test.js#cache headers revalidate shell/workers, allow immutable only on hashed assets, and set no COOP"
        status: pass
    human_judgment: false
  - id: D3
    description: "Mangled, empty or field-incomplete FIREBASE_SERVICE_ACCOUNT_JSON aborts startup loudly naming the variable without echoing the secret; raw JSON, base64 JSON and literal backslash-n private keys are accepted; plain-Node server refuses to boot without a credential source"
    requirement: DEPLOY-01
    verification:
      - kind: unit
        ref: "functions/test/firebase-config.test.js"
        status: pass
    human_judgment: false

# Metrics
duration: 4min
completed: 2026-12-22
status: complete
---

# Phase 12: Altare Deployment Foundation — Plan 01 Summary

**Single-origin Express host with per-API-group auth, cache-headed SPA serving and loud service-account startup validation**

## Performance

- **Duration:** 4 min
- **Completed:** 2026-12-22T02:27:16Z
- **Tasks:** 2
- **Files modified:** 5 (2 created tests, 3 modified source)

## Accomplishments
- `createApp({ stripApiPrefix, staticDir })` now serves `/health`, `/api/*` (JSON 404 for unknown paths) and the Flutter web bundle from one Express origin, while the Cloud Function path (`createApp()`) stays unchanged.
- Static files and non-API deep links such as `/student/exams/42` and `/admin/users` skip the API router via `next('router')`; every API group authenticates per group, with `authenticate` gated to `/auth` inside the auth group.
- Cache policy matches the locked decisions: revalidate on shell/entry/worker/manifest files, `Service-Worker-Allowed: /` on both workers, immutable only on content-hashed basenames, no COOP header.
- `FIREBASE_SERVICE_ACCOUNT_JSON` parser accepts raw JSON, base64 JSON and literal `\n` in `private_key`; bad values fail loudly naming the variable without echoing the secret; a service account plus emulator hosts throws; `functions/server.js` refuses to boot without a credential source.

## Task Commits

Each task was committed atomically:

1. **Task 1: End-to-end single origin serves /health, /api/* JSON 404 and SPA with cache headers** — `e333b2a` (feat)
2. **Task 2: Loud service-account validation and plain-Node boot precondition** — `6000838` (feat)

## Files Created/Modified
- `functions/app.js` — static/SPA/API assembly, API-request-gated router with per-group `authenticate`, JSON 404 guard, cache header function, `/{*splat}` SPA fallback
- `functions/server.js` — `STATIC_DIR` override defaulting to repo-root `public/`, credential precondition, project id/static dir log
- `functions/src/config/firebase.js` — `parseServiceAccountEnv`, loud startup validation, emulator-host conflict check, `serviceAccountConfigured`, `serviceAccountProjectId`
- `functions/test/static-serving.test.js` — 7 tests for routing, auth scoping, cache headers, COOP absence, SPA fallback, Cloud Function parity
- `functions/test/firebase-config.test.js` — 9 tests for parser, child-process startup failures, emulator conflict and server precondition

## Decisions Made
- Pathless `authenticate` stays only on the Cloud Function branch; in `stripApiPrefix` mode `authenticate` runs per API group plus the `/auth`-scoped auth group.
- Kept the response shape `{error:{code:'NOT_FOUND',message:'Route not found'}}` for unmatched `/api/*` so clients keep the existing error envelope.
- Error messages name `FIREBASE_SERVICE_ACCOUNT_JSON` and the failing field/emulator variables, never the raw value or key material.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
- The acceptance grep for `Cross-Origin-Opener-Policy` required zero occurrences in `functions/app.js`; a comment initially mentioned the full header name and was reworded to keep the grep at 0 (comment-only change, committed with Task 1).

## Next Phase Readiness
- Wave 1 plans 12-02 (root deploy manifest) and 12-03 (build script + docs) can build on this host; plan 12-04 (operator checkpoint/live UAT) remains blocked on the Altare app URL.
- Full unit suite: 295 tests pass (`npm --prefix functions test`).

---
*Phase: 12-altare-deployment-foundation*
*Completed: 2026-12-22*
