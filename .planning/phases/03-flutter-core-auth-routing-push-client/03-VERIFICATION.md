---
phase: 03-flutter-core-auth-routing-push-client
verified: 2026-11-25T13:10:14Z
status: human_needed
score: 20/29 must-haves verified
covered_files:
  - ".planning/phases/03-flutter-core-auth-routing-push-client/03-01-PLAN.md"
  - ".planning/phases/03-flutter-core-auth-routing-push-client/03-01-SUMMARY.md"
  - ".planning/phases/03-flutter-core-auth-routing-push-client/03-02-PLAN.md"
  - ".planning/phases/03-flutter-core-auth-routing-push-client/03-02-SUMMARY.md"
  - ".planning/phases/03-flutter-core-auth-routing-push-client/03-03-PLAN.md"
  - ".planning/phases/03-flutter-core-auth-routing-push-client/03-03-SUMMARY.md"
  - ".planning/phases/03-flutter-core-auth-routing-push-client/03-04-PLAN.md"
  - ".planning/phases/03-flutter-core-auth-routing-push-client/03-04-SUMMARY.md"
  - "app/lib/core/auth/auth_gate.dart"
  - "app/lib/core/auth/auth_providers.dart"
  - "app/lib/core/auth/claims_refresh_observer.dart"
  - "app/lib/core/auth/token_refresh_hook.dart"
  - "app/lib/core/notifications/desktop_notice.dart"
  - "app/lib/core/notifications/foreground_toast.dart"
  - "app/lib/core/notifications/local_platform.dart"
  - "app/lib/core/notifications/notification_service.dart"
  - "app/lib/core/notifications/push_platform.dart"
  - "app/lib/core/routing/adaptive_shell.dart"
  - "app/lib/core/routing/app_router.dart"
  - "app/lib/core/theme/app_theme.dart"
  - "app/lib/features/auth/enable_notifications_button.dart"
  - "app/lib/features/auth/sign_in_screen.dart"
  - "app/lib/features/dashboard/admin_dashboard.dart"
  - "app/lib/features/dashboard/student_dashboard.dart"
  - "app/lib/features/dashboard/teacher_dashboard.dart"
  - "app/lib/main.dart"
  - "app/lib/shared/widgets/empty_state.dart"
  - "app/lib/shared/widgets/error_banner.dart"
  - "app/lib/shared/widgets/permission_note.dart"
  - "app/test/adaptive_shell_test.dart"
  - "app/test/auth_flow_test.dart"
  - "app/test/claims_refresh_test.dart"
  - "app/test/desktop_notifications_test.dart"
  - "app/test/notification_permission_test.dart"
  - "app/test/notification_service_test.dart"
  - "app/web/firebase-messaging-sw.js"
  - "app/web/icons/README.md"
  - "app/web/index.html"
  - "app/web/manifest.json"
  - "firestore.indexes.json"
  - "firestore.rules"
  - "functions/src/services/notificationService.js"
  - "functions/test/integration/notification-events.integration.test.js"
  - "functions/test/notificationService.test.js"
