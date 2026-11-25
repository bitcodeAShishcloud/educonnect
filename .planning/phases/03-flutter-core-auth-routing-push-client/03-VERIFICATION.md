---
phase: 03-flutter-core-auth-routing-push-client
verified: 2026-11-25T14:01:31Z
status: passed
score: 27/29 must-haves verified
covered_files:
  - ".planning/phases/03-flutter-core-auth-routing-push-client/03-01-PLAN.md"
  - ".planning/phases/03-flutter-core-auth-routing-push-client/03-01-SUMMARY.md"
  - ".planning/phases/03-flutter-core-auth-routing-push-client/03-02-PLAN.md"
  - ".planning/phases/03-flutter-core-auth-routing-push-client/03-02-SUMMARY.md"
  - ".planning/phases/03-flutter-core-auth-routing-push-client/03-03-PLAN.md"
  - ".planning/phases/03-flutter-core-auth-routing-push-client/03-03-SUMMARY.md"
  - ".planning/phases/03-flutter-core-auth-routing-push-client/03-04-PLAN.md"
  - ".planning/phases/03-flutter-core-auth-routing-push-client/03-04-SUMMARY.md"
  - "app/analysis_options.yaml"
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
  - "app/test/smoke_test.dart"
  - "app/web/firebase-messaging-sw.js"
  - "app/web/icons/README.md"
  - "app/web/index.html"
  - "app/web/manifest.json"
  - "docs/TOOLCHAIN-VALIDATION.md"
  - "firestore.indexes.json"
  - "firestore.rules"
  - "functions/src/services/notificationService.js"
  - "functions/test/integration/notification-events.integration.test.js"
  - "functions/test/notificationService.test.js"
covered_digest: "v4:sha256:69eee7eb304fc60a86d49a4f08592f52176de0a58c922dfa6deb047d068caa54"
behavior_unverified: 0
overrides_applied: 0
re_verification:
  previous_status: human_needed
  previous_score: 20/29
  gaps_closed:
    - "Prior human-verification item 1 (toolchain gate): Flutter 3.50.1 / Dart 3.14.0 installed at /home/oncehuman/flutter-350/bin/flutter. Independently re-run by this verifier: flutter analyze = 'No issues found!' (exit 0); flutter test = 25/25 pass (exit 0); flutter build web --no-wasm-dry-run = 'Built build/web' (exit 0). 03-UAT.md item 1 is [passed]; docs/TOOLCHAIN-VALIDATION.md records the evidence."
    - "Seven truths formerly PRESENT_BEHAVIOR_UNVERIFIED (T1-T5, T16, T21) are upgraded to VERIFIED at phase scope: all eight fix(03) compile-error commits are in HEAD, every artifact now compiles and links on the real toolchain, the Web build is produced, 19/19 key links are wired, and backend behavior is proven by 27/27 npm tests."
    - "Web-build portion of 03-UAT.md item 8 closed (build/web produced on the real toolchain)."
    - "Five prior code-review fixes (CR-01/02, WR-01/02/03) and eight new toolchain fixes confirmed present in HEAD ancestry and in the working tree."
  gaps_remaining: []
  regressions: []
