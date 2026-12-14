---
phase: 11-hardening-adversarial-verification
plan: 02
subsystem: testing
tags: [firestore-transaction-retry, idempotency, firebase-emulator, audit-counts]

requires:
  - phase: 11-hardening-adversarial-verification
    provides: 11-01 adversarial session discipline, IN-01/IN-03 audit fixes, fake/orderings patterns
provides:
  - publishExam forced-retry exactly-once proof (one push, one exam.publish audit) at the established fake seam
  - archiveClass and reassignClass claim forced-retry proofs via new setRetryHook seams in both local fakes
  - Emulator sequential repeat-call proofs for publish, meeting cancel, class archive and announcement request_id send with scoped exactly-one counts
affects: [11-03 quota estimate, full-suite run and adversarial register]

actuals:
  tokens: 6900
  tasks: 3
  commits: 3
commits: 3
plan_head_before: 871db4c5fadf63a41947c3f4096bde7eed919bcf
plan_head_after: fe0972e60749d85d8ad47e47d35db43c2c7908fc

tech-stack:
  added: []
  patterns:
    - "Fake-Firestore setRetryHook: attempt-0 writes buffered per attempt, discarded on hook fire, callback re-run against unchanged store, only final attempt commits (archive fake keeps its txQueue serialization; beforeTransaction runs only before the first attempt)"
    - "Emulator repeat-call evidence counted via Admin-SDK queries scoped by action+target_id, request_id, or the event identifier field the service writes (examId/meetingId/announcementId) — never whole-collection counts or live FCM delivery"
    - "One integration file per fresh emulators:exec session with fresh actors and unique ids per scenario"

key-files:
  created:
    - functions/test/integration/hardening-repeat-call.integration.test.js
  modified:
    - functions/test/exam-close.test.js
    - functions/test/class-archive.test.js
    - functions/test/class-reassign.test.js

key-decisions:
  - "No production change: no forced retry or repeat call exposed a duplicate, so publishExam/archiveClass/reassignClass shipped code already satisfies the claim-winner-only contract; the new archive/reassign seams are test-only"
  - "Publish and cancel repeat-call tests seed one student member so notifyClass deterministically persists exactly one desktop event (exam-published / meeting-cancelled per-kind whitelists), making the plan's 'exactly 1 if the service writes the event' clause assertable as exactly 1"
  - "Evidence boundary stated in-plan and in the integration file header (A-11-05/T-11-08): callback-retry plus sequential repeat-call only; true concurrent-transaction contention is an operator-UAT residual recorded in 11-03, never claimed here"

patterns-established:
  - "Forced-retry tests assert hook-fire count 1 plus store contents (audit rows, stored status/teacher) plus the recording-notifier multiset — never the fake call log alone"

requirements-completed: [SC-4]

coverage:
  - id: D1
    description: "publishExam under one forced transaction retry: hook fires once, exactly one push, exactly one exam.publish audit row, stored status published"
    requirement: "SC-4"
    verification:
      - kind: unit
        ref: "functions/test/exam-close.test.js#a forced transaction retry still commits exactly one publish audit entry and one push"
        status: pass
    human_judgment: false
  - id: D2
    description: "archiveClass and reassignClass claims under one forced retry each: exactly one audit row and the unchanged single-run notification multiset (archive: 2 class pushes + 1 teacher push; reassign: 1 class push + 1 notifyUser per teacher)"
    requirement: "SC-4"
    verification:
      - kind: unit
        ref: "functions/test/class-archive.test.js#a forced transaction retry on the archive claim still commits exactly one audit row and the single-run notification set"
        status: pass
      - kind: unit
        ref: "functions/test/class-reassign.test.js#a forced transaction retry on the reassign claim still commits exactly one audit row and one push per teacher"
        status: pass
    human_judgment: false
  - id: D3
    description: "Emulator sequential second calls to publish, meeting cancel and class archive return the idempotent 200 shape with exactly one scoped audit row each (and one persisted event where the service writes one); repeated announcement request_id returns duplicate true with one stored announcement, one audit row and one event"
    requirement: "SC-4"
    verification:
      - kind: integration
        ref: "functions/test/integration/hardening-repeat-call.integration.test.js#publishing twice via on-behalf returns the claimed no-op shape with exactly one audit row and one event"
        status: pass
      - kind: integration
        ref: "functions/test/integration/hardening-repeat-call.integration.test.js#cancelling twice via on-behalf returns the idempotent shape with exactly one audit row and one event"
        status: pass
      - kind: integration
        ref: "functions/test/integration/hardening-repeat-call.integration.test.js#archiving twice returns claimed-then-no-op with exactly one audit row and preserves the seeded submission"
        status: pass
      - kind: integration
        ref: "functions/test/integration/hardening-repeat-call.integration.test.js#repeating an announcement send with the same request_id returns duplicate true with exactly one document, audit row and event"
        status: pass
    human_judgment: false

duration: 4min
completed: 2026-12-14
status: complete
---

# Phase 11 Plan 02: Hardening & Adversarial Verification Summary

**publishExam, archive and reassign claims proven exactly-once under a forced transaction-callback retry at the fake seam, and publish/cancel/archive/announcement repeats proven exactly-once by scoped Admin-SDK counts in a fresh emulator session — with true contention explicitly left as an operator-UAT residual**

## Performance

- **Duration:** 4 min
- **Started:** 2026-12-14T03:51:35Z
- **Completed:** 2026-12-14T03:55:16Z
- **Tasks:** 3
- **Files modified:** 4