covered_digest: "v4:sha256:c131530d217683adb3dc31dd160d4b2fe026824f15e8e6136d9a954ff964cd40"
behavior_unverified: 7
overrides_applied: 0
behavior_unverified_items:
  - truth: "SC1: A user can sign in with email/password and is routed to a dashboard showing only that role's data; a student cannot open teacher or admin views."
    test: "With a real Firebase project and three provisioned accounts, sign in as student, teacher and admin; assert only the matching dashboard mounts and a student cannot open teacher/admin views."
    expected: "Each role lands in its own dashboard with role-appropriate destinations; no cross-role widget is ever mounted."
    why_human: "Source wiring and the no-cross-role import checks pass, but runtime Firebase sign-in and claim resolution cannot run here (Flutter/Dart absent) and auth_flow_test.dart asserts only string constants."
  - truth: "SC2: After an admin changes a user's role, the dashboard reflects the new role on next foreground without a manual sign-out (forced getIdToken(true) + Riverpod role rebuild)."
    test: "Promote/demote a test user, background then foreground the app, and assert the mounted dashboard swaps without a sign-out; repeat with a transient/offline forced fetch."
    expected: "The shell re-routes to the new role on resume; a transient fetch failure retains the last valid role, a successful claim-less read clears it (fail closed)."
    why_human: "This is a state-transition/cleanup invariant. The CR-01 and WR-03 fixes are present in source, but claims_refresh_test.dart asserts only constants and no widget/provider test exercises the transition."
  - truth: "SC3: The interface renders in Material 3 with adaptive navigation — bottom bar on phone, navigation rail on desktop/web — across phone, tablet and desktop breakpoints."
    test: "Resize a running app across 599dp, 600dp, 839dp and 840dp on phone/tablet/desktop/Web; inspect the navigation surface, 48x48 targets and accent selection."
    expected: "NavigationBar below 600dp, NavigationRail from 600dp, multi-pane from 840dp, 48x48 hit regions, #0D47A1 selection."
    why_human: "Visual appearance and breakpoint rendering cannot be observed from source; adaptive_shell_test.dart asserts only breakpoint constants."
  - truth: "SC4: On login the app requests permission, registers an FCM token (VAPID on Web) and appends it to fcm_tokens; on logout only the current device's token is removed."
    test: "On a real mobile device and a Web PWA with VAPID, tap the dedicated Enable notifications control, then sign out; inspect users/{uid}.fcm_tokens across two devices."
    expected: "Exactly one token is appended by arrayUnion on register and only the presenting device's exact token is removed by arrayRemove on logout; other devices survive."
    why_human: "Runtime FCM/Firestore integration needs real credentials and a device; notification_service_test.dart asserts only type constants, not the token writes."
  - truth: "SC5: On Web an installable PWA with root-served firebase-messaging-sw.js shows a foreground onMessage toast and supports iOS 16.4+ Home-Screen push; desktop uses Firestore listeners + local notifications with the limitation stated in-app."
    test: "Serve the PWA over HTTPS with real icons and a verified SDK pin; run a Lighthouse installability audit, send background and foreground pushes, and test iOS Home-Screen push; on each desktop target sign in and trigger a known event."
    expected: "PWA installs, background SW shows a notification, foreground toast appears, iOS Home-Screen push works; desktop shows a real local notification for known kinds and states the only-while-open limitation."
    why_human: "Requires HTTPS hosting, human-supplied icon binaries, a real VAPID/config, a verified compat SDK pin, Firebase credentials and desktop devices — none available here."
  - truth: "A rotated token is deduplicated and rewritten through onTokenRefresh, and local token state is cleared on account switch."
    test: "Emit onTokenRefresh twice (same token, then a new token) and switch accounts on a shared device; inspect Firestore writes and in-memory state."
    expected: "Duplicate rotation is ignored, the new token is written before the exact old token is removed, and the previous account's token is cleared on switch."
    why_human: "Rotation is a cleanup/ordering invariant; source is wired correctly but Wave 0 scaffolds do not exercise the stream, and live FCM is unavailable."
  - truth: "At most one foreground toast is shown at a time; the latest notification wins."
    test: "Deliver two foreground messages in quick succession and observe the snack bar/toast."
    expected: "Only one toast is visible and it is the most recent message."
    why_human: "Latest-wins is a state invariant (single slot + ScaffoldMessenger replacement) that no runnable test exercises; Flutter is absent."
