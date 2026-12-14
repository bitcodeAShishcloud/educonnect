---
phase: 06-permission-model-audit-foundation
plan: 02
subsystem: api
tags: [express, firestore, transactions, audit-log, rbac, cursor-pagination, composite-indexes, tdd]

# Dependency graph
requires:
  - phase: 06-permission-model-audit-foundation
    provides: auditService (buildEntry/recordWithin/listAudit), AUDIT_ACTIONS, caller context and permission middleware
provides:
  - runAuditedTransaction (mutation + audit co-write helper)
  - record (best-effort out-of-transaction audit write)
  - Audited v1.0 admin mutations (user create/update/delete, class create/update/delete, product assign)
  - Role-synced claims route with the LAST_ADMIN guard (409) and permission-map clearing
  - Guarded admin delete path (transactional admin count, document+audit before credential)
  - AUDIT_FILTER_SHAPES and the validated filterable audit query contract
  - GET /api/admin/teachers (uid, email, name, permissions for teacher documents)
  - Five audit composite indexes covering every accepted filter shape
affects: [06-03, 06-04, 07-on-behalf-actions, 08-attempt-records, 09-class-overrides, 10-broadcasts, 11-hardening]

# Actuals (#2632) on the same estimateTokens scale as the plan estimate.
actuals:
  tokens: 24043
  tasks: 3
  commits: 6
  plan_head_before: 86ced2d1b1804b2dba5294b7519cf788db700f62
  plan_head_after: 6c4007489caca5972dbaff4b3726f9b868ec0d23

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Mutation + audit co-write through one runAuditedTransaction callback (exactly-once under retry)
    - External side effects (Auth, claims, FCM) only after the Firestore commit
    - Transactional admin-set read via tx.get(query) because count() is not a transaction read
    - Accepted query filters enumerated in one constant shared by the route and the index-coverage test
    - Best-effort failure audit in a try/catch that can never replace the typed 409

key-files:
  created:
    - functions/test/admin-audit.test.js
    - functions/test/claimsLastAdmin.test.js
    - functions/test/audit-query.test.js
    - functions/test/integration/claims-last-admin.integration.test.js
  modified:
    - functions/src/services/auditService.js
    - functions/src/services/firestoreService.js
    - functions/src/routes/adminRoutes.js
    - functions/src/routes/authRoutes.js
    - firestore.indexes.json
    - functions/test/adminRoutes.test.js
    - functions/test/push-triggers.test.js

key-decisions:
  - "The audited actor is always the fresh caller profile (req.caller); the request body is never an actor source"
  - "A user is deleted document+audit first and the credential second: an orphaned profile fails closed in authorizePrivileged, whereas Auth-first could leave a live token with no profile guard"
  - "The admin set is read inside the transaction with tx.get(query); aggregation count() is unavailable there"
  - "Equality filters are accepted only in AUDIT_FILTER_SHAPES combinations, so no accepted query can lack a declared composite index"
  - "actor containing '@' selects actor_label, otherwise actor_uid; unknown query parameters are ignored"
  - "A LAST_ADMIN refusal still writes a best-effort failure audit, but an audit failure never changes the 409"

patterns-established:
  - "Every privileged mutation returns { result, audit } from its transaction callback; the audit row is part of the commit"
  - "Role change = document role + audit transaction first, claim second; a claim failure is a TOKEN_STALE window, never a lockout"
  - "Index coverage is proven by a unit test over the same constant the route validates against"

requirements-completed: [AUDT-01, AUDT-02]

coverage:
  - id: D1
    description: "Every shipped admin mutation writes exactly one audit entry in its Firestore transaction"
    requirement: AUDT-01
    verification:
      - kind: unit
        ref: "functions/test/admin-audit.test.js"
        status: pass
    human_judgment: false
  - id: D2
    description: "The last admin cannot be demoted or deleted; role document and claim converge"
    requirement: AUDT-01
    verification:
      - kind: unit
        ref: "functions/test/claimsLastAdmin.test.js"
        status: pass
      - kind: integration
        ref: "functions/test/integration/claims-last-admin.integration.test.js"
        status: pass
    human_judgment: false
  - id: D3
    description: "Filterable cursor-paginated audit projection with proven index coverage and the teacher permissions projection"
    requirement: AUDT-02
    verification:
      - kind: unit
        ref: "functions/test/audit-query.test.js"
        status: pass
    human_judgment: false
  - id: D4
    description: "Composite indexes are deployed to the real Firebase project"
    verification: []
    human_judgment: true
    rationale: "No Firebase credentials exist in this environment; index deployment is operator work (A-09)."

