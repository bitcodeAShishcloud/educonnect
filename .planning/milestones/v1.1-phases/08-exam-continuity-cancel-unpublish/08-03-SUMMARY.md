---
phase: 08-exam-continuity-cancel-unpublish
plan: 03
subsystem: api
tags: [permission-revoke, cascade, meetings, exams, audit, tdd]

requires:
  - phase: 08-exam-continuity-cancel-unpublish (08-01)
    provides: exam_attempts records, attempt-first submit/draft, always-allowed close and attempt-aware unpublish
  - phase: 08-exam-continuity-cancel-unpublish (08-02)
    provides: the cancelled meeting transition shape (status cancelled + cancelled_at) and the secret-free meeting-cancelled push
  - phase: 06-permission-model-audit-foundation
    provides: permissionService transaction, auditService recordWithin and SUMMARY_KEYS allow-list

provides:
  - Revoke-aware setPermissions: only a true->false transition cascades, inside the permission transaction
  - permission.cascade summary audit (meetings_cancelled / exams_unpublished / exams_closed) beside permission.update
  - Post-commit secret-free meeting-cancelled pushes, exactly once per cancelled meeting
  - Bounded continuation: CASCADE_LIMIT+1 truncation probe, 50 documents per collection per pass, up to 10 follow-up passes
  - Composite indexes meetings(teacher_id, status) and exams(teacher_id, status)

affects: [phase-9 class delete cascade, phase-11 verification, admin UI 08-04]

actuals:
  tokens: 11408
  tasks: 3
  commits: 5
  plan_head_before: 92efbf445d70f02e1e877bba2a891f8fcf407ad9
  plan_head_after: e977fa736e759803dd567e30cc36a12c56942649

tech-stack:
  added: []
  patterns:
    - "True->false transition computed inside the retried transaction; all cascade reads precede all writes"
    - "Post-commit side effects only: cancelled meetings are collected per attempt (overwritten, never appended) and pushed after commit"
    - "Bounded idempotent continuation: status-filtered re-reads per pass make a concurrent transition contribute no count and no push"

key-files:
  created:
    - functions/test/permission-revoke-cascade.test.js
    - functions/test/integration/permission-cascade.integration.test.js
  modified:
    - functions/src/services/permissionService.js
    - functions/src/constants/auditActions.js
    - functions/src/services/auditService.js
    - firestore.indexes.json
    - functions/test/integration/permissions.integration.test.js
    - app/lib/features/admin/admin_read_providers.dart

key-decisions:
  - "The cascade runs inside the existing permission transaction (all reads before writes) because only that callback knows the true->false transition; cancelMeeting/closeExam primitives open their own transactions and cannot be nested, so the guarded transition shapes are written directly"
  - "Attempt-aware exam decision: published exams with zero exam_attempts go to draft; published exams with any attempt go to closed with closed_at — never draft-with-attempts, never deleted"
  - "setPermissions still resolves to the merged permissions map exactly as before; cancelled ids and truncation state stay internal outer variables overwritten on every transaction attempt"
  - "Grants and repeated revokes are side-effect free: no cascade entry and no push (the pre-existing permission.update row for a no-change patch is unchanged behavior)"

patterns-established:
  - "Revoke cascade: read phase (bounded equality queries + per-exam attempt probe) -> permission write + audit co-writes -> post-commit secret-free pushes"
  - "Bounded continuation: limit(N+1) truncation detection, per-pass summary audit, follow-up transactions only while truncated"

requirements-completed: [CANC-03]

