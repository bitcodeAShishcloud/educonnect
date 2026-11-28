---
phase: 04-feature-verticals-live-class-exams-admin
plan: 03
subsystem: full-stack
tags: [flutter, riverpod, express, firestore, runtransaction, rbac, custom-claims, material3, tdd]
requires:
  - phase: 04-01
    provides: "Bearer ApiClient, typed ApiException and the admin Overview cards"
  - phase: 04-02
    provides: "roleSectionProvider and the AdminDashboard Users/Classes placeholder sections replaced here"
  - phase: 02-cloud-functions-backend-contract
    provides: "requireRole mount guard, claimsService.setRole and the users/classes document schema"
provides:
  - "UsersScreen: account list/create/update/delete with role changes only through POST auth/claims"
  - "ApiClient POST/PATCH/DELETE JSON helpers with authority-field guards"
  - "Additive GET/PATCH/DELETE admin class routes inside the mount-time requireRole guard"
  - "Transactional class membership merge that survives concurrent writers (A-03) and server-owned created_at"
  - "ClassesScreen with Unassigned chips, exact PATCH body and named destructive delete"
  - "adminRoutes.test.js (7 cases) and two Flutter widget suites (6 cases each)"
affects:
  - "04-04 product assignment and push (the Products placeholder remains owned there)"
  - "Phase 4 end-of-phase UAT and Phase 5 adversarial RBAC/rules verification"
actuals:
  tokens: 21552
  tasks: 2
  commits: 5
tech-stack:
  added: []
  patterns:
    - "Mutating JSON methods on the single ApiClient, with assertNoAuthorityFields before a request leaves the device"
    - "runTransaction re-read + union merge for membership, with injectable db() provider like countCollection"
    - "TDD RED (test-only) -> GREEN (production) per task; no REFACTOR commit needed"
key-files:
  created:
    - app/lib/features/admin/users_screen.dart
    - app/lib/features/admin/classes_screen.dart
    - app/test/admin_users_test.dart
    - app/test/admin_classes_products_test.dart
    - functions/test/adminRoutes.test.js
  modified:
    - app/lib/core/api/api_client.dart
    - app/lib/features/dashboard/admin_dashboard.dart
    - app/test/navigation_sections_test.dart
    - functions/src/routes/adminRoutes.js
    - functions/src/services/firestoreService.js
key-decisions:
  - "Role is immutable on PATCH admin/users/:uid; every role change is observable only as POST auth/claims with { uid, role } (T-04-06)"
  - "Class PATCH runs inside runTransaction and unions student_ids from a fresh read, so a member added by a concurrent writer is never dropped (A-03, T-04-07)"
  - "Repeat create with the same class_id still uses set by key — deliberate idempotency (A-02); client never sends created_at"
  - "New class routes were added inside the existing admin router so the mount-time requireRole guard applies structurally (D-06)"
  - "Destructive color is applied to the Confirm button only in both named delete dialogs; Cancel stays neutral"
patterns-established:
  - "Screens use the injected ApiClient seam only; no Firebase or role field from a response is used as an authority decision"
  - "Surface-specific empty copy, canonical error banner + Retry, 40dp loading and disabled submit during flight on both admin screens"