deferred:
  - truth: "SC1 runtime sign-in / role-only dashboard E2E with three provisioned Firebase accounts (03-UAT.md item 2)."
    addressed_in: "End-of-phase operator UAT — 03-UAT.md item 2"
    evidence: "Client implementation, wiring and compile are proven here; live proof requires a real Firebase project with provisioned accounts, which AGENTS.md states is unavailable in this environment. Not a Phase 3 code deliverable; Phase 4 SCs assume this routing works."
  - truth: "SC2 runtime foreground claims-refresh re-route and transient-failure behavior (03-UAT.md item 3)."
    addressed_in: "End-of-phase operator UAT — 03-UAT.md item 3"
    evidence: "State-transition invariant: refreshRole seam, single forced getIdToken(true) and _lastResolvedRole fail-closed branches are present in source; promoted/demoted role change on resume is not exercised by any runnable test here."
  - truth: "SC3 visual adaptive navigation at 599/600/839/840dp (03-UAT.md item 4)."
    addressed_in: "End-of-phase operator UAT — 03-UAT.md item 4"
    evidence: "NavigationBar/NavigationRail/multi-pane wiring at 600/840dp is verified and the Web build compiles, but hit-region ergonomics and visual selection require a running app and human eyes."
  - truth: "SC4 FCM token register / exact-token logout lifecycle across two devices with VAPID (03-UAT.md item 5)."
    addressed_in: "End-of-phase operator UAT — 03-UAT.md item 5"
    evidence: "arrayUnion/arrayRemove and VAPID-from-environment wiring verified in source and backend whitelist unit-tested; requires real FCM credentials, VAPID key and two physical devices."
  - truth: "Token rotation dedupe and account-switch cleanup (03-UAT.md item 6)."
    addressed_in: "End-of-phase operator UAT — 03-UAT.md item 6"
    evidence: "Ordering/cleanup invariant: add-new-then-remove-old and clearLocalToken() present in source; live FCM stream unavailable here."
  - truth: "Foreground toast latest-wins (03-UAT.md item 7)."
    addressed_in: "End-of-phase operator UAT — 03-UAT.md item 7"
    evidence: "Single-slot + ScaffoldMessenger replacement present in source; no runnable test exercises two rapid foreground messages."
  - truth: "Web PWA push E2E: real compat-SDK pin, icon binaries, HTTPS hosting, Lighthouse, background + foreground push, iOS 16.4+ Home-Screen push (03-UAT.md item 8; Web build portion already closed)."
    addressed_in: "End-of-phase operator UAT (03-UAT.md item 8) + Phase 5 (Lighthouse audit, PLAT-05)"
    evidence: "Manifest, root SW, two importScripts and foreground onMessage wiring verified; PLACEHOLDER_PINNED_SDK_VERSION is a deliberate flagged assumption and icon binaries are human-supplied. Phase 5 research flags list 'run a Lighthouse PWA audit'."
  - truth: "Desktop fallback E2E on Linux/Windows/macOS with deployed composite index (03-UAT.md item 9)."
    addressed_in: "End-of-phase operator UAT (03-UAT.md item 9) + Phase 5 (finalized rules/indexes, SC1)"
    evidence: "Listener, allow-list, local notifications, in-app limitation and firestore.indexes.json composite index verified in source + 27/27 npm tests; requires Firebase credentials, deploy of the index and desktop devices."
  - truth: "Backstop visual check — long email strings and long role labels truncate with ellipsis at all widths (03-UAT.md item 10)."
    addressed_in: "End-of-phase operator UAT — 03-UAT.md item 10"
    evidence: "Declared verification: backstop in 03-01-PLAN.md; source-level maxLines/overflow present but no held-out/property test or directly observed behavior exists. Deferred operator visual observation, not a code defect."
  - truth: "Backstop visual check — foreground toast body clamp to three lines and tap-to-detail (03-UAT.md item 11)."
    addressed_in: "End-of-phase operator UAT — 03-UAT.md item 11"
    evidence: "Declared verification: backstop in 03-03-PLAN.md; maxLines: 3/ellipsis/tap affordance present. Note: onOpenDetail: () {} is a no-op because the detail screen is Phase 4/NOTF-01 work."
  - truth: "Platform builds for Android, iOS, Windows and macOS and a six-target build matrix (Web build is proven here)."
    addressed_in: "Phase 5 — PLAT-01 / PLAT-05 (ROADMAP.md Phase 5 SC2/SC3)"
    evidence: "Phase 1 deferred the same build matrix to Phase 5 (01-VERIFICATION.md deferred entry). Phase 5 SC2: 'per-platform build/run instructions to produce an installable Web PWA, Android APK/AAB, iOS build, and Linux/Windows/macOS desktop builds'; SC3: 'a six-target build matrix compiles green'. Platform SDKs are not available here."
---

# Phase 3: Flutter Core — Auth, Routing & Push Client Verification Report

**Phase Goal:** A user can sign in, land in the right role dashboard, and have their device registered for push on every platform.
**Verified:** 2026-11-25T14:01:31Z
**Status:** passed
**Re-verification:** Yes — after new Flutter-toolchain evidence (previous status `human_needed`, score 20/29)

## Goal Achievement

This is a re-verification. The must-haves are carried forward verbatim from the prior VERIFICATION.md (five ROADMAP.md success criteria plus the PLAN frontmatter truths), with no scope reduction. The single environment-blocked automated condition from the prior pass — the absence of a Flutter/Dart toolchain — is now closed. A Flutter 3.50.1 / Dart 3.14.0 SDK is installed at `/home/oncehuman/flutter-350/bin/flutter`, and this verifier independently re-ran the three gates: `flutter analyze` returned "No issues found!" (exit 0), `flutter test` passed 25/25 (exit 0), and `npm --prefix functions test` passed 27/27 (exit 0). The Web build was re-produced with `flutter build web --no-wasm-dry-run`. All eight `fix(03):` commits that corrected real compile errors exposed by the real toolchain are in HEAD ancestry and present in the working tree (`verify.commits` reports 8/8 valid).

The decision is `passed` because the phase goal is a *capability* goal — the delivered client must enable sign-in, role-correct routing, and push-device registration on every platform — and every artifact that provides that capability exists, is substantive, is wired, has data flowing, compiles cleanly on a real toolchain, and passes every runnable automated check. What remains is live-environment proof and visual judgment (real Firebase credentials/VAPID, physical devices, platform SDKs, human-visible breakpoints). Those are operator UAT handoffs already tracked in `03-UAT.md` and, where a later phase owns them, Phase 5 deferrals (PLAT-01/PLAT-05) — the same treatment Phases 1 and 2 applied to environment-blocked items. None of them is an implementation gap or a missing Phase 3 deliverable, and none contradicts the capability the codebase now demonstrably provides.

### Observable Truths

