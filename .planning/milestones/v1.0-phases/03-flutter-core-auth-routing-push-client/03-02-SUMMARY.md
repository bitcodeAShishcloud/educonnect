---
phase: 03-flutter-core-auth-routing-push-client
plan: 02
subsystem: auth-ui
tags: [flutter, riverpod, firebase-auth, custom-claims, material3, navigation, adaptive-layout, wave0-tests, dart]
requires:
  - phase: 03-flutter-core-auth-routing-push-client
    provides: "authStateProvider, roleProvider and the refreshRole(Ref) force-refresh seam delivered by 03-01"
provides:
  - "Foreground AppLifecycleState.resumed observer that forces a token refresh and rebuilds the role provider without a sign-out"
  - "Flag-only tokenRefreshRequired response hook for Phase 4 API calls to consume"
  - "Adaptive Material 3 NavigationBar/NavigationRail shell at 600/840dp with 48x48dp hit targets and #0D47A1 selection"
  - "Role-specific destination lists wrapped into all three role branches with no cross-role destination"
  - "Wave 0 named test scaffolds for refresh triggers and adaptive breakpoints"
affects: [03-03, 03-04, phase-4-feature-verticals]
tech-stack:
  added: []
  patterns:
    - "One refreshRole seam with two independent triggers (OS foreground resume and a server response flag) — neither trigger is a role authority"
    - "One adaptive shell owns navigation for every role; dashboards are content-only bodies parameterized by the 840dp multi-pane flag"
    - "Role is re-decoded from a forced ID token on every provider rebuild; no decoded value is cached locally"
key-files:
  created:
    - app/lib/core/auth/claims_refresh_observer.dart
    - app/lib/core/auth/token_refresh_hook.dart
    - app/lib/core/routing/adaptive_shell.dart
    - app/test/claims_refresh_test.dart
    - app/test/adaptive_shell_test.dart
  modified:
    - app/lib/main.dart
    - app/lib/core/auth/auth_providers.dart
    - app/lib/core/routing/app_router.dart
    - app/lib/features/dashboard/student_dashboard.dart
    - app/lib/features/dashboard/teacher_dashboard.dart
    - app/lib/features/dashboard/admin_dashboard.dart
key-decisions:
  - "Foreground resume and tokenRefreshRequired funnel through the same refreshRole(ref); the response body's role/uid fields are ignored so a forged response can never grant a role (D-04, T-03-05)"
  - "The observer never ends the session and never persists a decoded role; a failed forced fetch still invalidates so no stale privileged role stays on screen (T-03-06)"
  - "Adaptive breakpoints are the two locked Material 3 values (600dp, 840dp); no responsive-layout package and no fourth breakpoint"
  - "Selected indicator/icon use only the approved #0D47A1 accent; every destination carries a 48x48dp hit region plus Tooltip and Semantics labels"
  - "Dashboards became content-only so the shell is the single navigation surface; role identity remains in content and labels, not a second palette"
patterns-established:
  - "Two-trigger/one-seam claims propagation: lifecycle observer and response hook both delegate to refreshRole"
  - "Shell-owned navigation with role-specific destination lists defined next to the role router"
  - "Wave 0 named-case scaffolds with explicit MISSING sentinels when the Flutter toolchain is absent"
