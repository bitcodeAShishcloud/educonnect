---
phase: 07-admin-on-behalf-actions
plan: 02
subsystem: api
tags: [express, firestore-transactions, audit, rbac, on-behalf, admin, exams]

requires:
  - phase: 07-admin-on-behalf-actions
    provides: resolveActionContext (actor vs. subject), transactional audit co-writes, claim idempotency from 07-01

provides:
  - Context-aware examService.createExam/publishExam with ownership written to the subject
  - closeExam lifecycle transition (draft -> published -> closed) guarded by the server exam window
  - exam.create / exam.publish / exam.close audit action codes and summary-key allow-lists
  - POST /api/admin/on-behalf/exams, /:examId/publish and /:examId/close
  - teacherId in the exam metadata projection for admin lists
  - Unit and emulator proofs of attribution, window safety and metadata

affects: [07-03 audit projection/UI, 07-04 admin UI, phase-8 exam continuity]

actuals:
  tokens: 13563
  tasks: 3
  commits: 3
  plan_head_before: 9807e95f78bcd9c3506e45c7078a609843e7a768
  plan_head_after: 252b0c5cba0d5bbd8c5001234e162b7cc8fc2686

tech-stack:
  added: []
  patterns:
    - "Action context {actorUid, actorRole, actorEmail, teacherUid, override} reaches the exam service; teacher routes build a self-context"
    - "Subject-derived attribution: on_behalf_of always comes from the stored exam owner, never the request body"
    - "Claim state -> co-written audit -> post-commit notify inside one transaction; close is the same claim without a notifier"
    - "Server-window guard before a destructive lifecycle transition: close refuses while an attempt may be in progress"

key-files:
  created:
    - functions/test/on-behalf-exams.test.js
    - functions/test/exam-close.test.js
    - functions/test/integration/on-behalf-exams.integration.test.js
  modified:
    - functions/src/services/examService.js
    - functions/src/routes/adminRoutes.js
    - functions/src/routes/teacherRoutes.js
    - functions/src/constants/auditActions.js
    - functions/src/services/auditService.js
    - functions/test/examService.test.js
    - functions/test/push-triggers.test.js
    - functions/test/integration/exam-teacher.integration.test.js
    - functions/test/teacher-exams.test.js
    - functions/test/exam-draft.test.js

key-decisions:
  - "An admin create requires the selected teacher to own the class (409 CLASS_TEACHER_MISMATCH); override changes who may act, never what is valid"
  - "Publish/close derive the owner from the exam document; a mismatched picker is 409 TARGET_MISMATCH before any read-dependent write"
  - "Close is refused with 409 EXAM_WINDOW_ACTIVE while the server clock is inside [start, start + duration + grace]; Phase 8 owns attempt continuity"
  - "Publish co-writes its audit entry only for the admin on-behalf path (the locked Phase 7 audit scope); a teacher self-publish keeps v1.0 behavior"
  - "A repeat close is a 200 no-op and a repeat publish sends no second push; both are enforced by the transaction claim"
  - "The exam stores closed_at only; actor/target attribution lives in the audit entry, never in an admin-owned field on the exam"

patterns-established:
  - "Destructive admin action guard: the injected server clock decides whether an attempt may be in progress; the client never widens it"
  - "ownerCheck(exam, ctx) = existing actor ownership assertion + picker/subject coherence"

requirements-completed: [BHLF-02, BHLF-04]

