---
phase: 14-read-write-hot-path-fixes
plan: 02
subsystem: flutter-student
tags: [autosave, debounce, coalescing, exam-attempt]
depends_on: []
requires:
  - phase: 13
    provides: final Phase 13 client tree and authenticated ApiClient
provides:
  - Debounced/coalesced exam draft autosave (2 s trailing, 5 s max wait, single in-flight + follow-up)
  - Flush-before-submit, unchanged-payload skip, dispose-safe timers and guarded late completions
  - Widget tests counting draft/submit writes

# Actuals (#2632)
actuals:
  tasks: 1
  commits: 1

requirements-completed: [HOTPATH-02]

# Coverage metadata (#1602)
coverage:
  - id: D1
    description: "ExamAttemptController autosave coalesces continuous edits into trailing saves (2 s debounce / 5 s max wait), never overlaps requests, skips unchanged payloads including restored drafts, flushes pending/coalesced drafts before submit with the unchanged {examId, answers, autoSubmitted} body, preserves failure/reconnect behavior, and cancels timers/guards late completions on dispose"
    requirement: HOTPATH-02
    verification:
      - kind: widget
        ref: "app/test/exam_attempt_test.dart (debounce, maxWait, in-flight coalescing, unchanged skip, submit flush, failed save, dispose)"
        status: pass
      - kind: widget
        ref: "cd app && /home/oncehuman/flutter-350/bin/flutter test (425 pass after Phase 14 client work)"
        status: pass
    human_judgment: false

duration: 15min
completed: 2026-12-22
status: complete
---

# Phase 14: Read/Write Hot-Path Fixes — Plan 02 Summary

**Debounced and coalesced exam draft autosave with flush before submit**

## Performance

- **Duration:** ~15 min
- **Completed:** 2026-12-22
- **Tasks:** 1
- **Files modified:** 1 source + 1 test file

## Accomplishments
- Reworked the autosave state machine in `app/lib/features/student/exam_attempt_screen.dart`:
  - 2 s trailing debounce from the latest edit, 5 s maximum wait from the first unsaved change;
  - one draft request in flight at a time; edits arriving during a flight collapse into exactly one follow-up snapshot after it resolves;
  - payload compared against the last successfully saved answers, so edited-then-reverted input and restored server drafts do not write;
  - `_flushBeforeSubmit` waits for any pending timer/in-flight save and sends the final pending answers before the submit request, keeping body `{examId, answers, autoSubmitted}` and existing copy/status behavior;
  - failed saves mark the draft failed without advancing last-saved state, keeping the existing reconnect retry path; unchanged payload skip remains effective after retry;
  - timers are cancelled and late completions ignored after dispose.
- `app/test/exam_attempt_test.dart` extended to cover 2 s debounce, 5 s max wait, in-flight coalescing, unchanged/restored skip, submit flush ordering/body, failed flush non-blocking, and dispose safety by counting draft/submit writes.

## Task Commits

1. **Task 1: autosave state machine + tests** — `383966f` (shared Flutter commit with 14-03; see git log)

## Files Created/Modified
- `app/lib/features/student/exam_attempt_screen.dart` — autosave debounce/coalescing/flush rewrite
- `app/test/exam_attempt_test.dart` — new/updated autosave write-count tests

## Decisions Made
- Kept the existing request paths, submit body and visible copy unchanged.
- Used injectable debounce/max-wait/draft-request seams so widget tests can verify the state machine deterministically.

## Deviations from Plan

None - plan executed as written.

## Issues Encountered
- Existing exam attempt tests expected immediate draft writes; updated them to advance the debounce clock and assert the new coalesced behavior.

## Next Phase Readiness
- Flutter suite green at 425 pass / 0 fail before the Phase 15 roster migration.
- Real-device autosave UAT remains deferred (no devices here).

---
*Phase: 14-read-write-hot-path-fixes*
*Completed: 2026-12-22*
