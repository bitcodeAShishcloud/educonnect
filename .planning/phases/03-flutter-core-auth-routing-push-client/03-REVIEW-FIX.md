---
phase: 03-flutter-core-auth-routing-push-client
fixed_at: 2026-11-25T06:42:44Z
review_path: /home/oncehuman/Ashish/teaching_app/.planning/phases/03-flutter-core-auth-routing-push-client/03-REVIEW.md
iteration: 1
findings_in_scope: 5
fixed: 5
skipped: 0
status: all_fixed
---

# Phase 03: Code Review Fix Report

**Fixed at:** 2026-11-25T06:42:44Z
**Source review:** `/home/oncehuman/Ashish/teaching_app/.planning/phases/03-flutter-core-auth-routing-push-client/03-REVIEW.md`
**Iteration:** 1

**Summary:**
- Findings in scope: 5 (CR-01, CR-02, WR-01, WR-02, WR-03) — `fix_scope: critical_warning`
- Fixed: 5
- Skipped: 0
- Out of scope, left untouched in REVIEW.md: IN-01, IN-02

All fixes were applied and committed **sequentially on the main working tree** (`workflow.use_worktrees: false`, root `/home/oncehuman/Ashish/teaching_app`). Every commit used the normal GSD commit path with pre-commit hooks enabled (no `--no-verify`). Pre-existing uncommitted `.planning/` changes (config, state, research cache) were left untouched and are not part of any fix commit. No credentials were created, modified, or committed.

## Fixed Issues

### CR-01: Claims refresh never re-routes — `RoleRouter`'s `Navigator` caches the initial route

**Files modified:** `app/lib/core/routing/app_router.dart`
**Commit:** `98de543`
**Applied fix:** Removed the nested `Navigator`/`onGenerateRoute`/`MaterialPageRoute` wrapper. `RoleRouter.build` now returns `_destinationFor(resolved)` directly, so an invalidated `roleProvider` rebuilds the role shell from the current claim instead of retaining the initial route's dashboard. All three role branches and the `NoRoleView` fallback are unchanged. The stale "plain Navigator branch" header comment was corrected.
**Verification status:** `fixed: requires human verification` — logic change (navigation re-route). Dart widget/provider tests are not runnable here (no Flutter/Dart toolchain); an end-of-phase UAT host should pump `AuthGate`/`RoleRouter`, force a role change, and assert the mounted dashboard swaps (this is the IN-02 gap).

### CR-02: Desktop `notification_events` query lacks a required composite index and silently swallows its failure

**Files modified:** `firestore.indexes.json`, `app/lib/core/notifications/local_platform.dart`
**Commit:** `1e44aaf`
**Applied fix:** Declared the missing composite index on `notification_events` (`recipient_uids` `CONTAINS` + `created_at` `DESCENDING`, `COLLECTION` scope), matching the listener query and the backend's server-written fields. Replaced the empty `onError: (Object _) {}` with a structured `dart:developer` log named `educonnect.desktop` carrying the error and stack trace, so a failed listener is observable without crashing the UI. The existing `submissions` index and the query/presentation path are unchanged.
**Verification status:** `fixed` — JSON parses and the index fields were asserted; Dart source assertions passed. **Operator follow-up:** the index must be deployed with `firebase deploy --only firestore:indexes` by an account with Firebase credentials; none are available in this environment, so no deploy was attempted.

### WR-01: Auto-register on sign-in issues the FCM permission prompt outside a dedicated user gesture

