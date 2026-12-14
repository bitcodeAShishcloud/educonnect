---
phase: 08-exam-continuity-cancel-unpublish
plan: 01
subsystem: api
tags: [exam-attempts, continuity, unpublish, close, firestore-rules, tdd]

requires:
  - phase: 07-admin-on-behalf-actions
    provides: on-behalf admin exam routes, close/publish claim transactions, attributed audit entries
  - phase: 06-permission-model-audit-foundation
    provides: auditService SUMMARY_KEYS allow-list and recordWithin exactly-once audit co-writes
  - phase: 04-role-feature-verticals
    provides: examService server window/grading, sanitized projectExam, exam_drafts autosave

provides:
  - exam_attempts/{examId_uid} server-written write-once attempt records (started_at + deadline snapshot)
  - Attempt-first getExamForStudent (resume until deadline), saveDraft and submitExam
  - Always-allowed exactly-once closeExam; attempt-aware unpublishExam with 409 EXAM_HAS_ATTEMPTS
  - POST /api/admin/on-behalf/exams/:examId/unpublish and the exam.unpublish audit action
  - Deny-all firestore.rules block for exam_attempts with adversarial emulator proof

affects: [phase-9 class delete cascade, phase-11 verification, admin UI 08-04]

actuals:
  tokens: 11396
  tasks: 3
  commits: 6
  plan_head_before: 7bfea4d9fc8596c12666b70991740afb7a42845a
  plan_head_after: 2b6d570e39de18fbb4a7645c2ea8c5bb5dc6e866

tech-stack:
  added: []
  patterns:
    - "Attempt-first authorization: the server-written attempt deadline is the mid-exam fact; exam status stays only the release flag"
    - "Write-once transactional upsert that reads only its own document, so a concurrent close cannot abort it"
    - "Attempt-existence query inside the transition transaction: a soft transition is refused when it would orphan an attempt"

key-files:
  created:
    - functions/test/exam-attempt-continuity.test.js
  modified:
    - functions/src/services/examService.js
    - functions/src/routes/adminRoutes.js
    - functions/src/constants/auditActions.js
    - functions/src/services/auditService.js
    - firestore.rules
    - scripts/test-firestore-rules.adversarial.test.js
    - functions/test/exam-close.test.js
    - functions/test/exam-draft.test.js
    - functions/test/integration/on-behalf-exams.integration.test.js
    - app/lib/features/admin/admin_read_providers.dart

key-decisions:
  - "The attempt deadline is started_at + duration*60000 + 60000 from the injected server clock, snapshotted once and never recomputed (08-CONTEXT A1)"
  - "An attempt inside its deadline authorizes fetch/save/submit regardless of exam status; an expired attempt authorizes nothing and falls back to the legacy gates"
  - "Close is always allowed and exactly-once; the mid-window EXAM_WINDOW_ACTIVE refusal was removed as the deliberate behavior change"
  - "Unpublish to draft is refused with 409 EXAM_HAS_ATTEMPTS once any attempt exists, decided inside the same transaction as the status write"
  - "The corrupt start_time INVALID_EXAM_STATE guard stays in closeExam even though it no longer gates a window, so unreadable lifecycle state still fails closed"

patterns-established:
  - "Attempt record as authorization fact: write-once fields, deny-all rules, API-only access"
  - "Attempt-aware soft transitions: close always, unpublish only when provably safe"

requirements-completed: [CANC-02]

coverage:
  - id: D1
    description: "A student's first in-window fetch writes one exam_attempts record with a server started_at and deadline snapshot; later fetches never re-stamp it; a closed exam still accepts, re-reads and grades that attempt; clients can never read or write the collection"
    requirement: CANC-02
    verification:
      - kind: unit
        ref: "functions/test/exam-attempt-continuity.test.js (6 tests: write-once, pre-start, draft/after-window/non-enrolled, closed submit, expired submit, resume projection)"
        status: pass
      - kind: integration
        ref: "scripts/test-firestore-rules.adversarial.test.js via firestore emulator (45 checks, exam_attempts denied for admin/teacher/student read/create/update/delete)"
        status: pass
    human_judgment: false
  - id: D2
    description: "A live attempt autosaves on a closed exam while an expired attempt persists nothing; closing mid-window succeeds once, is idempotent, and the emulator proves fetch -> close -> re-read -> graded submit"
    requirement: CANC-02
    verification:
      - kind: unit
        ref: "functions/test/exam-close.test.js#close inside the window succeeds, stores closed + closed_at and audits exactly once; #saveDraft for a live attempt on a closed exam still writes the draft; #saveDraft for an expired attempt is 422 OUTSIDE_WINDOW and writes no draft"
        status: pass
      - kind: integration
        ref: "functions/test/integration/on-behalf-exams.integration.test.js (auth,functions,firestore emulators)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Unpublish is a guarded audited soft transition: draft only with no attempts, 409 EXAM_HAS_ATTEMPTS otherwise, repeat no-op, closed never re-opened, owner mismatch rejected, admin route exposed"
    requirement: CANC-02
    verification:
      - kind: unit
        ref: "functions/test/exam-close.test.js#unpublish on a published exam with no attempts sets draft and audits once; #unpublish with an attempt is 409 EXAM_HAS_ATTEMPTS and changes nothing; #unpublish on a closed exam is 409 INVALID_STATUS and never re-opens it; #unpublish with a mismatched teacher is 409 TARGET_MISMATCH before any write; #POST /admin/on-behalf/exams/:examId/unpublish responds 200 with the draft status"
        status: pass
    human_judgment: false

