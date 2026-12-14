---
phase: 07-admin-on-behalf-actions
plan: 03
subsystem: ui
tags: [flutter, riverpod, admin, results, audit, projection, tdd]

requires:
  - phase: 07-admin-on-behalf-actions
    provides: teacherId in the exam metadata projection and stored on_behalf_of audit entries from 07-01/07-02
  - phase: 06-permission-model-audit-foundation
    provides: the admin audit projection, AuditEntry model and fixed-copy error contract

provides:
  - All results aggregation providers over the existing admin branches (exams, submissions, classes)
  - Read-only responsive All results screen with staged class/exam filters, initialExamId deep link and 25-row chunks
  - on_behalf_of in the audit API projection with a Dart model field, row chip and semantics phrase
  - Five Phase 7 AuditActionCodes mirror entries with a Node-constants drift guard
  - teacherId parsed on the Dart TeacherExamMetadata

affects: [07-04 admin UI (View results deep link, Overview tile), phase-11 audit re-verification]

actuals:
  tokens: 13627
  tasks: 2
  commits: 5
  plan_head_before: 1e0768473dce558d121bdf3de0fe37c847201dfe
  plan_head_after: fee1b5094e51fe27c7e41f171c1bdfffb097c082

tech-stack:
  added: []
  patterns:
    - "Value-equal filter object as a Riverpod family key so a rebuild is not a refetch"
    - "Client-side chunked reveal over one server read: Load more appends rows, never refetches"
    - "One composed Semantics label per row with excludeSemantics, long values one-line ellipsized plus Tooltip"
    - "Audit attribution rendered once: the chip carries the uid and the flattened summary excludes the key in both the visual row and the semantics label"

key-files:
  created:
    - app/lib/features/admin/all_results_providers.dart
    - app/lib/features/admin/all_results_screen.dart
    - app/test/all_results_screen_test.dart
  modified:
    - app/lib/features/teacher/exam_builder_screen.dart
    - functions/src/services/auditService.js
    - functions/test/audit-query.test.js
    - app/lib/features/admin/admin_read_providers.dart
    - app/lib/features/admin/audit_log_screen.dart
    - app/test/audit_log_screen_test.dart
    - functions/test/auditService.test.js

key-decisions:
  - "The results screen loads every matching submission once and reveals 25-row chunks locally; there is no server pagination on the submissions route, so Load more cannot be a request"
  - "The exam filter dropdown value is guarded against the loaded exam list so an initialExamId never asserts while the list is still loading"
  - "formatAuditSummary excludes only top-level keys; the semantics label excludes the same key so the on-behalf uid is never repeated there"
  - "The audit action mirror test parses functions/src/constants/auditActions.js so Dart drift fails a test instead of silently shrinking the filter dropdown"

patterns-established:
  - "Admin read surface: one bearer ApiClient, fixed copy keyed by status, fail-closed 403 with no filter panel, read-only rows"
  - "Attribution invariant: the target uid appears exactly once in a row (chip) and once in its composed label"

requirements-completed: [BHLF-03, BHLF-04]

