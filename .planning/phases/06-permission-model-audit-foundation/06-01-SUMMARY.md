---
phase: 06-permission-model-audit-foundation
plan: 01
subsystem: api
tags: [express, firestore, rbac, audit-log, ttl, permissions, firestore-rules, tdd]

# Dependency graph
requires: []
provides:
  - PERMISSION_KEYS / isPermissionKey (the canonical server permission key set)
  - AUDIT_ACTIONS / AUDIT_ACTION_CODES (canonical audit action codes)
  - auditService (buildEntry, recordWithin, listAudit, assertSafeSummary)
  - permissionService.setPermissions (the only writer of users.permissions)
  - authorizePrivileged / requirePermission middleware exports
  - PATCH /api/admin/teachers/:uid/permissions
  - GET /api/admin/audit (cursor-paginated admin projection)
  - GET /api/auth/me extended with the fresh permissions map
  - audit_logs deny-all rules, composite indexes and expire_at TTL exemption
affects: [06-02, 06-03, 06-04, 07-on-behalf-actions, 08-attempt-records, 09-class-overrides, 10-broadcasts, 11-hardening]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Fresh-read caller context per privileged request (no module-scope cache)
    - Transactional audit co-write (mutation + audit in one runTransaction)
    - Default-deny permission map (only literal true allows)
    - Per-action audit summary allow-list with scalar-only values

key-files:
  created:
    - functions/src/constants/permissions.js
    - functions/src/constants/auditActions.js
    - functions/src/services/auditService.js
    - functions/src/services/permissionService.js
    - functions/test/permission-route.test.js
    - functions/test/auditService.test.js
    - functions/test/authorize.test.js
    - functions/test/integration/permissions.integration.test.js
  modified:
    - functions/src/middleware.js
    - functions/src/routes/adminRoutes.js
    - functions/src/routes/authRoutes.js
    - functions/src/routes/teacherRoutes.js
    - functions/src/services/firestoreService.js
    - functions/app.js
    - firestore.rules
    - firestore.indexes.json
    - scripts/test-firestore-rules.test.js
    - scripts/test-firestore-rules.adversarial.test.js
    - scripts/rules-harness/package.json
    - scripts/rules-harness/package-lock.json
    - docs/BUILD.md
    - functions/test/integration/{rbac,admin,claims,meeting,exam-teacher}.integration.test.js

key-decisions:
  - "actor_label is denormalized from the fresh caller profile email at write time; the request body is never an actor source"
  - "The audit cursor is opaque base64url of '<created_at millis>:<docId>' over orderBy(created_at desc) so ties break on document id"
  - "changed map records only keys whose normalized value differs; from is normalized to the default-deny boolean"
  - "requirePermission throws at construction on an unknown key (fail fast at startup) rather than serving an open guard"
  - "authorizePrivileged reads the profile through a lazy require of firestoreService to avoid the middleware/service require cycle"
  - "users delete becomes server-only in rules because a direct admin client delete bypasses the audited last-admin guard"

patterns-established:
  - "Privileged request = token identity + fresh Firestore profile; divergence is 401 TOKEN_STALE"
  - "Audit entry schema: actor_uid/actor_role/actor_label/action/target_type/target_id/on_behalf_of/summary/outcome/created_at/expire_at"
  - "Summary safety is enforced by the audit service, not by call sites"

requirements-completed: [PERM-01, PERM-02, PERM-03, AUDT-01, AUDT-03]

# Actuals (#2632) on the same estimateTokens scale as the plan estimate.
actuals:
  tokens: 41622
  tasks: 3
  commits: 5
  plan_head_before: 780ee9bcce13a21271dea214ca336b9ceb5acd75
  plan_head_after: d182232a68a2f222dd1801b13b7e8b86b8fd3720

# Metrics
duration: 51min
completed: 2026-12-12
status: complete
---

# Phase 6 Plan 1: Permission Model & Audit Foundation Summary

**Fresh-read caller authorization with default-deny per-teacher permissions, a transactional append-only audit log, an admin-only cursor projection, and deny-all Firestore rules/indexes/TTL configuration**

## Performance

- **Duration:** 51 min
- **Started:** 2026-12-12T01:36:11Z
- **Completed:** 2026-12-12T02:27:06Z
- **Tasks:** 3
- **Files modified:** 26

