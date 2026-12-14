---
phase: 06-permission-model-audit-foundation
plan: 03
subsystem: ui
tags: [flutter, riverpod, permissions, rbac, stale-token, accessibility, semantics, tdd]

# Dependency graph
requires:
  - phase: 06-permission-model-audit-foundation
    provides: requirePermission server gates, /auth/me with the fresh permissions map, TOKEN_STALE contract
provides:
  - PermissionKeys (Dart mirror of the Node permission set)
  - Caller model with default-deny parsing
  - callerProvider (GET /api/auth/me projection)
  - withStaleTokenRetry (one forced refresh, one retry, then fixed copy)
  - handlePermissionDenied (403 caller invalidation + fixed copy)
  - Accessible disabled-action pattern (reason line + tooltip + Semantics) on four teacher controls
affects: [06-04, 07-on-behalf-actions, 08-attempt-records, 09-class-overrides, 10-broadcasts, 11-hardening]

# Actuals (#2632) on the same estimateTokens scale as the plan estimate.
actuals:
  tokens: 11978
  tasks: 3
  commits: 6
  plan_head_before: b0faf3a046fd5adaa7940bc14ee25b163eccdd85
  plan_head_after: b6059ed0f8e907e3485de743a6c1a5e36d1033a4

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Default-deny caller projection (only literal true allows, null caller denies)
    - One forced refresh + one retry, then fixed client copy (no unbounded loop)
    - Fixed copy keyed by HTTP status code, never the server message
    - Accessible disabled action = reason line + Tooltip + Semantics(enabled=false)

key-files:
  created:
    - app/lib/core/permissions/permission_keys.dart
    - app/lib/core/permissions/caller.dart
    - app/lib/core/permissions/caller_provider.dart
    - app/test/caller_provider_test.dart
    - app/test/teacher_permission_gating_test.dart
  modified:
    - app/lib/core/auth/claims_refresh_observer.dart
    - app/lib/features/teacher/meetings_screen.dart
    - app/lib/features/teacher/exam_builder_screen.dart
    - app/test/teacher_screens_test.dart
    - app/test/teacher_exams_test.dart

key-decisions:
  - "The caller is a server projection read through the bearer seam; a loading or failed caller denies, so no control flashes enabled"
  - "handlePermissionDenied takes the invalidation action (ref.invalidate) because WidgetRef and Ref share no public base type in Riverpod 3.5"
  - "The resume observer reuses tokenRefreshHandlerProvider (the existing forced-refresh seam) and then invalidates callerProvider"
  - "A blocked control's Semantics label is the reason string; the reason line is only rendered for blocked controls"

patterns-established:
  - "Permission-gated UI: value?.can<Permission> ?? false, then onPressed: allowed && localGate ? action : null"
  - "Every typed 403 goes through handlePermissionDenied before setting the banner copy"

requirements-completed: [PERM-03]

coverage:
  - id: D1
    description: "PermissionKeys mirrors the Node permission set; Caller keeps only booleans and default-denies"
    requirement: PERM-03
    verification:
      - kind: unit
        ref: "app/test/caller_provider_test.dart#PermissionKeys mirrors the Node permission set exactly"
        status: pass
      - kind: unit
        ref: "app/test/caller_provider_test.dart#Caller.fromJson keeps only boolean values and defaults to deny"
        status: pass
    human_judgment: false
  - id: D2
    description: "callerProvider reads /api/auth/me through the bearer seam"
    requirement: PERM-03
    verification:
      - kind: unit
        ref: "app/test/caller_provider_test.dart#callerProvider reads /auth/me through the bearer seam"
        status: pass
    human_judgment: false
  - id: D3
    description: "TOKEN_STALE forces exactly one refresh and one retry, then the fixed session copy"
    requirement: PERM-03
    verification:
      - kind: unit
        ref: "app/test/caller_provider_test.dart#a stale token forces exactly one refresh and one retry"
        status: pass
      - kind: unit
        ref: "app/test/caller_provider_test.dart#a second stale response fails closed with the fixed session copy"
        status: pass
    human_judgment: false
  - id: D4
    description: "A 403 invalidates the caller once and never surfaces the server message"
    requirement: PERM-03
    verification:
      - kind: unit
        ref: "app/test/caller_provider_test.dart#a 403 invalidates the caller once and never returns the server message"
        status: pass
    human_judgment: false
  - id: D5
    description: "Resume refreshes the role and invalidates callerProvider"
    requirement: PERM-03
    verification:
      - kind: unit
        ref: "app/test/caller_provider_test.dart#resume refreshes the role once and invalidates callerProvider"
        status: pass
    human_judgment: false
  - id: D6
    description: "Blocked teacher sees Schedule Meeting and Start class disabled with the accessible reason; End class stays enabled"
    requirement: PERM-03
    verification:
      - kind: automated_ui
        ref: "app/test/teacher_permission_gating_test.dart#meetings"
        status: pass
    human_judgment: false
  - id: D7
    description: "Blocked teacher sees Create Exam and Publish Exam disabled with the accessible reason; a granted caller keeps the completeness gate"
    requirement: PERM-03
    verification:
      - kind: automated_ui
        ref: "app/test/teacher_permission_gating_test.dart#exams"
        status: pass
    human_judgment: false
  - id: D8
    description: "End-of-phase manual UAT on the emulator: a blocked teacher sees the reason line and receives the typed 403 when the request is replayed"
    verification: []
    human_judgment: true
    rationale: "No Firebase credentials or running emulator session exist in this environment; the plan itself assigns this to end-of-phase UAT (A-09)."