**Files modified:** `app/lib/core/auth/auth_gate.dart`, `app/lib/core/notifications/notification_service.dart`
**Commit:** `e1ca63e`
**Applied fix:** Removed `notificationService.register(user.uid)` from the `AuthGate` auth-state listener so no FCM permission prompt fires on sign-in. Added `NotificationService.startDesktopListener(uid)`, a permission-free seam that calls only `LocalPlatform.start(uid)` (a no-op on mobile/Web), and invoke it on sign-in/account switch. This preserves the desktop Firestore listener — the reviewer's blunt "remove register" suggestion would have disabled the entire desktop fallback because `EnableNotificationsButton` is disabled on desktop. `unregister` on sign-out and account switch is unchanged; the dedicated button remains the sole FCM `register()` entry point.
**Verification status:** `fixed: requires human verification` — behaviour/flow change. Source assertions confirm no auto `register()` in `AuthGate`, both `unregister` paths intact, the new seam never reaches FCM, and the button still registers on tap. A toolchain host should confirm no permission dialog appears during sign-in.

### WR-02: Contradictory desktop notification copy — "not available" vs "only while the app is open"

**Files modified:** `app/lib/features/dashboard/student_dashboard.dart`
**Commit:** `8ea5429`
**Applied fix:** Gated `PermissionNote.unavailable` with `!notificationService.isDesktopFallback && !notificationService.isSupported`, so the "Notifications are not available on this device" note no longer renders on desktop, where `AdaptiveShell` already shows `DesktopNotice` with the honest "only while the app is open" limitation. The copy in `permission_note.dart` was intentionally left unchanged so non-desktop unsupported platforms still get accurate "not available" guidance.
**Verification status:** `fixed` — trivial flag gating, verified by source assertions.

### WR-03: Double forced token fetch drops a valid role to no-role on transient failure

**Files modified:** `app/lib/core/auth/auth_providers.dart`
**Commit:** `a7d4ec7`
**Applied fix:** `_resolveRole()` now uses a non-forced cached `getIdTokenResult()`; the single forced `getIdToken(true)` remains only in `refreshRole()`, eliminating the redundant second network fetch. Added `_lastResolvedRole` retention: a successful read with a valid allow-listed claim updates it, a successful read with no/invalid claim clears it (fail closed), a transient read failure keeps the last valid role instead of hanging in the perpetual pending state, and sign-out clears it. Authorization stays server-enforced (Firestore Rules / `requireRole`), so a cached client role grants nothing. Doc comments were updated to match the new single-forced-fetch flow.
**Verification status:** `fixed: requires human verification` — bad-state-handling/algorithm change. Source assertions confirm exactly one forced code fetch, no `getIdTokenResult(true)`, and the retention/clear branches. A toolchain host should exercise offline/forced-refresh transitions and promotion/demotion.

## Verification

**Where gates ran:** all checks ran in the **main checkout** at `/home/oncehuman/Ashish/teaching_app` (`workflow.use_worktrees: false` — no isolated worktree was created). `workflow.use_worktrees: false` was read from `.planning/config.json`.

- **After each of the 5 fixes:** `cd functions && npm test` — 27/27 passing, 0 failures (baseline was also 27/27). Re-run once more at the end: 27/27 passing.
- **Tier 1 (mandatory):** re-read every modified section after each edit; fix text present and surrounding code intact.
- **Tier 2:** `firestore.indexes.json` parsed with `JSON.parse` (plus field-level assertions); Dart files checked with targeted Node source assertions (no Dart analyzer available).
- **Tier 3 / not runnable:** Flutter/Dart are absent (`flutter`, `dart` not on PATH), so `flutter test` / `dart analyze` and the Wave 0 widget/provider scaffolds were not run — they remain end-of-phase UAT items on a toolchain host (see IN-02).
- **Emulator integration:** not run and not relevant to these changes. The Firestore CLI is not on PATH; index declarations are not enforced by the emulator, and no backend (`functions/src`) or `firestore.rules` behaviour was changed. The existing `notification-events.integration.test.js` contract is unaffected.
- **Final hygiene:** `git diff HEAD~5 HEAD` contains only the 7 intended source files; credential-literal scan found none; `git status` shows only the pre-existing uncommitted `.planning/` files (untouched).

## Skipped Issues

None — all 5 in-scope findings were applied.

---

_Fixed: 2026-11-25T06:42:44Z_
_Fixer: the agent (gsd-code-fixer)_
_Iteration: 1_