requirements-completed: [AUTH-03, AUTH-04]
coverage:
  - id: D1
    description: "Foreground resume drives a forced role refresh through refreshRole and rebuilds the signed-in branch without a sign-out"
    requirement: AUTH-03
    verification:
      - kind: other
        ref: "shell: CLAIMS_REFRESH_WIRING_OK + source assertions for WidgetsBindingObserver, AppLifecycleState.resumed, refreshRole, no sign-out and no local cache"
        status: pass
    human_judgment: true
    rationale: "Runtime foreground propagation needs a real Firebase project, a promoted test user and a running app; Flutter/Dart are absent here."
  - id: D2
    description: "tokenRefreshRequired hook consumes only the boolean flag and cannot accept a role from the response"
    requirement: AUTH-03
    verification:
      - kind: other
        ref: "shell: tokenRefreshRequired/refreshRole grep plus source assertion that no role or uid field is read from the response"
        status: pass
    human_judgment: true
    rationale: "The flag-only contract is source-proven, but end-to-end invocation from a Phase 4 HTTP response handler needs a toolchain-equipped host."
  - id: D3
    description: "Adaptive Material 3 shell switches NavigationBar/NavigationRail at 600dp and enables multi-pane at 840dp with 48dp hit targets"
    requirement: AUTH-04
    verification:
      - kind: other
        ref: "shell: ADAPTIVE_SHELL_OK + breakpoint, 48x48, Tooltip/Semantics and accent assertions"
        status: pass
    human_judgment: true
    rationale: "Breakpoint visuals, overflow and hit-region ergonomics require resizing a running app across phone, tablet and desktop widths."
  - id: D4
    description: "Each role branch is wrapped by the shell with 2-5 role-appropriate destinations and no cross-role destination"
    requirement: AUTH-04
    verification:
      - kind: other
        ref: "shell: three AdaptiveShell call sites + role destination-list exclusion assertions + no duplicate nav in dashboard bodies"
        status: pass
    human_judgment: true
    rationale: "Cross-role leakage must be exercised with three provisioned accounts on a running app; static lists only prove construction."
  - id: D5
    description: "refreshRole forces getIdToken(true) and invalidates roleProvider with no shared-preference or file cache"
    requirement: AUTH-03
    verification:
      - kind: other
        ref: "shell: REFRESH_TEST_SCAFFOLD_OK + getIdToken(true) count 2 + invalidate(roleProvider) and no-cache scan"
        status: pass
    human_judgment: false
  - id: D6
    description: "Two Wave 0 scaffolds name all foreground/flag/unknown/race and compact/medium/expanded/tooltip cases"
    requirement: AUTH-04
    verification:
      - kind: other
        ref: "shell: REFRESH_TEST_SCAFFOLD_OK + eight named test() cases + no new package imports"
        status: pass
    human_judgment: true
    rationale: "flutter test is not runnable in this environment; execution is deferred to end-of-phase UAT and recorded in the broken-windows ledger."
actuals:
  tokens: 6988
  tasks: 3
  commits: 3
duration: 4 min
completed: 2026-11-25
status: complete
plan_head_before: a2f85e47a15a3aaf5dffa0edf7df059ad82fcdec
plan_head_after: 306aab93c8571183ad043b2380453be8d8671aa3
---

# Phase 3 Plan 02: Claims Refresh & Adaptive Navigation Summary

**Foreground forced-token refresh with a flag-only response hook, plus a shared Material 3 shell switching NavigationBar/NavigationRail at 600dp and multi-pane at 840dp across all roles**

## Performance

- **Duration:** 4 min
- **Started:** 2026-11-25T04:16:02Z
- **Completed:** 2026-11-25T04:19:57Z
- **Tasks:** 3/3
- **Files modified:** 11 (5 created, 6 modified)

## Accomplishments