# Metrics
duration: 17min
completed: 2026-12-12
status: complete
---

# Phase 6 Plan 3: Permission Model & Audit Foundation Summary

**Typed default-deny caller state from /api/auth/me with a single stale-token refresh/retry, 403-driven invalidation, and accessible disabled-action gating on four teacher controls while End class stays usable**

## Performance

- **Duration:** 17 min
- **Started:** 2026-12-12T02:56Z
- **Completed:** 2026-12-12T03:13Z
- **Tasks:** 3
- **Files modified:** 10 (5 created, 5 modified)

## Accomplishments
- `PermissionKeys` mirrors the Node constant set, and `Caller.fromJson` keeps only boolean permission values, so a string `"true"`, a missing key or a missing map all deny (A-11).
- `callerProvider` reads `GET /api/auth/me` through the bearer seam and survives one `401 TOKEN_STALE` by forcing exactly one refresh and one retry; a second stale response throws the fixed session copy instead of looping. A 403 invalidates the caller and maps to fixed copy, and a resume invalidates it after the role refresh.
- The Meetings screen disables Schedule Meeting and Start class with the exact UI-SPEC reason as visible text, tooltip and `Semantics(enabled: false)` label, while End class stays enabled; the Exam builder does the same for Create Exam and Publish Exam and keeps the existing question-completeness gate for a granted caller.
- A typed 403 on create shows `kPermissionDeniedActionCopy`, keeps the entered form values and never renders the server message.

## Task Commits

Each TDD task produced its RED and GREEN commit atomically:

1. **Task 1 RED: failing tests for caller state, stale-token retry and 403 invalidation** - `208f9c7` (test)
2. **Task 1 GREEN: typed caller state with one stale-token retry and 403 invalidation** - `525fbdc` (feat)
3. **Task 2 RED: failing meetings gating tests for accessible disabled actions** - `c7df54d` (test)
4. **Task 2 GREEN: accessible permission gating for meetings and start class** - `e1c6361` (feat)
5. **Task 3 RED: failing exam-builder gating tests for accessible disabled actions** - `124c87b` (test)
6. **Task 3 GREEN: accessible permission gating for exam create and publish** - `b6059ed` (feat)

## TDD Gate Compliance

The plan frontmatter is `type: execute`, so no plan-level RED/GREEN gate applies; all three tasks carry `tdd="true"` and were run RED→GREEN with captured failure output in `.gsd/tdd-evidence/06-03/` (ignored evidence directory).

| Task | RED | Semantic RED assessment | GREEN |
|------|-----|--------------------------|-------|
| 1 | `task1-red.txt` (exit 1) | Compile failure because `caller.dart`, `permission_keys.dart` and `caller_provider.dart` did not exist. No fixture or syntax fault in the planned assertions; the only harness typing error (`<Override>` is not exported by Riverpod 3) was removed during GREEN. | `525fbdc` |
| 2 | `task2-red.txt` (exit 1) | `kSchedulePermissionReason` undefined: the gating constant and affordance did not exist yet. No fixture fault. | `e1c6361` |
| 3 | `task3-red.txt` (exit 1) | `kExamPermissionReason` undefined: same absent-implementation failure for the exam controls. No fixture fault. | `b6059ed` |

Post-GREEN verification: `cd app && flutter test` → 133 pass / 0 fail; `flutter analyze` → no issues; the plan's targeted command (`caller_provider_test.dart` + `teacher_permission_gating_test.dart`) → 15 pass.

## Files Created/Modified
- `app/lib/core/permissions/permission_keys.dart` - `scheduleClasses`, `createExams` and `all`, mirroring `functions/src/constants/permissions.js`.
- `app/lib/core/permissions/caller.dart` - immutable caller projection with boolean-only parsing and default-deny getters.
- `app/lib/core/permissions/caller_provider.dart` - `callerProvider`, `withStaleTokenRetry`, `handlePermissionDenied` and the fixed 403/session copy.
- `app/lib/core/auth/claims_refresh_observer.dart` - resume now refreshes through `tokenRefreshHandlerProvider` and invalidates `callerProvider`.
- `app/lib/features/teacher/meetings_screen.dart` - Schedule/Start gated with reason text, tooltip and Semantics; 403 handling on create.
- `app/lib/features/teacher/exam_builder_screen.dart` - Create/Publish gated through one `_gatedControl` helper; 403 handling on create and publish.
- `app/test/caller_provider_test.dart` - parse/default-deny, bearer call, one-retry-then-copy, non-stale passthrough, 403 invalidation, resume invalidation.
- `app/test/teacher_permission_gating_test.dart` - meetings and exams blocked/granted/403 widget cases.
- `app/test/teacher_screens_test.dart`, `app/test/teacher_exams_test.dart` - harnesses now supply a granted caller.

