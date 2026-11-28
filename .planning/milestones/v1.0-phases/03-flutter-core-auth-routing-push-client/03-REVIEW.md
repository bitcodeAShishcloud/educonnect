---
phase: 03-flutter-core-auth-routing-push-client
reviewed: 2026-11-25T06:33:47Z
depth: standard
files_reviewed: 28
files_reviewed_list:
  - app/lib/core/auth/auth_gate.dart
  - app/lib/core/auth/auth_providers.dart
  - app/lib/core/notifications/desktop_notice.dart
  - app/lib/core/notifications/local_platform.dart
  - app/lib/core/notifications/notification_service.dart
  - app/lib/core/routing/adaptive_shell.dart
  - app/lib/core/routing/app_router.dart
  - app/lib/core/theme/app_theme.dart
  - app/lib/features/auth/enable_notifications_button.dart
  - app/lib/features/auth/sign_in_screen.dart
  - app/lib/features/dashboard/admin_dashboard.dart
  - app/lib/features/dashboard/student_dashboard.dart
  - app/lib/features/dashboard/teacher_dashboard.dart
  - app/lib/main.dart
  - app/lib/shared/widgets/empty_state.dart
  - app/lib/shared/widgets/error_banner.dart
  - app/lib/shared/widgets/permission_note.dart
  - app/test/adaptive_shell_test.dart
  - app/test/auth_flow_test.dart
  - app/test/claims_refresh_test.dart
  - app/test/desktop_notifications_test.dart
  - app/test/notification_permission_test.dart
  - app/web/firebase-messaging-sw.js
  - app/web/icons/README.md
  - app/web/index.html
  - app/web/manifest.json
  - firestore.rules
  - functions/test/integration/notification-events.integration.test.js
findings:
  critical: 2
  warning: 3
  info: 2
  total: 7
  necessity: 0
status: issues_found
---

# Phase 03: Code Review Report

**Reviewed:** 2026-11-25T06:33:47Z
**Depth:** standard
**Files Reviewed:** 28
**Status:** issues_found

## Summary

Reviewed all 28 Phase 3 files at standard depth, and cross-checked the called-but-out-of-scope seams they depend on (`claims_refresh_observer.dart`, `token_refresh_hook.dart`, `foreground_toast.dart`, `push_platform.dart`, `firebase_options.dart`, `functions/src/services/notificationService.js`, `functions/src/middleware.js`, `firestore.indexes.json`, and `03-UI-SPEC.md`).

The core security posture is sound: roles are decoded only from a signed Firebase claim, `getIdToken(true)`/`getIdTokenResult(true)` are forced, the client allow-list matches `middleware.js:10`, Firestore Rules read the token claim rather than document data, `notification_events` is recipient-only and server-written with a strict field whitelist, logout removes the exact remembered token via `arrayRemove`, VAPID is read from `--dart-define`, and no credentials are committed (all config values are `PLACEHOLDER_*` / `demo-educonnect`). The desktop limitation is documented in-app and in the README.

Two blocking defects were found. The claims-refresh re-route that AUTH-03 exists to deliver does not actually happen because a `Navigator` caches its initial route, and the desktop fallback query needs a composite Firestore index that is not declared while its listener errors are silently swallowed. Three warnings cover the permission-gesture contradiction, contradictory desktop copy, and a fail-to-no-role path on transient refresh failure. The Wave 0 test scaffolds assert constants only, which is why the re-route defect is currently uncovered.

## Narrative Findings (AI reviewer)

## Critical Issues

### CR-01: Claims refresh never re-routes — `RoleRouter`'s `Navigator` caches the initial route

**File:** `app/lib/core/routing/app_router.dart:141-150` (also `app/lib/core/auth/auth_gate.dart:70-75`, `app/lib/core/auth/auth_providers.dart:50-60`)
**Issue:** `RoleRouter.build` returns a `Navigator` whose `onGenerateRoute` closure captures `resolved` at creation time. `Navigator.onGenerateRoute` is invoked only to build the *initial* route; it is not re-invoked when the parent rebuilds. When `refreshRole()` invalidates `roleProvider`, `AuthGate` rebuilds and passes a new `role` to the *same* `RoleRouter` instance (same widget type, no key), and Flutter preserves that instance's `NavigatorState`. The existing `MaterialPageRoute.builder` therefore keeps returning the **old** role's dashboard. A promoted or demoted user keeps seeing the previous role's shell after foreground resume — the exact behaviour AUTH-03 / T-03-06 exists to prevent. The comment at `auth_providers.dart:45-49` ("re-routes with no manual sign-out") is not true in practice. No test covers this because `claims_refresh_test.dart` asserts constants only.

