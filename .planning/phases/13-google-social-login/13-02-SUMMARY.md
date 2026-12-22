---
phase: 13-google-social-login
plan: 02
subsystem: auth-admin
tags: [claims, role-assignment, user-exists, error-envelope, audit]

# Dependency graph
requires:
  - phase: 13-google-social-login
    provides: getAuthUser and ApiError.details from plan 13-01
provides:
  - POST /auth/claims creates a missing users/{uid} from the Auth record
  - Typed 409 USER_EXISTS with details.uid on admin account creation

# Actuals (#2632)
actuals:
  tasks: 2
  commits: 1

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Uid-only recovery: Auth read before the transaction, document + audit inside, claim after commit"
    - "Duplicate-email precheck before createUser plus race mapping of auth/email-already-exists"

key-files:
  created:
    - functions/test/claimsByUid.test.js
    - functions/test/adminUserConflict.test.js
  modified:
    - functions/src/routes/authRoutes.js
    - functions/src/routes/adminRoutes.js
    - functions/src/services/firestoreService.js
    - functions/test/claimsLastAdmin.test.js
    - functions/test/admin-audit.test.js

key-decisions:
  - "A missing profile is created with the validated target role and a USER_CREATE audit row; the last-admin guard applies only to existing admin demotions"
  - "The claims response adds created (additive); existing uid/role/tokenRefreshRequired fields are unchanged"
  - "A duplicate admin create returns details.uid when known (precheck or raced lookup) and omits details otherwise; refused creates never audit"

patterns-established:
  - "Auth record read before the Firestore transaction; transaction owns uniqueness and document+audit atomicity"

requirements-completed: [GOOGLE-02, GOOGLE-03, GOOGLE-05]

# Coverage metadata (#1602)
coverage:
  - id: D1
    description: "Role assigned by uid converges document, audit and claim for missing and existing profiles; unknown Auth uid 404; last-admin preserved; invalid input before Auth"
    requirement: GOOGLE-05
    verification:
      - kind: unit
        ref: "functions/test/claimsByUid.test.js (6 cases) + functions/test/claimsLastAdmin.test.js (8 cases)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Duplicate email is refused before createUser with 409 USER_EXISTS + uid, the race maps to the same shape, and successful creates audit exactly once"
    requirement: GOOGLE-02
    verification:
      - kind: unit
        ref: "functions/test/adminUserConflict.test.js (5 cases) + functions/test/admin-audit.test.js"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-12-22
status: complete
---

# Phase 13: Google Social Login — Plan 02 Summary

**Role assignment by UID with profile recovery, and typed duplicate-email conflicts on admin create**

## Performance

- **Duration:** ~25 min
- **Completed:** 2026-12-22
- **Tasks:** 2
- **Files modified:** 3 source + 4 test files

## Accomplishments
- `POST /api/auth/claims` now reads the target Auth record, 404s an unknown uid, refuses an email-less target with 422, and when `users/{uid}` is missing creates the locked schema from the Auth record with the validated role and a `USER_CREATE` audit row in the same transaction. The last-admin guard and teacher-permission clearing are unchanged for existing profiles; the response adds `created`.
- `POST /api/admin/users` prechecks `getUserByEmail` after validation and returns `409 USER_EXISTS` with `details.uid` without creating a credential, document or audit row. A create race on `auth/email-already-exists` maps to the same typed 409 (uid when a follow-up lookup succeeds).
- Updated the claims last-admin harness (Auth-unknown 404 semantics, `created:false`) and the admin audit harness (`getUserByEmail` miss).

## Task Commits

1. **Tasks 1-2: role-by-uid recovery and typed admin conflicts** — `54c9c3f` (feat)

## Files Created/Modified
- `functions/src/routes/authRoutes.js` — missing-profile creation branch, `created` response
- `functions/src/routes/adminRoutes.js` — duplicate precheck + race mapping
- `functions/src/services/firestoreService.js` — `findAuthUserByEmail`
- `functions/test/claimsByUid.test.js`, `functions/test/adminUserConflict.test.js` (new), `functions/test/claimsLastAdmin.test.js`, `functions/test/admin-audit.test.js` (updated)

## Decisions Made
- The 404 for claims now means "Auth uid unknown"; a known Auth uid without a profile is recoverable.
- Bootstrap's 409 carries no uid, but the admin create's does: the admin can already list users.

## Deviations from Plan

None - plan executed as written.

## Issues Encountered
- `admin-audit.test.js`'s fake Auth lacked `getUserByEmail`, so the new precheck produced a 500; added a not-found implementation to the harness.

## Next Phase Readiness
- Backend contracts complete for the Flutter plans 13-04..13-06.
- Full backend suite: 341 tests pass (`npm --prefix functions test`).

---
*Phase: 13-google-social-login*
*Completed: 2026-12-22*