human_verification:
  - test: "Toolchain checks on a Flutter-equipped host: run flutter test and dart analyze; replace the constant-only Wave 0 scaffolds in app/test/ with real widget/provider tests that pump AuthGate/RoleRouter, force a role change and assert the dashboard swaps (IN-02)."
    expected: "Dart analyzes cleanly and all tests pass, including a behavioral test that fails against the pre-CR-01 Navigator implementation."
    why_human: "flutter, dart and the Flutter SDK are absent in this environment; no build or test command was invented."
  - test: "Sign-in/role E2E with three provisioned accounts (HV-SC1)."
    expected: "Each role lands only in its own dashboard; a student cannot open teacher or admin views."
    why_human: "Runtime Firebase Auth and claim propagation need a real project and devices."
  - test: "Foreground claims-refresh re-route and transient-failure behavior (HV-SC2 / CR-01 / WR-03)."
    expected: "Promotion/demotion is reflected on resume with no sign-out; offline failure retains the last valid role and a claim-less success clears it."
    why_human: "State transition with no behavioral test; presence of the observer and refresh seam is not runtime evidence."
  - test: "Visual adaptive UI across phone/tablet/desktop/Web breakpoints (HV-SC3)."
    expected: "NavigationBar/NavigationRail/multi-pane switch at 600/840dp with 48x48 targets and #0D47A1 selection; no overflow."
    why_human: "Visual appearance and hit-region ergonomics require a running app."
  - test: "FCM token registration and exact-token logout across two devices (HV-SC4)."
    expected: "arrayUnion on register with Web VAPID; arrayRemove of only the presenting token on logout."
    why_human: "External FCM/Firestore integration and credentials are unavailable here."
  - test: "Token rotation dedupe and account-switch cleanup (HV-T16)."
    expected: "No duplicate array entries, new token written before old removed, previous account token cleared."
    why_human: "Cleanup/ordering invariant not covered by a runnable test; needs live FCM stream."
  - test: "Foreground toast latest-wins (HV-T21)."
    expected: "At most one toast visible; newest message replaces the previous one."
    why_human: "Single-slot state invariant with no executable test."
  - test: "Web PWA end-to-end: replace PLACEHOLDER_PINNED_SDK_VERSION in both importScripts URLs with the real compat pin, add 192/512/maskable/apple-touch icon binaries, serve over HTTPS, run Lighthouse, send background + foreground pushes, and test iOS 16.4+ Home-Screen push (HV-SC5 web)."
    expected: "Installable PWA, root-scoped SW background notification, foreground onMessage toast, iOS Home-Screen push."
    why_human: "Requires real hosting, binary assets, a verified SDK version and physical devices; the pin is deliberately a flagged placeholder."
  - test: "Desktop fallback end-to-end: deploy the composite index with firebase deploy --only firestore:indexes, then on Linux/Windows/macOS sign in and trigger meeting-created / meeting-status / exam-published and an unknown kind (HV-SC5 desktop)."
    expected: "Only known kinds produce one local notification each; unknown kinds are ignored; the only-while-open note is visible; no FCM API is called."
    why_human: "No Firebase credentials or Flutter toolchain here; runtime rule denial against a non-recipient is a Phase 5 adversarial item (PLAT-04)."
  - test: "Backstop — long email strings and long role labels (HV-T11)."
    expected: "Text truncates with an ellipsis and remains readable at all supported widths."
    why_human: "Declared verification: backstop; no held-out/property test or directly observed behavior exists, so source-level maxLines/overflow presence is insufficient."
  - test: "Backstop — foreground toast body clamp and tap detail (HV-T22)."
    expected: "Body clamps to three lines with an ellipsis and tapping the banner opens detail."
    why_human: "Declared verification: backstop. Note: the presenter currently uses onOpenDetail: () {} (no-op) — the detail screen is a Phase 4/NOTF-01 screen; the tap affordance and semantics exist but no detail opens in Phase 3."
---

# Phase 3: Flutter Core — Auth, Routing & Push Client Verification Report

**Phase Goal:** A user can sign in, land in the right role dashboard, and have their device registered for push on every platform.
**Verified:** 2026-11-25T13:10:14Z
**Status:** human_needed
**Re-verification:** No — initial verification (no previous VERIFICATION.md found)

## Goal Achievement

Every source-level artifact, wiring link and backend behavior required by the phase is present and correct. The 5 code-review fixes are present in HEAD. `npm --prefix functions test` passes 27/27 and 46/46 node/shell source assertions pass. What remains is runtime proof: Flutter/Dart are absent, Firebase credentials and VAPID are placeholders, PWA binaries are human-supplied, and all Flutter test scaffolds assert constants only (IN-02). Runtime behaviors and backstop truths therefore route to human verification rather than a green pass.

### Observable Truths

