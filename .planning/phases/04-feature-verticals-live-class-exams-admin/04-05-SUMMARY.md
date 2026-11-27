---
phase: 04-feature-verticals-live-class-exams-admin
plan: 05
subsystem: ui
tags: [flutter, jitsi, platform-facade, dart-js-interop, webview-flutter, url-launcher, material3, tdd]

# Dependency graph
requires:
  - phase: 04-01
    provides: "Bearer ApiClient and the meeting join route seam used to obtain the server room secret and join URL"
  - phase: 03-02
    provides: "Material 3 AppTheme palette and shared Container/EmptyState presentation widgets"
provides:
  - "One JitsiMeetingRoom facade with a kIsWeb-first four-strategy resolver"
  - "Conditional dart:js_interop Web IFrame bridge with an Open in browser blocked fallback"
  - "Native Android/iOS SDK strategy, macOS webview strategy, Linux/Windows external-launch strategy"
  - "Persistent no-recording and teacher-only best-effort moderator notices plus a 48dp control bar"
  - "jitsi_platform_test.dart — 9 runnable resolver/fallback/notice/control/desktop tests"
affects:
  - "Plan 10 — the authorized join screen consumes this widget"
  - "All later Phase 4/5 plans that render live classes or tighten Jitsi security copy"

# Actuals (#2632) — chars/4 over the 10 files actually changed
actuals:
  tokens: 12438
  tasks: 2
  commits: 4

# Tech tracking
tech-stack:
  added:
    - "url_launcher 6.3.3 (human-approved exact pin, no caret / latest_version)"
  patterns:
    - "Conditional import selects a native stub vs. a dart:js_interop Web bridge at compile time"
    - "Injectable platform resolver, iframe factory, native join and URL launcher keep tests credential-free"
    - "Locked meet.jit.si host/scheme validation before any external launch or webview load"

key-files:
  created:
    - app/lib/features/video/jitsi_meeting_room.dart
    - app/lib/features/video/jitsi_native_platform.dart
    - app/lib/features/video/jitsi_iframe_platform.dart
    - app/lib/features/video/jitsi_iframe_bindings_stub.dart
    - app/lib/features/video/jitsi_iframe_bindings_web.dart
    - app/lib/features/video/jitsi_webview_platform.dart
    - app/lib/features/video/jitsi_external_platform.dart
    - app/test/jitsi_platform_test.dart
  modified:
    - app/pubspec.yaml
    - app/pubspec.lock

key-decisions:
  - "kIsWeb is checked before defaultTargetPlatform so a Web target can never enter the mobile SDK path (A-23)"
  - "The Web bridge lives behind a conditional import; dart:js_interop is unavailable on native, so the facade stays testable on Linux"
  - "Blocked Web IFrame and off-base desktop URLs degrade to exact UI-SPEC copy plus Open in browser; no room name is assembled on the client"
  - "Public meet.jit.si moderation is best-effort: remote commands are opportunistic and silent, and the no-recording/teacher notices are non-dismissible"
  - "url_launcher was installed only after the blocking-human pin approval recorded in Plan 01 was re-asserted"

patterns-established:
  - "One facade + four internal strategies; swapping a strategy does not change the roomName/joinUrl/title/isTeacher contract"
  - "Platform seams are injected as typedefs (resolver, iframe factory, native join, URL launcher) so no test needs a platform channel"

requirements-completed: [STUD-02, VID-01, VID-02, VID-03, TEACH-04]