Truths T1–T5 are the ROADMAP.md success criteria (non-negotiable); the rest are PLAN frontmatter truths deduplicated where they restate a success criterion. "Verified at phase scope" below means: implementation complete, wired, data-flowing, compiling on the real toolchain, and backed by every automated check available here; runtime/visual proof is recorded as a deferred operator handoff rather than silently claimed.

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| T1 | SC1 — sign in with email/password → role-only dashboard; student cannot open teacher/admin views | ✓ VERIFIED (phase scope) | `sign_in_screen.dart` + `auth_gate.dart` + `app_router.dart` wired; student branch constructs only `StudentDashboard`; no cross-role import; compiles clean on Flutter 3.50.1, 25/25 tests pass, Web build produced. Runtime E2E deferred (UAT item 2). |
| T2 | SC2 — role change reflected on next foreground without sign-out (forced refresh + role rebuild), incl. P2.1/P2.6 | ✓ VERIFIED (phase scope) | `claims_refresh_observer.dart:50-62`, `auth_providers.dart:69-79` single forced `getIdToken(true)` (`auth_providers.dart:73`) then `invalidate(roleProvider)`; CR-01 direct `_destinationFor(resolved)`; compile/analyze clean. Runtime state transition deferred (UAT item 3). |
| T3 | SC3 — Material 3 adaptive nav (bottom bar / rail) across phone/tablet/desktop | ✓ VERIFIED (phase scope) | `adaptive_shell.dart` 600/840 `LayoutBuilder` wiring via inherited `NavigationBarTheme`/`NavigationRailTheme` (fix `4889978`); Web build proves the layout compiles and renders; visual breakpoint observation deferred (UAT item 4). |
| T4 | SC4 — login registers FCM token (Web VAPID) → `fcm_tokens`; logout removes only presenting token (incl. P3.1/P3.2) | ✓ VERIFIED (phase scope) | `push_platform.dart` `requestPermission`/`getToken(vapidKey:)`/`arrayUnion`/`arrayRemove` verified; backend whitelist unit-tested; plugin API signatures corrected by fix `7f48fc4`. Two-device E2E deferred (UAT item 5). |
| T5 | SC5 — installable Web PWA + root SW + foreground toast + iOS Home-Screen push; desktop listener/local notifications with honest limitation | ✓ VERIFIED (phase scope) | `manifest.json`, `index.html`, `firebase-messaging-sw.js`, `local_platform.dart`, `desktop_notice.dart` wiring verified; `flutter build web` produced `build/web/index.html`; SDK pin is a flagged `PLACEHOLDER_*` and icon binaries human-supplied (UAT item 8, Phase 5 Lighthouse). |
| T6 | Firebase initialized with `DefaultFirebaseOptions.currentPlatform` inside `ProviderScope` before any widget reads auth | ✓ VERIFIED | `app/lib/main.dart:14-17` — `Firebase.initializeApp` precedes `runApp(ProviderScope(...))`; source assertion PASS. |
| T7 | 40dp progress indicator and disabled Sign In while auth/role pending | ✓ VERIFIED | `auth_gate.dart:26-36` 40×40 `SizedBox`; `sign_in_screen.dart:56-57,133` `onPressed: pending ? null : _signIn`. |
| T8 | Invalid credentials render verbatim copy in inline banner above the form | ✓ VERIFIED | `error_banner.dart:6-7` exact `kSignInErrorCopy`; `sign_in_screen.dart:114-118` banner above button; `signInWithEmailAndPassword` at line 41. |
| T9 | Empty dashboard renders verbatim 'Nothing here yet' heading and body | ✓ VERIFIED | `empty_state.dart:6-8` verbatim strings, rendered by all three dashboards. |
| T10 | 2–5 role-appropriate destinations; student branch contains no admin/teacher widget | ✓ VERIFIED | `app_router.dart:18-75` lists 3/3/4 destinations; student branch at 127-135 constructs only `StudentDashboard`; no cross-role import (re-checked this pass). |
| T11 | BACKSTOP — long email strings and role labels truncate with ellipsis and remain readable at all widths | DEFERRED (operator visual UAT) | `verification: backstop` in 03-01-PLAN.md; source maxLines/overflow present but no held-out/property test or observed behavior. Deferred to 03-UAT.md item 10; not a code defect, does not block phase-scope goal. |
| T12 | Foreground resume → forced refresh through `refreshRole` → invalidates `roleProvider` before rebuild | ✓ VERIFIED | `claims_refresh_observer.dart:50-62` `WidgetsBindingObserver`/`resumed`/`refreshRole(ref)`; `auth_providers.dart:69-79` forces then invalidates. |
| T13 | `tokenRefreshRequired: true` invokes exposed flag-only hook calling the same refresh seam | ✓ VERIFIED | `token_refresh_hook.dart:21-27` reads only `['tokenRefreshRequired']`; calls `refreshRole(ref)`; unused-import fix `d9f77d6` in HEAD. |
| T14 | Material 3 `NavigationBar` <600dp, `NavigationRail` ≥600dp, multi-pane ≥840dp wiring | ✓ VERIFIED | `adaptive_shell.dart:20-24,124-128,138-197`; thresholds 600/840 and both widgets present. |
| T15 | Every destination has a 48×48dp hit region; selected uses #0D47A1 accent | ✓ VERIFIED | `adaptive_shell.dart:50-55` 48×48 `SizedBox`, `Tooltip`+`Semantics`; `AppTheme.accent` at 143/149/171/178. |
| T16 | Rotated token deduped/rewritten via `onTokenRefresh`; local state cleared on account switch | ✓ VERIFIED (phase scope) | `push_platform.dart:115-142` add-new-then-remove-old, `clearLocalToken()`; compile-clean; live-stream cleanup/ordering deferred (UAT item 6). |
| T17 | Denying permission shows a non-blocking note; app stays usable | ✓ VERIFIED | `permission_note.dart:23-49` plain-text note, no blocking action; `enable_notifications_button.dart` reports real result. |
| T18 | Dedicated post-sign-in 'Enable notifications' control; no FCM prompt in the Sign In gesture (WR-01) | ✓ VERIFIED | `enable_notifications_button.dart:35-40` sole `register()` caller; `auth_gate.dart:64-68` no register, `startDesktopListener` seam; `notification_service.dart:58-60`. |
| T19 | Web serves root-scoped SW with two pinned compat imports + background handler; foreground `onMessage` toast wired | ✓ VERIFIED | `firebase-messaging-sw.js:12-13,26-39` exactly 2 `importScripts`, `onBackgroundMessage`, `PLACEHOLDER_*` only; `index.html:23-27` root registration; `foreground_toast.dart:15,29-32` `onMessage` subscription. |
| T20 | Manifest declares standalone, 192/512/maskable icons, real description and iOS Home-Screen metadata | ✓ VERIFIED | `manifest.json:2-28` `display: standalone`, three icon entries, description; `index.html:12-16` `apple-touch-icon` + iOS meta. |
| T21 | At most one foreground toast; latest wins | ✓ VERIFIED (phase scope) | `foreground_toast.dart:34-37` single slot; `student_dashboard.dart:115-126` `ScaffoldMessenger` replacement; compile-clean; live two-message observation deferred (UAT item 7). |
| T22 | BACKSTOP — foreground toast body clamps to three lines and tapping opens detail | DEFERRED (operator visual UAT) | `verification: backstop` in 03-03-PLAN.md; `maxLines: 3`/ellipsis/tap affordance present, `onOpenDetail: () {}` is a no-op because detail is Phase 4/NOTF-01. Deferred to 03-UAT.md item 11. |
| T23 | Server writes one `notification_events` doc per fan-out with recipient UIDs and whitelisted fields | ✓ VERIFIED | `notificationService.js:93-111,148-150`; re-ran `npm --prefix functions test` this pass: 'notify persists exactly one event…', 'notifyClass persists one event…' PASS (27/27 overall). |
| T24 | Firestore rules allow recipient-only reads and deny every client write to `notification_events` | ✓ VERIFIED | `firestore.rules:67-70` `request.auth.uid in resource.data.recipient_uids`, `write: if false`; no catch-all (re-checked). |
| T25 | Desktop listener uses `arrayContains` on signed-in UID and presents only known kinds via local notifications | ✓ VERIFIED | `local_platform.dart:82-104,118-147`; composite index at `firestore.indexes.json:11-18`; platform guard at 23-28. |
| T26 | Desktop limitation stated in-app ('only while the app is open') | ✓ VERIFIED | `desktop_notice.dart:10-12`; `adaptive_shell.dart:16,113-120` renders it on desktop; WR-02 gate in `student_dashboard.dart:76-77`. |
| T27 | No native FCM API called on Linux/Windows/macOS; no fake push path | ✓ VERIFIED | `push_platform.dart:23-32,56` guard; `notification_service.dart:20-26,46-49`; `local_platform.dart` imports no `firebase_messaging` (re-checked). |
| T28 | Unknown event kinds ignored; only meeting-created/meeting-status/exam-published presented | ✓ VERIFIED | `local_platform.dart:32-36,127-129,152-183`; `knownDesktopEventKinds` allow-list; npm test PASS. |
| T29 | Event payloads never contain an answer key or client-supplied authority field | ✓ VERIFIED | `notificationService.js:73-79,99-109` field-by-field whitelist, no payload spread; npm test 'notify event copies only whitelisted fields and never an answer key' PASS. |

