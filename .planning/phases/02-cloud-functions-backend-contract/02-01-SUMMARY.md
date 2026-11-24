---
phase: 02-cloud-functions-backend-contract
plan: 01
subsystem: api
tags: [firebase, cloud-functions, gen2, express, firebase-admin, rbac, custom-claims, node-test, emulators]

# Dependency graph
requires:
  - phase: 01-project-structure-firebase-foundation
    provides: "Route-free onRequest(app) boundary, exact dependency pins, fail-closed firestore.rules draft, demo-educonnect emulator config"
provides:
  - "One Gen 2 onRequest(app) Express application with region us-central1, maxInstances 5, 256MiB and timeoutSeconds 60"
  - "Global authenticate() / requireRole() / ApiError / errorHandler chain inherited by every future route group"
  - "Uniform { error: { code, message } } envelope with 401/403/422/500 mappings"
  - "Merge-safe POST /api/auth/claims provisioning guarded by admin role, returning tokenRefreshRequired: true"
  - "Emulator-only RBAC and claims integration harness using demo-educonnect, no live project or credentials"
affects:
  - "02-cloud-functions-backend-contract (plans 02-02, 02-04, 02-05 mount their routers in functions/app.js)"
  - "03-flutter-core (client consumes /api/auth/claims and /api/auth/me; must force getIdToken(true))"
  - "05-firestore-rules-final (final rules mirror the verified token-role contract)"

# Actuals — chars/4 over the 9 files actually changed, not a harness token count.
actuals:
  tokens: 4577
  tasks: 2
  commits: 3
plan_head_before: fecb94fdc3e97ff2c43e5682d58561f941791782
plan_head_after: 3093e5dd751b3530a0ef54c70698c725d795f229

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "onRequest(app) keeps only the deployment boundary; all routes live in app.js + src/routes so later plans inherit the chain"
    - "Modular firebase-admin 14 subpaths only (no root admin.auth()/firestore()/messaging()); guarded initializeApp with lazy accessors"
    - "Public /api prefix comes from the function name `api`; internal Express paths are role-relative"
    - "Injectable authProvider in claimsService enables network-free unit tests with a fake Auth"

key-files:
  created:
    - functions/app.js
    - functions/src/config/firebase.js
    - functions/src/middleware.js
    - functions/src/services/claimsService.js
    - functions/src/routes/authRoutes.js
    - functions/test/claimsService.test.js
    - functions/test/integration/rbac.integration.test.js
    - functions/test/integration/claims.integration.test.js
  modified:
    - functions/index.js

key-decisions:
  - "The onRequest function is named `api`, so the public /api prefix is supplied by the function URL; internal routes are /auth/me and /auth/claims, giving the locked public URLs /api/auth/me and /api/auth/claims (D-01) without a doubled prefix"
  - "requireRole(roles) closes on a misconfigured (non-locked) role list rather than failing open"
  - "authenticate maps any verifyIdToken failure to 401 UNAUTHENTICATED so SDK internals never reach the client (T-02-04)"
  - "setRole validates the role before any write and spreads user.customClaims into setCustomUserClaims so a second write cannot drop unrelated claims (T-02-03)"
  - "No REFACTOR commit: GREEN was already minimal, so the TDD cycle is RED -> GREEN only"

patterns-established:
  - "createApp() is the single mount point for every future route group; no per-route middleware duplication"
  - "Integration tests seed users via Auth emulator REST signUp/signInWithPassword, write claims with the Admin SDK, then assert real HTTP status + envelope"
  - "Unit tests inject a fake Auth provider and never touch the network or credentials"

requirements-completed: [PLAT-03]

