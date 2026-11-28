---
phase: 03-flutter-core-auth-routing-push-client
plan: 03
subsystem: notifications
tags: [flutter, firebase-messaging, fcm, web-push, pwa, service-worker, riverpod, material3, wave0-tests, dart]
requires:
  - phase: 03-flutter-core-auth-routing-push-client
    provides: "authStateProvider / roleProvider and the refreshRole seam from 03-01"
  - phase: 03-flutter-core-auth-routing-push-client
    provides: "AdaptiveShell and the student dashboard body from 03-02"
provides:
  - "Single notification facade with FCM mobile/Web registration, exact-token logout and rotation/dedupe"
  - "0-or-1 plain-text foreground toast with three-line clamp, latest winning, wired to onMessage"
  - "Dedicated post-sign-in permission control and non-blocking denial/unavailable note on the student dashboard"
  - "Installable PWA manifest with 192/512/maskable icon references and iOS Home-Screen metadata"
  - "Root-scoped firebase-messaging-sw.js with two compat SDK imports, placeholder config and background handler"
  - "Two Wave 0 permission/token-lifecycle test scaffolds with named cases"
affects: [03-04, phase-4-feature-verticals, phase-5-verification]
tech-stack:
  added: []
  patterns:
    - "Platform facade: mobile/Web FCM behind one stable interface; desktop FCM APIs explicitly excluded (03-04 owns fallback)"
    - "Token local state is provider-memory only; arrayUnion dedupe on register, exact arrayRemove on logout/switch, add-new-then-remove-old on rotation"
    - "One onMessage subscription with a swappable presenter; ScaffoldMessenger replacement gives latest-wins 0-or-1 toast"
    - "All web secrets are --dart-define / PLACEHOLDER_*; no credential or VAPID literal is committed"
key-files:
  created:
    - app/lib/core/notifications/notification_service.dart
    - app/lib/core/notifications/push_platform.dart
    - app/lib/core/notifications/foreground_toast.dart
    - app/lib/features/auth/enable_notifications_button.dart
    - app/lib/shared/widgets/permission_note.dart
    - app/web/icons/README.md
    - app/test/notification_service_test.dart
    - app/test/notification_permission_test.dart
  modified:
    - app/lib/core/auth/auth_gate.dart
    - app/lib/features/dashboard/student_dashboard.dart
    - app/web/manifest.json
    - app/web/index.html
    - app/web/firebase-messaging-sw.js
key-decisions:
  - "D-03: client-direct arrayUnion on login with Web VAPID, arrayRemove of only the exact presenting token on logout; other devices survive"
  - "D-08: permission is requested from a dedicated post-sign-in control, never from the Sign In gesture (iOS 16.4+ requires its own gesture)"
  - "Rotation writes the new token before removing the exact old one and deduplicates first, so a mid-rotation failure cannot leave the device unsubscribed"
  - "The app-level frontend toast has a single onMessage subscription; no notification center is built (NOTF-01 is outside this phase)"
  - "The compat SDK pin is an explicitly flagged PLACEHOLDER token, not an invented version: no toolchain or docs fetch was available to verify one"
patterns-established:
  - "Auth-transition token lifecycle: AuthGate listens to authStateProvider and registers/unregisters by uid, ignoring repeated values"
  - "Denial-aware UX: facade reports registration outcome so the note reflects a real permission result instead of guessing"
  - "Wave 0 named-case scaffolds with explicit MISSING sentinels whenever the Flutter toolchain is absent"