# Metrics
duration: 17min
completed: 2026-12-12
status: complete
---

# Phase 6 Plan 2: Permission Model & Audit Foundation Summary

**Audited every shipped admin mutation inside its Firestore transaction, converged users.role with the role claim behind a last-admin guard, and finished the validated cursor-paginated audit projection with index-coverage proof**

## Performance

- **Duration:** 17 min
- **Started:** 2026-12-12T02:34:38Z
- **Completed:** 2026-12-12T02:51:58Z
- **Tasks:** 3
- **Files modified:** 11 (4 created, 7 modified)

## Accomplishments
- Seven shipped mutation routes (user create/update/delete, class create/update/delete, product assign) now write exactly one whitelisted audit entry in the same transaction as their document change; a forced transaction retry still commits exactly one row and rejections write none.
- Both admin-removal paths are guarded: the claims route and the admin delete route read the admin set inside their transaction and return 409 `LAST_ADMIN`, leaving the document (and the credential, for delete) untouched. A refused action's best-effort failure audit can never turn the 409 into a 500.
- Role changes now write `users.role` and one `role.change` entry before the claim, clear `permissions` when leaving the teacher role, and return the unchanged `{uid, role, tokenRefreshRequired: true}` shape. A stale admin token gets 401 `TOKEN_STALE` instead of a permanent lockout.
- `GET /api/admin/audit` validates every parameter (`INVALID_QUERY`/`INVALID_DATE_RANGE`/`INVALID_CURSOR`), composes only declared filter shapes, paginates stably over `created_at desc` + document id, and never projects `expire_at`. `GET /api/admin/teachers` projects `uid, email, name, permissions` for teacher documents only.

## Task Commits

Each TDD task produced its RED and GREEN commit atomically:

1. **Task 1 RED: failing tests for audited admin mutations** - `a1757cb` (test)
2. **Task 1 GREEN: audit every admin mutation in its Firestore transaction** - `a074d4c` (feat)
3. **Task 2 RED: failing tests for role convergence and the last-admin guard** - `b2c79c1` (test)
4. **Task 2 GREEN: converge role document and claim, guard the last admin** - `329f295` (feat)
5. **Task 3 RED: failing tests for the filterable audit projection** - `3d4aea4` (test)
6. **Task 3 GREEN: filterable audit projection and teacher permissions projection** - `6c40074` (feat)

## TDD Gate Compliance

The plan is `type: execute`, so no plan-level RED/GREEN gate applies; all three tasks carry `tdd="true"` and were run RED→GREEN with captured failure output in `.gsd/tdd-evidence/06-02/` (ignored evidence directory).

| Task | RED | Semantic RED assessment | GREEN |
|------|-----|--------------------------|-------|
| 1 | `task1-red.tap` (17 fail / 0 pass) | Every case failed on the missing `runAuditedTransaction` and injectable Auth seam (`__setFirestoreAuthProvider is not a function`), i.e. the implementation did not exist; no fixture or syntax fault. | `a074d4c` |
| 2 | `task2-red.tap` (8 fail / 0 pass) | Failures were the planned assertions: no LAST_ADMIN guard (200 instead of 409), no document role write, no permissions clearing, credential deleted before the transaction. No harness fault. | `329f295` |
| 3 | `task3-red.tap` (9 fail / 3 pass) | Failures were the missing `AUDIT_FILTER_SHAPES`, absent filter composition/validation and the absent `/admin/teachers` route; the 3 passes were the pre-existing cursor/projection behavior the plan preserves. No fixture fault. | `6c40074` |

Post-GREEN verification: `node --test functions/test/*.test.js` → 129 pass / 0 fail; the new emulator suite → 4 pass in its own `emulators:exec` session.

