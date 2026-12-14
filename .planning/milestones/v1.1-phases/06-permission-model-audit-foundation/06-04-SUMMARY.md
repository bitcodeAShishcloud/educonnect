---
phase: 06-permission-model-audit-foundation
plan: 04
subsystem: ui
tags: [flutter, riverpod, admin, permissions, audit-log, pagination, semantics, tdd]

# Dependency graph
requires:
  - phase: 06-permission-model-audit-foundation
    provides: GET /api/admin/teachers and GET /api/admin/audit projections, PATCH /api/admin/teachers/:uid/permissions, callerProvider and the PermissionKeys mirror
provides:
  - Overview "Admin tools" navigation tiles that push root-navigator routes
  - PermissionsScreen (per-teacher switches with a confirmed, audited, revert-on-failure PATCH)
  - AuditLogScreen (staged filters, cursor pagination, composed Semantics entries)
  - teacherPermissionsProvider and auditLogProvider read projections
  - AuditActionCodes Dart mirror plus local timestamp and summary formatters
affects: [07-on-behalf-actions, 09-class-overrides, 10-broadcasts, 11-hardening]

# Actuals (#2632) on the same estimateTokens scale as the plan estimate.
actuals:
  tokens: 21259
  tasks: 2
  commits: 4
  plan_head_before: 48b26fc884fc080a15fc568ea10aabcddca2b448
  plan_head_after: 312c35d558a99aba8c54b97be74768fec293a8b2

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Optimistic override layered over the provider projection, restored to the exact pre-toggle value on failure
    - One-row-at-a-time write lock (both switches disabled plus a 16dp indicator) while the other rows stay interactive
    - AsyncNotifier accumulating cursor pages with id de-duplication and a first-page reset on filter application
    - Staged filter state separate from applied state, with Clear visible only while either is set
    - One composed Semantics node per audit entry (excludeSemantics) instead of cell-by-cell reading
    - Local month-name formatter instead of a new intl dependency

key-files:
  created:
    - app/lib/features/admin/admin_read_providers.dart
    - app/lib/features/admin/permissions_screen.dart
    - app/test/admin_permissions_screen_test.dart
    - app/test/audit_log_screen_test.dart
  modified:
    - app/lib/features/admin/overview_screen.dart
    - app/lib/features/admin/audit_log_screen.dart

key-decisions:
  - "The PATCH response is the row's new server value; a failed save restores the pre-toggle override map instead of keeping the optimistic flip"
  - "The audit filter dropdown is fed from the AuditActionCodes Dart mirror of the Node constant, so no action code is a bare literal"
  - "from serializes to the start of the picked day and to the end of it (23:59:59.999), so a single-day range includes the whole day"
  - "Load-more failure keeps the loaded entries and surfaces the canonical banner; only a first-page failure replaces the view"
  - "Both admin screens render fixed 403 copy with no data and no filter panel (fail closed)"

patterns-established:
  - "Admin read surface: provider projection + fixed-copy error states + explicit Retry/Dismiss, no unbounded retry"
  - "Destructive confirm uses AppTheme.destructive fill; grant uses the theme accent fill; Cancel stays neutral text"
  - "Responsive admin list: LayoutBuilder at the 600dp breakpoint switches between table rows and stacked labelled cards"

requirements-completed: [PERM-01, PERM-02, PERM-04, AUDT-02]