coverage:
  - id: D1
    description: "Admin creates an exam owned by the selected teacher with one attributed exam.create audit entry; a mismatched class is 409 and writes nothing"
    requirement: BHLF-02
    verification:
      - kind: unit
        ref: "functions/test/on-behalf-exams.test.js#admin exam create is owned by the selected teacher with one attributed audit entry"
        status: pass
      - kind: unit
        ref: "functions/test/on-behalf-exams.test.js#on-behalf exam create in another teacher's class is 409 and writes nothing"
        status: pass
      - kind: integration
        ref: "functions/test/integration/on-behalf-exams.integration.test.js#admin creates, publishes and closes a teacher exam without voiding an in-window attempt"
        status: pass
    human_judgment: false
  - id: D2
    description: "Close refuses an in-window exam (409 EXAM_WINDOW_ACTIVE), refuses a draft (409 INVALID_STATUS), is idempotent, and closes outside the window with closed_at and one exam.close entry naming admin + teacher"
    requirement: BHLF-02
    verification:
      - kind: unit
        ref: "functions/test/exam-close.test.js#close inside the window is 409 EXAM_WINDOW_ACTIVE with status and audit unchanged"
        status: pass
      - kind: unit
        ref: "functions/test/exam-close.test.js#close outside the window stores closed + closed_at, audits both identities and never notifies"
        status: pass
      - kind: unit
        ref: "functions/test/exam-close.test.js#a second close is 200 with exactly one audit entry total"
        status: pass
      - kind: integration
        ref: "functions/test/integration/on-behalf-exams.integration.test.js#admin creates, publishes and closes a teacher exam without voiding an in-window attempt"
        status: pass
    human_judgment: false
  - id: D3
    description: "Publish is a claim: repeat sends one push and writes one audit entry; a mismatched picker is 409 before any write"
    requirement: BHLF-02
    verification:
      - kind: unit
        ref: "functions/test/exam-close.test.js#two admin publishes produce exactly one notifier call and one audit entry"
        status: pass
      - kind: unit
        ref: "functions/test/exam-close.test.js#publish with a mismatched teacher is 409 TARGET_MISMATCH before any write"
        status: pass
    human_judgment: false
  - id: D4
    description: "Exam metadata exposes the non-secret owner uid for admin lists without questions or answer keys"
    requirement: BHLF-02
    verification:
      - kind: unit
        ref: "functions/test/exam-close.test.js#projectExamMetadata includes teacherId of the stored owner"
        status: pass
      - kind: integration
        ref: "functions/test/integration/on-behalf-exams.integration.test.js#admin creates, publishes and closes a teacher exam without voiding an in-window attempt"
        status: pass
    human_judgment: false
  - id: D5
    description: "Teacher self-routes keep v1.0 behavior (no audit); admin mutations on /teacher without a target are 422 while admin reads stay 200"
    requirement: BHLF-04
    verification:
      - kind: unit
        ref: "functions/test/on-behalf-exams.test.js#the teacher self-route creates an owned exam and writes no audit entry"
        status: pass
      - kind: unit
        ref: "functions/test/exam-close.test.js#a teacher self-publish keeps its behavior and writes no on-behalf audit"
        status: pass
      - kind: integration
        ref: "functions/test/integration/on-behalf-exams.integration.test.js#admin creates, publishes and closes a teacher exam without voiding an in-window attempt"
        status: pass
    human_judgment: false

duration: 15min
completed: 2026-12-12
status: complete
---

# Phase 7 Plan 2: Admin-on-Behalf Exam Actions Summary

**Context-aware exam create/publish plus a new attempt-safe close: ownership written to the selected teacher, one attributed audit entry per mutation, a server-window guard against voiding an in-progress attempt, and `teacherId` in the metadata projection**

## Performance

- **Duration:** 15 min
- **Started:** 2026-12-12T06:55:00Z
- **Completed:** 2026-12-12T07:10:22Z
- **Tasks:** 3
- **Files modified:** 13

## Accomplishments

- `examService.createExam(ctx, input)` now runs its class read, ownership check, exam write and (for an admin) `exam.create` audit entry in one transaction. An admin override requires `class.teacher_id === ctx.teacherUid` (409 `CLASS_TEACHER_MISMATCH`); ownership is always `ctx.teacherUid`, never the admin.
- `publishExam` takes the action context: `ownerCheck` keeps the existing actor assertion and adds a 409 `TARGET_MISMATCH` when the picker disagrees with the stored owner; the `exam.publish` audit entry is co-written only for the winning claim, and the notifier runs only for the winner.
- New `closeExam`: 404 when absent, owner-checked, idempotent 200 when already closed, 409 `INVALID_STATUS` unless published, 409 `INVALID_EXAM_STATE` when `start_time` is unreadable, 409 `EXAM_WINDOW_ACTIVE` while the server clock is inside the window, otherwise `status: 'closed'` + `closed_at` + exactly one `exam.close` entry with both identities. It never calls a student notifier.
- Admin routes `POST /api/admin/on-behalf/exams`, `/:examId/publish`, `/:examId/close`; the teacher create/publish routes keep v1.0 behavior through a self-context.
- `projectExamMetadata` exposes `teacherId` (non-secret owner uid) so admin lists can group by the selected teacher.
- The emulator session proves the in-window attempt survives a refused close (the enrolled student still reads the exam), the post-window close is attributed once, and `exam-teacher.integration.test.js` stays green under the ctx refactor.

## Task Commits

Each task was committed atomically:

1. **Task 1: End-to-end admin creates an exam for a teacher's class with on-behalf audit** - `7d14412` (feat)
2. **Task 2: Publish and close on-behalf: target check, window guard, idempotent claim** - `0f8f259` (feat)
3. **Task 3: Emulator proof: exam on-behalf, in-window close guard and metadata** - `252b0c5` (test)

