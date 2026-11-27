---
phase: 04-feature-verticals-live-class-exams-admin
plan: 04
subsystem: full-stack
tags: [flutter, riverpod, express, firestore, fcm, push, rbac, material3, tdd]
requires:
  - phase: 02-cloud-functions-backend-contract
    provides: "Injectable notify/notifyClass fan-out, server timestamp events and the requireRole mount guard"
  - phase: 03-cross-platform-foundation
    provides: "Desktop Firestore listener with the known-kind set and only-while-open local notifications"
  - phase: 04-03
    provides: "Admin router, users schema with assigned_products and the Products placeholder section"
provides:
  - "POST /api/admin/products/assign — server-resolved email to uid, non-duplicating append, kind-only whitelisted push"
  - "One EVENT_KIND_WHITELIST and one field whitelist shared by all four desktop push kinds"
  - "ProductsScreen with assign form, empty/loading/error states and a named destructive remove dialog"
  - "desktopEventCopyFor — one plain-text copy contract for all four desktop kinds"
  - "push-triggers.test.js and admin_products_test.dart proving the four-kind push and Products UI"
affects:
  - "Phase 4 end-of-phase UAT (real-project push to a student device)"
  - "Phase 5 adversarial RBAC/rules verification of the product-assign route"
actuals:
  tokens: 12048
  tasks: 2
  commits: 4
  plan_head_before: c9638c42c591553926a93ec94f518b4306d732b5
  plan_head_after: 54ff8955835ef052b3b4382a4bb80e4055165331
tech-stack:
  added: []
  patterns:
    - "Server-side email-to-uid resolution inside the role-guarded router; a client uid/role can never select a push recipient"
    - "Single notifyUser path feeding the same field/kind whitelist and desktop-event writer as notifyClass"
    - "TDD RED (test-only) -> GREEN (production) per task, with machine-validated RED evidence"
key-files:
  created:
    - functions/test/push-triggers.test.js
    - app/lib/features/admin/products_screen.dart
    - app/test/admin_products_test.dart
  modified:
    - functions/src/routes/adminRoutes.js
    - functions/src/services/notificationService.js
    - app/lib/core/notifications/local_platform.dart
    - app/lib/features/dashboard/admin_dashboard.dart
    - app/test/navigation_sections_test.dart
    - .planning/phases/04-feature-verticals-live-class-exams-admin/04-USER-SETUP.md
key-decisions:
  - "The product-assign route resolves the exact email over users on the server and returns 404 for unknown email; no client uid reaches the event (T-04-08, D-06)"
  - "assigned_products is appended through a Set union so a repeat assignment never duplicates the entry"
  - "The assign payload carries only `kind`; the desktop title/body are derived from the kind and whitelisted fields, never operator text (T-04-09)"
  - "Unknown event kinds are dropped before the desktop event write, making the four-kind whitelist fail closed on the server as well as the client (A-24)"
  - "Remove product is a PATCH of admin/users/:uid with the reduced assigned_products array; only the Confirm button uses destructive color"
  - "No notification center was introduced; presentation stays push/toast plus the existing only-while-open desktop fallback (A-UI-NOTIF-CENTER)"
patterns-established:
  - "All desktop kinds share one field whitelist, one kind whitelist and one copy helper; a new kind requires one coordinated server/client change"
  - "Admin write screens use the injected ApiClient seam only and never send authority fields"