requirements-completed: [NOTIF-01, NOTIF-02, NOTIF-05]
coverage:
  - id: D1
    description: "FCM token registration on login with Web VAPID and exact-token arrayRemove on logout"
    requirement: NOTIF-01
    verification:
      - kind: other
        ref: "shell: PUSH_LIFECYCLE_WIRING_OK (arrayUnion/arrayRemove/VAPID_PUBLIC_KEY/onMessage source assertions)"
        status: pass
    human_judgment: true
    rationale: "Real Firebase credentials, a VAPID key and a running app are required to inspect users/{uid}.fcm_tokens before and after logout across two devices."
  - id: D2
    description: "Rotation dedupe, account-switch clearing and desktop FCM guard"
    requirement: NOTIF-02
    verification:
      - kind: other
        ref: "shell: onTokenRefresh/clearLocalToken/TargetPlatform.{linux,windows,macOS} source assertions"
        status: pass
    human_judgment: true
    rationale: "Token rotation and cross-account behaviour need a live FCM token stream and two signed-in accounts."
  - id: D3
    description: "0-or-1 plain-text foreground toast, three-line clamp and tap affordance"
    requirement: NOTIF-05
    verification:
      - kind: other
        ref: "shell: onMessage subscription, maxLines: 3, TextOverflow.ellipsis, ScaffoldMessenger presenter"
        status: pass
    human_judgment: true
    rationale: "Toast visibility, clamping and latest-wins replacement are visual states; Flutter is absent in this environment."
  - id: D4
    description: "Root-served background service worker with two compat imports, placeholder config and background handler"
    requirement: NOTIF-05
    verification:
      - kind: other
        ref: "shell: PWA_WIRING_OK (exactly 2 importScripts, one shared pin token, onBackgroundMessage, PLACEHOLDER_*, root registration intact)"
        status: pass
    human_judgment: true
    rationale: "The compat SDK pin is a flagged placeholder; background delivery needs HTTPS hosting, a real config and a verified version."
  - id: D5
    description: "Installable PWA manifest and iOS Home-Screen push metadata"
    requirement: NOTIF-05
    verification:
      - kind: other
        ref: "shell: PWA_WIRING_OK (standalone, start_url, theme_color, 192/512/maskable, apple-touch-icon)"
        status: pass
    human_judgment: true
    rationale: "Lighthouse installability requires the four human-supplied binary icons and HTTPS hosting; none exist here."
  - id: D6
    description: "Dedicated post-sign-in permission control with a non-blocking denial note"
    requirement: NOTIF-01
    verification:
      - kind: other
        ref: "shell: PERMISSION_CONTROL_OK (register call, Tooltip/Semantics, 48dp target, permission_note.dart in student dashboard)"
        status: pass
    human_judgment: true
    rationale: "iOS gesture semantics and denial UX need a real device/PWA; source assertions cannot prove the prompt timing."
  - id: D7
    description: "Two Wave 0 test scaffolds with named token-lifecycle and permission cases"
    verification:
      - kind: other
        ref: "shell: named-case greps (login registration, exact-token logout, rotation dedupe, web VAPID; granted/denied/Web-unsupported)"
        status: pass
    human_judgment: true
    rationale: "flutter test is not runnable here; execution is deferred to end-of-phase UAT and recorded in the broken-windows ledger."
actuals:
  tokens: 7521
  tasks: 3
  commits: 4
duration: 5 min
completed: 2026-11-25
status: complete
plan_head_before: 1e59763896cf6cd8b44e25abc2eb625b9fdbf653
plan_head_after: e13a5f7286f9ca2785a9f4795bc5d30ea236466d
---

# Phase 3 Plan 03: Push Client & Installable PWA Summary

**FCM token lifecycle facade with Web VAPID and exact-token logout, a plain-text foreground toast, and an installable PWA with a root push service worker**

## Performance

- **Duration:** 5 min
- **Started:** 2026-11-25T04:26:15Z
- **Completed:** 2026-11-25T04:31:59Z
- **Tasks:** 3/3
- **Files modified:** 13 (8 created, 5 modified)

## Accomplishments

- Built `NotificationService` as the single facade and `PushPlatform` as the mobile/Web implementation: `requestPermission()` then `getToken(vapidKey: String.fromEnvironment('VAPID_PUBLIC_KEY'))` on Web, `getToken()` on Android/iOS, written with `arrayUnion` into `users/{uid}.fcm_tokens`.
- Logout removes exactly the remembered presenting token with `arrayRemove`; account switches and rotation dedupe first, rotate add-new-then-remove-old, and all local token state stays in provider memory only.
- Added `ForegroundToast` with one guarded `onMessage` subscription and a swappable presenter; the student dashboard attaches a `ScaffoldMessenger` presenter so a new message replaces the current snack bar (0-or-1, latest wins). `ForegroundToastBanner` renders plain text with a three-line ellipsis clamp and a tap affordance.
- Wired `AuthGate` to register on sign-in and unregister with the previous uid's exact token on sign-out/account switch, ignoring repeated stream values.
- Added the dedicated post-sign-in "Enable notifications" control (accent CTA, Tooltip/Semantics, 48×48dp target) and a non-blocking `PermissionNote` for denied/unavailable states; the dashboard stays fully usable.
- Replaced the placeholder PWA assets: real description and 192/512/maskable icon references in `manifest.json`, iOS Home-Screen metadata in `index.html`, and a root-served `firebase-messaging-sw.js` with two compat imports at one flagged pin, placeholder-only config and `onBackgroundMessage`.
- Committed two Wave 0 named-case scaffolds with honest MISSING sentinels for the absent Flutter toolchain.

## Task Commits

Each task was committed atomically, with hooks enabled (no `--no-verify`):