## Accomplishments
- `users.permissions` is now writable only by `permissionService.setPermissions` through `PATCH /api/admin/teachers/:uid/permissions`; one transaction writes the merged map plus exactly one whitelisted `audit_logs` entry (proved under a forced transaction retry).
- `authorizePrivileged` re-reads `users/{uid}` on every privileged request and fails closed: 403 `FORBIDDEN` for a missing profile, 401 `TOKEN_STALE` when the document role differs from the token role. `requirePermission` gates meeting create/start (`scheduleClasses`, never `ended`) and exam create/publish (`createExams`) with an admin bypass and literal-`true`-only admission.
- `audit_logs` is deny-all for clients, read only through the paginated `GET /api/admin/audit` projection that drops `expire_at` and returns ISO timestamps; `users` direct deletes are closed so the last-admin guard cannot be bypassed.
- The adversarial rules harness proves admin/teacher/student/unauthenticated all fail to read, create, update and delete audit entries (33 checks).

## Task Commits

Each TDD task produced its RED and GREEN commit atomically:

1. **Task 1 RED: failing tests for permission flip and audit schema** - `4aeabb8` (test)
2. **Task 1 GREEN: transactional permission flip and audit foundation** - `5deb996` (feat)
3. **Task 2 RED: failing tests for caller context and permission gates** - `b92817e` (test)
4. **Task 2 GREEN: fresh caller context and permission gates** - `ad63345` (feat)
5. **Task 3: fail-closed rules, TTL/index config and operator docs** - `d182232` (feat)

## TDD Gate Compliance

Plan frontmatter is `type: execute`, so no plan-level RED/GREEN gate applies; tasks 1 and 2 carry `tdd="true"` and were run RED→GREEN with real captured failure output in `.gsd/tdd-evidence/06-01/` (ignored evidence directory).

| Task | RED | Semantic RED assessment | GREEN |
|------|-----|--------------------------|-------|
| 1 | `task1-red.tap` (exit 1) | `permission-route` failed on the planned assertions (404 instead of 200/422, route absent); `auditService` failed on load because the new module did not exist yet. No fixture or syntax fault. | `5deb996` |
| 2 | `task2-red.tap` (exit 1) | 10 of 11 target tests failed because `authorizePrivileged`/`requirePermission` were not exported yet; the one pass was the construction-rejection test coinciding with an undefined callable. No fixture fault. | `ad63345` |

Post-GREEN verification: `node --test functions/test/*.test.js` → 92 pass / 0 fail; the new emulator suite → 6 pass; the five pre-existing emulator suites touched by the mount change → 26 pass; `node --test scripts/test-firestore-rules.test.js` → 14 pass; `cd scripts/rules-harness && npm test` → 33 emulator checks pass.

## Files Created/Modified
- `functions/src/constants/permissions.js` - canonical `PERMISSION_KEYS` (`scheduleClasses`, `createExams`) and `isPermissionKey`.
- `functions/src/constants/auditActions.js` - canonical `AUDIT_ACTIONS` and derived `AUDIT_ACTION_CODES`.
- `functions/src/services/auditService.js` - `buildEntry` (fixed schema, summary whitelist, 180-day `expire_at`), `recordWithin` (transactional write), `listAudit` (cursor projection without `expire_at`).
- `functions/src/services/permissionService.js` - `setPermissions`: validate → transaction read/merge → update permissions + metadata → one audit row.
- `functions/src/middleware.js` - `authorizePrivileged`, `requirePermission`, `sanitizePermissions`, injectable caller-profile reader.
- `functions/src/routes/adminRoutes.js` - permission PATCH route and audit GET route; `MUTABLE_USER_FIELDS` untouched.
- `functions/src/routes/authRoutes.js` - `/auth/me` returns permissions; claims route mounts `authorizePrivileged`.
- `functions/src/routes/teacherRoutes.js` - permission gates on meeting create/start and exam create/publish.
- `functions/src/services/firestoreService.js` - exports the existing `db()` injectable seam.
- `functions/app.js` - `authorizePrivileged` after `requireRole` on `/admin` and `/teacher`.
- `firestore.rules` - `audit_logs` deny-all; `users` delete server-only.
- `firestore.indexes.json` - three audit composite indexes + `expire_at` fieldOverride.
- `scripts/test-firestore-rules.test.js`, `scripts/test-firestore-rules.adversarial.test.js` - audit/delete guards.
- `scripts/rules-harness/package.json` - `NODE_PATH=$PWD/node_modules` so the runner resolves the harness install.
- `docs/BUILD.md` - "Audit retention (operator)" TTL section.
- `functions/test/...` - new unit/emulator suites and caller-profile seeding in five pre-existing emulator suites.