**Plan metadata:** pending final docs commit

## Files Created/Modified

- `functions/src/services/examService.js` - context-aware create/publish, `ownerCheck`, `closeExam`, `teacherId` projection
- `functions/src/routes/adminRoutes.js` - exam on-behalf create/publish/close routes
- `functions/src/routes/teacherRoutes.js` - self-context on exam create/publish
- `functions/src/constants/auditActions.js` - `EXAM_CREATE`, `EXAM_PUBLISH`, `EXAM_CLOSE`
- `functions/src/services/auditService.js` - `SUMMARY_KEYS` rows (class_id; status; status)
- `functions/test/on-behalf-exams.test.js` - 6 unit tests (create ownership, attribution, 404/422, 409 mismatch, teacher no-audit, question validation, retry)
- `functions/test/exam-close.test.js` - 11 unit tests (publish claim/mismatch/self, close window/status/idempotency/unreadable/mismatch/retry, metadata)
- `functions/test/integration/on-behalf-exams.integration.test.js` - 1 emulator lifecycle test
- `functions/test/examService.test.js` - publish ctx migration; metadata key expectation
- `functions/test/push-triggers.test.js` - publish ctx migration
- `functions/test/integration/exam-teacher.integration.test.js` - two publish ctx migrations
- `functions/test/teacher-exams.test.js` - metadata key expectation includes `teacherId`
- `functions/test/exam-draft.test.js` - student exam list metadata key expectation includes `teacherId`

## Decisions Made

- Publish's audit co-write is gated on `ctx.actorRole === 'admin'`, matching task 1 and the locked Phase 7 audit scope ("on-behalf actions only; teacher self-actions keep their current behavior"). A teacher self-publish therefore writes no audit entry, and the on-behalf entry is the one that carries `on_behalf_of`.
- `closeExam` writes `exam.close` unconditionally because close exists only on the admin on-behalf surface in Phase 7.
- The exam document stores `closed_at` only. `teacher_id` remains the owner and the audit entry carries actor and target, so no admin-owned field appears on the exam.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Metadata projection tests expected the pre-change key set**
- **Found during:** Task 2 (full unit suite)
- **Issue:** `projectExamMetadata` now includes `teacherId`, so the exact-key assertions in `teacher-exams.test.js` and `exam-draft.test.js` (neither listed in the task's file set) failed. The field is non-secret and required by the plan's admin-list goal.
- **Fix:** Added `teacherId` to both expected key lists.
- **Files modified:** functions/test/teacher-exams.test.js, functions/test/exam-draft.test.js
- **Verification:** full unit suite 159/159; the emulator session passes.
- **Committed in:** `0f8f259`

---

**Total deviations:** 1 auto-fixed (1 bug)
**Impact on plan:** Needed to keep the mandated regression suites green after the intended projection change. No behavior change beyond the planned field.

## Issues Encountered

- `gsd_run` is not available inside this subagent environment, so the SDK-driven STATE.md/ROADMAP.md handlers could not be invoked; both files were updated directly in the final docs commit.
- Sequential dispatch on the main working tree (`branching_strategy: none`): task commits landed on `master` as instructed.

## Threat Model Notes

- T-07-06/T-07-07: the target is validated by `resolveActionContext`; the owner always comes from the exam document; mismatch is 409 before any write (unit + emulator).
- T-07-08: the emulator proves a student can still read the exam after a refused in-window close.
- T-07-09: `SUMMARY_KEYS` allow only `class_id`/`status`; `projectExamMetadata` is a fixed whitelist; tests assert exact keys.
- T-07-10: claim transaction plus audit co-write; retry and repeat tests assert one row and one push.
- T-07-SC: no package was added.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- `closed` lifecycle value and `exam.close` audit entries are ready for Phase 8 continuity.
- `on_behalf_of` for exam actions is stored; 07-03 extends the audit API projection, Dart model and row UI.
- The acting-as picker and admin exam screens are 07-04.
- The in-window close stays blocked until Phase 8 provides attempt continuity (documented UI copy).

## Self-Check: PASSED

- Created files exist: `functions/test/on-behalf-exams.test.js`, `functions/test/exam-close.test.js`, `functions/test/integration/on-behalf-exams.integration.test.js`.
- Task commits exist on HEAD: `7d14412`, `0f8f259`, `252b0c5`.

---
*Phase: 07-admin-on-behalf-actions*
*Completed: 2026-12-12*