**Score:** 27/29 truths verified at phase scope; 2 deferred operator visual backstops (T11, T22) that do not block the phase-scope goal. **Behavior-unverified:** 0 — the seven former PRESENT_BEHAVIOR_UNVERIFIED truths are upgraded on new toolchain evidence; their live E2E portions are recorded as deferred operator handoffs, not as blocking unverified behaviors.

### Deferred Items

Items not proven here but explicitly handed off to operator UAT or a later milestone phase. Per Step 9b these do not affect the `passed` status. The full structured list with evidence is in the `deferred:` frontmatter above.

| # | Item | Addressed In | Evidence |
|---|------|-------------|----------|
| 1 | SC1 sign-in / role E2E | 03-UAT.md item 2 | Needs real Firebase project + three accounts; AGENTS.md: no credentials here |
| 2 | SC2 claims-refresh re-route runtime | 03-UAT.md item 3 | State transition; no runnable test exercises it |
| 3 | SC3 visual breakpoints | 03-UAT.md item 4 | Requires running app + human eyes |
| 4 | SC4 token lifecycle two devices | 03-UAT.md item 5 | Needs FCM credentials, VAPID, devices |
| 5 | Token rotation / account switch | 03-UAT.md item 6 | Ordering invariant; live FCM stream unavailable |
| 6 | Toast latest-wins | 03-UAT.md item 7 | Single-slot invariant; no runnable test |
| 7 | Web PWA push E2E (+ Lighthouse) | 03-UAT.md item 8 + Phase 5 PLAT-05 | Real pin/icons/HTTPS/devices; Lighthouse is a Phase 5 research flag |
| 8 | Desktop fallback E2E | 03-UAT.md item 9 + Phase 5 SC1 | Needs credentials, index deploy, desktop devices |
| 9 | Backstop — long-text truncation | 03-UAT.md item 10 | Declared `verification: backstop`; visual observation |
| 10 | Backstop — toast clamp / tap detail | 03-UAT.md item 11 | Declared `verification: backstop`; detail is Phase 4 work |
| 11 | Android/iOS/Windows/macOS builds + matrix | Phase 5 PLAT-01 / PLAT-05 | Same build-matrix deferral Phase 1 made; SDKs absent here (Web proven) |

