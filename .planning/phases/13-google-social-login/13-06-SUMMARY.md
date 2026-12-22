---
phase: 13-google-social-login
plan: 06
subsystem: admin-ui
tags: [assign-by-uid, conflict-copy, api-exception-details, admin-users]
depends_on: [13-02, 13-05]
requires:
  - phase: 13-google-social-login
    plan: 02
    provides: uid-only claims recovery and typed 409 USER_EXISTS details.uid envelope
  - phase: 13-google-social-login
    plan: 05
    provides: Account screen and AppBar account surface (wave dependency)
provides:
  - ApiException.details parsed from the additive error envelope
  - UsersScreen assign-by-UID card with typed 404 / LAST_ADMIN / generic feedback
  - userExistsCopy(uid) mapping create 409 USER_EXISTS details.uid to fixed copy

# Actuals (#2632)
actuals:
  tasks: 1
  commits: 1

requirements-completed: [GOOGLE-02, GOOGLE-05]

# Coverage metadata (#1602)
coverage:
  - id: D1
    description: "ApiException.details carries the additive error.details map only when it is a map (empty otherwise) while status/code/message stay unchanged, and the admin create conflict renders the fixed USER_EXISTS copy with details.uid or the fallback without it"
    requirement: GOOGLE-02
    verification:
      - kind: unit
        ref: "app/test/api_client_test.dart (4 details-parsing cases)"
        status: pass
      - kind: widget
        ref: "app/test/admin_users_test.dart create USER_EXISTS with/without details.uid (2 cases)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Admin Users renders the assign-by-UID card below the create form, validates blank/whitespace UID and missing role without a request, posts {uid, role} to auth/claims, shows success status/clears UID/reloads, maps 404/409 LAST_ADMIN/generic to fixed copy retaining the UID and disables all controls in flight"
    requirement: GOOGLE-05
    verification:
      - kind: widget
        ref: "app/test/admin_users_test.dart assign card / validation / success / mapped errors / in-flight (7 new cases; 17 total in file)"
        status: pass
    human_judgment: false

duration: 30min
completed: 2026-12-22
status: complete
---

# Phase 13: Google Social Login — Plan 06 Summary

**Admin assign-by-UID surface with typed feedback and the create-account conflict copy**

## Performance

- **Duration:** ~30 min
- **Completed:** 2026-12-22
- **Tasks:** 1
- **Files modified:** 2 source + 2 tests

## Accomplishments
- `ApiException` gains an optional `details` map (default `const {}`) parsed only from `error.details` when it is a `Map`; status/code/message parsing and all existing throws stay unchanged. Four envelope cases are covered in `api_client_test.dart` (map parsed, absent -> empty, non-map ignored, existing fields unchanged).
- `UsersScreen` renders the "Assign role by UID" card (`assign-role-card`, `assign-uid`, `assign-role`, `assign-role-submit`, `assign-role-status`) 24dp below the create card, with copy constants matching the UI-SPEC verbatim, no default role, and inline validation (`Enter the user ID.`, `Choose a role.`). Blank UID disables `Assign role`; whitespace-only UID shows the missing-UID copy; missing role sends no request.
- `_assignRoleByUid()` posts `{uid, role}` to `auth/claims` with `allowed: {'uid', 'role'}`, runs `handleTokenRefreshRequired`, shows `Role updated to {role}.` in the live-region status, clears the UID field and reloads the list. 404, 409 `LAST_ADMIN` and generic failures map to fixed inline destructive copy, keep the entered UID, and never render the server message; in-flight requests disable the card controls, create controls and row actions.
- Create `409 USER_EXISTS` now routes through `userExistsCopy(uid)` using `details.uid` only when it is a String, rendered in the existing top `ErrorBanner` (now bound to `_actionError`); other errors keep the existing canonical copy.
- `_StubClient` in `admin_users_test.dart` supports per-path overrides plus a `hold` completer for in-flight assertions; 9 new widget tests cover every `<behavior>` case (17 cases in the file).

## Task Commits

1. **Task 1: Admin assign-by-UID card and typed conflict copy** — `8e93b01` feat(13-06): admin assign-by-uid and typed conflict copy
2. **Docs:** this summary + ROADMAP checkbox — docs(13-06): complete admin assign plan (this commit)

## Files Created/Modified
- `app/lib/core/api/api_client.dart` — `details` constructor param/field and envelope parsing
- `app/lib/features/admin/users_screen.dart` — assign constants + `userExistsCopy`, state, `_assignRoleByUid()`, `_assignCard()`, create conflict mapping, `ErrorBanner(message: _actionError)`
- `app/test/api_client_test.dart` — four `details` parsing cases
- `app/test/admin_users_test.dart` — per-path/request stub, `hold` gate, helpers, 9 new widget tests; delete-dialog test scrolls the new card layout into view before tapping the row action

## Decisions Made
- `ApiException.details` defaults to an empty map; non-map `error.details` values are ignored without affecting code/message.
- Assign errors render as inline destructive text inside the card; create conflicts stay in the existing top `ErrorBanner`. Only fixed copy keyed by status/code is rendered, interpolating only `details.uid` when it is a String (empty string falls back like absent).
- Success clears the UID field but leaves the selected role in place for a subsequent assignment; failures retain both entered values.

## Deviations from Plan

None - plan executed as written. Test-harness only: the existing delete-dialog test now calls `ensureVisible` because the new card pushes the row below the 600dp test viewport, and the two create-conflict tests pump after `enterText` so the create button rebuilds enabled before tapping.

## Issues Encountered
- Running `dart format` under Dart 3.14 reformatted untouched lines across the whole files; the formatting was reverted and only the focused changes were reapplied (no unrelated reformatting in the commit).
- `FIREBASE.md` was modified in the working tree by another process during execution; it was left untouched and unstaged.

## Next Phase Readiness
- Plan 13-07 (web bundle rebuild + provider docs) is the remaining Phase 13 plan.
- Targeted suites: `test/admin_users_test.dart test/api_client_test.dart` — 29 tests pass ("All tests passed!").
- Full Flutter suite: 385 tests pass ("All tests passed!").
- Acceptance greps: `assign-role` = 4, `details` = 7, `USER_EXISTS` = 1.

---
*Phase: 13-google-social-login*
*Completed: 2026-12-22*