## Decisions Made
- A loading or failed caller denies (`value?.canX ?? false`): the UI never flashes an enabled control before the permission projection arrives.
- Fixed copy lives beside the caller contract so every screen keys presentation off the status code, never the server message.
- The blocked reason line replaces the empty-field hint while blocked (one reason at a time), and the tooltip is attached only to a blocked control.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Existing teacher widget harnesses supply a granted caller**
- **Found during:** Tasks 2-3
- **Issue:** Once the screens watch `callerProvider`, the pre-existing meetings/exams widget tests ran with an unresolved caller and therefore with default-deny controls, breaking assertions that exercise scheduling/creating.
- **Fix:** Added a `callerProvider` override with a granted caller to both harnesses; no assertion was weakened.
- **Files modified:** `app/test/teacher_screens_test.dart`, `app/test/teacher_exams_test.dart`
- **Verification:** The full Flutter suite passes (133/133).
- **Committed in:** `e1c6361`, `b6059ed`

**2. [Rule 3 - Blocking] `handlePermissionDenied` takes the invalidation action**
- **Found during:** Task 2
- **Issue:** The planned `handlePermissionDenied(Ref, ...)` signature cannot be called from a screen: widgets hold `WidgetRef`, and Riverpod 3.5 gives `Ref` and `WidgetRef` no shared public base type.
- **Fix:** The helper accepts `void Function(ProviderOrFamily provider) invalidate`; screens pass `ref.invalidate`, tests pass `ref.invalidate`. Behavior (one invalidation on 403, fixed copy, no server message) is unchanged.
- **Files modified:** `app/lib/core/permissions/caller_provider.dart`, `app/test/caller_provider_test.dart`
- **Verification:** The 403 unit and widget tests assert exactly one caller rebuild.
- **Committed in:** `e1c6361`

**3. [Rule 3 - Blocking] Resume observer reuses the existing refresh seam**
- **Found during:** Task 1
- **Issue:** A widget test cannot exercise `refreshRole` directly because it touches `FirebaseAuth.instance`, and no Firebase is available in tests.
- **Fix:** The observer now calls `ref.read(tokenRefreshHandlerProvider)()` (whose default is exactly `refreshRole`) and then invalidates `callerProvider`; the now-unused private `_providerRef` was removed. Production behavior is unchanged.
- **Files modified:** `app/lib/core/auth/claims_refresh_observer.dart`
- **Verification:** The resume test asserts one refresh and one caller rebuild with fakes.
- **Committed in:** `525fbdc`

---

**Total deviations:** 3 auto-fixed (3 blocking)
**Impact on plan:** All three were required to compile against Riverpod 3.5 and to keep the existing suites meaningful; no scope creep and no weakened assertion.

## Issues Encountered
- Riverpod 3.5 renamed the nullable async value accessor: `AsyncValue.valueOrNull` does not exist, so the screens use `AsyncValue.value`.
- `ProviderOrFamily` is exported from `package:flutter_riverpod/misc.dart`, not the main library, so the helper imports it explicitly.
- The explicit `<Override>` list type used in the first RED test is not exported by Riverpod 3; the test now uses an untyped list literal.
- Execution note: this project sets `git.branching_strategy = "none"` and the orchestrator dispatched the plan to the main working tree with `SEQUENTIAL=true`, so task commits were made on `master` exactly as the project's prior history. No protected ref was rewritten.

## User Setup Required
None. The plan's manual end-of-phase UAT (blocked teacher on the emulator) stays operator work because this environment has no Firebase credentials.

## Known Stubs
None. Every delivered path is wired and tested; no placeholder values flow to the UI.

## Next Phase Readiness
- 06-04 can consume `callerProvider`, `PermissionKeys` and the reason-line/tooltip/Semantics pattern for the admin permission screen.
- The client remains advisory: the 06-01 `requirePermission` middleware is the control, and the 06-01 emulator suite proves the direct-call 403.
- No blockers; the only unexecuted item is the manual end-of-phase UAT.

## Self-Check: PASSED

- All five named artifacts exist on disk.
- All six task commits (`208f9c7`, `525fbdc`, `c7df54d`, `e1c6361`, `124c87b`, `b6059ed`) are ancestors of HEAD.