1. **Task 1 (tracer): End-to-end FCM token registration and exact-token logout** — `912bd86` (feat)
2. **Task 2: Installable PWA — manifest icons, iOS metadata, root push service worker** — `565a388` (feat)
3. **Task 3: Permission control, non-blocking denial note and Wave 0 permission tests** — `d692861` (feat)
4. **Rule 2 acceptance-gate fix: runtime toast subscription/presenter** — `e13a5f7` (fix, see Deviations)

**Plan metadata:** the final `docs(03-03)` commit (SUMMARY + STATE + ROADMAP + REQUIREMENTS).

## Files Created/Modified

- `app/lib/core/notifications/notification_service.dart` — facade, guarded subscription, presenter seam, bool registration outcome (created).
- `app/lib/core/notifications/push_platform.dart` — FCM platform implementation, array writes, rotation, desktop guard (created).
- `app/lib/core/notifications/foreground_toast.dart` — single-slot toast state and plain-text banner (created).
- `app/lib/core/auth/auth_gate.dart` — register/unregister on auth transitions (modified).
- `app/lib/features/auth/enable_notifications_button.dart` — dedicated permission control (created).
- `app/lib/shared/widgets/permission_note.dart` — non-blocking denial/unavailable note (created).
- `app/lib/features/dashboard/student_dashboard.dart` — hosts the control, note and toast presenter (modified).
- `app/web/manifest.json`, `app/web/index.html`, `app/web/firebase-messaging-sw.js`, `app/web/icons/README.md` — installable PWA and push worker wiring (3 modified, 1 created).
- `app/test/notification_service_test.dart`, `app/test/notification_permission_test.dart` — Wave 0 named cases (created).

## Decisions Made

- Followed locked decisions D-03 and D-08 verbatim; no new router, package, credential or backend contract change.
- Rotation writes the new token before removing the old one so a failure cannot silently unsubscribe the device; local state advances only after both writes succeed.
- The compat SDK pin is a single `PLACEHOLDER_PINNED_SDK_VERSION` token in both URLs. No toolchain, npm registry access or Context7 fetch was available, so no version string was invented; the README flags exact toolchain-time replacement steps.
- The desktop FCM path is excluded here rather than faked; 03-04 owns the Firestore-listener/local-notification fallback.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing Critical] Facade did not report registration outcome**
- **Found during:** Task 3 acceptance-criteria verification.
- **Issue:** `register` returned `Future<void>`, so the dashboard could not distinguish denied permission from success and the must-have "denying permission shows a non-blocking note" could not be driven by a real result.
- **Fix:** `NotificationService.register` now returns `Future<bool>` (true only when a token was obtained and written). AuthGate still ignores the result; the enable control reports it to the dashboard.
- **Files modified:** `app/lib/core/notifications/notification_service.dart`
- **Verification:** `PERMISSION_CONTROL_OK` re-run green after the change.
- **Committed in:** `d692861`

**2. [Rule 2 - Missing Critical] Foreground toast was never subscribed or presented**
- **Found during:** final overall verification (re-running every task gate).
- **Issue:** `ForegroundToast.start()` existed but nothing called it, and no presenter was attached, so no `onMessage` toast would appear at runtime.
- **Fix:** the facade starts the guarded subscription on first use (desktop skipped), exposes a swappable presenter seam, and the student dashboard attaches/clears a `ScaffoldMessenger` presenter that renders `ForegroundToastBanner` (latest wins).
- **Files modified:** `notification_service.dart`, `foreground_toast.dart`, `student_dashboard.dart`
- **Verification:** all three plan gates re-run green plus `PASS:runtime-toast-wired`.
- **Committed in:** `e13a5f7`

### Tracer feedback gate interpretation

Task 1 is a `type="tracer"` slice whose `<verify>` carries both an `<automated>` gate and a `<human-check>`. The task has no `gate="blocking-human"`; the plan's `<verification>` section explicitly states that no Flutter command runs here and that token lifecycle is collected as a `<human-check>` for end-of-phase UAT. The automated portion was re-run end-to-end and passed before expansion (`PUSH_LIFECYCLE_WIRING_OK`), and the runtime check was recorded as an end-of-phase UAT item rather than halting the plan. This matches the 03-01 and 03-02 precedent in this phase; no blocking-human gate was bypassed. Recorded as a judgment call for audit.

---

**Total deviations:** 2 auto-fixed (Rule 2) + 1 documented tracer-gate interpretation.
**Impact:** No scope creep outside the plan's 13 files; no new dependency, credential or backend/rules change. `firestore.rules`, `functions/` and `app/pubspec.yaml` are untouched.

## Issues Encountered