# Coverage metadata — one entry per shipped deliverable
coverage:
  - id: D1
    description: "JitsiMeetingRoom selects exactly one strategy per platform, with Web decided before TargetPlatform"
    requirement: VID-03
    verification:
      - kind: unit
        ref: "app/test/jitsi_platform_test.dart#platform resolver returns the native strategy for Android and iOS"
        status: pass
      - kind: unit
        ref: "app/test/jitsi_platform_test.dart#platform resolver returns the IFrame strategy for Web before any platform check"
        status: pass
      - kind: unit
        ref: "app/test/jitsi_platform_test.dart#desktop strategies (Task 2) resolver maps macOS to webview and Linux/Windows to external"
        status: pass
    human_judgment: false
  - id: D2
    description: "A blocked Web IFrame renders exact copy plus an Open in browser recovery action without crashing"
    requirement: VID-03
    verification:
      - kind: automated_ui
        ref: "app/test/jitsi_platform_test.dart#a blocked Web IFrame shows the exact copy and Open in browser"
        status: pass
    human_judgment: false
  - id: D3
    description: "Persistent no-recording notice, teacher-only moderator notice and a six-target 48x48dp control bar with 8px gaps"
    requirement: VID-01
    verification:
      - kind: automated_ui
        ref: "app/test/jitsi_platform_test.dart#both persistent notices are present and moderator copy is teacher-only"
        status: pass
      - kind: automated_ui
        ref: "app/test/jitsi_platform_test.dart#control bar exposes six 48x48dp targets with 8px gaps"
        status: pass
    human_judgment: false
  - id: D4
    description: "macOS embeds the server join URL in a webview; Linux/Windows launch that exact URL and reject off-base URLs"
    requirement: STUD-02
    verification:
      - kind: automated_ui
        ref: "app/test/jitsi_platform_test.dart#macOS renders the webview strategy, not the external fallback"
        status: pass
      - kind: automated_ui
        ref: "app/test/jitsi_platform_test.dart#Linux and Windows launch the exact server join URL"
        status: pass
      - kind: automated_ui
        ref: "app/test/jitsi_platform_test.dart#an off-base join URL is never launched"
        status: pass
    human_judgment: false
  - id: D5
    description: "url_launcher is an exact 6.3.3 direct pin with no caret or latest_version"
    verification:
      - kind: other
        ref: "app/pubspec.yaml#url_launcher: 6.3.3"
        status: pass
    human_judgment: false
  - id: D6
    description: "Real six-target builds and Jitsi joins, Web IFrame fallback in a browser, and zero server-side video storage on a live project"
    requirement: VID-02
    verification: []
    human_judgment: true
    rationale: "This host has no Android/iOS/macOS/Windows/Linux SDKs and no real Firebase/Blaze credentials; an operator must run the six-target build and join matrix and confirm no recording appears server-side."

# Metrics
duration: 42min
completed: 2026-11-27
status: complete
plan_head_before: 31a6190875aba4e4282893b410588144f1cff027
plan_head_after: 3687aa85057f00213c4079473ecf0a8509854673
---

# Phase 04: Feature Verticals — Live Class, Exams & Admin — Plan 05 Summary

**One reusable JitsiMeetingRoom facade dispatches native/IFrame/webview/external strategies with a kIsWeb-first resolver, a blocked-IFrame recovery action, persistent no-recording and best-effort-moderator notices, and a real Linux/Windows launch of the server-provided meet.jit.si URL**

## Performance

- **Duration:** 42 min
- **Started:** 2026-11-27T07:41:06Z
- **Completed:** 2026-11-27T08:23:13Z
- **Tasks:** 2/2
- **Files modified:** 10 (8 created, 2 modified)

## Accomplishments

- Built `JitsiMeetingRoom` with an injectable resolver: native SDK on Android/iOS, Jitsi IFrame API on Web, `webview_flutter` on macOS, `url_launcher` external launch on Linux/Windows. `kIsWeb` is decided first, so the mobile SDK path is unreachable from Web or desktop.
- Wired the Web IFrame API through a `dart:js_interop` bridge loaded behind a conditional import; construction failure degrades to the exact blocked copy and an "Open in browser" action instead of crashing.
- Kept the mobile SDK import confined to exactly one file (`jitsi_native_platform.dart`); a source gate confirms the count is 1 and no FCM import exists in the video feature.
- Rendered the P2P no-recording notice on every platform and the teacher-only best-effort moderator notice, using only AppTheme's #FFFFFF / #E8F0FE / #0D47A1 palette. Six 48×48dp controls sit in one `Wrap` with 8px gaps.
- Installed the human-approved exact `url_launcher: 6.3.3` pin and validated that any external launch or webview load targets a well-formed `https://meet.jit.si/...` URL from the server; no room name is constructed on the client.
- Verified end-to-end: focused suite 9/9, full suite 54/54, `flutter analyze` clean, `flutter build web` succeeded twice (before and after the desktop strategies), recording gate 2, SDK-import gate 1.

