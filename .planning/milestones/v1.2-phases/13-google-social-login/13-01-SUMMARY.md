---
phase: 13-google-social-login
plan: 01
subsystem: auth
tags: [google, bootstrap, firebase-auth, providers, error-envelope]

# Dependency graph
requires:
  - phase: 12-altare-deployment-foundation
    provides: single-origin Express app and the loud service-account startup path
provides:
  - POST /api/auth/bootstrap first-sign-in provisioning (student only, idempotent, transactional)
  - GET /api/auth/me email + allow-listed linked-provider projection
  - ApiError optional details and the additive error.details envelope

# Actuals (#2632)
actuals:
  tasks: 3
  commits: 2

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Auth-record-driven provisioning behind authenticate only, fixed least-privilege role"
    - "One transaction reads users/{uid}, queries duplicates only when missing, co-writes the audit row; claim after commit"

key-files:
  created:
    - functions/test/authBootstrap.test.js
    - functions/test/authMeProviders.test.js
    - functions/test/apiErrorDetails.test.js
  modified:
    - functions/src/routes/authRoutes.js
    - functions/src/services/firestoreService.js
    - functions/src/middleware.js

key-decisions:
  - "Bootstrap returns the existing profile untouched (no claim convergence) so a repeat call performs zero writes, per the locked idempotency decision"
  - "The Auth record is read server-side and only email/emailVerified/providerData/displayName are consumed; the raw record is never returned"
  - "error.details is serialized only for owned ApiErrors that supplied details, keeping every existing envelope byte-identical"

patterns-established:
  - "Allow-list provider projection (password, google.com) in canonical order, deduplicated"
  - "Missing-profile recovery reads Auth once, then converges document + audit + claim"

requirements-completed: [GOOGLE-02, GOOGLE-03, GOOGLE-05]

# Coverage metadata (#1602)
coverage:
  - id: D1
    description: "First-time verified Google user gets exactly one student profile, one USER_CREATE audit row and one claim; repeats are no-ops; non-Google stays pending; unverified is 403; duplicate email is 409; the body is ignored"
    requirement: GOOGLE-02
    verification:
      - kind: unit
        ref: "functions/test/authBootstrap.test.js (8 cases)"
        status: pass
    human_judgment: false
  - id: D2
    description: "GET /auth/me returns email and only password/google.com providers, degrades to [] when the Auth record is missing, and keeps the permissions projection"
    requirement: GOOGLE-05
    verification:
      - kind: unit
        ref: "functions/test/authMeProviders.test.js (7 cases)"
        status: pass
    human_judgment: false
  - id: D3
    description: "ApiError details serialize additively and never for unowned errors or over code/message/status"
    requirement: GOOGLE-02
    verification:
      - kind: unit
        ref: "functions/test/apiErrorDetails.test.js (4 cases)"
        status: pass
    human_judgment: false

duration: 20min
completed: 2026-12-22
status: complete
---

# Phase 13: Google Social Login — Plan 01 Summary

**Server-side first-sign-in provisioning, the linked-provider projection and the additive typed error envelope**

## Performance

- **Duration:** ~20 min
- **Completed:** 2026-12-22
- **Tasks:** 3
- **Files modified:** 3 source + 3 test files

## Accomplishments
- `POST /api/auth/bootstrap` reads the caller's Auth record, auto-provisions exactly one `student` profile for a verified Google user, refuses unverified (403) and duplicate-email (409) callers, ignores the request body, and returns the existing profile on a repeat with no writes. Document + `USER_CREATE` audit commit in one transaction; `setRole` runs after commit.
- `GET /api/auth/me` now returns `email` (profile, then Auth, then null) and `providers` filtered to `password`/`google.com` in canonical order, deduplicated, read live from `providerData`; a deleted Auth account yields `providers: []` instead of a 500.
- `ApiError` accepts optional `details`; `errorHandler` nests them under `error.details` only for owned errors that supplied them, leaving every legacy envelope unchanged.

## Task Commits

1. **Tasks 1-2: bootstrap provisioning and provider projection** — `feat(13-01): bootstrap provisioning and provider projection`
2. **Task 3: typed error details** — `feat(13-01): typed error details envelope`

## Files Created/Modified
- `functions/src/routes/authRoutes.js` — bootstrap route, `ALLOWED_PROVIDER_IDS`, `projectProviders`, extended `/auth/me`
- `functions/src/services/firestoreService.js` — `getAuthUser(uid)` through the injected Auth seam
- `functions/src/middleware.js` — `ApiError.details`, additive `errorHandler`
- `functions/test/authBootstrap.test.js` (8 cases), `functions/test/authMeProviders.test.js` (7 cases), `functions/test/apiErrorDetails.test.js` (4 cases)

## Decisions Made
- A repeat bootstrap returns the stored role and writes nothing (no claim convergence), exactly as the locked CONTEXT decision states.
- Duplicate-email detection uses a transaction query on `users.email` (single-field, no composite index); Auth email uniqueness remains the outer guard.
- The bootstrap conflict response carries no uid (the caller is not yet proven to own the existing account); the admin-create conflict in plan 13-02 does.

## Deviations from Plan

None - plan executed as written.

## Issues Encountered
- Initial test harness read `fake.store.users.<id>` before any write created the collection; fixed with optional chaining in the three affected assertions.

## Next Phase Readiness
- Plans 13-02 (role by uid + admin conflict), 13-03..13-05 (Flutter surfaces) unblocked on the backend contract.
- Full backend suite: 330 tests pass (`npm --prefix functions test`).

---
*Phase: 13-google-social-login*
*Completed: 2026-12-22*