- Flutter/Dart are not installed, so `flutter analyze`, `flutter test` and device builds could not run. Firebase/Riverpod API spellings follow the pinned research examples (flagged `[ASSUMED]` there) and must be compiled on a toolchain-equipped host. No build command was invented or emitted as runnable here.
- Web fetch and Context7/`ctx7` were unavailable, so the compat SDK version could not be verified; the placeholder pin is documented rather than guessed.
- `gsd_run` is available only via the node shim; the protected-branch probe reports `master`, but this is the explicit sequential executor dispatch on the main working tree (`branching_strategy: none`, all prior plans committed here), so task commits proceeded on `master` with hooks enabled.
- `.planning/WINDOWS.md` had a pre-existing count disagreement (frontmatter 17 open / 1 fixed vs. JSON 18 open / 0 fixed): entry #2's JSON status still read `open` although its markdown row and frontmatter recorded it as fixed in 03-01. One JSON status/reason/resolved_at field set was aligned to the already-recorded `fixed` decision so the five new ledger entries could be appended. No defect status was changed beyond that repair.

## User Setup Required

The plan's `user_setup` block applies to a real deployment (this checkout keeps placeholder config only):

- Generate a Web Push (VAPID) key pair in Firebase Console → Cloud Messaging → Web configuration → Web Push certificates and pass the public key via `--dart-define=VAPID_PUBLIC_KEY=...`. Never commit the private key or the public key literal.
- Place `192.png`, `512.png`, `maskable.png` and `apple-touch-icon.png` in `app/web/icons/` before a Lighthouse installability audit (see `app/web/icons/README.md`).
- Replace `PLACEHOLDER_PINNED_SDK_VERSION` in both worker URLs and the `PLACEHOLDER_*` config values on a toolchain-equipped host; regenerate `firebase_options.dart` locally with `flutterfire configure`.

No real credential was introduced by this plan.

## Known Stubs

| File | Detail | Resolution |
|------|--------|-----------|
| `app/test/notification_service_test.dart` | Four named cases carry MISSING sentinels; `flutter test` not runnable here | Execute on a toolchain-equipped host at end-of-phase UAT |
| `app/test/notification_permission_test.dart` | Granted/denied/Web-unsupported cases carry MISSING sentinels | Execute on a toolchain-equipped host at end-of-phase UAT |
| `app/lib/features/dashboard/student_dashboard.dart:119` | Toast tap affordance is a no-op (`onOpenDetail: () {}`) | Detail destination is a Phase 4 feature screen; NOTF-01 (notification center) is outside Phase 3 |
| `app/web/firebase-messaging-sw.js:12-13` | Compat SDK version is `PLACEHOLDER_PINNED_SDK_VERSION` | Replace with the verified toolchain-time pin per `app/web/icons/README.md` |
| `app/web/icons/` | Four binary icon assets are absent by design | Human-supplied per `user_setup`; installability verified only after they exist |

Recorded in `.planning/WINDOWS.md` alongside the pre-existing stubs.

## Threat Flags

None. All new surface (permission gesture, FCM token array write, push payload rendering, VAPID/config placeholders, root worker) is already in the plan's `<threat_model>` register T-03-08 through T-03-11 and T-03-SC. No network endpoint, auth path, file-access pattern or schema change was added, and `firestore.rules` still has exactly one `allow update: if isOwner(uid) && roleUnchanged()`.

## Next Phase Readiness

- Ready for 03-04 (desktop fallback): `NotificationService.isSupported` gives a single platform gate, so the desktop dashboards can add the honest listener/local-notification note without touching FCM here.
- Ready for Phase 4: the facade is the stable seam for token lifecycle and foreground toasts; the toast tap callback is the hook for feature detail screens.
- Blockers in code: none. Runtime token lifecycle, PWA installability and push delivery remain end-of-phase UAT items on a toolchain-equipped host with real credentials, VAPID and icons.

---
*Phase: 03-flutter-core-auth-routing-push-client*
*Completed: 2026-11-25*

## Self-Check: PASSED

- All 13 plan artifacts plus `03-03-SUMMARY.md` exist on disk.
- All four task commits (`912bd86`, `565a388`, `d692861`, `e13a5f7`) are ancestors of HEAD.
- All three plan gates re-run green: `PUSH_LIFECYCLE_WIRING_OK`, `PWA_WIRING_OK`, `PERMISSION_CONTROL_OK`.
- `importScripts` count is exactly 2 at one shared pin token; `manifest.json` parses as valid JSON.
- `grep -c 'allow update: if isOwner(uid) && roleUnchanged()' firestore.rules` = 1; `functions/`, `firestore.rules` and `app/pubspec.yaml` are unchanged in the plan range.
- No real credential, VAPID key or FCM token literal was introduced in any committed file.