coverage:
  - id: D1
    description: "Admin sees every teacher's two permission states in one screen and each flip is a confirmed single-key audited PATCH"
    requirement: PERM-04
    verification:
      - kind: automated_ui
        ref: "app/test/admin_permissions_screen_test.dart#rows reflect server state and the caption pluralizes"
        status: pass
      - kind: automated_ui
        ref: "app/test/admin_permissions_screen_test.dart#granting schedule opens the Allow dialog and PATCHes one key"
        status: pass
      - kind: automated_ui
        ref: "app/test/admin_permissions_screen_test.dart#granting exams PATCHes only createExams"
        status: pass
    human_judgment: false
  - id: D2
    description: "Grant and revoke dialogs use the exact UI-SPEC copy and the correct confirm colour"
    requirement: PERM-01
    verification:
      - kind: automated_ui
        ref: "app/test/admin_permissions_screen_test.dart#revoking schedule uses the exact UI-SPEC copy and a destructive Block"
        status: pass
      - kind: automated_ui
        ref: "app/test/admin_permissions_screen_test.dart#revoking exams uses the exact UI-SPEC copy"
        status: pass
    human_judgment: false
  - id: D3
    description: "No optimistic switch value survives a failed save; the row is disabled in flight; a 403 renders no teacher data"
    requirement: PERM-02
    verification:
      - kind: automated_ui
        ref: "app/test/admin_permissions_screen_test.dart#a failed save reverts the switch and shows the Dismissable action error"
        status: pass
      - kind: automated_ui
        ref: "app/test/admin_permissions_screen_test.dart#while the PATCH is in flight both row switches are disabled with a 16dp indicator"
        status: pass
      - kind: automated_ui
        ref: "app/test/admin_permissions_screen_test.dart#a 403 renders the fail-closed copy and zero teacher rows"
        status: pass
    human_judgment: false
  - id: D4
    description: "Admin browses the audit log with staged filters, exact query parameters, cursor pagination and both empty states"
    requirement: AUDT-02
    verification:
      - kind: automated_ui
        ref: "app/test/audit_log_screen_test.dart#filters are staged and applied on Apply filters with the exact query"
        status: pass
      - kind: automated_ui
        ref: "app/test/audit_log_screen_test.dart#Load more appends the cursor page and disappears at has_more false"
        status: pass
      - kind: automated_ui
        ref: "app/test/audit_log_screen_test.dart#no filters renders the no-entries empty state"
        status: pass
      - kind: automated_ui
        ref: "app/test/audit_log_screen_test.dart#active filters with no matches render the no-match copy and a Clear action"
        status: pass
    human_judgment: false
  - id: D5
    description: "Audit entries render newest first with the specified local timestamp pattern, a composed Semantics label and both responsive layouts"
    requirement: AUDT-02
    verification:
      - kind: automated_ui
        ref: "app/test/audit_log_screen_test.dart#the first page renders newest first with the caption, header and formatted fields"
        status: pass
      - kind: automated_ui
        ref: "app/test/audit_log_screen_test.dart#narrow layout renders stacked cards with labelled fields and a wrapping summary"
        status: pass
      - kind: automated_ui
        ref: "app/test/audit_log_screen_test.dart#each entry is one composed Semantics label"
        status: pass
      - kind: unit
        ref: "app/test/audit_log_screen_test.dart#timestamp formatter renders the UI-SPEC pattern for local time"
        status: pass
    human_judgment: false
  - id: D6
    description: "End-of-phase visual UAT: the three backstop rows (long teacher name, long audit values, tile subtitle) and the 600dp breakpoints on a running app"
    verification: []
    human_judgment: true
    rationale: "No visual renderer or Firebase credentials in this environment; the plan assigns these held-out checks to end-of-phase UAT (human_verify_mode: end-of-phase)."

# Metrics
duration: 16min
completed: 2026-12-12
status: complete
---

# Phase 6 Plan 4: Permission Model & Audit Foundation Summary

**Two admin surfaces over the Phase 6 backend: a teacher permission screen whose every flip is a confirmed single-key PATCH with revert-on-failure, and a filterable cursor-paginated audit log with composed accessibility entries, both reached from new Overview admin-tools tiles**

## Performance

- **Duration:** 16 min
- **Started:** 2026-12-12T03:20:24Z
- **Completed:** 2026-12-12T03:36:37Z
- **Tasks:** 2
- **Files modified:** 6 (4 created, 2 modified)

## Accomplishments
- Overview now carries an "Admin tools" section with two tiles that push `PermissionsScreen` and `AuditLogScreen` on the root navigator; the shell's selected section index is untouched (asserted in the widget test).
- The permissions screen lists every teacher with both switches bound to server state, a pluralized caption, the exact UI-SPEC intro/dialog copy, and a 600dp layout switch between stacked and inline switch groups. Granting/blocking opens the matching Allow/destructive Block dialog; the PATCH carries exactly one boolean key; the row's switches are disabled with a 16dp indicator while it resolves; a failed save restores the exact pre-toggle value and shows the Dismissable action banner; a 403 renders the fail-closed copy with no rows.
- The audit screen stages filters locally and applies them only on "Apply filters" (sending exactly the set parameters), rejects From > To with the destructive inline copy while Apply is disabled, hides "Clear filters" until something is set, and clears both staged and applied state. Entries render newest first with a composed Semantics label, local-time `MMM d, yyyy · h:mm a` timestamps, an outcome chip, a fully wrapping summary, and a Load more action that appends the server cursor page with an inline 40dp indicator.
- All copy, keys and states are implemented without a new package: the timestamp/summary formatters and the audit action-code mirror are local.

## Task Commits

Each TDD task produced its RED and GREEN commit atomically:

1. **Task 1 RED: failing tests for admin permission screen and overview tools** - `02dc8a0` (test)
2. **Task 1 GREEN: admin tools tiles and teacher permissions screen** - `82c4aa7` (feat)
3. **Task 2 RED: failing tests for the filterable audit log screen** - `82de188` (test)
4. **Task 2 GREEN: filterable paginated audit log screen** - `312c35d` (feat)

## TDD Gate Compliance

The plan frontmatter is `type: execute`, so no plan-level RED/GREEN gate applies; both tasks carry `tdd="true"` and were run RED→GREEN with captured failure output in `.gsd/tdd-evidence/06-04/` (ignored evidence directory).