requirements-completed: [ADMIN-01, ADMIN-02]
coverage:
  - id: D1
    description: "Admin account list/create/update/delete reachable from UsersScreen through the verified-token API"
    requirement: ADMIN-01
    verification:
      - kind: automated_ui
        ref: "app/test/admin_users_test.dart#create posts the target role to admin/users and reloads the list"
        status: pass
      - kind: automated_ui
        ref: "app/test/admin_users_test.dart#empty list renders the Admin-users empty copy and Create Account action"
        status: pass
    human_judgment: false
  - id: D2
    description: "Role changes go only to POST auth/claims with target uid/role; PATCH user route never receives a role"
    requirement: ADMIN-01
    verification:
      - kind: automated_ui
        ref: "app/test/admin_users_test.dart#role change calls POST auth/claims and never PATCHes admin/users/:uid"
        status: pass
    human_judgment: false
  - id: D3
    description: "Invalid create keeps entered values; delete account opens a named dialog with destructive color on Confirm only"
    requirement: ADMIN-01
    verification:
      - kind: automated_ui
        ref: "app/test/admin_users_test.dart#invalid email preserves entered values and shows inline validation"
        status: pass
      - kind: automated_ui
        ref: "app/test/admin_users_test.dart#delete opens a named dialog with destructive color on Confirm only"
        status: pass
    human_judgment: false
  - id: D4
    description: "GET/PATCH/DELETE admin class routes return [] when empty, validate 422, and reject anonymous/student callers via the mount guard"
    requirement: ADMIN-02
    verification:
      - kind: integration
        ref: "functions/test/adminRoutes.test.js#GET /admin/classes returns [] when no classes exist"
        status: pass
      - kind: integration
        ref: "functions/test/adminRoutes.test.js#new class routes inherit the mount-time requireRole guard"
        status: pass
      - kind: integration
        ref: "functions/test/adminRoutes.test.js#PATCH rejects unknown, immutable and malformed fields with 422"
        status: pass
    human_judgment: false
  - id: D5
    description: "Class PATCH merges membership inside runTransaction and preserves a student committed by a concurrent writer; repeat create updates one document"
    requirement: ADMIN-02
    verification:
      - kind: unit
        ref: "functions/test/adminRoutes.test.js#PATCH /admin/classes/:id merges in runTransaction and keeps a concurrent member"
        status: pass
      - kind: unit
        ref: "functions/test/adminRoutes.test.js#repeat create with the same class_id updates one document"
        status: pass
    human_judgment: false
  - id: D6
    description: "ClassesScreen renders Unassigned chips, exact teacher_id/student_ids PATCH body, surface empty/error copy and a named destructive delete dialog"
    requirement: ADMIN-02
    verification:
      - kind: automated_ui
        ref: "app/test/admin_classes_products_test.dart#a class without a teacher or students shows the Unassigned chip"
        status: pass
      - kind: automated_ui
        ref: "app/test/admin_classes_products_test.dart#assignment PATCHes teacher_id and student_ids to admin/classes/:id"
        status: pass
      - kind: automated_ui
        ref: "app/test/admin_classes_products_test.dart#delete class opens a named dialog with destructive Confirm only"
        status: pass
    human_judgment: false
  - id: D7
    description: "On a real project, create a teacher account, assign a class and confirm a role change forces an ID-token refresh; visually confirm destructive dialogs at phone and desktop widths"
    requirement: ADMIN-01
    verification: []
    human_judgment: true
    rationale: "The plan's end-of-phase UAT requires a real Firebase project, a real ID token and a human visual check; no emulator or widget test can prove token refresh propagation or rendered color."
duration: 15min
completed: 2026-11-27
status: complete
plan_head_before: 061204c50c30ad48c04e636041f79bd3ec40b5b0
plan_head_after: b731fc1de9ff51b3d82dc7d004e583ce0ef5bf6c
---

# Phase 04: Feature Verticals — Live Class, Exams & Admin — Plan 03 Summary

**Account CRUD with claims-only role writes and transactional class membership assignment, all behind the verified-token admin router**

## Performance

- **Duration:** 15 min
- **Started:** 2026-11-27T08:28:45Z
- **Completed:** 2026-11-27T08:44:08Z
- **Tasks:** 2/2
- **Files modified:** 10 (5 created, 5 modified)
- **Production commits:** 5 (2 RED, 2 GREEN, 1 follow-up fix)

## Accomplishments