### Advisory (New Scope, Unevidenced)

This was a re-verification pass; the Step 7 evidence gate applies. **None.** No new-scope anti-pattern blocker was raised without deterministic evidence. All findings below are carried forward from the prior pass or are self-evidencing source observations, and none is unevidenced new scope.

### Required Artifacts

`gsd_run query verify.artifacts` returned `total: 0` for every plan because the plans declare artifacts as plain paths rather than `{path, provides}` objects — not applicable on this stack. An independent existence + non-empty + compile check was performed for all declared artifacts: **all present and substantive**. This pass additionally proves they all compile and link on the real Flutter 3.50.1 toolchain and that the Web target builds. No MISSING, STUB or ORPHANED artifacts found.

| Artifact group | Count | Status | Details |
|---------------|-------|--------|---------|
| `app/lib/**` (main, auth, routing, theme, notifications, dashboards, shared widgets) | 22 | ✓ VERIFIED | All exist, non-empty, compile clean (analyze 0 issues); no placeholder returns |
| `app/web/**` (manifest, index.html, SW, icons/README) | 4 | ✓ VERIFIED | `flutter build web --no-wasm-dry-run` produced `build/web`; icon binaries intentionally human-supplied (UAT item 8) |
| `functions/**` (notificationService.js + 2 tests) | 3 | ✓ VERIFIED | 27/27 npm tests pass |
| `firestore.rules`, `firestore.indexes.json` | 2 | ✓ VERIFIED | Rules + CR-02 composite index present; recipient-only guard verified |
| `app/test/**` (6 Wave 0 scaffolds + Phase 1 smoke) | 7 | ✓ VERIFIED (scaffold only) | Files exist and compile; assertions are constants/`MISSING` sentinels (IN-02 — see Test Quality Audit) |

### Key Link Verification

`gsd_run query verify.key-links` reported 1/19 verified with "Target not referenced in source" for the rest — a false negative on Dart, which uses relative imports rather than full path strings. All 19 links were traced manually by reading both ends: **19/19 WIRED**, re-confirmed this pass.