coverage:
  - id: D1
    description: "An admin browses every teacher's submissions in one read-only results screen, filters by class or exam only on Apply, deep-links one exam, and pages in 25-row chunks without duplicates"
    requirement: BHLF-03
    verification:
      - kind: automated_ui
        ref: "app/test/all_results_screen_test.dart#the first page renders one row per submission with the teacher carried from the exam"
        status: pass
      - kind: automated_ui
        ref: "app/test/all_results_screen_test.dart#a class filter changes rows only after Apply filters"
        status: pass
      - kind: automated_ui
        ref: "app/test/all_results_screen_test.dart#two Load more taps reveal three disjoint chunks without duplicate row keys"
        status: pass
      - kind: automated_ui
        ref: "app/test/all_results_screen_test.dart#AllResultsScreen(initialExamId) pre-applies the exam filter"
        status: pass
    human_judgment: false
  - id: D2
    description: "The results screen fails closed: a 403 renders the exact copy with no rows or filter panel, a generic error renders the banner with Retry, and rows expose no mutating control"
    requirement: BHLF-03
    verification:
      - kind: automated_ui
        ref: "app/test/all_results_screen_test.dart#a 403 renders the exact fail-closed copy with zero rows and no filter panel"
        status: pass
      - kind: automated_ui
        ref: "app/test/all_results_screen_test.dart#a generic load failure renders the canonical banner and Retry"
        status: pass
      - kind: automated_ui
        ref: "app/test/all_results_screen_test.dart#result rows expose no edit, delete or status control"
        status: pass
    human_judgment: false
  - id: D3
    description: "On-behalf attribution survives the full read path: projected by the API, parsed by the Dart model, rendered once as a chip, phrased once in semantics, and every Node action code has a Dart mirror"
    requirement: BHLF-04
    verification:
      - kind: unit
        ref: "functions/test/audit-query.test.js#the projection carries on_behalf_of: null when absent and the uid when attributed"
        status: pass
      - kind: automated_ui
        ref: "app/test/audit_log_screen_test.dart#an attributed entry renders exactly one on-behalf chip and the summary never repeats the key"
        status: pass
      - kind: automated_ui
        ref: "app/test/audit_log_screen_test.dart#AuditActionCodes mirrors every Node AUDIT_ACTIONS value"
        status: pass
      - kind: automated_ui
        ref: "app/test/audit_log_screen_test.dart#an unattributed entry renders no on-behalf chip"
        status: pass
    human_judgment: false
  - id: D4
    description: "Backstop: long student/exam/class/teacher values in result rows render one-line ellipsis with the full value in tooltip or Semantics"
    verification:
      - kind: automated_ui
        ref: "app/test/all_results_screen_test.dart#long result values ellipsize to one line with the full value in a tooltip at 400dp/1100dp"
        status: pass
    human_judgment: true
    rationale: "The mechanical overflow properties are test-proven, but whether the truncated row reads well visually (spacing, chip wrap, tooltip affordance) is a held-out visual UI-state check reserved for UAT, never a silent pass."

duration: 19min
completed: 2026-12-12
status: complete
---

# Phase 7 Plan 3: Admin Read Surfaces Summary

**Read-only All results across every teacher with staged class/exam filters, a deep-linked exam, 25-row chunks and fail-closed states, plus `on_behalf_of` surfaced end-to-end in the audit log with the five Phase 7 action codes mirrored**

## Performance

- **Duration:** 19 min
- **Started:** 2026-12-12T07:19:30Z
- **Completed:** 2026-12-12T07:38:15Z
- **Tasks:** 2
- **Files modified:** 10

## Accomplishments

- All results: `AdminExamSummary`/`AdminClassSummary`/`AdminResultRow`/`AdminResultsFilters` providers read the existing admin branches of `GET teacher/exams`, `GET teacher/exams/{id}/submissions` and `GET admin/classes` through the single bearer `ApiClient`; filters only narrow that data. Rows are de-duplicated by submission id and sorted newest first, with a Firestore Timestamp/ISO/millis parser for `submitted_at`.
- The screen stages class/exam selections locally and applies them only on Apply filters (resetting the chunk), accepts an `initialExamId` deep link from 07-04's View results, reveals 25-row chunks through Load more, renders a table at ≥600dp and labelled stacked cards below, shows the Auto-submitted chip, and fails closed on 403 with no rows or filter panel.
- Audit attribution: `projectEntry` now returns `on_behalf_of` (null when absent) while still omitting `expire_at`; `AuditEntry` parses it; the row renders exactly one `audit-on-behalf-{id}` chip with the supervisor icon, the summary line and semantics label exclude the key, and the semantics label inserts "on behalf of {uid}" after the actor.
- `AuditActionCodes` mirrors `meeting.create`, `meeting.status`, `exam.create`, `exam.publish`, `exam.close`; a drift-guard test parses the Node constants file so any future missing mirror fails.
- `TeacherExamMetadata` now parses `teacherId` from the Phase 7 metadata projection.

## Task Commits

Each task was committed atomically (TDD: RED then GREEN):

1. **Task 1 RED: failing all-results aggregation and screen tests** - `071c0ec` (test)
2. **Task 1 GREEN: results aggregation, screen and teacherId** - `a9383c3` (feat)
3. **Task 2 RED: failing audit attribution and action-mirror tests** - `52de1c9` (test)
4. **Task 2 GREEN: audit projection, chip, semantics and action codes** - `4e3ffba` (feat)
5. **Task 1 backstop: long-value ellipsis proof** - `fee1b50` (test)

**Plan metadata:** this docs commit

## Files Created/Modified