## Task Commits

Each task followed RED → GREEN. Hooks ran normally; `--no-verify` was never used.

**Task 1: JitsiMeetingRoom facade with mobile and Web strategies**

1. `ca610a9` — `test(04-05): add failing tests for the Jitsi platform facade` (RED; compile failure on the missing resolver/facade API)
2. `c9231ce` — `feat(04-05): implement JitsiMeetingRoom facade with native and Web strategies` (GREEN; 5/5 focused tests)

**Task 2: macOS webview, Linux/Windows external launch, and url_launcher pin**

3. `b1306e8` — `test(04-05): add failing tests for macOS webview and external launch` (RED; compile failure on the missing desktop strategy API)
4. `3687aa8` — `feat(04-05): add macOS webview, Linux/Windows external launch and url_launcher pin` (GREEN; 9/9 focused tests)

**Plan metadata:** included in the final `docs(04-05)` metadata commit that closes this plan.

## TDD Gate Compliance

| Task | RED | GREEN | REFACTOR | Result |
|------|-----|-------|----------|--------|
| 1 | `ca610a9` (compile failure on missing facade API) | `c9231ce` | — | Pass |
| 2 | `b1306e8` (compile failure on missing desktop API) | `3687aa8` | — | Pass |

Both RED runs were captured unmodified under `.gsd/tdd-evidence/04-05/` (ignored). `gsd-tools check tdd-red-evidence` returns `INVALID_RED / invalid_record` because it has no Flutter/Dart report adapter (`Unsupported report format`); the compile-failure RED is the expected static-language form for a brand-new API and matches the 04-02 precedent. `workflow.tdd_mode` is false for this project, so the gate is advisory. No REFACTOR commit was needed — both GREEN implementations were already minimal.

## Files Created/Modified

- `app/lib/features/video/jitsi_meeting_room.dart` — facade, resolver, notices, 48dp control bar and strategy dispatch.
- `app/lib/features/video/jitsi_native_platform.dart` — sole mobile-SDK import; joins by server room name with welcome page and recording disabled.
- `app/lib/features/video/jitsi_iframe_platform.dart` — Web IFrame widget, exact copy constants and injectable factory with blocked fallback.
- `app/lib/features/video/jitsi_iframe_bindings_stub.dart` / `jitsi_iframe_bindings_web.dart` — compile-time native stub and Web-only `JitsiMeetExternalAPI` bridge.
- `app/lib/features/video/jitsi_webview_platform.dart` — macOS webview load with honest fallback.
- `app/lib/features/video/jitsi_external_platform.dart` — locked-base URL validation and external launch.
- `app/test/jitsi_platform_test.dart` — 9 platform/fallback/notices/controls/desktop tests with injected seams.
- `app/pubspec.yaml` / `app/pubspec.lock` — exact `url_launcher: 6.3.3` pin and resolved transitive set.

## Decisions Made

