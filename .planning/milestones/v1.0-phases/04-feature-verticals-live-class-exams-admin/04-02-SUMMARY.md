---
phase: 04-feature-verticals-live-class-exams-admin
plan: 02
subsystem: ui
tags: [flutter, riverpod, navigation, adaptive-shell, admin, material3, tdd]
requires:
  - phase: 04-01
    provides: "Bearer ApiClient, adminDashboardProvider and the admin Overview with three metric cards"
  - phase: 03-02
    provides: "AdaptiveShell navigation at the 600/840dp breakpoints and the role rebuild that keeps claims refresh authoritative"
provides:
  - "roleSectionProvider — writable, observable UX-only selected destination index"
  - "AdaptiveShell.onSectionChanged callback that fires for role destinations and never for Sign out"
  - "RoleRouter wiring that publishes the section index for all three roles"
  - "AdminDashboard bodies: Overview metric cards at index 3; shared EmptyState + heading for Users/Classes/Products"
  - "navigation_sections_test.dart — 9 runnable tests covering the seam, breakpoints and every admin section"
affects:
  - "04-03 Admin account CRUD (replaces the Users placeholder)"
  - "04-04 Admin class management (replaces the Classes placeholder)"
  - "04-04 product assignment (replaces the Products placeholder)"
  - "All later Phase 4 plans that add role destinations"
actuals:
  tokens: 5034
  tasks: 2
  commits: 6
tech-stack:
  added: []
  patterns:
    - "Riverpod 3 legacy StateProvider imported from package:flutter_riverpod/legacy.dart"
    - "One optional shell callback publishes local UX state; the dashboard watches it without a second navigation surface"
key-files:
  created:
    - app/lib/core/routing/section_provider.dart
    - app/test/navigation_sections_test.dart
  modified:
    - app/lib/core/routing/adaptive_shell.dart
    - app/lib/core/routing/app_router.dart
    - app/lib/features/dashboard/admin_dashboard.dart
key-decisions:
  - "The section index is UX state only (T-04-04); requireRole and Firestore rules remain the authority, so a forged index reveals no privileged data"
  - "AdaptiveShell gained exactly one optional callback; its 600/840dp breakpoints, #0D47A1 indicator, 48x48dp glyphs and sign-out confirmation were left untouched"
  - "The trailing Sign out destination returns before _select, so it can never write the section provider"
  - "AdminDashboard keeps the multiPane Row shape: the first pane renders the selected section, the second keeps the shared EmptyState; Overview therefore renders its three cards exactly once at every width"
  - "StateProvider comes from flutter_riverpod/legacy.dart in Riverpod 3.5.0; no new package was added"
  - "No notification-center destination was introduced (NOTF-01 deferred to v2, A-UI-NOTIF-CENTER)"
patterns-established:
  - "Shell callback -> StateProvider -> ConsumerWidget body: one section seam, no nested Navigator or router dependency"
  - "Placeholder sections use the shared EmptyState with a section heading, never a blank container"
requirements-completed: [ADMIN-04]
coverage:
  - id: D1
    description: "roleSectionProvider holds the selected index and can be written/read without a BuildContext"
    requirement: ADMIN-04
    verification:
      - kind: unit
        ref: "app/test/navigation_sections_test.dart#roleSectionProvider is writable and observable without a BuildContext"
        status: pass
    human_judgment: false
  - id: D2
    description: "AdaptiveShell publishes role taps only; Sign out stays a confirmation and the breakpoints, accent indicator and 48x48 targets are unchanged"
    requirement: ADMIN-04
    verification:
      - kind: automated_ui
        ref: "app/test/navigation_sections_test.dart#compact role taps report their index; Sign out reports none"
        status: pass
      - kind: automated_ui
        ref: "app/test/navigation_sections_test.dart#rail role taps report their index; Sign out reports none"
        status: pass
      - kind: automated_ui
        ref: "app/test/navigation_sections_test.dart#600/840dp breakpoints and sign-out confirmation are unchanged"
        status: pass
      - kind: automated_ui
        ref: "app/test/navigation_sections_test.dart#selected indicator stays accent and glyphs stay 48x48"
        status: pass
    human_judgment: false
  - id: D3
    description: "RoleRouter writes the section provider from the selected destination for admin, teacher and student"
    requirement: ADMIN-04
    verification:
      - kind: automated_ui
        ref: "app/test/navigation_sections_test.dart#Overview renders the three metric cards at both breakpoints"
        status: pass
    human_judgment: false
  - id: D4
    description: "Overview shows the three Plan 01 metric cards; Users/Classes/Products show the shared EmptyState with a matching heading at 599/600/840/1100dp"
    requirement: ADMIN-04
    verification:
      - kind: automated_ui
        ref: "app/test/navigation_sections_test.dart#Overview renders the three metric cards at both breakpoints"
        status: pass
      - kind: automated_ui
        ref: "app/test/navigation_sections_test.dart#each placeholder destination shows the shared EmptyState"
        status: pass
    human_judgment: false
  - id: D5
    description: "Teacher and student dashboards render unchanged and sign-out leaves the visible admin section in place"
    requirement: ADMIN-04
    verification:
      - kind: automated_ui
        ref: "app/test/navigation_sections_test.dart#teacher and student dashboards still render their content"
        status: pass
      - kind: automated_ui
        ref: "app/test/navigation_sections_test.dart#sign-out confirmation never changes the visible section"
        status: pass
    human_judgment: false
  - id: D6
    description: "Visual confirmation of the selected indicator, 48dp hit regions and sign-out dialog on real phone and desktop widths"
    requirement: ADMIN-04
    verification: []
    human_judgment: true
    rationale: "Widget tests assert the theme token and constraints, but the plan's end-of-phase UAT asks a human to switch every destination at phone and desktop widths and confirm the rendered result."