duration: 21min
completed: 2026-12-12
status: complete
---

# Phase 8 Plan 1: Exam Continuity & Cancel/Unpublish Summary

**Server-written exam attempt records with a write-once deadline snapshot, attempt-first authorization that survives a close, an always-allowed idempotent close, and an attempt-aware audited unpublish**

## Performance

- **Duration:** 21 min
- **Started:** 2026-12-12T13:25:19Z
- **Completed:** 2026-12-12T13:46:48Z
- **Tasks:** 3
- **Files modified:** 11

## Accomplishments

- `exam_attempts/{examId_uid}` is written once on the first in-window student fetch, with `started_at` from the injected server clock and `deadline = started_at + duration*60000 + 60000`. The upsert transaction reads only the attempt document, so a concurrent admin close can never abort it, and an existing record is returned untouched (no re-stamp, no extension).
- `getExamForStudent`, `saveDraft` and `submitExam` authorize on a live attempt first: an attempt inside its deadline can re-read the sanitized exam, autosave and submit after the exam is closed, and the server still grades from its own answer key. An expired attempt authorizes nothing and falls back to the untouched legacy published/enrollment/window gates; autosave rejects OUTSIDE_WINDOW rather than persisting answers after the deadline.
- `closeExam` no longer refuses mid-window: close is always allowed, exactly-once, and a repeat is a 200 no-op with one audit row. The integration flow proves student fetch → admin mid-window close (200) → student re-read (200) → submit (200, marks 5).
- `unpublishExam` returns a published exam to draft only when no attempt exists. The attempt check runs inside the same transaction as the status write (Admin SDK query reads hold pessimistic locks), so a first fetch cannot slip under a draft. Repeat unpublish is a no-op, closed is 409 INVALID_STATUS, and a mismatched picker is 409 TARGET_MISMATCH before any write.
- `firestore.rules` denies every client read/write of `exam_attempts`; the adversarial emulator harness asserts denial for admin, teacher and student on read/create/update/delete.

## Task Commits

Each task was committed atomically (TDD: RED then GREEN):

1. **Task 1 RED: failing attempt-continuity and exam_attempts rules tests** - `6fdbd2c` (test)
2. **Task 1 GREEN: server-written exam attempts with attempt-first authorization** - `ae00485` (feat)
3. **Task 2 RED: mid-window close succeeds and attempt-first autosave** - `bbd0170` (test)
4. **Task 2 GREEN: attempt-first autosave and always-allowed idempotent close** - `0b11691` (feat)
5. **Task 3 RED: attempt-aware unpublish tests** - `0bc5314` (test)
6. **Task 3 GREEN: attempt-aware unpublish with admin route and audit** - `2b6d570` (feat)

**Plan metadata:** this docs commit

## Files Created/Modified

- `functions/src/services/examService.js` - attempt helpers (`attemptIdFor`, `deadlineFor`, `ensureAttempt`), attempt-first fetch/save/submit, window-free close, `unpublishExam`
- `functions/src/routes/adminRoutes.js` - `POST /on-behalf/exams/:examId/unpublish`; close comment updated
- `functions/src/constants/auditActions.js` - `EXAM_UNPUBLISH: 'exam.unpublish'`
- `functions/src/services/auditService.js` - `SUMMARY_KEYS` row `['status']` for exam.unpublish
- `firestore.rules` - deny-all `match /exam_attempts/{attemptId}`
- `functions/test/exam-attempt-continuity.test.js` - NEW: 6 unit tests over a fake Firestore + injected clock
- `functions/test/exam-close.test.js` - mid-window close success, attempt-first autosave, unpublish service and route tests; fake gains query support
- `functions/test/exam-draft.test.js` - fake gains the empty `exam_attempts` collection
- `functions/test/integration/on-behalf-exams.integration.test.js` - mid-window close 200 + post-close re-read and graded submit
- `scripts/test-firestore-rules.adversarial.test.js` - seeded attempt document and 12 denial checks
- `app/lib/features/admin/admin_read_providers.dart` - `AuditActionCodes.examUnpublish` mirror entry

## Decisions Made