Truths T1–T5 are the ROADMAP.md success criteria (non-negotiable); the rest are PLAN frontmatter truths, deduplicated where they restate a success criterion.

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| T1 | SC1 — sign in with email/password → role-only dashboard; student cannot open teacher/admin views | ⚠️ PRESENT_BEHAVIOR_UNVERIFIED | `sign_in_screen.dart` + `auth_gate.dart` + `app_router.dart` wired; T10 no-cross-role verified structurally; runtime sign-in/claim flow unexercised (Flutter absent, `auth_flow_test.dart` asserts constants only) |
| T2 | SC2 — role change reflected on next foreground without sign-out (forced refresh + role rebuild), including P2.1 and P2.6 | ⚠️ PRESENT_BEHAVIOR_UNVERIFIED | `claims_refresh_observer.dart`, `auth_providers.dart` (single forced `getIdToken(true)`, `_lastResolvedRole`), CR-01 direct `_destinationFor(resolved)` present; no behavioral test of the transition |
| T3 | SC3 — Material 3 adaptive nav (bottom bar / rail) across phone/tablet/desktop | ⚠️ PRESENT_BEHAVIOR_UNVERIFIED | `adaptive_shell.dart` 600/840 LayoutBuilder wiring verified; visual rendering unexercised (`adaptive_shell_test.dart` asserts constants) |
| T4 | SC4 — login registers FCM token (Web VAPID) → `fcm_tokens`; logout removes only presenting token (includes P3.1 and P3.2) | ⚠️ PRESENT_BEHAVIOR_UNVERIFIED | `push_platform.dart` `requestPermission`/`getToken(vapidKey:)`/`arrayUnion`/`arrayRemove` verified; runtime FCM/Firestore and two-device E2E unavailable |
| T5 | SC5 — installable Web PWA + root SW + foreground toast + iOS Home-Screen push; desktop listener/local notifications with honest limitation | ⚠️ PRESENT_BEHAVIOR_UNVERIFIED | `manifest.json`, `index.html`, `firebase-messaging-sw.js`, `local_platform.dart`, `desktop_notice.dart` wiring verified; SDK pin is a flagged `PLACEHOLDER_*`, icon binaries absent, HTTPS/device E2E unavailable |
| T6 | Firebase initialized with `DefaultFirebaseOptions.currentPlatform` inside `ProviderScope` before any widget reads auth | ✓ VERIFIED | `app/lib/main.dart:14-17` — `Firebase.initializeApp` precedes `runApp(ProviderScope(...))`; source assertion PASS |
| T7 | 40dp progress indicator and disabled Sign In while auth/role pending | ✓ VERIFIED | `auth_gate.dart:26-36` 40×40 `SizedBox`; `sign_in_screen.dart:56-57,133` `onPressed: pending ? null : _signIn` |
| T8 | Invalid credentials render verbatim copy in inline banner above the form | ✓ VERIFIED | `error_banner.dart:6-7` exact `kSignInErrorCopy`; `sign_in_screen.dart:114-118` banner above button; `signInWithEmailAndPassword` at line 41 |
| T9 | Empty dashboard renders verbatim 'Nothing here yet' heading and body | ✓ VERIFIED | `empty_state.dart:6-8` verbatim strings, rendered by all three dashboards |
| T10 | 2–5 role-appropriate destinations; student branch contains no admin/teacher widget | ✓ VERIFIED | `app_router.dart:18-75` lists 3/3/4 destinations; student branch at 127-135 constructs only `StudentDashboard`; no cross-role import |
| T11 | BACKSTOP — long email strings and role labels truncate with ellipsis and remain readable at all widths | ⚠️ insufficient_spec | `verification: backstop` in 03-01-PLAN.md; no held-out/property test or observed behavior; routes to human (HV-T11) |
| T12 | Foreground resume → forced refresh through `refreshRole` → invalidates `roleProvider` before rebuild | ✓ VERIFIED | `claims_refresh_observer.dart:50-62` `WidgetsBindingObserver`/`resumed`/`refreshRole(ref)`; `auth_providers.dart:69-79` forces then invalidates |
| T13 | `tokenRefreshRequired: true` invokes exposed flag-only hook calling the same refresh seam | ✓ VERIFIED | `token_refresh_hook.dart:21-27` reads only `['tokenRefreshRequired']`, ignores role/uid; calls `refreshRole(ref)` |
| T14 | Material 3 `NavigationBar` <600dp, `NavigationRail` ≥600dp, multi-pane ≥840dp wiring | ✓ VERIFIED | `adaptive_shell.dart:20-24,124-128,138-197`; thresholds 600/840 and both widgets present |
| T15 | Every destination has a 48×48dp hit region; selected uses #0D47A1 accent | ✓ VERIFIED | `adaptive_shell.dart:50-55` 48×48 `SizedBox`, `Tooltip`+`Semantics`; `AppTheme.accent` at 143/149/171/178 |
| T16 | Rotated token deduped/rewritten via `onTokenRefresh`; local state cleared on account switch | ⚠️ PRESENT_BEHAVIOR_UNVERIFIED | `push_platform.dart:115-142` add-new-then-remove-old, `clearLocalToken()`; cleanup/ordering invariant unexercised by any runnable test |
| T17 | Denying permission shows a non-blocking note; app stays usable | ✓ VERIFIED | `permission_note.dart:23-49` plain-text note, no blocking action; `enable_notifications_button.dart` reports real result |
| T18 | Dedicated post-sign-in 'Enable notifications' control; no FCM prompt in the Sign In gesture (WR-01) | ✓ VERIFIED | `enable_notifications_button.dart:35-40` sole `register()` caller; `auth_gate.dart:64-68` no register, `startDesktopListener` seam; `notification_service.dart:58-60` |
| T19 | Web serves root-scoped SW with two pinned compat imports + background handler; foreground `onMessage` toast wired | ✓ VERIFIED | `firebase-messaging-sw.js:12-13,26-39` exactly 2 `importScripts`, `onBackgroundMessage`, `PLACEHOLDER_*` only; `index.html:23-27` root registration; `foreground_toast.dart:15,29-32` `onMessage` subscription |
| T20 | Manifest declares standalone, 192/512/maskable icons, real description and iOS Home-Screen metadata | ✓ VERIFIED | `manifest.json:2-28` `display: standalone`, three icon entries, description; `index.html:12-16` `apple-touch-icon` + iOS meta |
| T21 | At most one foreground toast; latest wins | ⚠️ PRESENT_BEHAVIOR_UNVERIFIED | `foreground_toast.dart:34-37` single slot; `student_dashboard.dart:115-126` `ScaffoldMessenger` replacement; no behavioral test |
| T22 | BACKSTOP — foreground toast body clamps to three lines and tapping opens detail | ⚠️ insufficient_spec | `verification: backstop` in 03-03-PLAN.md; `maxLines: 3`/ellipsis/tap affordance present in source, but no explicit evidence and `onOpenDetail: () {}` is a no-op; routes to human (HV-T22) |
| T23 | Server writes one `notification_events` doc per fan-out with recipient UIDs and whitelisted fields | ✓ VERIFIED | `notificationService.js:93-111,148-150`; npm test: 'notify persists exactly one event…', 'notifyClass persists one event…' PASS |
| T24 | Firestore rules allow recipient-only reads and deny every client write to `notification_events` | ✓ VERIFIED | `firestore.rules:67-70` `request.auth.uid in resource.data.recipient_uids`, `write: if false`; no catch-all |
| T25 | Desktop listener uses `arrayContains` on signed-in UID and presents only known kinds via local notifications | ✓ VERIFIED | `local_platform.dart:82-104,118-147`; composite index at `firestore.indexes.json:11-18`; platform guard at 23-28 |
| T26 | Desktop limitation stated in-app ('only while the app is open') | ✓ VERIFIED | `desktop_notice.dart:10-12`; `adaptive_shell.dart:16,113-120` renders it on desktop; WR-02 gate in `student_dashboard.dart:76-77` |
| T27 | No native FCM API called on Linux/Windows/macOS; no fake push path | ✓ VERIFIED | `push_platform.dart:23-32,56` guard; `notification_service.dart:20-26,46-49`; `local_platform.dart` imports no `firebase_messaging` |
| T28 | Unknown event kinds ignored; only meeting-created/meeting-status/exam-published presented | ✓ VERIFIED | `local_platform.dart:32-36,127-129,152-183`; `knownDesktopEventKinds` allow-list |
| T29 | Event payloads never contain an answer key or client-supplied authority field | ✓ VERIFIED | `notificationService.js:73-79,99-109` field-by-field whitelist, no payload spread; npm test 'notify event copies only whitelisted fields and never an answer key' PASS |