- `kIsWeb` first, `defaultTargetPlatform` second (A-23): a Web target can never select the mobile SDK, verified by a resolver test.
- `dart:js_interop` is confined to a conditionally imported Web binding; native test compilation uses a stub with the same controller shape.
- The room secret crosses into widgets only as `roomName`/`joinUrl`: never logged, persisted or reconstructed. Desktop launch validates scheme/host and rejects off-base URLs.
- Moderator commands are opportunistic and silent; the UI promises only best-effort control. No recording code path was added.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Added two internal conditional-import binding files not named in the plan**
- **Found during:** Task 1 (first GREEN attempt)
- **Issue:** `dart:js_interop` is unavailable on the native test host (`Dart library 'dart:js_interop' is not available on this platform`), so importing the Web bridge directly would make `flutter test` fail to compile on every non-Web target.
- **Fix:** Added `jitsi_iframe_bindings_stub.dart` (native) and `jitsi_iframe_bindings_web.dart` (Web) behind `import ... if (dart.library.js_interop)`. Both expose the same `JitsiIframeController` shape, so the facade and tests are identical across targets.
- **Files modified:** two new files under `app/lib/features/video/`
- **Verification:** Focused suite 9/9 on Linux, `flutter build web` exit 0 on Flutter 3.50.1.
- **Committed in:** `c9231ce` (Task 1 GREEN)

---

**Total deviations:** 1 auto-fixed (Rule 3, blocking compile issue)
**Impact on plan:** None on scope or contract — the two files are internal to the Web strategy and preserve every plan must-have.

## Issues Encountered

- The plan's verify command `flutter test app/test/jitsi_platform_test.dart` assumes the pubspec is at the repository root. In this repo it lives in `app/`, so the verified command was `flutter test test/jitsi_platform_test.dart` from `/home/oncehuman/Ashish/teaching_app/app` with Flutter 3.50.1 (same file and toolchain as Plans 01/02).
- Both RED cycles are static-language compile failures rather than runtime assertion failures — the expected form when tests name a not-yet-created API. The unsupported RED classifier format is documented above rather than papered over.
- The blocking-human package gate was not re-opened: the operator's earlier approval ("http 1.6.0 and url_launcher 6.3.3") and Plan 01's recorded approval were re-asserted before `flutter pub add url_launcher:6.3.3`. No other package was installed.

## User Setup Required

**External target verification is still required.** See [04-USER-SETUP.md](./04-USER-SETUP.md) for the Jitsi copy/room-secret check and the six-target build + join matrix. No credentials or environment variables are needed for public `meet.jit.si`.

## Next Phase Readiness

- The authorized join screen (Plan 10) can now consume one `JitsiMeetingRoom` with `roomName`, `joinUrl`, `title` and `isTeacher` from the server join response — it must not build either value locally.
- End-of-phase UAT remains: real joins on Android, iOS, Chrome Web, macOS, Windows and Linux; the Web blocked fallback copy; the teacher best-effort notice; and confirmation of zero server-side video storage (deliverable D6).
- The section placeholders replaced by Plans 03/04 are unaffected by this plan.

## Verification Log

- `flutter test test/jitsi_platform_test.dart` (from `app/`) — 9/9 pass.
- `flutter test` (full suite, from `app/`) — 54/54 pass.
- `flutter analyze` (from `app/`) — No issues found.
- `flutter build web --no-tree-shake-icons` — exit 0, `✓ Built build/web` (run twice: after Task 1 and after Task 2).
- `grep -rv '^#' app/lib/features/video | grep -c 'jitsi_meet_flutter_sdk'` — 1 (native strategy only).
- `grep -rv '^#' functions/src | grep -ci 'record'` — 2 (unchanged baseline).
- `grep -rv '^#' app/lib/features/video | grep -c 'firebase_messaging'` — 0.
- `grep -n 'url_launcher:' app/pubspec.yaml` — `url_launcher: 6.3.3` (no caret, no `latest_version`).

---
*Phase: 04-feature-verticals-live-class-exams-admin*
*Completed: 2026-11-27*

## Self-Check: PASSED

- All 8 source/test files plus this SUMMARY and `04-USER-SETUP.md` exist on disk.
- All four task commits (`ca610a9`, `c9231ce`, `b1306e8`, `3687aa8`) are ancestors of HEAD.
- Measured `git rev-list 31a6190..3687aa8 --count` = 4, matching frontmatter `commits: 4`.
- Focused suite 9/9, full suite 54/54, `flutter analyze` clean, `flutter build web` exit 0, source gates SDK-import=1 / recording=2 / FCM=0.