## Accomplishments
- SC-4 tracer proven (task 1): with the established `setRetryHook` armed once, the retried publish discards attempt 0, re-runs the claim, and commits status published with exactly 1 notifier call (class-1) and exactly 1 `exam.publish` audit row (actor admin-1, on_behalf_of teacher-1, summary keys `[status]`).
- SC-4 class halves closed (task 2): both local fakes gained the canonical discard-and-rerun `setRetryHook` seam (archive keeps its `txQueue`; `beforeTransaction` fires only before attempt 0). Retried archive commits 1 `class.archive` row + the single-run multiset (meeting-cancelled + class-archived class pushes, 1 teacher push); retried reassign commits 1 `class.reassign` row, flips `teacher_id`, and pushes once per teacher with no duplicated class push.
- SC-4 emulator half proven (task 3): second publish/cancel/archive calls all return the idempotent 200 shape with exactly one scoped audit row (cancel and publish also exactly one persisted event for the seeded student; archive preserves the seeded submission byte-for-byte values); the repeated announcement `request_id` returns `duplicate: true` with the same `announcement_id`, one stored announcement, one `announcement.send` audit row and one event.
- Boundary kept honest everywhere (A-11-05, T-11-08 accept): these are callback-retry and sequential repeat-call proofs. True concurrent-transaction contention is unforceable in the fake/emulator seams and is recorded for 11-03 as an operator-UAT residual — no test, comment or claim in this plan asserts otherwise.

## Task Commits

Each task was committed atomically:

1. **Task 1: publishExam under one forced retry (tracer, TDD)** - `1a2a513` (test)
2. **Task 2: Archive and reassign forced-retry seams (TDD)** - `9374939` (test)
3. **Task 3: Emulator sequential repeat-calls (TDD)** - `fe0972e` (test)

**Plan metadata:** recorded at completion (docs commit).

## Files Created/Modified
- `functions/test/exam-close.test.js` - forced-retry publish test beside the sequential publish and forced-retry close tests; fake untouched
- `functions/test/class-archive.test.js` - `setRetryHook` seam inside the queued fake transaction + forced-retry archive test
- `functions/test/class-reassign.test.js` - `setRetryHook` seam in the fake transaction + forced-retry reassign test
- `functions/test/integration/hardening-repeat-call.integration.test.js` - 4 repeat-call scenarios; own fresh `emulators:exec` session only

## Decisions Made
- No production code changed: no retry or repeat exposed a duplicate, so the shipped claim-in-transaction + post-commit-notifier pattern already satisfies SC-4; per plan scope discipline the fix-minimally branch was not needed.
- Event-count fields follow `notificationService` per-kind whitelists read this session: `exam-published` persists `{kind, classId, examId}`, `meeting-cancelled` persists `{kind, classId, meetingId}`, `announcement` persists `{kind, announcementId(, classId)}` — all counts filter on those written fields.
- Archive repeat asserts `claimed: true` then `claimed: false` from the shipped response shape; publish/cancel repeats assert the deep-equal idempotent bodies (`{exam_id, status:'published'}` / `{meeting_id, status:'cancelled'}`).

## Deviations from Plan

None - plan executed exactly as written. No production defect surfaced under forced retry or repeat calls, so no Rule 1–3 fix was required; the two new seams are the plan's own test-only deliverables.

## TDD Evidence
- Task 1 (tracer): baseline 20/20 pass before the new test. The shipped claim-winner pattern made the new test pass on first run (21/21); RED sensitivity was then proven by mutation — temporarily committing attempt-0 writes in the fake made the new test fail (`0 !== 1` pushes: the retried callback saw the committed attempt and no-oped), and the mutation was reverted with the file restored to 21/21 before commit.
- Task 2: RED real — tests added before the seams ran 20 pass / 2 fail with `TypeError: fake.setRetryHook is not a function` (exit 1). After adding both seams: 22/22 pass, `grep -c setRetryHook` = 2 in each file (definition + test use).
- Task 3: RED pre-creation run exited 1 (`Could not find '...hardening-repeat-call.integration.test.js'`); after creating the file, the fresh-session emulator run passed 4/4 (exit 0). As in 11-01, the underlying behaviors already shipped, so the GREEN is first-run; the RED evidence above is the recorded pre-implementation failure for each task.

## Verification Commands (exit 0)
- `node --test functions/test/exam-close.test.js` — 21/21 pass (incl. mutation-RED check, reverted)
- `node --test functions/test/class-archive.test.js functions/test/class-reassign.test.js` — 22/22 pass
- `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/hardening-repeat-call.integration.test.js"` — 4/4 pass in its own fresh session
- `npm --prefix functions test` — 278/278 pass (275 baseline + 3 new unit tests)
- `grep -c "setRetryHook" functions/test/class-archive.test.js` = 2; same for class-reassign.test.js
- No whole-collection count queries in the integration file (all counts scoped by target/request/event id); expected emulator noise (host Node 26 vs node:24 pin warning, MetadataLookupWarning) observed and not treated as failure.

## Issues Encountered
None. No new packages installed (T-11-SC: nothing to install this plan).

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- 11-03 (quota estimate + full-suite register) records these commands/exit codes and carries the A-11-05 true-contention operator-UAT residual into the adversarial register.
- No blockers.

## Self-Check: PASSED

- Created/modified files exist: functions/test/exam-close.test.js, functions/test/class-archive.test.js, functions/test/class-reassign.test.js, functions/test/integration/hardening-repeat-call.integration.test.js (FOUND)
- Commits exist and are ancestors of HEAD: 1a2a513, 9374939, fe0972e (FOUND)
- Stub scan over created/modified files: no TODO/FIXME/placeholder stubs (only the established Auth-emulator fake-api-key comment)

---
*Phase: 11-hardening-adversarial-verification*
*Completed: 2026-12-14*
