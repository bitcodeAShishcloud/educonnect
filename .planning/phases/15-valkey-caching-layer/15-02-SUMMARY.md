---
phase: 15-valkey-caching-layer
plan: 02
subsystem: backend-routes
tags: [cache-aside, teacher-classes, invalidation, adversarial, admin-stats]
depends_on: [15-01]
requires:
  - phase: 13
    provides: fresh caller-profile/role guards that must stay authoritative over cached data
  - phase: 14
    provides: bounded hot-path list queries and cursor-paginated admin lists
provides:
  - cached GET /api/student/exams, /api/student/meetings, /api/teacher/classes, /api/admin/dashboard
  - admin-only, never-cached GET /api/admin/cache/stats
  - post-commit delete-on-write invalidation across exams, meetings, classes, users, roles and permissions
  - route, invalidation and adversarial tests with in-memory Firestore/Redis doubles

# Actuals (#2632)
actuals:
  tasks: 7
  commits: 1

requirements-completed: [CACHE-01, CACHE-02, CACHE-03, CACHE-04]

# Coverage metadata (#1602)
coverage:
  - id: D1
    description: "GET /teacher/classes added with exact projection {class_id,batch_name,teacher_id,student_ids,archived_at}, deterministic class_id sort, teacher own-only/admin-all scoping; bare arrays preserved"
    requirement: CACHE-01
    verification:
      - kind: unit
        ref: "functions/test/cache-routes.test.js (6 pass)"
        status: pass
    human_judgment: false
  - id: D2
    description: "All four allow-listed routes cache-aside on verified identity scopes, repeated calls perform no extra Firestore reads, query/body ids cannot change scope; stats route is admin-only (401/403), exact shape, never cached"
    requirement: CACHE-03
    verification:
      - kind: unit
        ref: "functions/test/cache-routes.test.js (6 pass)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Delete-on-write invalidation on exam create/publish/close/unpublish, meeting create/status/cancel, class create/patch/reassign/archive, role change, permission revoke cascade, admin user create/patch/delete and bootstrap; disabled cache does no extra reads"
    requirement: CACHE-01
    verification:
      - kind: unit
        ref: "functions/test/cache-invalidation.test.js (7 pass)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Adversarial proofs: warm teacher roster cannot authorize revoked permission (403 PERMISSION_REQUIRED); demoted admin gets 401 TOKEN_STALE before cache access; GET/SET/hang/timeout fail-open; erroring client never crashes; cached keys/values contain no caller authority, profile secrets, exam questions/answer keys or room names"
    requirement: CACHE-02
    verification:
      - kind: unit
        ref: "functions/test/cache-adversarial.test.js (7 pass) + cache-policy.test.js call-site scan (7 pass)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Full backend suite green after all Phase 15 backend work"
    requirement: CACHE-04
    verification:
      - kind: unit
        ref: "npm --prefix functions test (419 pass / 0 fail)"
        status: pass
    human_judgment: false

duration: 45min
completed: 2026-12-23
status: complete
---

# Phase 15: Valkey Caching Layer — Plan 02 Summary

**Cache rollout on four allow-listed reads, admin stats route, delete-on-write invalidation and adversarial proofs**

## Performance

- **Duration:** ~45 min
- **Completed:** 2026-12-23
- **Tasks:** 7
- **Files modified:** 10 backend source files + 5 new test files/helper

## Accomplishments
- New `functions/src/services/classReadService.js` `listTeacherClasses(actor)` with exact `{class_id, batch_name, teacher_id, student_ids, archived_at}` projection, deterministic `class_id` sort, teacher own-only `teacher_id == uid` scope and admin all-classes scope.
- Wired cache-aside (`getOrLoad` with exact namespace/scope/route labels) into:
  - `GET /api/student/exams` and `GET /api/student/meetings` (verified uid scope);
  - new `GET /api/teacher/classes` (verified uid for teachers, `admin` for admins);
  - `GET /api/admin/dashboard` (three `countCollection` calls, `admin` scope).
- Added `GET /api/admin/cache/stats` inside `createAdminRouter()` so admin mount guards and fresh caller-profile checks apply; returns exact snake_case stats and is never cached.
- Hooked best-effort post-commit invalidation into `examService` (create/publish/close/unpublish + cascade), `meetingService` (create/status/cancel), `firestoreService` class create/patch and user/admin helpers, `classService` reassign/archive, `claimsService.setRole`, `permissionService.setPermissions` cascade, and `authRoutes` bootstrap. Disabled cache mode skips all extra Firestore reads.
- Route/invalidation/adversarial tests with reusable `cache-test-helpers.js` (in-memory fake Firestore with Timestamp/transactions/queries/counts, fake Redis, env save/restore, Express app with token/profile injection):
  - `cache-routes.test.js` (6 pass): repeat hits do not read Firestore, scope poisoning ignored, projections/room-name/answer-key exclusion, role scoping, stats auth/shape/never-cached, disabled mode behavior.
  - `cache-invalidation.test.js` (7 pass): full invalidation matrix plus end-to-end warm-key refresh after publish.
  - `cache-adversarial.test.js` (7 pass): revoked permission still 403 `PERMISSION_REQUIRED`, demoted admin 401 `TOKEN_STALE` with zero Redis ops, GET/SET failures and hanging timeouts fail open, erroring real-config client error event does not crash, cached values contain no forbidden secrets, corrupt JSON deleted/reloaded.
  - `cache-policy.test.js` (7 pass): structural allow-list + source call-site scan.
- Full backend suite: **419 pass / 0 fail**.

## Task Commits

1. **Task 1: cache rollout, stats route, invalidation hooks and tests** — `0959f3a` (shared `feat(15)` commit)

## Files Created/Modified
- `functions/src/services/classReadService.js` — teacher classes projection/read service
- `functions/src/routes/studentRoutes.js`, `teacherRoutes.js`, `adminRoutes.js`, `authRoutes.js` — cached reads/stats/invalidation hooks
- `functions/src/services/examService.js`, `meetingService.js`, `classService.js`, `firestoreService.js`, `permissionService.js`, `claimsService.js` — invalidation hooks
- `functions/test/cache-test-helpers.js`, `cache-routes.test.js`, `cache-invalidation.test.js`, `cache-adversarial.test.js` (plus earlier `cache-policy.test.js`)
- Existing server/route tests updated as needed; full suite 419 pass.

## Decisions Made
- Invalidation reuses class snapshots already read in transactions where possible; fallback post-commit class lookup is bounded and skipped when cache is disabled.
- Cache permission/role guards always run before any cache read, so warm cache never authorizes a stale caller.

## Deviations from Plan

None - plan executed as written.

## Issues Encountered
- Fake Firestore fixtures must use Firestore `Timestamp` values (not raw JS `Date`) for time fields; recorded in helper/test fixtures to keep route JSON serialization matching production.
- The new test helper/route app wiring required mounting the auth router on the test Express app and using Firestore `Timestamp` fixtures before all suites were green.

## Next Phase Readiness
- The Flutter teacher roster still read Firestore directly; Plan 15-03 moves it onto the new cached `GET teacher/classes` route.
- Live Altare Valkey TLS/CA, `allkeys-lru` console check and production hit-ratio sampling remain operator UAT.

---
*Phase: 15-valkey-caching-layer*
*Completed: 2026-12-23*