**Score:** 20/29 truths verified (7 present + behavior-unverified; 2 non-inferable `backstop` abstentions).

### Required Artifacts

`gsd_run query verify.artifacts` returned `total: 0` for every plan because the plans declare artifacts as plain paths rather than `{path, provides}` objects — the query is not applicable here. An independent existence + non-empty check was performed for all 37 declared artifacts: **all present and substantive**. No MISSING, STUB or ORPHANED artifacts found.

| Artifact group | Count | Status | Details |
| -------------- | ----- | ------ | ------- |
| `app/lib/**` (main, auth, routing, theme, notifications, dashboards, shared widgets) | 22 | ✓ VERIFIED | All exist, non-empty, substantive implementations; no placeholder returns |
| `app/web/**` (manifest, index.html, SW, icons/README) | 4 | ✓ VERIFIED | Wiring verified; icon binaries intentionally human-supplied (HV-SC5) |
| `functions/**` (notificationService.js + 2 tests) | 3 | ✓ VERIFIED | Unit tests pass; emulator integration test present (not re-run here) |
| `firestore.rules`, `firestore.indexes.json` | 2 | ✓ VERIFIED | Rules + CR-02 composite index present |
| `app/test/**` (6 scaffolds + Phase 1 smoke) | 7 | ✓ VERIFIED (scaffold only) | Files exist and name all cases; assertions are constants only (IN-02 → HV1) |

### Key Link Verification

`gsd_run query verify.key-links` reported 1/19 verified with "Target not referenced in source" for the rest. That heuristic looks for the full path string in the source, but Dart uses relative imports (e.g. `import 'auth_providers.dart'`), so the tool produces false negatives on this stack. All 19 links were traced manually by reading both ends: **19/19 WIRED**.