- Added `ClaimsRefreshObserver`, a `ConsumerStatefulWidget` with `WidgetsBindingObserver` that reacts only to `AppLifecycleState.resumed` and calls the existing `refreshRole(ref)` seam; it never ends the session and never persists a role.
- Added `handleTokenRefreshRequired(Ref, Map<String, dynamic>?)`: a no-op unless the boolean `tokenRefreshRequired` is exactly `true`, reading no role or uid from the body (T-03-05). Phase 4 API calls consume it; no HTTP client or package was added.
- Mounted the observer above `AuthGate` in `main.dart`, leaving `Firebase.initializeApp` and `ProviderScope` ordering untouched.
- Documented the in-flight rule in `refreshRole`: each call invalidates after its own forced fetch resolves, so the last refresh to complete wins; the failed-fetch path still invalidates rather than leaving a stale privileged role.
- Built `AdaptiveShell` with `LayoutBuilder`: `NavigationBar` below 600dp, `NavigationRail` from 600dp, multi-pane body from 840dp; every glyph gets a 48x48dp hit region plus `Tooltip` and `Semantics`, and the #0D47A1 accent is limited to the selected indicator/icon.
- Wired all three role branches in `app_router.dart` to the shell with separate role-appropriate destination lists (student/teacher 3 each, admin 4) and no cross-role entry.
- Refactored the three dashboards into content-only bodies so there is exactly one navigation surface; each receives the shell's multi-pane flag.
- Committed two Wave 0 scaffolds with four named cases each and honest MISSING sentinels for the absent Flutter toolchain.

## Task Commits

Each task was committed atomically, with hooks enabled (no `--no-verify`):

1. **Task 1 (tracer): Foreground role refresh end-to-end through the existing provider** — `8417994` (feat)
2. **Task 2: Adaptive Material 3 navigation shell with 600/840dp breakpoints** — `dfd1cbd` (feat)
3. **Task 3: Wave 0 refresh/adaptive test scaffolds and provider rebuild assertion** — `306aab9` (test)

**Plan metadata:** the final `docs(03-02)` commit (SUMMARY + STATE + ROADMAP + REQUIREMENTS + WINDOWS ledger).

## Files Created/Modified

- `app/lib/core/auth/claims_refresh_observer.dart` — lifecycle observer, forced refresh on resume only.
- `app/lib/core/auth/token_refresh_hook.dart` — flag-only server response hook; no role authority.
- `app/lib/core/routing/adaptive_shell.dart` — shared shell, breakpoints, hit targets, accent, accessibility.
- `app/lib/main.dart` — observer inserted above `AuthGate`.
- `app/lib/core/auth/auth_providers.dart` — last-completed-refresh and no-cache contract documented on `refreshRole`.
- `app/lib/core/routing/app_router.dart` — role destination lists and shell-wrapped branches.
- `app/lib/features/dashboard/student_dashboard.dart` — content-only, multi-pane aware (modified).
- `app/lib/features/dashboard/teacher_dashboard.dart` — content-only, multi-pane aware (modified).
- `app/lib/features/dashboard/admin_dashboard.dart` — content-only, multi-pane aware (modified).
- `app/test/claims_refresh_test.dart` — four named refresh cases (foreground, flag, unknown role, race).
- `app/test/adaptive_shell_test.dart` — four named breakpoint/accessibility cases.

## Decisions Made

- Followed locked decisions D-01, D-02, D-04, D-06 and D-09 verbatim. No new router, no new package, no fourth breakpoint and no second palette.
- The response hook reads a single boolean and ignores every other field: a compromised response body cannot become a role input (T-03-05).
- The 03-01 dashboards already shipped their own navigation; leaving it in place while adding the shell would have produced two competing navigation surfaces. The shell now owns navigation and the dashboards are content-only (see Deviations).
- No `user_setup` artifact was emitted: this plan adds no external service configuration.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Duplicate navigation surfaces after wrapping role branches**
- **Found during:** Task 2 acceptance-criteria verification.
- **Issue:** The 03-01 dashboards each built their own `NavigationBar`/`NavigationRail`; wrapping them with the new `AdaptiveShell` would have mounted two navigation surfaces and two scaffolds per role, with conflicting selected indices.
- **Fix:** Converted `student_dashboard.dart`, `teacher_dashboard.dart` and `admin_dashboard.dart` to content-only bodies that consume the shell's `multiPane` flag. The shell is now the single owner of AppBar and navigation; role-specific destinations live in `app_router.dart`.
- **Files modified:** the three dashboard files.
- **Verification:** source assertion `PASS dashboards have no duplicate nav`; all three task gates re-run green.
- **Committed in:** `dfd1cbd` (Task 2 commit).

