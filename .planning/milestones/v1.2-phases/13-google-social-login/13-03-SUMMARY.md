---
phase: 13-google-social-login
plan: 03
subsystem: auth-ui
tags: [google, google-sign-in, firebase-auth, flutter, sign-in, platform]

# Dependency graph
requires:
  - phase: 13-google-social-login
    provides: pinned Firebase Auth client and the existing Sign In form
provides:
  - google_sign_in 7.2.0 pin (Android/iOS/macOS; never called on web)
  - GoogleAuthService/GoogleAuthBackend seams and the platform matrix
  - Sign In Google control, desktop note, conflict capture and post-sign-in link

# Actuals (#2632)
actuals:
  tasks: 3
  commits: 1

# Tech tracking
tech-stack:
  added:
    - "google_sign_in 7.2.0 (exact pin; platform packages resolved by pub)"
  patterns:
    - "One platform-branched auth helper: widgets never import google_sign_in"
    - "Injectable GoogleAuthBackend + GoogleSignInDriver so every branch is unit-tested without Firebase or plugins"
    - "Pending conflict credential in a memory-only Riverpod Notifier"

key-files:
  created:
    - app/lib/core/auth/google_auth.dart
    - app/test/google_auth_test.dart
    - app/test/sign_in_google_test.dart
  modified:
    - app/pubspec.yaml
    - app/pubspec.lock
    - app/lib/features/auth/sign_in_screen.dart

key-decisions:
  - "Web uses Firebase signInWithPopup with signInWithRedirect only on popup-blocked; native uses google_sign_in then signInWithCredential; Linux/Windows render the note only"
  - "Native conflicts rebuild the pending credential from the just-obtained Google ID token because FirebaseAuthException.credential can be null on native"
  - "Sign In email/password is an injectable provider so the conflict-link flow is testable without a Firebase app"

patterns-established:
  - "GoogleAuthPlatform matrix mirrors desktopFallbackSupported (kIsWeb first)"
  - "Fixed-copy classifiers map Firebase error codes to UI strings; no SDK payload reaches the UI"

requirements-completed: [GOOGLE-01, GOOGLE-04]

# Coverage metadata (#1602)
coverage:
  - id: D1
    description: "Platform matrix: web popup/redirect fallback, native SDK exchange, Linux/Windows note, web never calls google_sign_in.authenticate()"
    requirement: GOOGLE-01
    verification:
      - kind: unit
        ref: "app/test/google_auth_test.dart (21 cases)"
        status: pass
      - kind: widget
        ref: "app/test/sign_in_google_test.dart (11 cases)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Conflict capture in memory, no-op cancellation, fixed copy, link after existing-method sign-in, credential retained on failed sign-in"
    requirement: GOOGLE-04
    verification:
      - kind: widget
        ref: "app/test/sign_in_google_test.dart"
        status: pass
    human_judgment: false

duration: 35min
completed: 2026-12-22
status: complete
---

# Phase 13: Google Social Login — Plan 03 Summary

**Platform-branched Google sign-in (Web popup/redirect, native SDK, honest desktop note) with in-memory conflict linking**

## Performance

- **Duration:** ~35 min
- **Completed:** 2026-12-22
- **Tasks:** 3
- **Files modified:** 3 source + 3 test files

## Accomplishments
- Pinned `google_sign_in: 7.2.0` (verified against Flutter 3.50.1 / Dart 3.14.0) and resolved the platform packages into `pubspec.lock`.
- Built `google_auth.dart`: platform matrix (`web`/`native`/`unsupported`), verbatim copy constants, pure error classifiers, memory-only `PendingGoogleLink` controller, native driver, `GoogleAuthBackend` seam, the full `FirebaseGoogleAuthService` (popup, redirect fallback and result, ID-token exchange, link flows) and the `GoogleLinkMessageListener`.
- Extended `SignInScreen` with the "Continue with Google" outlined button or the Linux/Windows note, in-flight disabling, conflict capture, redirect completion and the link-after-email flow; email/password is now an injectable provider.

## Task Commits

1. **Tasks 1-3: Google core, real service and Sign In surface** — `bd6e83b` (feat)

## Files Created/Modified
- `app/lib/core/auth/google_auth.dart` — platform matrix, copy, classifiers, pending controller, driver, backend, service, providers, session clear, message listener
- `app/lib/features/auth/sign_in_screen.dart` — Google control/note, conflict handling, redirect completion, link after email sign-in
- `app/pubspec.yaml` / `app/pubspec.lock` — exact `google_sign_in 7.2.0` pin
- `app/test/google_auth_test.dart` (21 cases), `app/test/sign_in_google_test.dart` (11 cases)

## Decisions Made
- Copied every UI-SPEC string verbatim into constants asserted by tests.
- Kept `google_sign_in` behind the service so Web can never call `authenticate()`; the platform enum is the single branch source.
- The conflict credential survives a failed email sign-in (retry can still link) and is dropped after one link attempt.

## Deviations from Plan

None - plan executed as written.

## Issues Encountered
- Riverpod 3 does not export the `Override` type; the test override list is untyped, matching the existing test harness style.

## Next Phase Readiness
- Plan 13-04 (pending access + link completion) can consume the pending controller and the service.
- Full Flutter suite: 341 tests pass (`flutter test`).

---
*Phase: 13-google-social-login*
*Completed: 2026-12-22*