- Built `UsersScreen` with list/create/update/delete, inline validation that preserves entered values, a claims-only role control, surface-specific empty copy, canonical error + Retry, 40dp loading and a named destructive delete dialog.
- Added `postJson`/`patchJson`/`deleteJson` to the single `ApiClient`; every mutating body passes `assertNoAuthorityFields` with an explicit target-only allow-list for `auth/claims`.
- Added `GET`/`PATCH`/`DELETE /api/admin/classes` inside the existing admin router so anonymous callers get 401 and students 403 structurally, with 422 validation on every bad field.
- Implemented `patchClassInTransaction`: a fresh `transaction.get` on every attempt, union-merged `student_ids`, server-owned `created_at`, and injectable `db()` provider — a concurrent member survives a simulated transaction retry.
- Built `ClassesScreen` with create/assign/edit/delete, `Unassigned` chips for a missing teacher or students, the exact locked schema in the POST body, and the named delete-class confirmation.
- Wired both screens into `AdminDashboard`; closed the two resolved WINDOWS.md placeholder entries (#27 Users, #28 Classes). Products remains the 04-04 placeholder.

## Task Commits

Each task followed RED -> GREEN with hooks enabled; `--no-verify` was never used.

**Task 1: Admin account CRUD with claims-based role changes**

1. `b2e8a98` — `test(04-03): add failing admin account CRUD tests` (RED; compile failure on missing `UsersScreen`/copy constants)
2. `c7c30cc` — `feat(04-03): add admin account CRUD with claims-based role changes` (GREEN; 6/6 focused tests)

**Task 2: Class creation, assignment, update, and deletion**

3. `ea5252f` — `test(04-03): add failing class CRUD and membership tests` (RED; missing class routes/helpers and missing `ClassesScreen`)
4. `a28fd91` — `feat(04-03): add class CRUD with transactional membership assignment` (GREEN; 6/6 Flutter + 7/7 new Node cases)
5. `b731fc1` — `fix(04-03): wire the empty-state Create Class action to the form` (no-op button -> focuses the class id field)

**Plan metadata:** `docs(04-03): complete ...` closes this plan separately.

## TDD Gate Compliance

| Task | RED | GREEN | REFACTOR | Result |
|------|-----|-------|----------|--------|
| 1 | `b2e8a98` (missing API, compile failure) | `c7c30cc` | — | Pass |
| 2 | `ea5252f` (missing routes/helpers/screen) | `a28fd91` | — | Pass |

`workflow.tdd_mode` is false; both tasks still carry `tdd="true"` and the RED -> GREEN ancestry contract was kept. RED evidence is in the ignored `.gsd/tdd-evidence/04-03/` directory.

## Files Created/Modified

- `app/lib/features/admin/users_screen.dart` — created: account CRUD screen and shared destructive/accent/copy constants.
- `app/lib/features/admin/classes_screen.dart` — created: class CRUD/membership screen with Unassigned chips and confirmation dialog.
- `app/lib/core/api/api_client.dart` — added POST/PATCH/DELETE helpers with allowed authority-key sets.
- `app/lib/features/dashboard/admin_dashboard.dart` — Users (index 0) and Classes (index 1) now render their 04-03 screens.
- `app/test/admin_users_test.dart` — created: 6 widget tests over a recording `http.Client`.
- `app/test/admin_classes_products_test.dart` — created: 6 widget tests; product assignment is intentionally left to 04-04.
- `app/test/navigation_sections_test.dart` — placeholder assertions updated for the two now-real sections.
- `functions/src/routes/adminRoutes.js` — added three class routes with 422 validation.
- `functions/src/services/firestoreService.js` — added class helpers and transactional membership merge.
- `functions/test/adminRoutes.test.js` — created: 7 route/service tests with a fake transactional Firestore.

## Decisions Made

- Role changes are exclusively a claims-route write; the user PATCH whitelist is untouched, so a client cannot promote itself by editing its own document.
- Membership is a union merge inside `runTransaction`, not a last-writer-wins replace; this is the concrete fix for A-03's concurrency assumption.
- `class_id` repeat create keeps the existing `set`-by-key idempotency (A-02); no new read-before-write branch was added.
- New routes live in `createAdminRouter()` rather than a new router, so no route can escape the `requireRole(['admin'])` mount in `app.js`.
- No notification-center navigation or surface was introduced (A-UI-NOTIF-CENTER, NOTF-01 stays v2).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Missing mutating HTTP methods on ApiClient**
- **Found during:** Task 1 GREEN
- **Issue:** The plan's key_links require `ApiClient.post to auth/claims`, but `ApiClient` only exposed `getJson`; no write could be issued.
- **Fix:** Added `postJson`/`patchJson`/`deleteJson` with `assertNoAuthorityFields` and an explicit target-only allow-list for the claims route.
- **Files modified:** `app/lib/core/api/api_client.dart`
- **Verification:** `flutter analyze` clean; 66/66 widget tests pass; role test asserts no PATCH to the user route.
- **Committed in:** `c7c30cc`

**2. [Rule 1 - Bug] Empty-state Create Class button was a no-op**
- **Found during:** final stub scan after Task 2 GREEN
- **Issue:** The class empty-state CTA did nothing, violating the UI-SPEC "action" requirement and leaving a stub.
- **Fix:** Added a `FocusNode` so the CTA focuses the class id field.
- **Files modified:** `app/lib/features/admin/classes_screen.dart`
- **Verification:** focused suite 6/6; `flutter analyze` clean.
- **Committed in:** `b731fc1`

**Supporting test maintenance (not scope creep):** `app/test/navigation_sections_test.dart` asserted that Users/Classes were still shared `EmptyState` placeholders. Since the plan explicitly wires both screens into `AdminDashboard`, those assertions were updated to expect `UsersScreen`/`ClassesScreen` while Products keeps the placeholder.

---

**Total deviations:** 2 auto-fixed (1 blocking, 1 bug) + 1 required test update. **Impact on plan:** All changes were necessary for the plan's stated goal; no new package, route group or navigation surface was added.

## Issues Encountered

- The plan's verify command `flutter test app/test/admin_users_test.dart` assumes the pubspec is at the repository root; in this repo it lives in `app/`. The verified equivalent was `flutter test test/admin_users_test.dart` (and the classes suite) from `app/` with Flutter 3.50.1.
- Task 1's RED is a Dart compile failure on the missing production API, the expected static-language RED form. Task 2's RED mixes 6 genuine JS assertion failures with a Dart compile failure.
- Two harness corrections were needed during GREEN: widget tests must wrap `UsersScreen`/`ClassesScreen` in a `Scaffold` for `ListTile`'s Material ancestor, and the assignment button needs `ensureVisible` because it sits below the 600dp test viewport.

## User Setup Required

No new credentials or packages. The existing Firebase user_setup note still applies for live class writes: run the emulator or a verified project with a real ID token, and confirm the Cloud Run spend cap before any live write. See `04-USER-SETUP.md`.

## Next Phase Readiness

- Admin account and class verticals are complete and server-authorized; only the Products section remains a tracked placeholder, owned by 04-04 (product assignment and single-recipient push).
- The UI-SPEC product-description "Show more" backstop belongs to 04-04's assignment detail, not this plan.
- Outstanding end-of-phase UAT (deliverable D7): on a real project, create a teacher account, assign a class, and confirm a role change forces an ID-token refresh; visually confirm both destructive dialogs at phone and desktop widths.
- Phase 5 should add adversarial tests for concurrent class writes against the real emulator and confirm no Firestore rule was relaxed (`if true` baseline remains 0).

## Verification Log

- `npm --prefix functions test` — 34/34 pass (27 baseline + 7 new).
- `flutter test test/admin_users_test.dart` (from `app/`) — 6/6 pass.
- `flutter test test/admin_classes_products_test.dart` (from `app/`) — 6/6 pass.
- `flutter test` (full suite, from `app/`) — 66/66 pass.
- `flutter analyze` (from `app/`) — No issues found.
- `grep -v '^#' firestore.rules | grep -ci 'if true'` — 0 (unchanged).
- Source gates: no notification-center surface; no client role write to `admin/users/:uid`; no client-sent `created_at`; no TODO/FIXME/placeholder stubs in the changed production files.
- `git rev-list 061204c5..b731fc1 --count` = 5, matching frontmatter `commits: 5`.

---
*Phase: 04-feature-verticals-live-class-exams-admin*
*Completed: 2026-11-27*

## Self-Check: PASSED

- All 10 files created/modified by this plan exist on disk.
- All 5 production commits (`b2e8a98`, `c7c30cc`, `ea5252f`, `a28fd91`, `b731fc1`) are ancestors of HEAD.
- Focused suites 6/6 + 6/6, full Flutter suite 66/66, Node suite 34/34, analyzer clean, rules baseline 0.
- No stub or no-op action remains in the two new screens; WINDOWS.md entries #27/#28 are fixed.