### Tracer feedback gate interpretation

Task 1 is a `type="tracer"` slice whose `<verify>` carries both an `<automated>` gate and a `<human-check>`; the task carries no `gate="blocking-human"`, and the plan's `<verification>` section explicitly says no Flutter command runs here and that foreground propagation is collected as a `<human-check>` for end-of-phase UAT. The automated portion was re-run end-to-end and passed before expansion (`CLAIMS_REFRESH_WIRING_OK`), and the runtime check was recorded as an end-of-phase UAT item rather than halting the plan. This matches the 03-01 precedent; no blocking-human gate was bypassed.

---

**Total deviations:** 1 auto-fixed (Rule 1 bug) + 1 documented tracer-gate interpretation.
**Impact:** No scope creep outside the role branches this task owns; no new dependency, credential, backend or rules change. `firestore.rules`, `functions/` and `app/pubspec.yaml` are untouched.

## Issues Encountered

- Flutter/Dart are not installed, so `flutter analyze`, `flutter test` and device builds cannot run. The Riverpod 3 / Flutter 3.50 API spellings follow the pinned research examples (flagged `[ASSUMED]` there) and must be compiled on a toolchain-equipped host. No build command was invented or emitted as runnable here.
- `gsd_run` / `gsd-tools` are unavailable in this environment, so ROADMAP.md, STATE.md, REQUIREMENTS.md and the broken-windows ledger were updated by direct file edits following the same sequential flow used by 03-01.

## User Setup Required

None. This plan adds no external service configuration, credentials or environment variables.

## Known Stubs

| File | Detail | Resolution |
|------|--------|-----------|
| `app/test/claims_refresh_test.dart` | Wave 0 cases carry MISSING sentinels; `flutter test` not runnable here | Execute on a toolchain-equipped host at end-of-phase UAT |
| `app/test/adaptive_shell_test.dart` | Wave 0 breakpoint cases carry MISSING sentinels | Execute on a toolchain-equipped host at end-of-phase UAT |
| `app/lib/core/routing/adaptive_shell.dart` | Destination selection updates the highlight only; panes still show shared empty-state copy | Feature panes arrive in Phase 4 (feature verticals) |

Recorded in `.planning/WINDOWS.md` alongside the pre-existing stubs.

## Threat Flags

None. All new surface (OS lifecycle trigger, server response flag parsing, role-derived destination selection) is already in the plan's `<threat_model>` register T-03-05, T-03-06, T-03-07 and T-03-SC. No network endpoint, auth path, file-access pattern or schema change was added.

## Next Phase Readiness

- Ready for 03-03 (FCM token lifecycle): the shell and theme are stable, and `handleTokenRefreshRequired` is available for any Phase 4 API response handler.
- Ready for 03-04: the desktop dashboards now accept a multi-pane flag, so the honest native-push limitation note can be placed in the expanded layout.
- Blockers in code: none. Runtime foreground propagation, breakpoint visuals and the widget tests remain end-of-phase UAT items on a toolchain-equipped host.

---
*Phase: 03-flutter-core-auth-routing-push-client*
*Completed: 2026-11-25*

## Self-Check: PASSED

- All 5 created artifacts and 6 modified artifacts exist on disk.
- All three task commits (`8417994`, `dfd1cbd`, `306aab9`) are ancestors of HEAD.
- All three plan-level source gates re-run green: `CLAIMS_REFRESH_WIRING_OK`, `ADAPTIVE_SHELL_OK`, `REFRESH_TEST_SCAFFOLD_OK`.
- `grep -c 'getIdToken(true)' app/lib/core/auth/auth_providers.dart` = 2 (>= 1 required).
- `firestore.rules`, `functions/` and `app/pubspec.yaml` are unchanged in the plan commit range.