coverage:
  - id: D1
    description: "Revoking scheduleClasses cancels the teacher's scheduled meetings and notifies each class once; ongoing meetings are untouched; revoking createExams drafts published exams with no attempt and closes published exams that have one; the cascade summary audit records exact counts in the permission transaction and pushes run only after commit"
    requirement: CANC-03
    verification:
      - kind: unit
        ref: "functions/test/permission-revoke-cascade.test.js (revoke-both transition + counts 1/1/1, single-flag filter, forced-retry exactly-once)"
        status: pass
      - kind: integration
        ref: "functions/test/integration/permission-cascade.integration.test.js (auth,functions,firestore emulators)"
        status: pass
    human_judgment: false
  - id: D2
    description: "A grant or a repeated revoke performs no cascade and writes no cascade audit entry; a cascade larger than one transaction continues in idempotent follow-up batches without double pushes, and a meeting concurrently cancelled between passes is counted 0 and pushed 0 times"
    requirement: CANC-03
    verification:
      - kind: unit
        ref: "functions/test/permission-revoke-cascade.test.js (grant-only quiet, repeated revoke quiet, 51 meetings = 50+1 with 51 unique pushes and 2 cascade rows, 51 exams drafted across passes, concurrent-cancel-between-passes)"
        status: pass
    human_judgment: false
  - id: D3
    description: "After a real revoke the student's already-started attempt still submits and is graded server-side (marks_obtained 5), exactly one meeting-cancelled notification event exists, and a repeated PATCH adds neither a second cascade row nor a second event; the cascade equality queries are backed by composite indexes"
    requirement: CANC-03
    verification:
      - kind: integration
        ref: "functions/test/integration/permission-cascade.integration.test.js (emulator: fetch -> revoke -> draft/closed/cancelled assertions -> submit 200 marks 5 -> repeat PATCH quiet)"
        status: pass
      - kind: unit
        ref: "firestore.indexes.json contains meetings(teacher_id ASC, status ASC) and exams(teacher_id ASC, status ASC) (parsed OK)"
        status: pass
    human_judgment: false

duration: 10min
completed: 2026-12-12
status: complete
---

# Phase 8 Plan 3: Exam Continuity & Cancel/Unpublish Summary

**A true→false-only revoke cascade inside the permission transaction — scheduled meetings cancelled, attempt-free exams drafted, attempted exams closed — with per-pass `permission.cascade` count summaries, post-commit secret-free pushes, bounded follow-up passes, and emulator proof that a started attempt still grades**

## Performance

- **Duration:** 10 min
- **Started:** 2026-12-12T16:16:21Z
- **Completed:** 2026-12-12T16:26:05Z
- **Tasks:** 3
- **Files modified:** 8

## Accomplishments

- `setPermissions` now computes `revoked` (keys where before is true and after is false) inside its existing transaction. A read phase runs before any write: scheduled meetings (`teacher_id == target && status == 'scheduled'`) and published exams (`teacher_id == target && status == 'published'`) are read through the transaction, and each exam probes `exam_attempts where exam_id == id limit 1`. The write phase updates the permissions map and co-writes `permission.update` exactly as before, cancels each still-scheduled meeting (`status: 'cancelled'` + `cancelled_at`), drafts each attempt-free exam, closes each attempted exam (`status: 'closed'` + `closed_at`), and co-writes exactly one `permission.cascade` entry with the three scalar counts when the pass transitioned anything. Ongoing meetings, already-cancelled meetings, draft/closed exams, submissions, drafts and grades are never touched.
- Pushes run only after commit: cancelled meetings are collected into an outer variable overwritten on every transaction attempt, and each receives one `notifyClass` call with exactly `{kind: 'meeting-cancelled', classId, meetingId}` — no room name or join URL. `setPermissions` still resolves to the merged permissions map; cancelled ids never appear in the public result.
- Bounded continuation (Task 2): each cascade query reads `CASCADE_LIMIT + 1` (50 + 1) to detect truncation, transitions only the first 50 per collection, and continues in fresh post-commit transactions (at most `MAX_CASCADE_PASSES = 10`), each re-reading with the same status filters before writing and co-writing its own `permission.cascade` row. A forced-retry unit test proves exactly one cascade row and one push; a 51-meeting test proves 50 + 1 passes, 51 unique pushes and summed counts of 51; a concurrent-cancel-between-passes test proves the raced meeting is neither counted nor pushed.
- Emulator proof (Task 3): a fresh published exam, an attempted published exam, and a scheduled meeting are seeded for a teacher with both permissions; the student fetches the attempted exam (attempt recorded); the admin revokes both flags. The meeting is cancelled, the fresh exam is draft, the attempted exam is closed, exactly one secret-free `meeting-cancelled` notification event exists for the student, and the student's submit for the attempted exam returns 200 with server-computed marks (5). A repeated PATCH adds no second cascade row and no second event. Composite indexes `meetings(teacher_id, status)` and `exams(teacher_id, status)` back the cascade equality queries.