**Fix:** There is no navigation stack in Phase 3, so remove the nested `Navigator` and rebuild the destination directly from the current role:
```dart
@override
Widget build(BuildContext context, WidgetRef ref) {
  final resolved = role ?? ref.watch(roleProvider).value;
  // No navigation stack in Phase 3: rebuild the destination so a forced
  // claims refresh actually swaps the role shell.
  return _destinationFor(resolved);
}
```
If the `Navigator` must stay, key it on the role so a role change disposes and recreates it: `Navigator(key: ValueKey(resolved), onGenerateRoute: ...)`.

### CR-02: Desktop `notification_events` query lacks a required composite index and silently swallows its failure

**File:** `app/lib/core/notifications/local_platform.dart:81-93`, `firestore.indexes.json:1-13`
**Issue:** `start()` issues `.where('recipient_uids', arrayContains: uid).orderBy('created_at', descending: true)`. Firestore requires a **composite index** combining `ARRAY_CONTAINS` on `recipient_uids` with `DESCENDING` order on `created_at`. `firestore.indexes.json` declares only an unrelated `submissions` index. In a deployed project the listener fails with `FAILED_PRECONDITION (requires index)`, and the `onError: (Object _) {}` callback at line 89-93 discards the error, so the entire desktop fallback silently delivers nothing — the "honest fallback" becomes a no-op while the UI still shows a `DesktopNotice`. Emulator-based UAT can mask this because the emulator may auto-serve the query.

**Fix:** Add the index and make the listener failure observable:
```json
{
  "collectionGroup": "notification_events",
  "queryScope": "COLLECTION",
  "fields": [
    { "fieldPath": "recipient_uids", "arrayConfig": "CONTAINS" },
    { "fieldPath": "created_at", "order": "DESCENDING" }
  ]
}
```
and deploy it (`firebase deploy --only firestore:indexes`). Replace the empty `onError` with at least structured logging (or an error state surfaced to the UI) so a failed listener is not indistinguishable from "no notifications".

## Warnings

### WR-01: Auto-register on sign-in issues the FCM permission prompt outside a dedicated user gesture

**File:** `app/lib/core/auth/auth_gate.dart:62`, `app/lib/core/notifications/push_platform.dart:66`
**Issue:** `EnableNotificationsButton` exists specifically because "iOS 16.4+ Home-Screen web push requires a dedicated user gesture, so permission is NEVER requested from the Sign In gesture" (`enable_notifications_button.dart:2-4`, plan 03-03 A-RESEARCH-A7 / T-03-09: "Do not move permission prompting into the sign-in gesture"). But `AuthGate`'s listener calls `unawaited(notificationService.register(user.uid))` on every sign-in, and `PushPlatform.register` immediately calls `_fcm.requestPermission()`. So the prompt fires automatically right after sign-in, outside the dedicated button's gesture. On iOS Home-Screen PWA the prompt is ignored/denied; on all platforms the user gets an unsolicited permission request before they have chosen anything.

**Fix:** Remove the automatic `register` from the sign-in branch of `AuthGate` and make the dedicated button the only registration entry point. Keep `unregister` on sign-out / account switch for cleanup (it is a no-op when no token was registered), e.g.:
```dart
if (user == null) {
  if (previousUser != null) unawaited(notificationService.unregister(previousUser.uid));
  return;
}
if (previousUser?.uid != user.uid && previousUser != null) {
  unawaited(notificationService.unregister(previousUser.uid));
}
// No register() here: permission requires the dedicated user gesture.
```

### WR-02: Contradictory desktop notification copy — "not available" vs "only while the app is open"