duration: 9min
completed: 2026-11-27
status: complete
plan_head_before: cbb3da75dee349f3519ab5e16fa84928412fd8e0
plan_head_after: d267a7ab5f95c3746a606d3bc3bf07f125437973
---

# Phase 04: Feature Verticals — Live Class, Exams & Admin — Plan 02 Summary

**AdaptiveShell now publishes a Riverpod section index so admin destinations switch between the Plan 01 metric cards and shared EmptyState placeholders at 599/600/840/1100dp while Sign out remains a confirmation**

## Performance

- **Duration:** 9 min
- **Started:** 2026-11-27T07:23:18Z
- **Completed:** 2026-11-27T07:33:06Z
- **Tasks:** 2/2
- **Files modified:** 5 (2 created, 3 modified)
- **Production commits:** 6 (4 `test`/RED + harness commits and 2 `feat`/GREEN commits across two TDD cycles — see Task Commits)

## Accomplishments

- Added `roleSectionProvider`, a writable/observable `StateProvider<int>` with no BuildContext dependency; Riverpod 3.5.0 exposes it through `flutter_riverpod/legacy.dart`.
- Gave `AdaptiveShell` an optional `onSectionChanged` callback invoked only from `_select` for role destinations. The trailing Sign out destination returns early into the existing confirmation, so it never changes the index.
- Wired `RoleRouter` so all three role shells publish the selected index; no nested Navigator, router package or second navigation surface was added, preserving D-06 claims-refresh rebuilds.
- Converted `AdminDashboard` to a `ConsumerWidget`: Overview (index 3) renders the three Plan 01 metric cards exactly once at every width; Users/Classes/Products render a section heading plus the shared `EmptyState`. The multiPane Row shape and `roleLabel` are intact.
- Shipped `app/test/navigation_sections_test.dart`: 9 tests covering provider observability, role-only callbacks, unchanged breakpoints/indicator/hit regions, every admin section at 599/600/840/1100dp, unchanged teacher/student bodies, and sign-out non-interference. Full suite 45/45 green; `flutter analyze` clean; `firestore.rules` `if true` baseline still 0.

## Task Commits

Each task followed RED -> GREEN. Hooks ran normally; `--no-verify` was never used.

**Task 1: Add a section-selection seam to AdaptiveShell**

1. `4968233` — `test(04-02): add failing tests for the section-selection seam` (RED; compile-failure on missing `roleSectionProvider` / `onSectionChanged`)
2. `ca18d86` — `feat(04-02): add section-selection seam to AdaptiveShell` (GREEN; 5/5 seam tests pass)

**Task 2: Render role sections from the selected destination**

3. `42cea83` — `test(04-02): add failing tests for role section rendering` (RED; 3 targeted assertion failures: no metric cards, no section heading, section changed on sign-out)
4. `f522082` — `test(04-02): read the section provider from the router element` (harness fix: `ProviderScope.containerOf` needs a descendant context)
5. `b0284f7` — `feat(04-02): render role sections from the selected destination` (GREEN; 9/9 tests pass)
6. `d267a7a` — `test(04-02): cover section switching at exact 600dp and 840dp` (must-have coverage; 9/9 still pass)

No REFACTOR commit was needed — both GREEN implementations were already minimal.

**Plan metadata:** `docs(04-02): complete ...` closes this plan separately.

## TDD Gate Compliance

| Task | RED | GREEN | REFACTOR | Result |
|------|-----|-------|----------|--------|
| 1 | `4968233` (missing API, compile failure) | `ca18d86` | — | Pass |
| 2 | `42cea83` (assertion failures on missing bodies) | `b0284f7` | — | Pass |

`workflow.tdd_mode` is false for this project; both tasks nevertheless carry `tdd="true"` and the RED -> GREEN ancestry contract was kept. RED evidence for both cycles is in the ignored `.gsd/tdd-evidence/04-02/` directory.