| From | To | Via | Status | Details |
| ---- | -- | --- | ------ | ------- |
| `app/lib/main.dart` | `auth_providers.dart` | Firebase init then ProviderScope; stream over `authStateChanges()` | ✓ WIRED | `main.dart` imports `core/auth/auth_gate.dart`; gate watches both providers |
| `auth_gate.dart` | `app_router.dart` | passes decoded role to role branch | ✓ WIRED | `RoleRouter(role: resolved)` at line 81 |
| `app_router.dart` | `student_dashboard.dart` | student branch destination | ✓ WIRED | lines 127-135, `AdaptiveShell` wraps body |
| `sign_in_screen.dart` | `auth_providers.dart` | `signInWithEmailAndPassword` on accent button | ✓ WIRED | lines 41, 132-143 |
| `main.dart` | `app_theme.dart` | `MaterialApp.theme` + `useMaterial3` | ✓ WIRED | `main.dart:27-28` |
| `main.dart` | `claims_refresh_observer.dart` | observer mounted above gate | ✓ WIRED | `main.dart:31` |
| `claims_refresh_observer.dart` | `auth_providers.dart` | `refreshRole(ref)` | ✓ WIRED | line 61 |
| `token_refresh_hook.dart` | `auth_providers.dart` | flag-only hook → `refreshRole` | ✓ WIRED | lines 25-26 |
| `app_router.dart` | `adaptive_shell.dart` | every role branch wrapped | ✓ WIRED | lines 111-139 |
| `auth_gate.dart` | `notification_service.dart` | desktop listener on sign-in, `unregister` on sign-out | ✓ WIRED | lines 56-68 |
| `notification_service.dart` | `push_platform.dart` | facade delegates mobile/Web registration | ✓ WIRED | lines 20-22, 45-51 |
| `foreground_toast.dart` | `push_platform.dart` | `FirebaseMessaging.onMessage` → single-slot toast | ✓ WIRED | line 15; presenter set in `student_dashboard.dart:106` |
| `firebase-messaging-sw.js` | `index.html` | root-scoped registration | ✓ WIRED | `index.html:25` |
| `manifest.json` | `icons/README.md` | icon references + human-supplied asset instructions | ✓ WIRED | manifest lines 9-28 |
| `notificationService.js` | `firestore.rules` | event persisted with `recipient_uids`; rules gate reads/writes | ✓ WIRED | source lines 93-111, rules 67-70 |
| `notificationService.js` | `notification-events.integration.test.js` | emulator proof of one event | ✓ WIRED | test lines 51-108 |
| `local_platform.dart` | `firestore.rules` | `arrayContains` query mirrors recipient rule | ✓ WIRED | source lines 82-87 |
| `notification_service.dart` | `local_platform.dart` | desktop branch only on Linux/Windows/macOS | ✓ WIRED | lines 20-21, 46-49, 58-60 |
| `adaptive_shell.dart` | `desktop_notice.dart` | desktop-only limitation note | ✓ WIRED | lines 16, 113-120 |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
| -------- | ------------- | ------ | ------------------ | ------ |
| `auth_gate.dart` / `RoleRouter` | `role` / `resolved` | `auth_providers.dart:_resolveRole()` → `FirebaseAuth.currentUser.getIdTokenResult().claims['role']` → allowlist → provider → gate | Yes — signed Firebase claim, not a literal | ✓ FLOWING (source-traced; runtime UAT pending) |
| `push_platform.dart` | token | `_fcm.getToken(vapidKey:)` → `users/{uid}.fcm_tokens` `arrayUnion`; exact token retained in memory → `arrayRemove` on logout | Yes — live FCM token | ✓ FLOWING (source-traced; E2E pending) |
| `local_platform.dart` | event docs | server-written `notification_events` → `arrayContains(uid)` query → whitelisted fields → local notification | Yes — Firestore query, no static fallback | ✓ FLOWING (source-traced; E2E pending) |
| `notificationService.js` | event payload | `notifyClass` resolves `classes.student_ids` → `users.fcm_tokens` → `persistDesktopEvent` whitelist | Yes — real DB docs + server timestamp | ✓ FLOWING (unit tested) |

No rendered value terminates in a static return, hardcoded literal or mock. Dashboards intentionally render `EmptyState` because Phase 4 supplies the data views — documented placeholder, not a Phase 3 stub.

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Backend unit suite (27 named tests incl. notification event/whitelist/recipients) | `npm --prefix functions test` | 27 pass, 0 fail, 0 skipped, exit 0 | ✓ PASS |
| Source assertions across all must-have artifacts | `node` script (46 checks: role allowlist, single forced fetch, arrayUnion/arrayRemove, VAPID env-only, 600/840 breakpoints, 48×48, whitelist, rules, index, fixes) | 46/46 PASS (3 initial fails were comment-mention false positives, corrected and re-run) | ✓ PASS |
| Code-review fix commits present and in HEAD ancestry | `git show --stat` + `git merge-base --is-ancestor` for 98de543, 1e44aaf, e1ca63e, 8ea5429, a7d4ec7 | all 5 ancestors of HEAD with expected files/subjects | ✓ PASS |
| Emulator integration proof (`notification-events.integration.test.js`) | `firebase emulators:exec … node --test …` | SKIP — Firebase CLI absent | ? SKIP (human) |
| Flutter widget/provider tests and analyzer | `flutter test` / `dart analyze` | SKIP — Flutter/Dart absent | ? SKIP (human) |

