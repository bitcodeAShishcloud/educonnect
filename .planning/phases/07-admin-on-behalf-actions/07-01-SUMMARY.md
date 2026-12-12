---
phase: 07-admin-on-behalf-actions
plan: 01
subsystem: api
tags: [express, firestore-transactions, audit, rbac, on-behalf, admin]

requires:
  - phase: 06-permission-model-audit-foundation
    provides: authorizePrivileged fresh caller profile, requirePermission admin bypass, auditService buildEntry/recordWithin with on_behalf_of

provides:
  - resolveActionContext (actor vs. subject) with an injectable target-profile reader seam
  - Context-aware meetingService.createMeeting/setStatus with transactional audit co-writes and claim semantics
  - meeting.create / meeting.status audit action codes and summary-key allow-lists
  - POST /api/admin/on-behalf/meetings and PATCH /api/admin/on-behalf/meetings/:meetingId/status
  - teacher_id in the meeting metadata projection
  - Unit and emulator proofs of attribution, coherence, idempotency and bypass

affects: [07-02 exam on-behalf, 07-03 audit projection/UI, 07-04 admin UI, phase-9 class overrides]

actuals:
  tokens: 13969
  tasks: 3
  commits: 3
  plan_head_before: cd91b3853ccb97b0663d386c1ef3f2043b61dd3f
  plan_head_after: e39cbfc26780197529650fc97e14ba8740cb0825

tech-stack:
  added: []
  patterns:
    - "Action context {actorUid, actorRole, actorEmail, teacherUid, override} passed into services instead of a bare uid"
    - "Subject-derived attribution: on_behalf_of always comes from the stored subject owner, never the request body"
    - "Claim state -> co-written audit -> post-commit notify inside one transaction"

key-files:
  created:
    - functions/test/on-behalf-meetings.test.js
    - functions/test/integration/on-behalf.integration.test.js
  modified:
    - functions/src/middleware.js
    - functions/src/services/meetingService.js
    - functions/src/services/auditService.js
    - functions/src/constants/auditActions.js
    - functions/src/routes/adminRoutes.js
    - functions/src/routes/teacherRoutes.js
    - functions/test/push-triggers.test.js
    - functions/test/integration/meeting-join.integration.test.js
    - functions/test/student-meetings.test.js

key-decisions:
  - "Create actions require the selected teacher to own the class (409 CLASS_TEACHER_MISMATCH); admin override changes who may act, never what is valid"
  - "Status actions derive on_behalf_of from the meeting's stored teacher_id and reject a mismatched picker with 409 TARGET_MISMATCH before any write"
  - "A repeat transition returns 200 with the current state and produces no second audit row or push (claim pattern)"
  - "Admin mutations on /teacher without an on-behalf target are deliberately 422 INVALID_TEACHER_ID; admin reads there stay 200"
  - "Teacher self-actions write no audit entry in Phase 7 (on-behalf only)"

patterns-established:
  - "Action context: services receive actor+subject instead of one uid; teacher routes build a self-context with override false"
  - "Transactional co-write: domain write and its attributed audit entry commit together; notifier runs only for the claim winner"

requirements-completed: [BHLF-01, BHLF-04]

