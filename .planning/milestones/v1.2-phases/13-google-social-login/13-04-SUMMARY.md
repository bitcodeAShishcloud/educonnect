---
phase: 13-google-social-login
plan: 04
subsystem: auth-ui
tags: [pending-access, bootstrap, retry, sign-out, link-confirmation]

# Dependency graph
requires:
  - phase: 13-google-social-login
    provides: GoogleAuthService, pending credential controller, bootstrap endpoint
provides:
  - Terminal PendingAccessScreen with one automatic bootstrap attempt, Check again, copy UID and confirmed sign out
  - Pure AuthGate surface decision (loading/signIn/pendingAccess/dashboard)
  - One-shot link confirmation listener and sign-out clearing of pending Google state

# Actuals (#2632)
actuals:
  tasks: 2
  commits: 1

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Terminal no-role state that can only ask the server; role still comes from the forced token"
    - "Memory-only pending credential cleared after one link attempt and on sign-out"

key-files:
  created:
    - app/lib/features/auth/pending_access_screen.dart
    - app/test/pending_access_test.dart
  modified:
    - app/lib/core/auth/auth_gate.dart
    - app/lib/core/auth/auth_providers.dart

key-decisions:
  - "AuthGate uses a pure authSurfaceFor decision so no-role routing is testable without Firebase"
  - "One automatic bootstrap per mount plus a manual Check again; the screen never navigates or writes a role"
  - "Sign-out clears both the pending Google credential and any unconsumed message (clearAll)"

patterns-established:
  - "One-shot SnackBar via a ConsumerWidget listener that consumes its own provider message"

requirements-completed: [GOOGLE-03, GOOGLE-04]

# Coverage metadata (#1602)
coverage:
  - id: D1
    description: "Signed-in no-role user sees the terminal pending screen (never an endless spinner) with email/UID fallbacks, one auto attempt, retry with forced refresh, typed error copy, copy UID, confirmed sign out and scrollable short viewports"
    requirement: GOOGLE-03
    verification:
      - kind: unit
        ref: "app/test/pending_access_test.dart authSurfaceFor"
        status: pass
      - kind: widget
        ref: "app/test/pending_access_test.dart (13 widget cases)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The conflict credential links once after the existing-method sign-in, its confirmation shows once, and sign-out clears credential + message"
    requirement: GOOGLE-04
    verification:
      - kind: widget
        ref: "app/test/sign_in_google_test.dart + app/test/pending_access_test.dart"
        status: pass
    human_judgment: false

duration: 30min
completed: 2026-12-22
status: complete
---

# Phase 13: Google Social Login — Plan 04 Summary

**Terminal pending-access screen with server retry, and the one-shot conflict-link confirmation**

## Performance

- **Duration:** ~30 min
- **Completed:** 2026-12-22
- **Tasks:** 2
- **Files modified:** 2 source + 2 new files

## Accomplishments
- `PendingAccessScreen`: heading/body, email and UID with ellipsis + tooltips and "Not available" fallbacks, 48dp copy-UID action, one automatic `POST /auth/bootstrap` per mount, "Check again" that retries, forces `getIdToken(true)` and invalidates `roleProvider`, typed copy for 409/403/5xx/network, the still-pending status, a 40dp in-flight indicator while Sign out stays enabled, and the existing sign-out confirmation/dialog.
- `AuthGate` now routes through a pure `authSurfaceFor` decision: loading spinner only while auth or role resolves, `PendingAccessScreen` for a resolved null role, dashboard otherwise.
- Sign-out (the shared `signOut()`) clears the pending Google credential/message and best-effort clears the native Google session; the one-shot link confirmation is shown by `GoogleLinkMessageListener` and consumed exactly once.

## Task Commits

1. **Tasks 1-2: pending access and link completion** — `23f6bf3` (feat)

## Files Created/Modified
- `app/lib/features/auth/pending_access_screen.dart` (new)
- `app/lib/core/auth/auth_gate.dart` — `AuthSurface`, `authSurfaceFor`, pending branch, message listener, sign-out clearing
- `app/lib/core/auth/auth_providers.dart` — `clearGoogleSession()` after Firebase sign-out
- `app/test/pending_access_test.dart` (14 cases)

## Decisions Made
- The bootstrap attempt is automatic once per mount; a rebuild cannot loop it.
- A bootstrap 5xx uses the bootstrap-failure copy while a network/refresh failure uses the check-error copy, keeping the UI-SPEC's two strings distinct.
- The role is never written client-side; the screen only triggers the forced token refresh and provider invalidation.

## Deviations from Plan

None - plan executed as written (the controller/listener pieces landed in 13-03's file and were wired here).

## Issues Encountered
- The test needed the `kSignOutConfirmationCopy` import from `adaptive_shell.dart`.

## Next Phase Readiness
- Plans 13-05 (Account + AppBar) and 13-06 (admin assign UI) remain in Wave 2/3.
- Full Flutter suite: 355 tests pass (`flutter test`).

---
*Phase: 13-google-social-login*
*Completed: 2026-12-22*