requirements-completed: [ADMIN-03, NOTIF-04]
coverage:
  - id: D1
    description: "Assigning a product by email resolves one server-side uid, appends once, sends one FCM payload and one desktop event with exact recipients"
    requirement: ADMIN-03
    verification:
      - kind: integration
        ref: "functions/test/push-triggers.test.js#POST /admin/products/assign resolves the email on the server and pushes one exact-recipient event"
        status: pass
      - kind: unit
        ref: "functions/test/push-triggers.test.js#repeated product assignment keeps a single entry for the student"
        status: pass
    human_judgment: false
  - id: D2
    description: "Unknown email returns 404 with no send, and the new route inherits the admin mount guard"
    requirement: ADMIN-03
    verification:
      - kind: integration
        ref: "functions/test/push-triggers.test.js#POST /admin/products/assign returns 404 and sends nothing for an unknown email"
        status: pass
      - kind: integration
        ref: "functions/test/push-triggers.test.js#the product-assign route inherits the mount-time requireRole guard"
        status: pass
    human_judgment: false
  - id: D3
    description: "All four push kinds produce whitelisted events with exact recipients through one injected sender"
    requirement: NOTIF-04
    verification:
      - kind: integration
        ref: "functions/test/push-triggers.test.js#one suite proves all four desktop kinds share the field whitelist and exact recipients"
        status: pass
      - kind: unit
        ref: "functions/test/push-triggers.test.js#an unknown event kind is not persisted to the client-readable collection"
        status: pass
    human_judgment: false
  - id: D4
    description: "ProductsScreen covers empty copy, disabled submit, 40dp loading, canonical error with Retry and the named destructive confirmation"
    requirement: ADMIN-03
    verification:
      - kind: automated_ui
        ref: "app/test/admin_products_test.dart#empty list renders the product-assignment copy and a disabled Assign Product submit"
        status: pass
      - kind: automated_ui
        ref: "app/test/admin_products_test.dart#a pending load shows a 40dp progress indicator"
        status: pass
      - kind: automated_ui
        ref: "app/test/admin_products_test.dart#remove product opens a named dialog with destructive Confirm only"
        status: pass
    human_judgment: false
  - id: D5
    description: "Desktop presentation for product-assigned uses real text and unknown kinds stay silent"
    requirement: NOTIF-04
    verification:
      - kind: unit
        ref: "app/test/admin_products_test.dart#all four kinds produce real desktop copy from whitelisted data only"
        status: pass
    human_judgment: false
  - id: D6
    description: "On a real Blaze project the student device receives a push on mobile/Web and a local notification on desktop only while open, and no email is delivered"
    requirement: ADMIN-03
    verification: []
    human_judgment: true
    rationale: "Requires real Firebase credentials, a billing-enabled project and physical target devices; no credentials exist in this environment and the injected-fake suite cannot observe external delivery."
duration: 6h 14m
completed: 2026-11-27
status: complete
---

# Phase 4 Plan 04: Admin product assignment and the four-kind push contract Summary

**Server-resolved product assignment by email that fires one whitelisted push, plus one four-kind desktop contract proven end-to-end with injected senders**

## Performance

- **Duration:** 6h 14m
- **Started:** 2026-11-27T09:12:21Z
- **Completed:** 2026-11-27T15:26:41Z
- **Tasks:** 2 (TDD RED → GREEN each)
- **Files modified:** 8 production/test files + 1 user-setup doc
- **Tests:** 48/48 Node, 80/80 Flutter; `flutter analyze` reports one pre-existing unrelated warning

## Accomplishments

- Added `POST /api/admin/products/assign` inside the `requireRole(['admin'])` mount: exact email match on the server, 404 for unknown email, `Set`-union append to `assigned_products`, and a kind-only payload sent through `notifyUser`.
- All four kinds (`product-assigned`, `meeting-created`, `meeting-status`, `exam-published`) now share one server field whitelist, one server kind whitelist and one client copy helper; unknown kinds are dropped before the desktop event write.
- Built `ProductsScreen` and wired it into AdminDashboard section 2: surface-specific empty copy, disabled submit while invalid, 40dp loading indicator, canonical error banner with Retry, and a remove dialog naming product and student with destructive color on Confirm only.
- Proved the whole contract in two suites with no credentials: `functions/test/push-triggers.test.js` (7 cases) and `app/test/admin_products_test.dart` (7 cases).

## Task Commits

Each task followed RED → GREEN with hooks enabled; `--no-verify` was never used.

**Task 1: Product assignment by email with real desktop push**

1. `f50a691` — `test(04-04): add failing product-assignment push and desktop-kind tests` (RED)
2. `c3b678d` — `feat(04-04): implement product assignment by email with desktop push` (GREEN)

**Task 2: One test suite proving all four push kinds and the Products UI**

3. `be96abd` — `test(04-04): add failing four-kind whitelist and Products UI tests` (RED)
4. `54ff895` — `feat(04-04): enforce one four-kind whitelist and shared desktop copy` (GREEN)

**Plan metadata:** committed separately as `docs(04-04): complete admin product assignment plan`.

## TDD Gate Compliance

| Task | RED | GREEN | REFACTOR | Result |
|------|-----|-------|----------|--------|
| 1 | `f50a691` (Node TAP assertion 404 !== 200 + Dart assertion) | `c3b678d` | — | Pass |
| 2 | `be96abd` (Node TAP assertion 1 !== 0 + Dart compile failure) | `54ff895` | — | Pass |

Both RED records were validated with `gsd_run check tdd-red-evidence` → `RED_EVIDENCE_OK` (`target_test_failed`) before GREEN. GREEN commits descend from their RED commits. `workflow.tdd_mode` is false; the task-level `tdd="true"` discipline was still kept. Raw evidence is under the ignored `.gsd/tdd-evidence/04-04/` directory.

## Files Created/Modified