- Kept the `INVALID_EXAM_STATE` guard on an unreadable `start_time` in `closeExam` after deleting the window branch: it no longer gates a window, but closing over corrupt lifecycle state should still fail closed.
- The attempt document stores `class_id` as a cheap snapshot for Phase 9, and `attempt_id` equals the document id from the same deterministic formula (no dependence on a DocumentReference `.id` in fakes).
- `projectExam.serverTime` now reads the injected `nowProvider()` so the projection and the attempt decision share one clock.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] exam-draft fake lacked the exam_attempts collection**
- **Found during:** Task 1 GREEN
- **Issue:** Four existing exam-draft route tests 500'd because the fake's document store threw for the new `exam_attempts` collection read.
- **Fix:** Added an empty `exam_attempts: new Map()` to the fake so those tests keep exercising the legacy gates.
- **Files modified:** functions/test/exam-draft.test.js
- **Verification:** All 39 tests across the exam suites pass.
- **Committed in:** `ae00485`

**2. [Rule 3 - Blocking] Dart audit mirror missing exam.unpublish**
- **Found during:** Task 3 GREEN
- **Issue:** The Flutter drift-guard test parses the Node constants and fails when `AuditActionCodes.all` lacks a code; adding `exam.unpublish` would have left the suite red.
- **Fix:** Added `examUnpublish` to the Dart mirror. The plan assigned the mirror to 08-04; the constant entry lands here so the guard stays green, and 08-04 only consumes it.
- **Files modified:** app/lib/features/admin/admin_read_providers.dart
- **Verification:** `flutter test test/audit_log_screen_test.dart --plain-name "AuditActionCodes mirrors every Node AUDIT_ACTIONS value"` passes.
- **Committed in:** `2b6d570`

---

**Total deviations:** 2 auto-fixed (2 blocking)
**Impact on plan:** Both were required to keep existing suites green; no behavior change beyond the plan.

## Issues Encountered

- `gsd_run` is not available in this subagent environment, so the SDK-driven STATE.md/ROADMAP.md/state.json handlers could not be invoked; they are updated directly in the final docs commit (same as 07-01..07-04).
- Sequential dispatch on the main working tree (`branching_strategy: none`, `SEQUENTIAL=true`): commits landed on `master` as instructed.
- The first integration run failed on the post-close mismatch assertion that still expected `published`; it was updated to `closed` because the mid-window close now legitimately happened earlier in the flow.

## TDD Gate Compliance

| Task | RED | GREEN | Notes |
|------|-----|-------|-------|
| Task 1 | `6fdbd2c` | `ae00485` | RED: 4 failing tests (`assert not ok` on missing attempt, closed submit 404, resume 404) |
| Task 2 | `bbd0170` | `0b11691` | RED: 3 failing tests (mid-window close 409, closed draft 404, expired draft 403/404) |
| Task 3 | `0bc5314` | `2b6d570` | RED: 5 failing tests (`unpublishExam is not a function`, route 404) |

Raw RED output is preserved in `.gsd/tdd-evidence/08-01/task{1,2,3}-red.txt` (the strict `gsd_run check tdd-red-evidence` classifier is unavailable here). Every RED run failed on assertions, never on a compile error.

## Verification Evidence

- Unit: `node --test functions/test/exam-attempt-continuity.test.js functions/test/exam-close.test.js functions/test/examService.test.js functions/test/exam-draft.test.js` → 44 pass / 0 fail.
- Full Functions unit suite: `node --test functions/test/*.test.js` → 178 pass / 0 fail.
- Rules (emulator): adversarial harness → ALL 45 EMULATOR RULE CHECKS PASSED.
- Integration (auth,functions,firestore emulators): on-behalf-exams → pass.
- Structural: `node --test scripts/test-firestore-rules.test.js` → 14 pass / 0 fail.
- Structural drift: `grep -rn "EXAM_WINDOW_ACTIVE" functions/src functions/test | wc -l` → 0 (was 5).

## Threat Model Notes

- T-08-01/T-08-02: rules deny all exam_attempts access; the API always derives the attempt id from `req.user.uid`; emulator checks prove denial for all roles.
- T-08-03: the attempt transaction reads only its own document and never merges; a second fetch leaves `started_at`/`deadline` deep-equal (asserted).
- T-08-04: the unpublish transaction reads `exam_attempts where exam_id == id limit 1` before any status write; a seeded attempt yields 409 with no audit row.
- T-08-05: the route is inside the admin mount, `resolveActionContext` validates the target, and `ownerCheck` runs before any write.
- T-08-SC: no package was added.

## User Setup Required

None - no external service configuration required. No Firebase credentials are needed: every check runs against the emulator suite or injected fakes.

## Next Phase Readiness

- The attempt record, attempt-first predicates and the close/unpublish primitives are ready for 08-02 (meeting cancel), 08-03 (revoke cascade reusing close/draft) and 08-04 (admin buttons, audit chips).
- Phase 9's class-delete cascade can reuse `closeExam`/`unpublishExam` and the attempt-existence query.
- No blockers.

## Self-Check: PASSED

- Created files exist: `functions/test/exam-attempt-continuity.test.js`.
- Task commits exist on HEAD: `6fdbd2c`, `ae00485`, `bbd0170`, `0b11691`, `0bc5314`, `2b6d570`.
- All verification commands above ran in this session with the recorded results.

---
*Phase: 08-exam-continuity-cancel-unpublish*
*Completed: 2026-12-12*