| Task | RED | Semantic RED assessment | GREEN |
|------|-----|--------------------------|-------|
| 1 | `task1-red.txt` (exit 1) | Compile failure because `PermissionsScreen`, `AuditLogScreen`, `admin_read_providers.dart` and the fixed-copy constants did not exist. No fixture or syntax fault; the only harness typing error (`<Override>` is not exported by Riverpod 3) was removed during GREEN, exactly as in 06-03. | `82c4aa7` |
| 2 | `task2-red.txt` (exit 1) | `formatAuditTimestamp`/`formatAuditSummary`, `AuditDatePicker` and the `datePicker` parameter were not defined yet. No fixture fault. | `312c35d` |

Post-GREEN verification: `cd app && flutter test test/admin_permissions_screen_test.dart` → 13 pass; `flutter test test/audit_log_screen_test.dart` → 15 pass; the full Flutter suite → 161 pass / 0 fail; `flutter analyze` → no issues.

## Files Created/Modified
- `app/lib/features/admin/admin_read_providers.dart` - teacher projection with default-deny parsing, `AuditActionCodes`, `AuditFilters`, `buildAuditPath`, `AuditEntry`, local timestamp/summary formatters, `AuditLogNotifier` + `auditLogProvider` (cursor accumulation, de-duplication, reset on filter application).
- `app/lib/features/admin/permissions_screen.dart` - the permission management screen with override/revert state, confirm dialogs, in-flight disable, Dismiss/Retry and fail-closed 403.
- `app/lib/features/admin/audit_log_screen.dart` - the audit browse screen with staged filters, date-range validation, responsive table/card entries and pagination.
- `app/lib/features/admin/overview_screen.dart` - "Admin tools" section and the reusable `AdminToolTile` (one-line ellipsized subtitle).
- `app/test/admin_permissions_screen_test.dart` - 13 widget tests over a recording HTTP stub.
- `app/test/audit_log_screen_test.dart` - 15 widget/unit tests over a recording HTTP stub.

## Decisions Made
- A toggle's optimistic value is layered as an override over the provider projection; success replaces the override with the server's merged map, failure restores the previous override map (so an earlier confirmed change is not lost by a later failed one).
- Only the saving row is locked; the UI-SPEC's "both switches in the row" does not freeze the other teacher rows.
- `from` is serialized at the start of the chosen day and `to` at its end, so picking the same day twice still covers the whole day.
- The audit screen renders the filter panel only in the data state; a 403 shows just the fail-closed copy (no panel, no entries).
- Empty-state copy follows the canonical Copywriting Contract table (heading + body) where the UI-SPEC's surface table repeats the heading inside the body.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Placeholder AuditLogScreen created in Task 1**
- **Found during:** Task 1
- **Issue:** Task 1's test asserts that both Overview tiles push their screens, but `AuditLogScreen` is a Task 2 artifact, so the tile target would not compile or settle.
- **Fix:** Task 1 created a minimal `AuditLogScreen` (AppBar + back arrow, empty body); Task 2 replaced the file with the full screen.
- **Files modified:** `app/lib/features/admin/audit_log_screen.dart`
- **Verification:** Both task suites pass; the final file is the complete implementation.
- **Committed in:** `82c4aa7` (placeholder), `312c35d` (final)

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** Sequencing-only; the delivered surface is exactly the planned one. No scope creep.

## Issues Encountered
- The plan's timestamp acceptance asks for "a fixture with a fixed timezone override". No timezone-override dependency exists in this project (and no package was to be added), so the formatter is unit-tested with an already-local `DateTime` (where `toLocal()` is the identity) for the exact pattern, and the widget test compares against the same local formatter for a UTC fixture. The behavior (local-time rendering) is covered; only the test mechanism differs.
- `gsd_run` is not available in this environment, so the STATE.md/ROADMAP.md/REQUIREMENTS.md updates were applied directly following the documented state-command semantics instead of through the SDK verbs.
- Execution note: this project sets `git.branching_strategy = "none"` and the orchestrator dispatched the plan to the main working tree with `SEQUENTIAL=true`, so task commits were made on `master` exactly as the project's prior history. No protected ref was rewritten.

## User Setup Required
- End-of-phase UAT on a running app: verify the three backstop rows (long teacher name, long audit values, tile subtitle) and the 600dp breakpoints, since the automated suite has no visual renderer.

## Known Stubs
None. The Task 1 placeholder screen was replaced by the full implementation in Task 2; no placeholder value flows to the final UI.

## Next Phase Readiness
- Later admin phases (7, 9, 10) can extend `PermissionsScreen`/`AuditLogScreen` and the Overview admin-tools pattern for on-behalf pickers, overrides and broadcasts.
- The audit entry widget with its composed Semantics label is reusable for any future audit surface.
- No blockers; the only unexecuted item is the visual UAT assigned to the end of the phase.

## Self-Check: PASSED

- All six named files exist on disk.
- All four task commits (`02dc8a0`, `82c4aa7`, `82de188`, `312c35d`) are ancestors of HEAD.