## Files Created/Modified

- `app/lib/core/routing/section_provider.dart` — created: UX-only `roleSectionProvider` (legacy `StateProvider`).
- `app/test/navigation_sections_test.dart` — created: 9 navigation/section tests with a stub `http.Client` and `authStateProvider` override; no Firebase or credentials.
- `app/lib/core/routing/adaptive_shell.dart` — added optional `onSectionChanged`, called from `_select` only.
- `app/lib/core/routing/app_router.dart` — imported the provider and passed the callback from RoleRouter for admin/teacher/student.
- `app/lib/features/dashboard/admin_dashboard.dart` — watches the provider; four section bodies with unchanged multiPane layout.

## Decisions Made

- The section index is deliberately non-authoritative (T-04-04: accept). A forged index only selects which local body renders; server `requireRole` and Firestore rules remain the authority.
- `StateProvider` is imported from `package:flutter_riverpod/legacy.dart` because Riverpod 3.5.0 no longer exports it from `flutter_riverpod.dart`. No package was added or upgraded.
- The multiPane Row keeps two panes; the selected section body occupies the first and the second retains the shared `EmptyState`. This avoids duplicating the three Overview cards at 840dp while preserving the original layout shape.
- Section headings are declared locally in `AdminDashboard` because importing `app_router.dart` back would create a cycle; they mirror `kAdminDestinations` labels verbatim.
- No notification-center entry was added: NOTF-01 remains a v2 item (A-UI-NOTIF-CENTER).

## Known Stubs

These placeholders are intentional and explicitly assigned to later plans by the approved plan; they are also recorded as open entries in `.planning/WINDOWS.md`.

| File | Line | Stub | Resolved by |
|------|------|------|-------------|
| `app/lib/features/dashboard/admin_dashboard.dart` | 49 | Users section renders the shared EmptyState until account CRUD lands | 04-03 (admin account CRUD) |
| `app/lib/features/dashboard/admin_dashboard.dart` | 49 | Classes section renders the shared EmptyState until class management lands | 04-04 (admin class management) |
| `app/lib/features/dashboard/admin_dashboard.dart` | 49 | Products section renders the shared EmptyState until product assignment lands | 04-04 (product assignment) |

## Deviations from Plan

None - plan executed as written. The `flutter_riverpod/legacy.dart` import and the multiPane first-pane/second-pane split are implementation details that preserve the plan's stated constraints, not scope changes.

**Total deviations:** 0 auto-fixed. **Impact on plan:** None.

## Issues Encountered

- The plan's verify command `flutter test app/test/navigation_sections_test.dart` assumes the pubspec is at the repository root. In this repo it lives in `app/`, so the verified command was `flutter test test/navigation_sections_test.dart` from `/home/oncehuman/Ashish/teaching_app/app` with Flutter 3.50.1 (same toolchain and file as 04-01).
- Task 1's RED is a Dart compile failure on the missing API rather than an assertion failure; that is the expected static-language form when the test names symbols the implementation has not created yet. Task 2's RED is three genuine assertion failures on the missing bodies, captured in `.gsd/tdd-evidence/04-02/`.
- One harness correction was needed during Task 2 GREEN: `ProviderScope.containerOf` must be called with a descendant element (`RoleRouter`), not the `ProviderScope` element itself.

## User Setup Required

None. No credentials, network calls or new packages were involved.

## Next Phase Readiness

- Every role destination now has a single section seam; Plans 03/04 can replace the three admin placeholders without adding navigation.
- Outstanding end-of-phase UAT: visually switch every destination at phone and desktop widths and confirm the #0D47A1 indicator, 48dp hit regions and sign-out confirmation (deliverable D6).
- The three placeholder sections remain tracked as open WINDOWS.md entries until their owning plans replace them.

## Verification Log

- `flutter test test/navigation_sections_test.dart` (from `app/`) — 9/9 pass.
- `flutter test` (full suite, from `app/`) — 45/45 pass.
- `flutter analyze` (from `app/`) — No issues found.
- `grep -v '^#' firestore.rules | grep -ci 'if true'` — 0 (unchanged baseline; this plan does not touch rules).
- Accent token `AppTheme.accent` = `Color(0xFF0D47A1)`; no notification-center destination found in routing or admin dashboard sources.

---
*Phase: 04-feature-verticals-live-class-exams-admin*
*Completed: 2026-11-27*

## Self-Check: PASSED

- All 6 files created/modified by this plan exist on disk (5 source/test + this SUMMARY).
- All 6 production commits (`4968233`, `ca18d86`, `42cea83`, `f522082`, `b0284f7`, `d267a7a`) are ancestors of HEAD.
- Focused suite 9/9, full suite 45/45, `flutter analyze` clean, `if true` baseline 0.
- Measured `git rev-list cbb3da75..d267a7a --count` = 6, matching the frontmatter `commits: 6`.