# Coverage — one entry per shipped deliverable; all verified by commands actually run.
coverage:
  - id: D1
    description: "onRequest(api) wired to createApp with region us-central1, maxInstances 5, 256MiB and timeoutSeconds 60"
    requirement: PLAT-03
    verification:
      - kind: other
        ref: "grep -F \"region: 'us-central1', maxInstances: 5, memory: '256MiB', timeoutSeconds: 60\" functions/index.js"
        status: pass
    human_judgment: false
  - id: D2
    description: "Modular Firebase Admin config with one guarded initializeApp and lazy getAuth/getFirestore/getMessaging accessors"
    requirement: PLAT-03
    verification:
      - kind: other
        ref: "grep -F \"require('firebase-admin/app')\" functions/src/config/firebase.js (plus node --check)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Shared authenticate/requireRole/ApiError/errorHandler chain with a uniform error envelope"
    requirement: PLAT-03
    verification:
      - kind: integration
        ref: "functions/test/integration/rbac.integration.test.js (3 tests, emulator exit 0)"
        status: pass
    human_judgment: false
  - id: D4
    description: "GET /api/auth/me returns 200 uid+role, 401 without a token, 403 for a disallowed role"
    requirement: PLAT-03
    verification:
      - kind: integration
        ref: "functions/test/integration/rbac.integration.test.js#claims-bearing token gets 200 with only uid and role"
        status: pass
    human_judgment: false
  - id: D5
    description: "Merge-safe setRole preserves unrelated claims across two writes and returns the D-05 refresh shape"
    requirement: PLAT-03
    verification:
      - kind: unit
        ref: "functions/test/claimsService.test.js#setRole preserves unrelated claims across two role changes"
        status: pass
    human_judgment: false
  - id: D6
    description: "Admin-only POST /api/auth/claims returns 200 with tokenRefreshRequired true and no caller-controlled authority field"
    requirement: PLAT-03
    verification:
      - kind: integration
        ref: "functions/test/integration/claims.integration.test.js#admin token provisions teacher role with refresh flag and no caller-controlled field"
        status: pass
    human_judgment: false
  - id: D7
    description: "Student call gets 403; invalid role gets 422 with the envelope and writes nothing"
    requirement: PLAT-03
    verification:
      - kind: integration
        ref: "functions/test/integration/claims.integration.test.js#invalid target role returns 422 with the uniform envelope and writes nothing"
        status: pass
    human_judgment: false
  - id: D8
    description: "No functions/ source reads credentials, names a live project, or uses a legacy admin root service call"
    requirement: PLAT-03
    verification:
      - kind: other
        ref: "grep -RniE 'admin\\.(auth|firestore|messaging)\\s*\\(|GOOGLE_APPLICATION_CREDENTIALS|serviceAccount|private_key' functions --include='*.js' --exclude-dir=node_modules"
        status: pass
    human_judgment: false

# Metrics
duration: 12min
completed: 2026-11-24
status: complete
---

# Phase 2 Plan 01: Cloud Functions Backend Contract Summary

**Single Gen 2 onRequest(app) with Bearer-token RBAC, a uniform error envelope, and merge-safe admin-only claims provisioning — proven end-to-end on the Auth/Functions emulators with no live project or credentials.**

## Performance

- **Duration:** 12 min
- **Started:** 2026-11-24T18:39:33Z
- **Completed:** 2026-11-24T18:52:25Z
- **Tasks:** 2/2 (tracer + TDD auto)
- **Files modified:** 9 (8 created, 1 modified)

## Accomplishments

- Replaced the Phase 1 route-free skeleton with a single Express app assembly (`createApp()`) that every later route group can extend without duplicating middleware.
- Established the authoritative identity chain: Bearer header → `getAuth().verifyIdToken()` → `req.user = { uid, role }`; the body never establishes caller identity.
- Added a `requireRole` factory that fails closed, and an `errorHandler` that emits only `{ error: { code, message } }` with 401/403/422/500 mappings.
- Implemented merge-safe `setRole` that preserves unrelated claims, validates against the locked three roles before writing, and returns `tokenRefreshRequired: true`.
- Mounted `GET /api/auth/me` (probe) and admin-only `POST /api/auth/claims`; proved 200/401/403 and 200/403/422 flows with real emulator HTTP calls.
- Proved the feature with `node:test` only — no new npm packages, no FCM calls, no credential files.

## Task Commits

Each task was committed atomically; the TDD task produced a RED then GREEN commit.

1. **Task 1 (tracer): authenticated request chain + protected probe** — `722c2d7d31ca2e01ebf62563ae22d4242f8e4e52` (`feat(02-01)`)
2. **Task 2 RED: failing merge-safe claims test** — `a55decd7db3d17505e91d2c366dcdcb7ad544f68` (`test(02-01)`)
3. **Task 2 GREEN: claims service + admin-only route** — `3093e5dd751b3530a0ef54c70698c725d795f229` (`feat(02-01)`)

Plan metadata follows this summary in a separate `docs(02-01)` commit.

### TDD Gate Compliance

| Gate | Commit | Result |
|------|--------|--------|
| RED | `a55decd` test(02-01) | Target test fails: `Cannot find module '../src/services/claimsService'` (exit 1); 5 scaffold tests pass |
| GREEN | `3093e5d` feat(02-01) | 8/8 unit tests pass; 3/3 claims emulator tests pass; GREEN descends from RED |
| REFACTOR | — | Skipped: GREEN already minimal (no commit) |

`workflow.tdd_mode` is false in this project, so the strict RED-evidence classifier was not enforced; the real failure output was preserved verbatim at `.gsd/tdd-evidence/02-01/red-raw.tap` (gitignored) and summarized in `red.json`.