## Files Created/Modified
- `functions/src/services/auditService.js` - `runAuditedTransaction`, `record`, `AUDIT_FILTER_SHAPES`, validated `listAudit` filters.
- `functions/src/services/firestoreService.js` - injectable Auth provider, `adminRoleQuery`, audit entry on `patchClassInTransaction`.
- `functions/src/routes/adminRoutes.js` - every mutation routed through an audited transaction; guarded delete; `/teachers`; simplified `/audit` delegation.
- `functions/src/routes/authRoutes.js` - transactional role write + audit + LAST_ADMIN guard before `setRole`.
- `firestore.indexes.json` - actor_label and four combination composite indexes.
- `functions/test/admin-audit.test.js` - seven routes × success/rejection, retry exactly-once, notify-after-commit.
- `functions/test/claimsLastAdmin.test.js` - both 409 paths, convergence, permissions rules, claim-after-commit, 409-never-500.
- `functions/test/audit-query.test.js` - limit/filter/date/cursor validation, tied-timestamp pagination, projection keys, index coverage, teacher projection.
- `functions/test/integration/claims-last-admin.integration.test.js` - emulator proof of both 409s, promote→demote convergence and TOKEN_STALE.
- `functions/test/adminRoutes.test.js`, `functions/test/push-triggers.test.js` - fake harnesses extended for transaction set/delete and `audit_logs`.

`functions/src/constants/auditActions.js` was listed in the plan but needed no change: every action code was already declared in 06-01.

## Decisions Made
- The delete path commits document+audit before revoking the credential (fail-closed orphan profile) instead of the old Auth-first order; the reversibility note in the plan anticipated this trade-off.
- The failure audit is written outside the transaction via `auditService.record` and wrapped so any audit error is swallowed.
- Filter combinations outside `AUDIT_FILTER_SHAPES` are rejected with 422 rather than executed without an index; `actor_label + action` is deliberately not accepted.
- `limit` violations now return `INVALID_QUERY` (the plan's contract) instead of the 06-01 `INVALID_LIMIT`; the existing route test asserted only the 422 status.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Added an injectable Auth provider to firestoreService**
- **Found during:** Task 1 (audited admin mutations)
- **Issue:** Unit tests for `POST/PATCH/DELETE /admin/users` would call the real Admin Auth SDK (network/credentials) because `createAuthUser`/`updateAuthUser`/`deleteAuthUser` resolved `getAuth()` directly.
- **Fix:** Added `__setAuthProvider`/`__resetAuthProvider` (same lazy-injectable pattern as claimsService) and routed the three Auth helpers through it.
- **Files modified:** `functions/src/services/firestoreService.js`
- **Verification:** The new unit suite runs the user routes against a fake Auth with no network.
- **Committed in:** `a074d4c`

**2. [Rule 3 - Blocking] Extended two existing fake harnesses for the transaction changes**
- **Found during:** Task 1 (audited admin mutations)
- **Issue:** `adminRoutes.test.js`'s transaction double had no `set`/`delete`, and `push-triggers.test.js`'s fake had no `runTransaction` or `audit_logs` collection, so the pre-existing tests broke once the routes became transactional.
- **Fix:** Added the missing transaction methods and the audit collection to the fakes; no assertions were weakened.
- **Files modified:** `functions/test/adminRoutes.test.js`, `functions/test/push-triggers.test.js`
- **Verification:** The full unit suite passes (129/129).
- **Committed in:** `a074d4c`

---

**Total deviations:** 2 auto-fixed (2 blocking)
**Impact on plan:** Both were required to keep the existing tests runnable against the new transactional routes; no scope creep.

## Issues Encountered
- The first emulator run of the new integration suite counted the best-effort LAST_ADMIN failure audit as if it were a committed role change. The helper now filters to `outcome === 'success'` entries; the failure entry is intended behavior (A-15).
- Execution note: this project sets `git.branching_strategy = "none"` and the orchestrator dispatched the plan to the main working tree with `SEQUENTIAL=true`, so task commits were made on `master` exactly as the project's prior history.

## User Setup Required
- Index deployment remains operator work: `firebase deploy --only firestore:indexes` when project credentials exist (A-09).

## Next Phase Readiness
- 06-03 can consume `GET /api/admin/teachers` and the typed audit query contract for the admin screens and the TOKEN_STALE client handler.
- 06-04 can rely on the last-admin guard and the converged role document when wiring client permission UX.
- No blockers; the only unexecuted items are deploy-time operator configuration.

## Known Stubs
None. Every delivered path is wired and tested; index deployment is operator configuration, not a code stub.

## Self-Check: PASSED

- All four created test files exist on disk.
- All six task commits (`a1757cb`, `a074d4c`, `b2c79c1`, `329f295`, `3d4aea4`, `6c40074`) are ancestors of HEAD.