### Probe Execution

| Probe | Command | Result | Status |
| ----- | ------- | ------ | ------ |
| — | — | No `probe-*.sh` declared or found for this phase | SKIPPED (none applicable) |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| ----------- | ---------- | ----------- | ------ | -------- |
| AUTH-01 | 03-01 | Email/password sign-in + backend role claim | ✓ SATISFIED (source) | T6–T8; runtime E2E in HV2 |
| AUTH-02 | 03-01 | Role-specific dashboard, no cross-role leakage | ✓ SATISFIED (source) | T9, T10; routing E2E in HV2 |
| AUTH-03 | 03-02 | Role refresh after promotion without sign-out | ✓ SATISFIED (source) | T12, T13 + CR-01/WR-03; runtime in HV3 |
| AUTH-04 | 03-02 | Material 3 adaptive navigation at phone/tablet/desktop | ✓ SATISFIED (source) | T14, T15; visual in HV4 |
| NOTIF-01 | 03-03 | Login permission + FCM token (VAPID Web) → fcm_tokens | ✓ SATISFIED (source) | T17, T18 + SC4 wiring; E2E in HV5 |
| NOTIF-02 | 03-03 | Logout removes only current device token | ✓ SATISFIED (source) | SC4 `arrayRemove` assertion; E2E in HV5 |
| NOTIF-05 | 03-03 | Web SW + foreground toast + PWA/iOS Home-Screen | ✓ SATISFIED (source) | T19, T20; E2E in HV9 |
| NOTIF-06 | 03-04 | Desktop listener/local notification fallback, honest limitation | ✓ SATISFIED (tests + source) | T23–T29, 27/27 npm tests; E2E in HV10 |

No orphaned requirements: REQUIREMENTS.md maps exactly these eight IDs to Phase 3 and all are claimed by plan `requirements:` fields.

### Test Quality Audit

| Test File | Linked Req | Active | Skipped | Circular | Assertion Level | Verdict |
| --------- | ---------- | ------ | ------- | -------- | --------------- | ------- |
| `functions/test/notificationService.test.js` | NOTIF-06 | 10+ | 0 | none | Value/behavioral | ✓ adequate |
| `functions/test/integration/notification-events.integration.test.js` | NOTIF-06 | 1 | 0 | none | Value/behavioral | ✓ adequate (not re-run here — CLI absent) |
| `app/test/auth_flow_test.dart` | AUTH-01/02 | 4 named | 0 | none | Constant only | ⚠️ no regression signal (IN-02) |
| `app/test/claims_refresh_test.dart` | AUTH-03 | 4 named | 0 | none | Constant only | ⚠️ no regression signal (IN-02) |
| `app/test/adaptive_shell_test.dart` | AUTH-04 | 4 named | 0 | none | Constant only | ⚠️ no regression signal (IN-02) |
| `app/test/notification_service_test.dart` | NOTIF-01/02 | 4 named | 0 | none | Type only | ⚠️ no regression signal (IN-02) |
| `app/test/notification_permission_test.dart` | NOTIF-01 | named | 0 | none | Constant only | ⚠️ no regression signal (IN-02) |
| `app/test/desktop_notifications_test.dart` | NOTIF-06 | 5 named | 0 | none | Constant only | ⚠️ no regression signal (IN-02) |

Disabled tests on requirements: 0. Circular patterns: 0. Insufficient assertions: 6 Flutter scaffolds (IN-02) → routes to HV1, not a hard `gaps_found` blocker because the artifacts are intentional Wave 0 scaffolds with explicit MISSING sentinels and the toolchain is absent.

### Code-Review Fix Verification (03-REVIEW.md → 03-REVIEW-FIX.md)

| Commit | Fix | Files | Present in HEAD? | Source evidence |
| ------ | --- | ----- | ---------------- | --------------- |
| `98de543` | CR-01 — claims refresh re-routes role shell | `app/lib/core/routing/app_router.dart` | ✓ ancestor | `RoleRouter.build` returns `_destinationFor(resolved)` directly; no nested `Navigator` |
| `1e44aaf` | CR-02 — desktop events composite index + observable listener errors | `app/lib/core/notifications/local_platform.dart`, `firestore.indexes.json` | ✓ ancestor | `developer.log(..., name: 'educonnect.desktop', ...)` onError; index with `recipient_uids CONTAINS` + `created_at DESCENDING` |
| `e1ca63e` | WR-01 — remove FCM prompt from sign-in, keep desktop listener | `auth_gate.dart`, `notification_service.dart` | ✓ ancestor | no `register()` in `AuthGate`; `startDesktopListener(uid)` seam added; button remains sole register entry |
| `8ea5429` | WR-02 — gate contradictory desktop unavailable note | `student_dashboard.dart` | ✓ ancestor | `unavailable: !notificationService.isDesktopFallback && !notificationService.isSupported` |
| `a7d4ec7` | WR-03 — single forced fetch with cached-token role fallback | `auth_providers.dart` | ✓ ancestor | exactly one code `getIdToken(true)`; non-forced `getIdTokenResult()`; `_lastResolvedRole` retain/clear branches |