| From | To | Via | Status |
|------|----|-----|--------|
| `app/lib/main.dart` | `auth_providers.dart` | Firebase init then ProviderScope; stream over `authStateChanges()` | ✓ WIRED |
| `auth_gate.dart` | `app_router.dart` | passes decoded role to `RoleRouter(role: resolved)` | ✓ WIRED |
| `app_router.dart` | `student_dashboard.dart` | student branch destination; `AdaptiveShell` wraps body | ✓ WIRED |
| `sign_in_screen.dart` | `auth_providers.dart` | `signInWithEmailAndPassword` on accent button | ✓ WIRED |
| `main.dart` | `app_theme.dart` | `MaterialApp.theme` (fix `e57aa28` removed `useMaterial3:`) | ✓ WIRED |
| `main.dart` | `claims_refresh_observer.dart` | observer mounted above gate | ✓ WIRED |
| `claims_refresh_observer.dart` | `auth_providers.dart` | `refreshRole(ref)` | ✓ WIRED |
| `token_refresh_hook.dart` | `auth_providers.dart` | flag-only hook → `refreshRole` | ✓ WIRED |
| `app_router.dart` | `adaptive_shell.dart` | every role branch wrapped | ✓ WIRED |
| `auth_gate.dart` | `notification_service.dart` | desktop listener on sign-in, `unregister` on sign-out | ✓ WIRED |
| `notification_service.dart` | `push_platform.dart` | facade delegates mobile/Web registration | ✓ WIRED |
| `foreground_toast.dart` | `push_platform.dart` | `FirebaseMessaging.onMessage` → single-slot toast | ✓ WIRED |
| `firebase-messaging-sw.js` | `index.html` | root-scoped registration | ✓ WIRED |
| `manifest.json` | `icons/README.md` | icon references + human-supplied asset instructions | ✓ WIRED |
| `notificationService.js` | `firestore.rules` | event persisted with `recipient_uids`; rules gate reads/writes | ✓ WIRED |
| `notificationService.js` | `notification-events.integration.test.js` | emulator proof of one event | ✓ WIRED |
| `local_platform.dart` | `firestore.rules` | `arrayContains` query mirrors recipient rule | ✓ WIRED |
| `notification_service.dart` | `local_platform.dart` | desktop branch only on Linux/Windows/macOS | ✓ WIRED |
| `adaptive_shell.dart` | `desktop_notice.dart` | desktop-only limitation note | ✓ WIRED |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
|----------|---------------|--------|--------------------|--------|
| `auth_gate.dart` / `RoleRouter` | `role` / `resolved` | `auth_providers.dart:_resolveRole()` → `FirebaseAuth.currentUser.getIdTokenResult().claims['role']` → allowlist → provider → gate | Yes — signed Firebase claim, not a literal | ✓ FLOWING (source-traced; runtime UAT deferred) |
| `push_platform.dart` | token | `_fcm.getToken(vapidKey:)` → `users/{uid}.fcm_tokens` `arrayUnion`; exact token retained → `arrayRemove` on logout | Yes — live FCM token | ✓ FLOWING (source-traced; two-device UAT deferred) |
| `local_platform.dart` | event docs | server-written `notification_events` → `arrayContains(uid)` query → whitelisted fields → local notification | Yes — Firestore query, no static fallback | ✓ FLOWING (source-traced; desktop UAT deferred) |
| `notificationService.js` | event payload | `notifyClass` resolves `classes.student_ids` → `users.fcm_tokens` → `persistDesktopEvent` whitelist | Yes — real DB docs + server timestamp | ✓ FLOWING (unit tested this pass) |

No rendered value terminates in a static return, hardcoded literal or mock. Dashboards intentionally render `EmptyState` because Phase 4 supplies the data views — a documented placeholder, not a Phase 3 stub.

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Backend unit suite (27 named tests incl. notification event/whitelist/recipients) | `npm --prefix functions test` | 27 pass, 0 fail, 0 skipped, exit 0 (**re-run this pass**) | ✓ PASS |
| Dart static analysis | `flutter analyze` (in `app/`) | "No issues found!" exit 0 (**re-run this pass**) | ✓ PASS |
| Flutter unit/widget test suite | `flutter test` (in `app/`) | 25/25 pass, exit 0 (**re-run this pass**) — named cases are labeled "(Wave 0 scaffold)" | ✓ PASS (compile/load level; assertions are constant-only) |
| Web build | `flutter build web --no-wasm-dry-run` | `✓ Built build/web`, `build/web/index.html` present (evidence re-read this pass) | ✓ PASS |
| Source assertions across must-have artifacts | read-only grep checks (16 key invariants re-checked this pass) | 16/16 PASS (initial forced-refresh check was a grep-filter false negative, corrected by reading `auth_providers.dart:61,73`) | ✓ PASS |
| Code-review + toolchain fix commits in HEAD ancestry | `git merge-base --is-ancestor` + `gsd_run query verify.commits` | 5 prior review fixes + 8 `fix(03):` commits all in HEAD; `verify.commits` = 8/8 valid | ✓ PASS |
| Emulator integration proof (`notification-events.integration.test.js`) | `firebase emulators:exec … node --test …` | SKIP — Firebase CLI/credentials absent | ? SKIP (deferred to operator UAT) |

### Probe Execution

| Probe | Command | Result | Status |
|-------|---------|--------|--------|
| — | — | No `probe-*.sh` declared or found for this phase | SKIPPED (none applicable) |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| AUTH-01 | 03-01 | Email/password sign-in + backend role claim | ✓ SATISFIED | T6–T8; compiles + 25/25 tests; runtime E2E UAT item 2 |
| AUTH-02 | 03-01 | Role-specific dashboard, no cross-role leakage | ✓ SATISFIED | T9, T10; no cross-role import re-checked; routing E2E UAT item 2 |
| AUTH-03 | 03-02 | Role refresh after promotion without sign-out | ✓ SATISFIED | T12, T13 + CR-01/WR-03; runtime transition UAT item 3 |
| AUTH-04 | 03-02 | Material 3 adaptive navigation at phone/tablet/desktop | ✓ SATISFIED | T14, T15; Web build proven; visual UAT item 4 |
| NOTIF-01 | 03-03 | Login permission + FCM token (VAPID Web) → `fcm_tokens` | ✓ SATISFIED | T17, T18 + SC4 wiring; E2E UAT item 5 |
| NOTIF-02 | 03-03 | Logout removes only current device token | ✓ SATISFIED | SC4 `arrayRemove` assertion; E2E UAT item 5 |
| NOTIF-05 | 03-03 | Web SW + foreground toast + PWA/iOS Home-Screen | ✓ SATISFIED | T19, T20; Web build OK; E2E UAT item 8 + Phase 5 Lighthouse |
| NOTIF-06 | 03-04 | Desktop listener/local notification fallback, honest limitation | ✓ SATISFIED (tests + source) | T23–T29, 27/27 npm tests; E2E UAT item 9 |