## Task Commits

Each task was committed atomically (TDD tasks: RED then GREEN):

1. **Task 1 RED: failing permission revoke cascade tests** - `13d7c9b` (test)
2. **Task 1 GREEN: revoke cascade in the permission transaction** - `48aa62f` (feat) — tracer verified end-to-end before expansion
3. **Task 2 RED: failing bounded follow-up batch tests** - `b4c8dc0` (test)
4. **Task 2 GREEN: bounded idempotent follow-up passes** - `287cbf7` (feat)
5. **Task 3: emulator proof, composite indexes, permissions regression update** - `e977fa7` (test)

**Plan metadata:** this docs commit

## Files Created/Modified

- `functions/src/services/permissionService.js` - revoke-aware cascade (read/apply phases), notifier seams, `CASCADE_LIMIT`/`MAX_CASCADE_PASSES`, post-commit pushes and follow-up passes
- `functions/src/constants/auditActions.js` - `PERMISSION_CASCADE: 'permission.cascade'`
- `functions/src/services/auditService.js` - `SUMMARY_KEYS` row `['meetings_cancelled', 'exams_unpublished', 'exams_closed']`
- `functions/test/permission-revoke-cascade.test.js` - NEW: 8 unit tests over the permission-route fake extended with equality queries through the transaction, a retry seam and a fake notifier
- `functions/test/integration/permission-cascade.integration.test.js` - NEW: emulator proof (revoke → cascade states → attempt submits and grades → repeat quiet)
- `functions/test/integration/permissions.integration.test.js` - start/end gating test now goes live before the revoke (see Deviation 2)
- `firestore.indexes.json` - composite indexes `meetings(teacher_id, status)` and `exams(teacher_id, status)`
- `app/lib/features/admin/admin_read_providers.dart` - `permissionCascade` mirror entry (deviation, drift guard)

## Decisions Made

- The cascade writes the guarded transition shapes directly inside the permission transaction instead of calling `cancelMeeting`, `closeExam` or `unpublishExam`: those primitives each open their own transaction and cannot be nested, while the attempt-aware decision and the cancelled/closed fields are identical.
- A pass that transitions nothing writes no `permission.cascade` row (including a follow-up pass whose remaining documents were concurrently transitioned), keeping "one summary per productive pass" and making repeated revokes completely quiet.
- Truncation is probed with `limit(CASCADE_LIMIT + 1)` and only the first `CASCADE_LIMIT` documents are processed, so the +1 document is simply re-read by the next pass; no cursor state crosses transactions.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Dart `AuditActionCodes` mirror missing `permission.cascade`**
- **Found during:** Task 1 GREEN
- **Issue:** The Flutter drift-guard test parses the Node constants and fails when the Dart mirror lacks a code; adding `permission.cascade` would have left the suite red. The plan assigns client mirrors to 08-04.
- **Fix:** Added `permissionCascade` to the mirror (same precedent as `examUnpublish`/`meetingCancel` in 08-01/08-02). 08-04 only consumes it.
- **Files modified:** app/lib/features/admin/admin_read_providers.dart
- **Verification:** `/home/oncehuman/flutter-350/bin/flutter test test/audit_log_screen_test.dart --plain-name "AuditActionCodes mirrors every Node AUDIT_ACTIONS value"` passes.
- **Committed in:** `48aa62f`

**2. [Rule 1 - Bug] Permissions regression expected a revoked teacher to end a cascade-cancelled scheduled meeting**
- **Found during:** Task 3 regression (`permissions.integration.test.js`, fresh emulator session)
- **Issue:** "starting a meeting is gated by scheduleClasses but ending is never gated" created a scheduled meeting, revoked `scheduleClasses`, then ended it expecting 200. Under the new intended cascade the scheduled meeting is cancelled at revoke time (terminal), so ending it correctly returns 409 — the assertion encoded pre-cascade semantics.
- **Fix:** The test now starts the meeting (ongoing) while permitted, revokes, asserts via the Admin SDK that the meeting is still `ongoing` (never force-ended), then re-checks the gated start (403) and the always-allowed end (200). The test's original intent — a revoked teacher can always end a live class — is preserved and strengthened.
- **Files modified:** functions/test/integration/permissions.integration.test.js
- **Verification:** Fresh emulator regression session: 6 pass / 0 fail.
- **Committed in:** `e977fa7`