All five fixes are in the current working tree (not merely in commit objects), and all related source assertions pass.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| `app/lib/features/dashboard/student_dashboard.dart` | 123 | `onOpenDetail: () {}` (empty callback) | ⚠️ Warning | Tap affordance present but detail navigation is Phase 4/NOTF-01; noted in HV-T22, not a Phase 3 blocker |
| `app/web/firebase-messaging-sw.js` | 8,12,13 | `PLACEHOLDER_PINNED_SDK_VERSION` | ⚠️ Warning | Deliberate flagged assumption; must be replaced before deployment (HV9) |
| `app/lib/firebase_options.dart`, SW config | multiple | `PLACEHOLDER_*` config | ℹ️ Info | Required by Phase 1 contract; no real credentials committed (credential-literal scan clean) |
| `firestore.rules` | 29–59 | `TODO Phase 2/5` comments | ℹ️ Info | Pre-existing Phase 1 follow-up markers with formal phase references, not TBD/FIXME/XXX debt markers |

Debt-marker gate: **no** unreferenced `TBD`, `FIXME` or `XXX` in phase-modified files. No stub implementations, no disabled tests, no circular fixture writers, no empty API returns.

### Decision Coverage

`gsd_run query check.decision-coverage-verify` returned `could-not-parse` (the CONTEXT.md uses `- [Topic] Q: … → Selected:` formatting rather than `- **D-NN:**`), so no automated count is reported (warning only, no status impact). Manual read confirms all 10 recorded decisions are honored: Riverpod `authStateProvider`, `AuthGate` + separate role dashboards, `arrayUnion`/exact `arrayRemove`, `tokenRefreshRequired` hook, desktop `notification_events` listener + local notifications, accent Sign In anchor with Tooltip/Semantics, server-written recipient-array events with rules, plain role routing (no `go_router`), exposed refresh hook for Phase 4, and dedicated post-sign-in permission control.

### Human Verification Required

Eleven items are recorded in `behavior_unverified_items` and `human_verification` in frontmatter. In summary:

1. **Toolchain checks** — `flutter test` / `dart analyze` on a host with Flutter; replace constant-only Wave 0 scaffolds with real behavioral tests (IN-02). Expected: clean analyzer and passing tests, including a role-swap test that fails against pre-CR-01 code.
2. **Sign-in / role E2E** — three provisioned accounts; only the matching dashboard mounts.
3. **Foreground claims refresh** — promotion/demotion re-routes on resume without sign-out; transient failure retains last valid role, claim-less success clears it.
4. **Adaptive UI visuals** — NavigationBar/NavigationRail/multi-pane at 599/600/839/840dp with 48×48 targets and accent selection.
5. **FCM token lifecycle** — register with Web VAPID, logout removes only presenting token across two devices.
6. **Token rotation / account switch** — dedupe, add-new-before-remove-old, clear previous account token.
7. **Foreground toast latest-wins** — only the newest of two rapid messages is visible.
8. **Web PWA** — real SDK pin, four icon binaries, HTTPS hosting, Lighthouse, background + foreground push, iOS 16.4+ Home-Screen push.
9. **Desktop fallback** — deploy composite index, sign in on each desktop target, verify known/unknown kinds and the only-while-open note.
10. **Backstop — ellipsis truncation** of long email and role labels at all widths.
11. **Backstop — toast clamp + tap detail** (current `onOpenDetail` is a no-op; detail is a Phase 4 screen).

### Gaps Summary

No FAILED truths, MISSING/STUB artifacts, NOT_WIRED links, hard anti-pattern blockers or debt markers were found; therefore `status` is **not** `gaps_found`. The status is `human_needed` because runtime behavior (auth flow, claims refresh state transition, push token lifecycle, PWA/desktop E2E) and visual appearance require a Flutter toolchain, real Firebase credentials/VAPID and devices that are explicitly absent in this environment, and because two `verification: backstop` truths abstain without explicit evidence. Automated checks are clean: 27/27 npm tests, 46/46 source assertions, 19/19 manually traced key links, and all five code-review fixes present. No overrides were applied; no gaps were deferred to later phases.

---

_Verified: 2026-11-25T13:10:14Z_
_Verifier: the agent (gsd-verifier)_