- `app/lib/features/admin/all_results_providers.dart` - exam/class/submission models, value-equal filters, three retry-disabled providers
- `app/lib/features/admin/all_results_screen.dart` - responsive read-only results surface with staged filters, chunks and fail-closed states
- `app/test/all_results_screen_test.dart` - 12 widget/unit tests (filters equality, teacherId, staged apply, chunks, 403, error, no mutating control, overflow, deep link)
- `app/lib/features/teacher/exam_builder_screen.dart` - `TeacherExamMetadata.teacherId` parsed from `json['teacherId']`
- `functions/src/services/auditService.js` - `projectEntry` adds `on_behalf_of`, keeps omitting `expire_at`
- `functions/test/audit-query.test.js` - `PROJECTION_KEYS` plus attributed/absent projection assertions
- `app/lib/features/admin/admin_read_providers.dart` - action-code mirror, `AuditEntry.onBehalfOf`, summary exclusion, semantics phrase
- `app/lib/features/admin/audit_log_screen.dart` - on-behalf chip line and excluded summary key
- `app/test/audit_log_screen_test.dart` - chip/semantics/summary tests, mirror drift guard, formatter exclusion test
- `functions/test/auditService.test.js` - exact projection key expectation updated for `on_behalf_of`

## Decisions Made

- Load more is a local 25-row reveal because the submissions route returns the whole list; there is no server cursor to page.
- The exam dropdown guards its value against the loaded list, so `initialExamId` cannot assert during the first frame.
- Only top-level summary keys are excludable; the semantics label applies the same exclusion as the row so the target uid is never repeated.
- The audit chip is rendered in the shared column above the summary, so wide and narrow layouts both carry it.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] `auditService.test.js` asserted the pre-change exact projection key set**
- **Found during:** Task 2 (full Node unit suite)
- **Issue:** `listAudit projects newest first as ISO created_at without expire_at` deep-equals the projection keys, which now include `on_behalf_of` by design.
- **Fix:** Added `on_behalf_of` to the expected sorted key list (the file is outside the task's declared file set but the change is the plan's intended projection).
- **Files modified:** functions/test/auditService.test.js
- **Verification:** Node unit suite 160/160.
- **Committed in:** `4e3ffba`

---

**Total deviations:** 1 auto-fixed (1 bug)
**Impact on plan:** Keeps the mandated unit suite green after the intended projection change. No behavior change beyond the planned field.

## TDD Gate Compliance

| Task | RED | GREEN | Notes |
|------|-----|-------|-------|
| Task 1 | `071c0ec` | `a9383c3` | RED: 7 failing on assertions, 2 pure-model tests passing |
| Task 2 | `52de1c9` | `4e3ffba` | RED: Node projection failures; exactly 3 intended Dart failures, 18 passing |

The strict `gsd_run check tdd-red-evidence` classifier is unavailable in this subagent environment; RED evidence is the preserved command output described above, assessed semantically against the planned assertions.

## Issues Encountered

- `gsd_run` is not available inside this subagent environment, so the SDK-driven STATE.md/ROADMAP.md handlers could not be invoked; both files were updated directly in the final docs commit (same as 07-01/07-02).
- The full `node --test test/` run includes emulator integration suites that require the Firestore emulator; unit verification used `node --test $(ls test/*.test.js)`.
- Sequential dispatch on the main working tree (`branching_strategy: none`): commits landed on `master` as instructed.

## Threat Model Notes

- T-07-11: the 403 path renders fixed copy with no rows or filter panel (widget-tested); filters only narrow the admin-branch response.
- T-07-12: the projection adds exactly one uid field; the row and semantics exclude the summary key and a test asserts a single occurrence.
- T-07-13: the Dart mirror is complete now, and a drift-guard test parses the Node constants.
- T-07-14: no client filter grants access; the server mount and ownership checks stay authoritative.
- T-07-SC: no package was added.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- 07-04 can push `AllResultsScreen(initialExamId: examId)` from an exam card's View results action and add the All results Overview tile.
- The audit log now shows on-behalf attribution for every Phase 7 action, so BHLF-04 is verifiable end to end.
- Deferred: an `on_behalf_of` audit filter needs a shape, index and index-coverage test (not in this phase).
- Backstop: the results-row visual overflow check stays a UAT item.

## Self-Check: PASSED

- Created files exist: `all_results_providers.dart`, `all_results_screen.dart`, `all_results_screen_test.dart`.
- Task commits exist on HEAD: `071c0ec`, `a9383c3`, `52de1c9`, `4e3ffba`, `fee1b50`.

---
*Phase: 07-admin-on-behalf-actions*
*Completed: 2026-12-12*