- `functions/src/routes/adminRoutes.js` — added the guarded product-assign route with server-side identity resolution and non-duplicating append.
- `functions/src/services/notificationService.js` — added `notifyUser`, `EVENT_KIND_WHITELIST`, the kind guard and both exports.
- `app/lib/features/admin/products_screen.dart` — created the Products screen and its copy constants.
- `app/lib/core/notifications/local_platform.dart` — added the product-assigned kind and centralized all four kinds' copy.
- `app/lib/features/dashboard/admin_dashboard.dart` — routed section 2 to `ProductsScreen`.
- `functions/test/push-triggers.test.js` — created 7 tests for assignment and the four-kind contract.
- `app/test/admin_products_test.dart` — created 7 desktop/UI tests.
- `app/test/navigation_sections_test.dart` — updated the old Products placeholder assertion (supporting maintenance).
- `04-USER-SETUP.md` — added the product-assignment fan-out checklist item.

## Decisions Made

- Email resolution is a full exact-match lookup over `users` with a 404 for unknown addresses; the full collection is never returned to a client and a forged body `uid`/`role` is ignored.
- Repeated assignment is idempotent by `Set` union on `assigned_products`, while each assignment still sends its one push (no send de-duplication was added).
- The server drops unknown kinds before writing a desktop event; this mirrors the existing client-side unknown-kind silence and makes the four-kind contract fail closed at both boundaries.
- `desktopEventCopyFor` is public and record-returning so a toolchain test can assert all four kinds produce non-empty, whitelist-derived copy.
- No notification-center surface and no email path were added (A-UI-NOTIF-CENTER, D-07).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Non-list users response crashed the Products load**
- **Found during:** Task 1 GREEN verification (`navigation_sections_test.dart`)
- **Issue:** A stub returning a metrics Map for every GET made `_load()` cast it to `List`, throwing into the error branch instead of rendering the empty state.
- **Fix:** Treat any non-list body as an empty list (`body is List ? body : const <Object>[]`).
- **Files modified:** `app/lib/features/admin/products_screen.dart`
- **Verification:** 15/15 focused Flutter tests and the full 80/80 suite pass.
- **Committed in:** `c3b678d`

**2. [Rule 2 - Missing Critical] Server-side kind whitelist**
- **Found during:** Task 2 RED (target test refused to persist an unknown kind)
- **Issue:** Only the *field* whitelist existed; an unexpected `kind` string would still be persisted and silently ignored by the client, so the "one whitelist for four kinds" contract was not enforced at the write boundary.
- **Fix:** Added and exported `EVENT_KIND_WHITELIST` and returned early from `persistDesktopEvent` for unknown kinds; FCM delivery is unchanged.
- **Files modified:** `functions/src/services/notificationService.js`
- **Verification:** `RED_EVIDENCE_OK` for the target, then 48/48 Node tests pass.
- **Committed in:** `54ff895`

**Supporting test maintenance (not scope creep):** `app/test/navigation_sections_test.dart` asserted that Products still used the shared `EmptyState`; because the plan explicitly wires `ProductsScreen` into AdminDashboard, that assertion now expects the real screen, as done for Users/Classes in 04-03.

---

**Total deviations:** 2 auto-fixed (1 bug, 1 missing critical) + 1 required test update. **Impact on plan:** Both fixes were necessary for the plan's stated four-kind contract; no new package, route group or navigation surface was added.

## Issues Encountered

- The plan's verify path `flutter test app/test/admin_products_test.dart` assumes the pubspec at the repo root; here it lives in `app/`, so the verified command was `flutter test test/admin_products_test.dart` from `app/` (same correction as 04-03).
- `flutter analyze` reports one pre-existing warning in `test/teacher_screens_test.dart` (unused optional parameter), unrelated to this plan and left untouched.
- Real Firebase credentials and target devices are absent, so the externally visible push delivery remains an end-of-phase UAT item rather than an automated proof.

## User Setup Required

**External services require manual configuration.** See [04-USER-SETUP.md](./04-USER-SETUP.md) for the product-assignment fan-out checklist, the Cloud Run spend cap / budget alerts, and the six-target build matrix.

## Next Phase Readiness

- ADMIN-03 and NOTIF-04 are complete in code and automated tests; ready for 04-07 (teacher exam builder/publish gating) and the remaining student vertical plans.
- End-of-phase UAT still needs a real Blaze project: assign a product by email and confirm the push, the desktop only-while-open notice and that no email was delivered.
- No blockers were added; the shared whitelist contract is ready for Phase 5 adversarial verification.

## Self-Check: PASSED

- All 7 plan artifacts exist on disk; all 4 task commits are ancestors of HEAD.
- `npm --prefix functions test`: 48/48 pass. `flutter test`: 80/80 pass.
- `grep -v '^#' firestore.rules | grep -ci 'if true'` = 0 (rules unchanged).
- No email-send path, notification-center surface or stub was introduced.
