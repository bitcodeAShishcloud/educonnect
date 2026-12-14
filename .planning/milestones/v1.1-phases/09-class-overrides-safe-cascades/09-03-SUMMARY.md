---
phase: 09-class-overrides-safe-cascades
plan: 03
subsystem: ui
tags: [flutter, riverpod, material-3, admin-classes, archive, audit-mirror, desktop-notifications, widget-tests]

# Dependency graph
requires:
  - phase: 09-class-overrides-safe-cascades
    provides: "09-01 reassign route, membership deltas and class.reassign/class.students/class.cascade audit codes + teacher-reassigned kind"
  - phase: 09-class-overrides-safe-cascades
    provides: "09-02 archive route with claimed-false idempotent repeat, archived_at marker, class.archive code and class-archived kind"
  - phase: 07-admin-power-tools
    provides: "admin Classes screen, admin users list, picker/dialog and status-keyed fixed-copy patterns"
  - phase: 06-admin-control-center
    provides: "AuditActionCodes Dart mirror + Node-parsing drift test, ErrorBanner"
provides:
  - "app/lib/features/admin/classes_screen.dart: AdminClass.archivedAt, adminStudentChoicesProvider, reassign/add/remove/archive dialogs with server-confirmed reloads"
  - "Archived read-only admin cards (active-first ordering) and member archived display on teacher roster and student home"
  - "AuditActionCodes classReassign/classCascade/classStudents/classArchive and knownDesktopEventKinds/desktopEventCopyFor for teacher-reassigned and class-archived"
  - "app/test/admin_class_overrides_test.dart: the UI-SPEC state matrix as named widget tests"
affects: [phase-10 broadcasts reuse the notification mirrors, phase-11 adversarial review of the UI surfaces]

# Actuals (#2632) — same chars/4 scale as the plan estimate.
actuals:
  tokens: 25389
  tasks: 3
  commits: 6
  plan_head_before: 2bb8d957afd265d993ee1275739c5caccab1f19e
  plan_head_after: 7478241ca3dc66f01ca2d1af559d399dff327329

tech-stack:
  added: []
  patterns:
    - "Dialog state that depends on a Riverpod provider is watched by a Consumer inside the dialog route, never the spawning screen's ref (which cannot rebuild another route)"
    - "A confirm button that pops its dialog carries a local once-guard so a same-frame double tap cannot issue a second request"
    - "One screen-wide _submitting lock plus a per-card in-flight indicator; every card re-renders only from the reloaded server list"

key-files:
  created:
    - app/test/admin_class_overrides_test.dart
  modified:
    - app/lib/features/admin/classes_screen.dart
    - app/lib/features/admin/admin_read_providers.dart
    - app/lib/core/notifications/local_platform.dart
    - app/lib/features/teacher/roster_screen.dart
    - app/lib/features/student/home_screen.dart
    - app/test/admin_classes_products_test.dart
    - app/test/desktop_notifications_test.dart
    - app/test/teacher_screens_test.dart
    - app/test/student_home_test.dart

key-decisions:
  - "[Phase 9]: The Dart audit mirror follows the Node file's order (reassign, cascade, students, archive) because the Node constants are the single source of truth"
  - "[Phase 9]: Any non-null archived_at marks a class archived; the timestamp is parsed defensively (ISO string, millis, or Firestore Timestamp JSON) and an unparseable marker still counts as archived"
  - "[Phase 9]: Archive/remove dialogs pop on confirm and run the save under the screen-wide lock; reassign/add save inside their dialog so a failure can retain the selection with an in-dialog Retry"
  - "[Phase 9]: Fixed client copy is keyed by HTTP status only (403 access copy, 404 target-gone copy inside dialogs, generic action copy elsewhere); the server message is never rendered"

patterns-established:
  - "Pattern: a shared reason-line constant mirrors verbatim UI-SPEC copy across admin and member surfaces with a copy-contract test pinning the literal"
  - "Pattern: picker dialogs rekey the DropdownButtonFormField on the selection so an external 404 clear rebuilds the field from state"