## Decisions Made
- Summary safety is centralized in `auditService` (per-action allow-list + scalar-only values), so no future call site can log a document, answer key, room name, token or grade.
- The cursor embeds the document id; pagination reads `limit + 1` to derive `has_more`/`next_cursor`.
- `/auth/me` is deliberately not a privileged action: it returns the fresh permissions map even when the document role diverges (the client needs the fresh state to recover from `TOKEN_STALE`).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Exported `db` from firestoreService**
- **Found during:** Task 1
- **Issue:** The new services must read through the existing injectable Firestore provider, but `db()` was module-private.
- **Fix:** Added `db` to `module.exports` (no behavior change).
- **Files modified:** `functions/src/services/firestoreService.js`
- **Verification:** All unit tests inject the fake provider and pass.
- **Committed in:** `5deb996`

**2. [Rule 1 - Bug] Re-seeded pre-existing emulator suites after the new mounts**
- **Found during:** Task 2
- **Issue:** `authorizePrivileged` on `/admin` and `/teacher` makes a caller profile mandatory, so five existing emulator suites (and `/auth/me`'s shape assertion) failed against token-only users.
- **Fix:** Each suite's `createUserWithRole` seeds the matching `users/{uid}` document with the permissions it exercises; the rbac assertion now expects the permissions map.
- **Files modified:** `functions/test/integration/{rbac,admin,claims,meeting,exam-teacher}.integration.test.js`
- **Verification:** The five suites pass in one emulator session (26/26).
- **Committed in:** `ad63345`

**3. [Rule 3 - Blocking] Installed the declared rules-harness devDependency**
- **Found during:** Task 3 (plan precondition)
- **Issue:** `scripts/rules-harness/node_modules` was absent, so the adversarial runner could not resolve `@firebase/rules-unit-testing`.
- **Fix:** Ran the plan-authorized `npm install` in the harness (declared exact devDependency `6.0.0`); the generated lockfile is committed with the harness manifest.
- **Files modified:** `scripts/rules-harness/package.json`, `scripts/rules-harness/package-lock.json`
- **Verification:** `cd scripts/rules-harness && npm test` resolves the module and passes 33 checks.
- **Committed in:** `d182232`

---

**Total deviations:** 3 auto-fixed (2 blocking, 1 bug)
**Impact on plan:** All three were necessary for correctness or to run the plan's own verification; no scope creep.

## Issues Encountered
- The first RED run of the permission-route test included a `null` JSON body, which Express 5's body parser rejects at the transport layer (400) before the route can answer 422. The case was removed from the test; `{scheduleClasses: null}` still covers a non-boolean value.
- Execution note: the executor template's protected-branch assertion would block commits on `master`, but this project sets `git.branching_strategy = "none"` and the orchestrator dispatched the plan to the main working tree with `SEQUENTIAL=true`. Task commits were made on `master` exactly as the project's prior history. No protected ref was rewritten or "recovered".

## User Setup Required
- Deploy-time TTL policy (documented in `docs/BUILD.md` §9, not executable here): `gcloud firestore fields ttls update expire_at --collection-group=audit_logs --enable-ttl`.
- Index/rules deployment remains operator work: `firebase deploy --only firestore:rules,firestore:indexes`.

## Known Stubs
None. Every delivered path is wired and tested; the TTL policy is operator configuration, not a code stub.

## Next Phase Readiness
- 06-02 can build on `requirePermission`, `auditService`, `AUDIT_ACTIONS` and the caller context; the role-change route must now also write `users.role` to avoid a permanent `TOKEN_STALE` window (research Pitfall 1).
- The last-admin guard still needs the transactional admin count in 06-02; the direct-delete bypass is already closed.

## Self-Check: PASSED

- All seven named artifacts exist on disk.
- All five task commits (`4aeabb8`, `5deb996`, `b92817e`, `ad63345`, `d182232`) are ancestors of HEAD.