coverage:
  - id: D1
    description: "Admin schedules a meeting for a selected teacher; the meeting is owned by the teacher and the target is validated (404/422/403)"
    requirement: BHLF-01
    verification:
      - kind: unit
        ref: "functions/test/on-behalf-meetings.test.js#admin schedules a meeting owned by the selected teacher with one attributed audit entry"
        status: pass
      - kind: unit
        ref: "functions/test/on-behalf-meetings.test.js#resolveActionContext rejects a missing target with 404 NOT_FOUND"
        status: pass
    human_judgment: false
  - id: D2
    description: "Admin starts/ends a teacher's meeting with a claim: repeat is idempotent, mismatch is 409 before any write, teacher cross-owner stays 403"
    requirement: BHLF-01
    verification:
      - kind: unit
        ref: "functions/test/on-behalf-meetings.test.js#admin status change is attributed to the subject and claimed once"
        status: pass
      - kind: integration
        ref: "functions/test/integration/on-behalf.integration.test.js#on-behalf status is claimed once; mismatch and student target are rejected"
        status: pass
    human_judgment: false
  - id: D3
    description: "Every on-behalf meeting mutation writes exactly one audit entry with actor_uid = admin and on_behalf_of = the teacher, and no secret in the summary"
    requirement: BHLF-04
    verification:
      - kind: unit
        ref: "functions/test/on-behalf-meetings.test.js#a forced transaction retry still commits exactly one audit entry"
        status: pass
      - kind: integration
        ref: "functions/test/integration/on-behalf.integration.test.js#admin on-behalf create is owned by the teacher and audited with both identities"
        status: pass
    human_judgment: false
  - id: D4
    description: "Admin bypass with an empty permission map succeeds on on-behalf while an ungranted teacher is denied in the same emulator session"
    verification:
      - kind: integration
        ref: "functions/test/integration/on-behalf.integration.test.js#admin bypass and teacher denial hold in the same session"
        status: pass
    human_judgment: false

duration: 55min
completed: 2026-12-12
status: complete
---

# Phase 7 Plan 1: Admin-on-Behalf Meeting Actions Summary

**Action-context primitive plus meeting on-behalf create/status: ownership written to the selected teacher, one attributed audit entry per mutation, claim-based idempotency, and 409 mismatch rejection before any write**

## Performance

- **Duration:** 55 min
- **Started:** 2026-12-12T05:55:42Z
- **Completed:** 2026-12-12T06:50:45Z
- **Tasks:** 3
- **Files modified:** 11

## Accomplishments

- `resolveActionContext` separates the admin actor from the teacher subject, re-reads `users/{teacher_id}` per request (no module cache), and rejects missing (404), non-teacher (422) and student callers (403).
- `meetingService.createMeeting` now takes a context: inside one transaction it checks class ownership, writes `teacher_id = ctx.teacherUid`, and co-writes `meeting.create` with `actor_uid = admin`, `on_behalf_of = class owner`, summary exactly `{class_id}`. A forced retry still yields one audit row.
- `meetingService.setStatus` is claim-based: repeat transitions return 200 with no second audit row and no second push; a mismatched picker is 409 `TARGET_MISMATCH`; teacher cross-owner stays 403; `on_behalf_of` is derived from the stored meeting owner.
- New admin routes `POST /api/admin/on-behalf/meetings` and `PATCH /api/admin/on-behalf/meetings/:meetingId/status`; the teacher routes keep v1.0 behavior via a self-context, and admin `/teacher` reads stay open while its mutations are deliberately 422 without a target.
- Emulator proof on the real Express app covers attribution, ownership, idempotency, the four rejections and bypass-vs-denial in one session.

## Task Commits

Each task was committed atomically:

1. **Task 1: End-to-end admin schedules a meeting for a teacher, audited with both identities** - `715061e` (feat)
2. **Task 2: On-behalf meeting status: subject-derived attribution, claim and mismatch** - `6a8e01f` (feat)
3. **Task 3: Emulator proof: meeting on-behalf attribution, mismatch and admin bypass** - `e39cbfc` (test)

**Plan metadata:** pending final docs commit

## Files Created/Modified

- `functions/src/middleware.js` - target-profile reader seam and `resolveActionContext`
- `functions/src/services/meetingService.js` - context-aware create/status, transactional audit co-writes, claim, `teacher_id` projection
- `functions/src/services/auditService.js` - `SUMMARY_KEYS` rows for `meeting.create` / `meeting.status`
- `functions/src/constants/auditActions.js` - `MEETING_CREATE`, `MEETING_STATUS`
- `functions/src/routes/adminRoutes.js` - on-behalf meeting routes
- `functions/src/routes/teacherRoutes.js` - self-context on meeting create/status
- `functions/test/on-behalf-meetings.test.js` - 13 unit tests (context, create, audit, retry, status, claim, mismatch, metadata, /teacher 422)
- `functions/test/integration/on-behalf.integration.test.js` - 4 emulator tests
- `functions/test/push-triggers.test.js` - create/status calls migrated to the context shape
- `functions/test/integration/meeting-join.integration.test.js` - context migration, claim-aware notifier assertions, permission seed
- `functions/test/student-meetings.test.js` - projection expectation includes `teacher_id`