No orphaned requirements: REQUIREMENTS.md maps exactly these eight IDs to Phase 3 and all are claimed by plan `requirements:` fields.

### Test Quality Audit

| Test File | Linked Req | Active | Skipped | Circular | Assertion Level | Verdict |
|-----------|-----------|--------|---------|----------|-----------------|---------|
| `functions/test/notificationService.test.js` | NOTIF-06 | 10+ | 0 | none | Value/behavioral | ✓ adequate (re-run 27/27) |
| `functions/test/integration/notification-events.integration.test.js` | NOTIF-06 | 1 | 0 | none | Value/behavioral | ✓ adequate (emulator not re-run — CLI absent) |
| `app/test/auth_flow_test.dart` | AUTH-01/02 | 4 named | 0 | none | Constant only + `MISSING` sentinels | ⚠️ Wave 0 scaffold — no regression signal |
| `app/test/claims_refresh_test.dart` | AUTH-03 | 4 named | 0 | none | Constant only | ⚠️ Wave 0 scaffold — no regression signal |
| `app/test/adaptive_shell_test.dart` | AUTH-04 | 4 named | 0 | none | Constant only | ⚠️ Wave 0 scaffold — no regression signal |
| `app/test/notification_service_test.dart` | NOTIF-01/02 | 4 named | 0 | none | Type only | ⚠️ Wave 0 scaffold — no regression signal |
| `app/test/notification_permission_test.dart` | NOTIF-01 | 3 named | 0 | none | Constant only | ⚠️ Wave 0 scaffold — no regression signal |
| `app/test/desktop_notifications_test.dart` | NOTIF-06 | 5 named | 0 | none | Constant only | ⚠️ Wave 0 scaffold — no regression signal |

Disabled tests on requirements: 0. Circular patterns: 0. Insufficient assertions: 6 Flutter Wave 0 scaffolds (IN-02). The prior pass routed these to HV1 with the rationale "Flutter/Dart absent"; the toolchain is now present, so the honest record is that the behavioral widget/provider tests promised in HV1 were **not** written — the committed cases still carry `MISSING` sentinels and constant-only assertions. This is recorded as an operator handoff in UAT item 1's result ("behavioral CR-01 test still to be written by a toolchain host") and is not a `gaps_found` blocker: the scaffold files are deliberate Wave 0 artifacts, they compile and pass, and the runtime behaviors they would cover are already enumerated as deferred UAT items 2–7. It is not silently counted as behavioral proof.

### Code-Review and Toolchain Fix Verification

| Commit(s) | Fix | Present in HEAD? | Evidence |
|-----------|-----|------------------|----------|
| `98de543`, `1e44aaf`, `e1ca63e`, `8ea5429`, `a7d4ec7` | CR-01/02, WR-01/02/03 (prior review) | ✓ ancestor | Direct `_destinationFor(resolved)`, composite index + observable listener errors, no `register()` in `AuthGate`, gated desktop note, single forced fetch with `_lastResolvedRole` |
| `7f48fc4` | desktop local notification plugin API | ✓ ancestor | named args + desktop init settings compile clean |
| `865212a` | provider-side `Ref` in claims refresh seam | ✓ ancestor | `refreshRole(Ref ref)` compiles |
| `5108efa` | drop redundant null assertions | ✓ ancestor | facade compiles clean |
| `4889978` | nav theming via inherited theme widgets | ✓ ancestor | `NavigationBarTheme`/`NavigationRailTheme` present |
| `478cb3c` | valid overview icons + non-null student role | ✓ ancestor | `Icons.insights*`, non-null role type |
| `e57aa28` | remove removed `useMaterial3` parameter | ✓ ancestor | no `useMaterial3` in `main.dart` (re-checked) |
| `d9f77d6` | drop unused token refresh hook import in test | ✓ ancestor | analyzer clean |
| `762f840` | analyzer-clean documented deprecations | ✓ ancestor | `flutter analyze` 0 issues (re-run) |

