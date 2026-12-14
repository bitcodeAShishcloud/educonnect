---
phase: 10-broadcast-announcements
plan: 04
subsystem: ui
tags: [flutter, riverpod, material-3, widget-test, admin, announcements, pagination, idempotency]

# Dependency graph
requires:
  - phase: 10-broadcast-announcements
    provides: "10-01: POST/estimate/history routes, audience enum, server-resolved counts; 10-03: announcement.send audit mirror, recipient-scoped rules/index, topic helper already wired to sign-in"
  - phase: 06-admin-control-center
    provides: "AdminToolTile Overview pattern, AuditLogNotifier pagination shape, formatAuditTimestamp, ErrorActionCodes mirror, fixed-copy-by-status discipline"
provides:
  - "app/lib/features/admin/announcements_providers.dart: audience enum, value-equal estimate key + no-retry family provider, sorted user/class choices, paged history notifier, single-flight send notifier and the secure request-id generator"
  - "app/lib/features/admin/announcements_screen.dart: the full UI-SPEC composer, estimate card, confirmation/send/outcome flow, 429 countdown and paged history"
  - "app/lib/features/admin/overview_screen.dart: the admin-tools-announcements tile after Audit log"
  - "app/test/admin_announcements_test.dart: 45 widget tests over a recording http stub covering the UI-SPEC state matrix"
affects: [phase 11 adversarial verification, future ANNC-04 inbox]

# Actuals (#2632) — same chars/4 scale as the plan estimate.
actuals:
  tokens: 25983
  tasks: 3
  # 7 task commits; the SUMMARY/STATE/ROADMAP metadata commit interleaves the
  # last one because a test-only ensureVisible tweak followed it.
  commits: 7
  plan_head_before: 260c521b68351c331f21a374a058ada4a4893d21
  plan_head_after: e5f855f

tech-stack:
  added: []
  patterns:
    - "Server-authoritative rendering: the estimate Display prints the server integer even when it exceeds the loaded list; the client never resolves an audience or counts recipients"
    - "One logical send per request_id: created at the first attempt, reused by Retry, cleared on success or any edit; an in-flight lock makes a double tap impossible"
    - "Fixed client copy in one switch over ApiException.statusCode (TOKEN_STALE checked by code first); the server message is never rendered"
    - "Cursor-paged history notifier mirroring the audit log: merge by id, keep loaded entries on a failed next page"
    - "FormField selections cleared externally by bumping a KeyedSubtree epoch, because DropdownButtonFormField keeps its own state"

key-files:
  created:
    - app/lib/features/admin/announcements_providers.dart
    - app/lib/features/admin/announcements_screen.dart
    - app/test/admin_announcements_test.dart
  modified:
    - app/lib/features/admin/overview_screen.dart
    - app/test/on_behalf_screen_test.dart

key-decisions:
  - "The estimate family is keyed by a value-equal (audience, classId, uid) object so re-selecting the same target reuses the cached answer and only the parameters in use are sent"
  - "The request_id is owned by the screen, not the notifier, so Retry replays byte-identical values while any edit invalidates the logical send"
  - "No estimate request is made before a target exists; the card shows a neutral dash instead of a client-computed 0"
  - "404 clears both target selections and bumps the picker epoch so the FormField's internal value resets; the rate-limit countdown is UX-only and never re-enables Send early"
  - "History and choices are ordinary no-retry providers: every failure renders fixed copy with an explicit Retry"

patterns-established:
  - "Pattern: status-keyed fixed copy via one exhaustive switch in the widget, with the stale-token branch handled by code before the status switch"
  - "Pattern: a paged notifier and a single-flight action notifier sharing the apiClientProvider seam, proven entirely by a recording http stub (no Firebase, network or credentials)"

requirements-completed: [ANNC-01, ANNC-02]

# Coverage metadata (#1602)
coverage:
  - id: D1
    description: "Admin composer with message limits, audience selection, user/class pickers and the server-resolved estimate (loading, error, 403, zero, over-limit states)"
    requirement: ANNC-01
    verification:
      - kind: unit
        ref: "app/test/admin_announcements_test.dart#composer and estimate (17 tests: field limits and copy, 501 retained with destructive counter, audience swap, sorted pickers, picker loading/error/empty, exact estimate query audience=user&uid=u1, estimate loading/error/403/zero)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Confirmed, single-flight send with fixed status-keyed failures, 60-second 429 countdown, 404 target clear, success chip and a Retry that reuses the failed request_id"
    requirement: ANNC-02
    verification:
      - kind: unit
        ref: "app/test/admin_announcements_test.dart#send flow (14 tests: reason priority, dialog copy per audience, Cancel retention, posted bodies, singular success, in-flight lock, 429 countdown, 400/403/404/500/TOKEN_STALE, no server message, identical retry body and new id after edit)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Paged history section (populated, singular, unresolved stored-id fallback, empty, error, 403, load-more success/dedupe/in-flight/failure) and the Overview announcements tile with root-navigator push and Back"
    requirement: ANNC-01
    verification:
      - kind: unit
        ref: "app/test/admin_announcements_test.dart#history and overview (14 tests)"
        status: pass
      - kind: unit
        ref: "app/test/on_behalf_screen_test.dart#acting-as shell: Overview lists the five admin tools in order and Back keeps the shell section"
        status: pass
    human_judgment: false
  - id: D4
    description: "Backstop: an overlong email or batch name in a history audience chip stays one line with an ellipsis and exposes the full value through tooltip and semantics label"
    verification: []
    human_judgment: true
    rationale: "must_haves backstop row (held-out visual UI-state check). The widget test asserts maxLines 1, ellipsis, actual overflow, tooltip and Semantics label, but a backstop explicitly does not accept widget proof; a human must confirm the visual state."