## Files Created/Modified

- `functions/index.js` — wires `createApp()` into `onRequest` with all four runtime guardrails
- `functions/app.js` — Express assembly: cors, json, global `authenticate`, auth router, error handler
- `functions/src/config/firebase.js` — guarded `initializeApp()` + lazy modular accessors
- `functions/src/middleware.js` — `authenticate`, `requireRole`, `ApiError`, `errorHandler`, `ALLOWED_ROLES`
- `functions/src/services/claimsService.js` — merge-safe `setRole` with injectable Auth provider
- `functions/src/routes/authRoutes.js` — `GET /auth/me` and admin-only `POST /auth/claims`
- `functions/test/claimsService.test.js` — fake-Auth unit tests for merge, validation, return shape
- `functions/test/integration/rbac.integration.test.js` — emulator 401/403/200 chain proof
- `functions/test/integration/claims.integration.test.js` — emulator claims provisioning proof

## Decisions Made

- Public `/api` comes from the function name `api`; internal Express paths are role-relative (`/auth/me`, `/auth/claims`). This yields the locked public URLs without a doubled `/api`. Confirmed empirically against the Functions emulator.
- `requireRole` treats a non-locked roles argument as a misconfiguration and fails closed with 403.
- Any `verifyIdToken` failure is normalized to 401 so Firebase SDK error details never escape the server.
- Claims writes are validated before the Auth read/write to guarantee an invalid role cannot mutate claims.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Integration-test URL did not match the Express route inside the `api` function**
- **Found during:** Task 1 (`<verify>` emulator run) — valid-token cases returned HTTP 404 instead of 200/403.
- **Issue:** The test URL used `.../us-central1/api/auth/me` while the Express route was `/api/auth/me`; the `onRequest` function name `api` already consumes the first `/api`, so the internal path must be `/auth/me`.
- **Fix:** Mounted internal routes role-relative in `functions/app.js` / `authRoutes.js` and pointed the emulator test at `.../us-central1/api/auth/me`. Traced empirically with a temporary outside-repo probe of candidate URLs.
- **Files modified:** `functions/app.js`, `functions/test/integration/rbac.integration.test.js`, `functions/src/routes/authRoutes.js`
- **Verification:** Task 1 3/3 emulator tests pass after fix; re-run again at the tracer gate; regression re-run after Task 2 router move — all exit 0.
- **Committed in:** `722c2d7` (initial fix), `3093e5d` (router move preserved the mapping)

---

**Total deviations:** 1 auto-fixed (Rule 1 bug). **Impact on plan:** None — the public URL contract (D-01) is unchanged; only the internal route mapping and test URL were corrected. No scope creep, no new packages.

## Issues Encountered

- The Functions emulator warned that the requested Node 24 engine differs from the host Node 26 and ran on Node 26. Expected on this machine (engine-strict prevents a clean install); no code change made. Emulator tests still pass with the existing `functions/node_modules`.
- No authentication gates and no blocking-human checkpoints were encountered.

## User Setup Required

None — no new external service configuration was introduced. The existing `01-USER-SETUP.md` still governs real Firebase credentials and the Blaze billing setup.

## Known Stubs

None. The `fake-api-key` strings in the two integration tests are deliberate Auth-emulator placeholders, not runtime stubs; the `writes = []` array in the unit test is a test accumulator.

## Threat Flags

None. All new endpoints and write paths were already in the plan's threat register (T-02-01 through T-02-04); no new network surface, auth path, file access pattern, or schema change was introduced.

## Next Phase Readiness

- Ready for `02-02`: mount its admin router in `functions/app.js` and inherit `authenticate` + `requireRole` without new middleware.
- Ready for `02-04` / `02-05`: meeting and exam route owners can use the same `createApp()` mount point and the shared error envelope.
- Carried forward: no real Firebase credentials here; live deploy and the Blaze spend-cap verification remain human-owned. FCM has no emulator, so the notification service (later plan) must keep an injectable sender.

## Self-Check: PASSED

- All 9 created/modified files exist on disk.
- All three task commits (`722c2d7`, `a55decd`, `3093e5d`) are ancestors of HEAD.
- Plan-level verification: both `emulators:exec` suites exit 0 (3/3 each); `npm --prefix functions test` 8/8 pass; `node --check` passes on all source files; no legacy admin root call, credential read, or live project ID under `functions/`.
- Tracer feedback gate re-ran the Task 1 `<verify>` end-to-end after commit: 3/3 pass, exit 0 — expanded to Task 2.

---
*Phase: 02-cloud-functions-backend-contract*
*Completed: 2026-11-24*