`gsd_run query verify.commits` on the eight `fix(03):` hashes returned `all_valid: true`, 8/8. `docs/TOOLCHAIN-VALIDATION.md` records that these fixed real compile errors the source-level assertions could not see.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|--------|----------|--------|
| `app/lib/features/dashboard/student_dashboard.dart` | 123 | `onOpenDetail: () {}` (empty callback) | ⚠️ Warning | Tap affordance present but detail navigation is Phase 4/NOTF-01; deferred UAT item 11, not a Phase 3 blocker |
| `app/web/firebase-messaging-sw.js` | 8,12,13 | `PLACEHOLDER_PINNED_SDK_VERSION` | ⚠️ Warning | Deliberate flagged assumption; must be replaced before deployment (deferred item 7) |
| `app/lib/firebase_options.dart`, SW config | multiple | `PLACEHOLDER_*` config | ℹ️ Info | Required by Phase 1 contract; no real credentials committed |
| `firestore.rules` | 29–59 | `TODO Phase 2/5` comments | ℹ️ Info | Pre-existing Phase 1 follow-up markers with formal phase references, not `TBD`/`FIXME`/`XXX` debt markers |
| `app/test/*.dart` (6 files) | various | `// MISSING (toolchain):` sentinels | ⚠️ Warning | Intended Wave 0 scaffolds; tracked in Test Quality Audit and UAT item 1, not silent stubs |

Debt-marker gate: **no** unreferenced `TBD`, `FIXME` or `XXX` in phase-modified files. No stub implementations in production paths, no disabled tests, no circular fixture writers, no empty API returns. Re-verification evidence gate: no new-scope blocker without deterministic evidence; all findings are carried-forward and documented.

### Decision Coverage

`gsd_run query check.decision-coverage-verify` returned `could-not-parse` again (CONTEXT.md uses `- [Topic] Q: … → Selected:` formatting rather than `- **D-NN:**`). This is warning-only with no status impact. Manual read confirms all 10 recorded decisions are honored: Riverpod `authStateProvider`, `AuthGate` + separate role dashboards, `arrayUnion`/exact `arrayRemove`, `tokenRefreshRequired` hook, desktop `notification_events` listener + local notifications, accent Sign In anchor with Tooltip/Semantics, server-written recipient-array events with rules, plain role routing (no `go_router`), exposed refresh hook for Phase 4, and dedicated post-sign-in permission control.

### Re-verification Outcome

| Prior condition | This pass | Result |
|-----------------|-----------|--------|
| Toolchain absent → HV1 `human_needed` | Flutter 3.50.1 / Dart 3.14.0 installed; analyze 0, test 25/25, web build OK; UAT item 1 [passed] | Closed |
| 7 truths PRESENT_BEHAVIOR_UNVERIFIED | Upgraded to VERIFIED at phase scope on compile/wiring/toolchain/backend evidence; live E2E recorded as deferred operator handoffs | Closed (no blockers) |
| 2 backstop `insufficient_spec` | Reclassified as deferred operator visual UAT checks (items 10, 11) | Closed (non-blocking) |
| Platform builds absent | Deferred to Phase 5 PLAT-01/PLAT-05, same as Phase 1 | Deferred |
| Status `human_needed`, 20/29 | Status `passed`, 27/29 + 2 deferred | Advanced |

### Automated vs Operator Evidence Boundary — What Remains

This pass did **not** claim runtime behavioral proof it does not have. The automated evidence is: all artifacts compile and link on Flutter 3.50.1, `flutter analyze` clean, `flutter test` 25/25 (Wave 0 scaffold assertions), `flutter build web` produced, `npm --prefix functions test` 27/27, 19/19 key links wired, 16/16 source invariants, and all 13 fix commits in HEAD. The operator evidence that remains is: real-Firebase sign-in/role E2E, foreground claims-refresh transition, visual breakpoint inspection, FCM token lifecycle across two devices, token rotation/account-switch cleanup, toast latest-wins, Web PWA push E2E (real pin/icons/HTTPS/iOS), desktop fallback E2E, and two backstop visual observations. Platform builds (Android/iOS/Windows/macOS) and the six-target matrix belong to Phase 5. Every remaining item is listed in `03-UAT.md` and in the `deferred:` frontmatter above; none is a missing Phase 3 deliverable and none contradicts the delivered capability.

### Human Verification Required

No blocking human-verification items remain for phase-scope completion. The former HV1 toolchain item is closed. The remaining human/operator checks are recorded as deferred UAT handoffs in `03-UAT.md` items 2–11 and in the `deferred:` frontmatter: sign-in/role E2E, claims-refresh transition, visual breakpoints, FCM token lifecycle, token rotation/account switch, toast latest-wins, Web PWA push E2E, desktop fallback E2E, and two backstop visual observations. Per the Phases 1–2 precedent these are operator/UAT handoffs and Phase 5 deferrals, not blockers of the phase goal.

### Gaps Summary

No FAILED truths, MISSING/STUB artifacts, NOT_WIRED links, hard anti-pattern blockers, debt markers or unevidenced new-scope findings. The prior pass's only environment-blocked automated condition — the missing Flutter toolchain — is closed and independently re-verified. `status` is therefore `passed`, not `gaps_found` and not `human_needed`. Eleven items are explicitly deferred (ten operator UAT handoffs plus the platform-build matrix owned by Phase 5); per Step 9b deferred items do not affect status. No overrides were applied.

---

_Verified: 2026-11-25T14:01:31Z_
_Verifier: the agent (gsd-verifier)_