## Decisions Made

- Create actions enforce `class.teacher_id === ctx.teacherUid` (409) instead of skipping the owner check for admins, preventing split-brain ownership.
- Status attribution comes from the subject document, and the picker is only a hint; a disagreeing selection is 409 before any write.
- Idempotency is a transaction claim: the audit entry is co-written only on a real transition, and the notifier runs only for the winner.
- Teacher self-actions keep their v1.0 behavior and write no audit entry in Phase 7.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Teacher meeting routes needed the self-context after the service signature change**
- **Found during:** Task 1 (create) and Task 2 (status)
- **Issue:** `createMeeting`/`setStatus` no longer accept a bare uid; leaving `teacherRoutes.js` on the old signature would break every teacher request.
- **Fix:** `resolveActionContext(req, null)` in the POST create and PATCH status handlers, with the admin-mutation 422 behavior documented in a comment.
- **Files modified:** functions/src/routes/teacherRoutes.js
- **Verification:** meeting-join emulator suite (teacher PATCH across all locked statuses) passes.
- **Committed in:** `715061e`, `6a8e01f`

**2. [Rule 1 - Bug] Student meeting metadata test expected the pre-change projection**
- **Found during:** Task 2 (full unit suite)
- **Issue:** `projectMeetingMetadata` now includes `teacher_id`, so the student list test's deep-equal expectation failed.
- **Fix:** Added `teacher_id: 'teacher-1'` to the expected object (it is non-secret and already visible on class documents).
- **Files modified:** functions/test/student-meetings.test.js
- **Verification:** full unit suite 142/142.
- **Committed in:** `6a8e01f`

**3. [Rule 3 - Blocking] meeting-join seed lacked the scheduleClasses permission its ongoing transition requires**
- **Found during:** Task 3 (required emulator verification)
- **Issue:** the suite seeds user profiles without a `permissions` map, so the Phase 6 `scheduleClasses` gate returned 403 for `ongoing`; the plan requires this suite green in the same session.
- **Fix:** seed `permissions: { scheduleClasses: true }` for teacher profiles in the suite.
- **Files modified:** functions/test/integration/meeting-join.integration.test.js
- **Verification:** emulator run of on-behalf + meeting-join: 13/13 pass.
- **Committed in:** `e39cbfc`

---

**Total deviations:** 3 auto-fixed (2 blocking, 1 bug)
**Impact on plan:** All three were necessary for the plan's own verification targets. No scope creep and no behavior change for teachers.

## Issues Encountered

- `gsd_run` is not available inside this subagent environment, so the SDK-driven STATE.md/ROADMAP.md handlers could not be invoked; both files were updated directly in the final docs commit.
- Sequential dispatch on the main working tree (`branching_strategy: none`): task commits landed on `master` as instructed.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- `resolveActionContext` and the transactional audit pattern are ready for 07-02 (exam on-behalf).
- `on_behalf_of` is stored but not yet projected by `GET /api/admin/audit`; 07-03 extends the projection, Dart model and row UI.
- The acting-as picker and admin screens are 07-04.
- Deferred: closing exams during an active window stays blocked until Phase 8 continuity.

## Self-Check: PASSED

- Created files exist: `functions/test/on-behalf-meetings.test.js`, `functions/test/integration/on-behalf.integration.test.js`.
- Task commits exist on HEAD: `715061e`, `6a8e01f`, `e39cbfc`.

---
*Phase: 07-admin-on-behalf-actions*
*Completed: 2026-12-12*