---

**Total deviations:** 2 auto-fixed (1 blocking, 1 bug)
**Impact on plan:** Both keep existing suites green under the new cascade semantics; no behavior beyond the plan.

## Issues Encountered

- `gsd_run`/`gsd-tools` is not available in this subagent environment, so the SDK state handlers could not be invoked; STATE.md, ROADMAP.md and REQUIREMENTS.md are updated directly in the final docs commit (same as 07-01..07-04, 08-01, 08-02).
- Sequential dispatch on the main working tree (`SEQUENTIAL=true`): commits landed on `master` as instructed, with hooks (no `--no-verify`).
- The concurrent-cancel unit test models the race by cancelling the 51st meeting from the fake notifier during the first pass's post-commit pushes — i.e. after pass 1 commits and before the follow-up pass reads — which is exactly the window the status-filtered re-read guards.

## TDD Gate Compliance

| Task | RED | GREEN | Notes |
|------|-----|-------|-------|
| Task 1 (tracer) | `13d7c9b` | `48aa62f` | RED: 3 failing tests (meeting stayed `scheduled`); tracer feedback gate re-ran the automated verify end-to-end — pass, then expanded |
| Task 2 | `b4c8dc0` | `287cbf7` | RED: 2 failing tests (51st meeting/exam left untransitioned at the 50 cap) |

Raw RED output is preserved in `.gsd/tdd-evidence/08-03/task{1,2}-red.txt` (the strict `gsd_run check tdd-red-evidence` classifier is unavailable here). Every RED run failed on assertions, never on a compile error.

## Verification Evidence

- Unit (plan verification): `node --test functions/test/permission-revoke-cascade.test.js functions/test/permission-route.test.js` → 17 pass / 0 fail.
- Full Functions unit suite: `node --test functions/test/*.test.js` → 201 pass / 0 fail.
- Integration (fresh emulator session): `permission-cascade.integration.test.js` → 1 pass / 0 fail (revoke cascades once; attempt submits afterwards with marks 5; repeat PATCH quiet).
- Regression (fresh emulator session): `permissions.integration.test.js` → 6 pass / 0 fail (after Deviation 2).
- Structural drift (Flutter): `AuditActionCodes mirrors every Node AUDIT_ACTIONS value` → pass.
- Indexes: `firestore.indexes.json` parses and contains both composite index definitions.

## Threat Model Notes

- T-08-10: the cascade runs only on the admin permission PATCH route; the target is re-validated as a teacher inside the transaction, the actor is recorded on both audit rows, and counts are scalar-whitelisted.
- T-08-11: state and both audit rows commit inside the transaction; pushes run after commit from per-attempt overwritten state — the forced-retry test proves one cascade row and one push.
- T-08-12: the exam decision is attempt-aware (draft only with zero attempts, closed otherwise); the emulator test submits and grades a started attempt after the revoke.
- T-08-13: `limit(CASCADE_LIMIT + 1)` truncation detection, bounded follow-up passes with per-pass counts, and composite indexes for both equality pairs.
- T-08-SC: no package was added.

## User Setup Required

None - no external service configuration required. No Firebase credentials are needed: every check runs against the emulator suite or injected fakes.

## Next Phase Readiness

- 08-04 still owns the client mirrors and admin UI: the `permission.cascade` audit chip/filter label (mirror constant already added), cancelled status chip, Join CTA suppression, and admin cancel/unpublish buttons.
- Phase 9's class-delete cascade can reuse the same bounded read/apply + post-commit-push shape.
- No blockers.

## Self-Check: PASSED

- Created files exist: `functions/test/permission-revoke-cascade.test.js`, `functions/test/integration/permission-cascade.integration.test.js`.
- Task commits exist on HEAD: `13d7c9b`, `48aa62f`, `b4c8dc0`, `287cbf7`, `e977fa7`.
- All verification commands above ran in this session with the recorded results.

---
*Phase: 08-exam-continuity-cancel-unpublish*
*Completed: 2026-12-12*