# Metrics
duration: 30min
completed: 2026-12-13
status: complete
---

# Phase 10 Plan 04: Broadcast Announcements Summary

**The admin announcement surface end to end: a server-authoritative composer with the estimate card, a confirmed single-flight send with status-keyed fixed copy and a retryable request_id, a 60-second rate-limit countdown, and the paged history section reachable from a new Overview tile**

## Performance

- **Duration:** 30 min
- **Started:** 2026-12-13T16:00:51Z
- **Completed:** 2026-12-13T16:30:43Z
- **Tasks:** 3/3
- **Files modified:** 5 (3 created, 2 modified)

## Accomplishments

- An admin composes a plain-text message (501 characters retained and flagged, whitespace handled), picks One user / One class / Everyone, and sees the server's estimate for exactly the selected target query even when it exceeds the loaded list; every picker loading/error/empty state and the estimate loading/error/403/zero states render the documented copy.
- Sending is confirmed against the audience sentence with the server estimate, locked while in flight (a second tap posts nothing), answered with fixed copy keyed by status (400/403/404/429/5xx/TOKEN_STALE), never the server message; a 404 clears the target, a 429 starts a ticking 60-second countdown, and Retry re-posts a byte-identical body while any edit starts a new request_id.
- History renders the full message, audience chip with stored-id fallback (one-line ellipsis, tooltip and Semantics), recipient count, sender and local timestamp, with paging that dedupes and keeps loaded entries on failure; the Overview tile sits 8px after Audit log and pushes the screen on the root navigator with Back returning to Overview.
- Full Flutter suite 302/302 and `flutter analyze` clean.

## Task Commits

Each task was committed atomically (TDD: RED then GREEN):

1. **Task 1: composer, pickers and the server estimate** - `f500add` (test, RED) → `542d756` (feat, GREEN)
2. **Task 2: send flow with status-keyed copy and request_id retry** - `ace71b0` (test, RED) → `ac2f5bc` (feat, GREEN)
3. **Task 3: history section and Overview tile** - `fa18919` (test, RED) → `14c53e2` (feat, GREEN)

**Plan metadata:** the SUMMARY/STATE/ROADMAP commit that follows this file.

## TDD Gate Compliance

| Task | RED | GREEN | Evidence | Semantic assessment |
|------|-----|-------|----------|---------------------|
| 1 | ✓ `f500add` | ✓ `542d756` | `.gsd/tdd-evidence/10-04/task1-red.txt` | 17/17 discovered tests failed on planned assertions against the RED skeleton (missing keys, no estimate request); no setup or fixture fault. |
| 2 | ✓ `ace71b0` | ✓ `ac2f5bc` | `.gsd/tdd-evidence/10-04/task2-red.txt` | 13/14 new tests failed because Send was not wired (no dialog, no POST); the reason-priority test passed as characterization of task 1. |
| 3 | ✓ `fa18919` | ✓ `14c53e2` | `.gsd/tdd-evidence/10-04/task3-red.txt` | 13 new tests failed: no history section was rendered and the Overview tile did not exist; the class-list failure test passed as characterization. |

The strict `gsd_run` evidence classifier is not available in this environment; the unmodified `flutter test` output is stored per task with the written semantic assessment above (07-04/10-03 precedent for Flutter report formats).

## Files Created/Modified

- `app/lib/features/admin/announcements_providers.dart` - audience enum, estimate key/family, sorted user and class choices, history entry/state/notifier, send outcome/notifier, request-id generator
- `app/lib/features/admin/announcements_screen.dart` - composer, estimate card, confirmation/send/outcome flow, 429 countdown, paged history
- `app/lib/features/admin/overview_screen.dart` - `admin-tools-announcements` tile appended after Audit log
- `app/test/admin_announcements_test.dart` - 45 widget tests over a recording http stub
- `app/test/on_behalf_screen_test.dart` - the Overview tool-order assertion now lists the fifth tile

## Decisions Made

- The estimate family is keyed by a value-equal object so the same target reuses the cached answer; only the parameters the audience uses are serialized.
- The screen owns the request_id (created on the first attempt, reused by Retry, cleared on success or edit), so the idempotency key describes one logical send while the notifier stays a thin POST.
- Before a target exists no estimate request is made and the card shows a neutral dash: the client never fabricates a count, not even 0.
- `DropdownButtonFormField` keeps its own selection state, so an external clear (404) bumps a `KeyedSubtree` epoch to recreate the field with the cleared initial value.
- The 429 countdown is a local periodic timer that never re-enables Send before it expires; the server remains authoritative.

## Deviations from Plan

None - plan executed as written.

## Issues Encountered

- The first test drafts failed on harness issues, not product code: `Override` is not an exported type (annotation removed), the Send/Load-more/Retry controls sit below the 600px test viewport (`ensureVisible` added), and `pumpAndSettle` cannot settle while a loading indicator animates (explicit timed pumps used in loading tests). The RED evidence files were captured after these harness fixes, so every recorded failure is a planned assertion failure.
- The new Overview tile broke `on_behalf_screen_test.dart`'s exactly-four-tools assertion; the test was updated in the same GREEN commit to the five-tile order.

## Known Stubs

None. The neutral dash before a target is chosen is a deliberate placeholder for "no server value yet", replaced by the server estimate as soon as a target is selected; no hardcoded count or unwired data source exists.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Phase 11 can re-verify the admin surface against the server contracts: the screen posts only message + target + request_id, renders only server counts and history projection, and never displays a server message.
- Backstop item D4 is the one held-out visual check (overlong audience chip) awaiting human verification.

---
*Phase: 10-broadcast-announcements*
*Completed: 2026-12-13*

## Self-Check: PASSED
