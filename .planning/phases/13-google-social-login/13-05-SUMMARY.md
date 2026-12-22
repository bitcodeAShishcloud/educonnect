---
phase: 13-google-social-login
plan: 05
subsystem: auth-ui
tags: [account-screen, appbar, providers, link-google]
depends_on: [13-01, 13-03]
requires:
  - phase: 13-google-social-login
    plan: 01
    provides: GET /api/auth/me email + providers projection
  - phase: 13-google-social-login
    plan: 03
    provides: GoogleAuthService linkGoogle() and platform matrix
provides:
  - AccountScreen with email, role, two fixed provider rows and Link Google
  - Caller email/providers projection
  - AppBar account entry on every AdaptiveShell dashboard

# Actuals (#2632)
actuals:
  tasks: 2
  commits: 1

requirements-completed: [GOOGLE-05]

# Coverage metadata (#1602)
coverage:
  - id: D1
    description: "AccountScreen renders the caller projection (email/role/two provider rows), a 40dp load spinner, load failure with Retry, all Link outcomes, and mobile-width vertical scrolling"
    requirement: GOOGLE-05
    verification:
      - kind: widget
        ref: "app/test/account_screen_test.dart (12 cases)"
        status: pass
      - kind: unit
        ref: "app/test/caller_provider_test.dart Caller.fromJson projects email and the allow-listed provider ids"
        status: pass
    human_judgment: false
  - id: D2
    description: "AdaptiveShell exposes one labeled 48dp account icon before sign-out on every breakpoint, pushes AccountScreen and preserves sign-out/title behavior"
    requirement: GOOGLE-05
    verification:
      - kind: widget
        ref: "app/test/adaptive_shell_test.dart adaptive shell AppBar account entry (GOOGLE-05) (4 cases)"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-12-22
status: complete
---

# Phase 13: Google Social Login — Plan 05 Summary

**Account surface with provider status and Link Google, reached from every dashboard AppBar**

## Performance

- **Duration:** ~25 min
- **Completed:** 2026-12-22
- **Tasks:** 2
- **Files modified:** 3 source (+2 new) + 3 tests

## Accomplishments
- `Caller` now parses the additive `/auth/me` fields: `email` (String or null) and `providers` (deduplicated, allow-listed to `password`/`google.com`, unmodifiable, default empty).
- `AccountScreen`: reads `callerProvider`; invalidates it once in `initState` so opening the route always fetches fresh `/auth/me`; shows a centered 40dp spinner while loading, `ErrorBanner` + `Retry` on load failure, and email/role/two provider rows on data. `Link Google` appears only when Google is unlinked and the platform is supported (Linux/Windows gets the honest note); linking disables the button with a 40dp inline indicator, maps every outcome to fixed copy, and invalidates `callerProvider` on success. Content scrolls vertically at narrow widths.
- `AdaptiveShell` adds one `Key('appbar-account')` `Icons.account_circle_outlined` IconButton (Tooltip/Semantics "Account", 48x48 minimum target) immediately before Sign out, pushing `AccountScreen` on the root navigator. No new navigation destination and no sign-out changes.

## Task Commits

1. **Tasks 1-2: Account screen + AppBar entry** — feature commit (see git log)
2. **Docs:** this summary + ROADMAP checkbox

## Files Created/Modified
- `app/lib/features/auth/account_screen.dart` (new)
- `app/lib/core/permissions/caller.dart` — `email`, `providers`, parser projection
- `app/lib/core/routing/adaptive_shell.dart` — `_appBarAccountButton`, actions order, AccountScreen route
- `app/test/account_screen_test.dart` (new, 12 cases)
- `app/test/caller_provider_test.dart` — parser coverage
- `app/test/adaptive_shell_test.dart` — ProviderScope harness + 4 account-entry tests

## Decisions Made
- The email fallback (`accountFallbackEmailProvider`) is watched only when `caller.email` is absent/empty, so a caller with an email never touches `FirebaseAuth`.
- Link results render inline status (not a SnackBar) to match the UI-SPEC copy and remain visible; cancellation clears any prior message/error without rendering an error.
- Unsupported desktop platforms show the note in place of the Link action; a linked Google account hides the action everywhere.

## Deviations from Plan

None - plan executed as written.

## Issues Encountered
- The account screen test initially missed imports (`firebase_auth`, `ErrorBanner`), fixed before running.
- `find.byTooltip('Sign out')` matched both AppBar action and NavigationRail/Bar destination; scoped the new assertions to descendants of `AppBar`.

## Next Phase Readiness
- Plan 13-06 (admin assign-by-UID card + `ApiException.details` + `userExistsCopy`) is next; 13-07 (docs + web rebuild) follows.
- Full Flutter suite: 372 tests pass.

---
*Phase: 13-google-social-login*
*Completed: 2026-12-22*