**File:** `app/lib/shared/widgets/permission_note.dart:23-25`, `app/lib/features/dashboard/student_dashboard.dart:71-74`, `app/lib/core/routing/adaptive_shell.dart:113-120`
**Issue:** On desktop `notificationService.isSupported` is false, so `StudentDashboard` passes `unavailable: true` and `PermissionNote` renders "Notifications are not available on this device." At the same time `AdaptiveShell._decoratedBody` appends `DesktopNotice`, which says "Notifications on desktop work only while the app is open." Both are visible at once in the student dashboard, giving mutually contradictory guidance: one says notifications do not exist, the other says they do (with a limitation). This undercuts the "honest desktop push limitation" requirement.

**Fix:** Do not render the `unavailable` `PermissionNote` on the desktop fallback path (the `DesktopNotice` already covers it), or align the copy, e.g. change the unavailable message to "Desktop notifications work only while the app is open." so the two notes agree. Gate the note with `!notificationService.isDesktopFallback` in `StudentDashboard`.

### WR-03: Double forced token fetch drops a valid role to no-role on transient failure

**File:** `app/lib/core/auth/auth_providers.dart:19-31, 50-60`
**Issue:** `refreshRole()` forces `getIdToken(true)`, then invalidates `roleProvider`, whose `_resolveRole()` forces a **second** network fetch via `getIdTokenResult(true)`. If either forced fetch fails (offline / transient network error), `_resolveRole()`'s `on Object` branch returns `null`, `AuthGate` sees `signedIn` with a null role, and renders the perpetual 40dp pending state until a later lifecycle resume succeeds. A validly signed-in user with a usable cached token is stranded with no role and no retry. Two forced refreshes per resume are also redundant.

**Fix:** Force exactly once and make the decoder tolerant of a cached token:
```dart
Future<String?> _resolveRole() async {
  final user = FirebaseAuth.instance.currentUser;
  if (user == null) return null;
  try {
    final result = await user.getIdTokenResult(); // non-forced
    final Object? claim = result.claims?['role'];
    if (claim is String && allowedRoles.contains(claim)) return claim;
  } on Object {
    return null;
  }
  return null;
}
```
Keep the single forced `getIdToken(true)` in `refreshRole()` as the only network-refresh trigger, and consider retaining the last role on a fetch failure rather than returning `null` (fail-closed is preserved server-side by Rules/`requireRole`, so a cached client role cannot grant access).

## Info

### IN-01: Accent color used outside the UI-SPEC reserved set

**File:** `app/lib/features/auth/enable_notifications_button.dart:47-51`, `app/lib/shared/widgets/permission_note.dart:36`
**Issue:** `03-UI-SPEC.md:70,73` reserves `#0D47A1` for the Sign In fill, selected nav indicator/icon, focused field border/cursor, primary dialog action and progress indicator, and states it is "not used for body text, headings, dividers, or decorative fills." `EnableNotificationsButton` paints its `FilledButton.icon` with the accent (making a deliberately secondary control read as a second primary CTA), and `PermissionNote` tints its info icon with the accent even though `desktop_notice.dart:6-7` explicitly keeps informational copy accent-free. Role identity and non-blocking notes are supposed to stay within the 60/30/10 split.

**Fix:** Use the `#E8F0FE` container fill with an accent foreground for the enable button (or an outlined/tonal button), and use a neutral `Colors.black87` / `onSurface` icon in `PermissionNote`.

### IN-02: Wave 0 test scaffolds assert constants, so core refresh behaviour has no coverage

**File:** `app/test/claims_refresh_test.dart:16-44` (also `app/test/adaptive_shell_test.dart:16-43`, `app/test/auth_flow_test.dart:11-33`, `app/test/desktop_notifications_test.dart:18-59`)
**Issue:** Every named case is a `MISSING (toolchain)` comment plus an assertion on a constant (`expect(kCompactBreakpoint, 600)`, `expect(refreshRole, isA<Function>())`, etc.). The assertions cannot fail for any implementation change, which is why CR-01 (claims-refresh re-route) shipped undetected. This is an intentional scaffold, but it provides no regression signal for the central AUTH-03 requirement.

**Fix:** On a toolchain-equipped host, replace the constant assertions with widget/provider tests that pump `ClaimsRefreshObserver` + `AuthGate`, emit `AppLifecycleState.resumed`, and assert the mounted dashboard changes from one role shell to another (this would fail against the current `Navigator` implementation).

---

_Reviewed: 2026-11-25T06:33:47Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