requirements-completed: [CLAS-01, CLAS-02, CLAS-03]

coverage:
  - id: D1
    description: "Admin drives reassign/add/remove/archive from the Classes screen with the UI-SPEC anatomy, verbatim policy/consequence copy, delta request bodies and server-confirmed re-renders"
    requirement: CLAS-01
    verification:
      - kind: unit
        ref: "app/test/admin_classes_products_test.dart#an active card renders the status chip, resolved teacher, roster count and the override actions"
        status: pass
      - kind: unit
        ref: "app/test/admin_class_overrides_test.dart#a failed reassign keeps the dialog, the selection and the old teacher"
        status: pass
    human_judgment: false
  - id: D2
    description: "The full override state matrix is widget-proven: picker empty/loading/error, failure retention with Retry, 404 clearing, repeat-archive flip without banner, 1/N captions, in-flight single request, ordering and 403 fail-closed"
    requirement: CLAS-02
    verification:
      - kind: unit
        ref: "app/test/admin_class_overrides_test.dart#a delayed archive allows exactly one request under a double tap and locks every control"
        status: pass
      - kind: unit
        ref: "app/test/admin_class_overrides_test.dart#a repeat archive flips the card to archived with no banner and no snackbar"
        status: pass
    human_judgment: false
  - id: D3
    description: "Archived classes are read-only on the admin card and on member surfaces, and the Dart audit/desktop mirrors agree with the Node constants"
    requirement: CLAS-03
    verification:
      - kind: unit
        ref: "app/test/admin_classes_products_test.dart#archived cards render last with the Archived chip, reason line and no controls"
        status: pass
      - kind: unit
        ref: "app/test/student_home_test.dart#an archived class shows the Archived chip and read-only reason with no join or start action"
        status: pass
      - kind: unit
        ref: "app/test/desktop_notifications_test.dart#teacher-reassigned and class-archived are known and present fixed secret-free copy"
        status: pass
      - kind: unit
        ref: "app/test/audit_log_screen_test.dart#AuditActionCodes mirrors every Node AUDIT_ACTIONS value"
        status: pass
    human_judgment: false
  - id: D4
    description: "Held-out visual UI-state checks: long batch name and long student/teacher email ellipsize to one line with the full value in tooltip/Semantics"
    verification: []
    human_judgment: true
    rationale: "Backstop truths from the UI-SPEC: overflow ellipsis is implemented but its visual check is held out for end-of-phase UAT"

duration: 23min
completed: 2026-12-13
status: complete
---

# Phase 9 Plan 3: Class Overrides Flutter Surfaces Summary

**Classes screen rebuilt around reassign/add/remove/archive dialogs with verbatim UI-SPEC copy, archived read-only cards and member displays, plus Dart audit and desktop-notification mirrors — 240-test Flutter suite green.**

## Performance

- **Duration:** 23 min
- **Started:** 2026-12-13T05:02:48Z
- **Completed:** 2026-12-13T05:26:03Z
- **Tasks:** 3
- **Files modified:** 10

## Accomplishments
- The admin Classes screen now drives all four overrides: reassign (`POST .../reassign {teacher_id}`), add/remove (`PATCH` delta arrays) and archive (`POST .../archive`), each reloading the server list instead of mutating locally.
- Archived classes render last with the Archived chip, the read-only reason line and zero edit controls; the teacher roster and student home show the same chip and reason for archived classes.
- AuditActionCodes mirrors the four new Node codes in Node order and the desktop fallback knows `teacher-reassigned` and `class-archived` with secret-free copy that never reads a room field.
- `app/test/admin_class_overrides_test.dart` proves the full UI-SPEC state matrix (17 named tests), including the same-frame double-tap guard and the repeat-archive silent flip.

## Task Commits

Each task was committed atomically:

1. **Task 1: End-to-end Classes screen overrides** - `6a2c15b` (test) → `89f3506` (feat)
2. **Task 2: Member archived display + Dart mirrors** - `53346e6` (test) → `a553ca8` (feat)
3. **Task 3: Override widget suite** - `3a575a4` (test) → `7478241` (fix)

_Note: TDD tasks commit RED then GREEN._

## Files Created/Modified
- `app/lib/features/admin/classes_screen.dart` - reworked Classes screen: archived marker, two choice providers, five dialog flows, status chips, composed Semantics, screen-wide in-flight lock.
- `app/lib/features/admin/admin_read_providers.dart` - four Phase 9 audit code constants and list entries in Node order.
- `app/lib/core/notifications/local_platform.dart` - two known desktop kinds and their secret-free copy branches.
- `app/lib/features/teacher/roster_screen.dart` - archived class projection, Archived chip and reason line.
- `app/lib/features/student/home_screen.dart` - archived class projection via `StudentClassInfo.fromMap`, chip and reason line on the class row.
- `app/test/admin_classes_products_test.dart` - reworked anatomy tests replacing the superseded row-control tests.
- `app/test/admin_class_overrides_test.dart` - new state-matrix suite with a route-aware recording stub.
- `app/test/desktop_notifications_test.dart`, `app/test/teacher_screens_test.dart`, `app/test/student_home_test.dart` - mirror/member projection cases.

## Decisions Made
- The Dart audit mirror follows the Node file's order (reassign, cascade, students, archive); the Node constants are the single source of truth.
- Any non-null `archived_at` marks a class archived; the value is parsed defensively across ISO string, millis and Firestore Timestamp JSON, and an unparseable non-null marker still counts as archived (fail read-only, never fail editable).
- Archive/remove pop their dialog and run the save under the screen-wide lock (failure banner above the list with Retry); reassign/add save inside the dialog so failure retains the selection with an in-dialog Retry.
- Error copy is keyed by HTTP status only: 403 → access copy, 404 → teacher/student gone copy inside dialogs, otherwise the generic action copy. The server message is never rendered.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing Critical] Dialog pickers did not rebuild when choice providers changed**
- **Found during:** Task 3 (override widget suite, picker loading test)
- **Issue:** `ref.watch` called from the dialog builder registered with the spawning screen's element, so when teacher/student choices resolved the dialog route never rebuilt and stayed stuck on its loading state.
- **Fix:** Each picker dialog is now wrapped in a `Consumer` that owns the watch/invalidate context.
- **Files modified:** app/lib/features/admin/classes_screen.dart
- **Verification:** the loading test completes the choices gate and settles; the error-retry test reloads the choices from inside the dialog.
- **Committed in:** 7478241 (Task 3 commit)

**2. [Rule 2 - Missing Critical] Same-frame double tap on a closing confirm could double-issue**
- **Found during:** Task 3 (in-flight locking test)
- **Issue:** Archive/remove confirms pop the dialog on the first tap, so a second tap in the same frame called `Navigator.pop` again and could start a second action.
- **Fix:** The confirm closures carry a local once-guard; the screen-wide `_submitting` lock disables every other control.
- **Files modified:** app/lib/features/admin/classes_screen.dart
- **Verification:** the delayed-archive test records exactly one POST under a double tap and asserts every card control is locked.
- **Committed in:** 7478241 (Task 3 commit)

---

**Total deviations:** 2 auto-fixed (2 missing critical)
**Impact on plan:** Both fixes are correctness requirements for the contracted dialog states. No scope creep; no key or copy changed.

## Issues Encountered
- The indeterminate 16dp picker indicator means `pumpAndSettle` never settles while choices load; the loading test pumps fixed frames instead.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- All three Phase 9 plans are executed; the phase is ready for `/gsd-verify-work 9`.
- The two UI-SPEC backstop truths (long batch name, long email ellipsis) remain held-out visual checks for end-of-phase UAT.

---
*Phase: 09-class-overrides-safe-cascades*
*Completed: 2026-12-13*

## Self-Check: PASSED
