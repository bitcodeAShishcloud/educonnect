---
phase: 08-exam-continuity-cancel-unpublish
plan: 02
subsystem: api
tags: [meetings, cancel, join-gate, audit, notifications, tdd]

requires:
  - phase: 07-admin-on-behalf-actions
    provides: on-behalf meeting routes, action context, attributed claim transactions
  - phase: 06-permission-model-audit-foundation
    provides: auditService SUMMARY_KEYS allow-list and recordWithin exactly-once co-writes
  - phase: 04-role-feature-verticals
    provides: meetingService join/status/notifier seams and the notification fan-out

provides:
  - cancelMeeting shared terminal transition (scheduled -> cancelled, cancelled_at)
  - MEETING_CANCELLED 409 join gate after membership with no room secret
  - Terminal status guard in setStatus and MEETING_STATUSES persisted enum
  - meeting.cancel audit action and POST /api/admin/on-behalf/meetings/:meetingId/cancel
  - meeting-cancelled desktop event kind with a secret-free payload

affects: [phase-9 class delete cascade, admin UI 08-04, phase-11 verification]

actuals:
  tokens: 7664
  tasks: 3
  commits: 6
  plan_head_before: 653de317f71d2efc186b5c1a89e9c608b8bc30d9
  plan_head_after: 8e4921763fbe5bcb29e6d3cff5e92a2c43f23e1f

tech-stack:
  added: []
  patterns:
    - "Dedicated terminal transition primitive instead of extending the teacher-settable status list"
    - "Status gate after membership: the 409 never discloses a meeting's status to an outsider"
    - "Secret-free cancellation payload: {kind, classId, meetingId} with no room capability"

key-files:
  created:
    - functions/test/meeting-cancel.test.js
  modified:
    - functions/src/services/meetingService.js
    - functions/src/services/notificationService.js
    - functions/src/routes/adminRoutes.js
    - functions/src/constants/auditActions.js
    - functions/src/services/auditService.js
    - functions/test/notificationService.test.js
    - functions/test/integration/meeting-join.integration.test.js
    - app/lib/features/admin/admin_read_providers.dart

key-decisions:
  - "cancelMeeting is its own primitive: the teacher PATCH path still notifies with the room secret, so cancellation cannot reuse it (08-RESEARCH finding 2)"
  - "A cancelled meeting is terminal: setStatus refuses every transition out of it with 409, and the join route stops releasing the room secret"
  - "A repeat cancel is an idempotent 200 no-op with exactly one push and one audit row; ongoing/ended meetings are refused 409 (no force-end)"
  - "MEETING_STATUSES is the persisted schema enum while LOCKED_STATUSES stays the teacher-settable list, so PATCH still rejects 'cancelled' with 422"
  - "The cancellation payload and desktop event carry only kind/classId/meetingId; the room name and join URL are never attached"

patterns-established:
  - "Terminal transition primitive: claim transaction + audit co-write + post-commit secret-free notify"
  - "Membership-first status gate: authorize, then disclose only a refusal"

requirements-completed: [CANC-01]

coverage:
  - id: D1
    description: "An admin cancels a scheduled meeting once: status cancelled + cancelled_at, one secret-free class notification, one attributed audit row; a repeat is a no-op and a mismatched picker/foreign teacher/ongoing/ended is refused before any write"
    requirement: CANC-01
    verification:
      - kind: unit
        ref: "functions/test/meeting-cancel.test.js (7 tests: transition, repeat, TARGET_MISMATCH, teacher ownership, ongoing/ended, retry seam, cancel route)"
        status: pass
    human_judgment: false
  - id: D2
    description: "A cancelled meeting refuses join with 409 MEETING_CANCELLED and no room field for members and the owner, an outsider still gets 403 first, and no status transition can leave cancelled while PATCH still rejects the value with 422"
    requirement: CANC-01
    verification:
      - kind: unit
        ref: "functions/test/meeting-cancel.test.js#a cancelled meeting refuses join with 409 MEETING_CANCELLED and no room field for members and the owner; #setStatus on a cancelled meeting is 409 INVALID_STATUS and leaves it cancelled; #setStatus still rejects the cancelled value itself with 422; #MEETING_STATUSES is the persisted enum including cancelled"
        status: pass
      - kind: integration
        ref: "functions/test/integration/meeting-join.integration.test.js (auth,functions,firestore emulators) - cancelled 409 with no room fields, outsider 403"
        status: pass
    human_judgment: false
  - id: D3
    description: "The meeting-cancelled kind reaches the desktop event fan-out with exactly the keys classId/created_at/kind/meetingId/recipient_uids and no room capability; an unlisted kind still persists nothing"
    requirement: CANC-01
    verification:
      - kind: unit
        ref: "functions/test/notificationService.test.js#notifyClass persists a secret-free meeting-cancelled event for the class; #notifyClass persists nothing for an unlisted kind"
        status: pass
    human_judgment: false

duration: 12min
completed: 2026-12-12
status: complete
---

# Phase 8 Plan 2: Exam Continuity & Cancel/Unpublish Summary

**A dedicated terminal `cancelMeeting` transition with a membership-first 409 join gate that withdraws the Jitsi room secret, an exactly-once attributed audit row, and a secret-free cancellation push/desktop event**

## Performance

- **Duration:** 12 min
- **Started:** 2026-12-12T15:55:00Z (approx.)
- **Completed:** 2026-12-12T16:07:00Z (approx.)
- **Tasks:** 3
- **Files modified:** 9

## Accomplishments

- `cancelMeeting(meetingId, ctx)` is now the single shared cancel primitive: it claims the transition inside one transaction (`status: cancelled` + `cancelled_at` server timestamp), applies the same ownership branch as `setStatus` (admin override must name the stored owner; a teacher only their own meeting), refuses `ongoing` (no force-end) and `ended` with 409, and treats a repeat as an idempotent 200 no-op. The notification runs after commit for the claim winner only, with exactly `{kind: 'meeting-cancelled', classId, meetingId}`.
- `POST /api/admin/on-behalf/meetings/:meetingId/cancel` resolves the action context from `teacher_id` and responds 200 with exactly `{meeting_id, status}`; the admin path co-writes one `meeting.cancel` audit entry attributed to the actor with `on_behalf_of` derived from the meeting document.
- `getJoinInfo` now refuses a cancelled meeting with 409 `MEETING_CANCELLED` ("this live class was cancelled") *after* the membership check, so the room name and join URL are unreachable while outsiders still receive their 403 without learning the status.
- `setStatus` refuses any transition out of `cancelled` (409 `INVALID_STATUS`) while the teacher-settable `LOCKED_STATUSES` list is untouched (PATCH with `cancelled` stays 422). `MEETING_STATUSES` exports the full persisted enum including `cancelled`.
- `meeting-cancelled` joins the server `EVENT_KIND_WHITELIST`, so desktop clients receive the cancelled-class event through the existing fan-out with no room capability attached; `EVENT_FIELD_WHITELIST` needed no change because the payload supplies no `joinUrl`.

## Task Commits

Each task was committed atomically (TDD: RED then GREEN):

1. **Task 1 RED: failing meeting cancel claim, route and retry tests** - `27053dc` (test)
2. **Task 1 GREEN: shared cancelMeeting claim with secret-free push and admin route** - `eeb9fc1` (feat)
3. **Task 2 RED: failing join gate, terminal guard and MEETING_STATUSES tests** - `d7554a0` (test)
4. **Task 2 GREEN: MEETING_CANCELLED join gate and terminal status guard** - `fd10b09` (feat)
5. **Task 3 RED: failing secret-free meeting-cancelled desktop event test** - `8c856d4` (test)
6. **Task 3 GREEN: whitelist the meeting-cancelled desktop event kind** - `8e49217` (feat)

**Plan metadata:** this docs commit

## Files Created/Modified

- `functions/src/services/meetingService.js` - `MEETING_STATUSES`, `cancelMeeting`, join status gate, terminal `setStatus` guard
- `functions/src/services/notificationService.js` - `meeting-cancelled` in `EVENT_KIND_WHITELIST`
- `functions/src/routes/adminRoutes.js` - `POST /on-behalf/meetings/:meetingId/cancel`
- `functions/src/constants/auditActions.js` - `MEETING_CANCEL: 'meeting.cancel'`
- `functions/src/services/auditService.js` - `SUMMARY_KEYS` row `['status']` for `meeting.cancel`
- `functions/test/meeting-cancel.test.js` - NEW: 13 unit tests over a fake Firestore with a retry seam plus a fake notifier
- `functions/test/notificationService.test.js` - secret-free cancelled event and unlisted-kind tests
- `functions/test/integration/meeting-join.integration.test.js` - cancelled join is 409 with no room fields while the outsider stays 403
- `app/lib/features/admin/admin_read_providers.dart` - `meetingCancel` mirror entry (deviation, drift guard)

## Decisions Made

- The cancel audit summary is `{status: 'cancelled'}` behind the existing `meeting.cancel` allow-list row, so no room name or title can ever enter the long-lived audit collection.
- The 409 bodies are plain `ApiError` envelopes; no room field exists on the error path at all, which is stronger than filtering them out.
- `MEETING_STATUSES` is exported as `[...LOCKED_STATUSES, 'cancelled']` with comments separating the schema enum from the teacher-settable list, so future status consumers stop assuming `LOCKED_STATUSES` is the whole enum.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Dart `AuditActionCodes` mirror missing `meeting.cancel`**
- **Found during:** Task 1 GREEN
- **Issue:** The Flutter drift-guard test parses the Node constants and fails when the Dart mirror lacks a code; adding `meeting.cancel` would have left the suite red. The plan assigns client mirrors to 08-04.
- **Fix:** Added `meetingCancel` to the mirror (same precedent as `examUnpublish` in 08-01). 08-04 only consumes it.
- **Files modified:** app/lib/features/admin/admin_read_providers.dart
- **Verification:** `/home/oncehuman/flutter-350/bin/flutter test test/audit_log_screen_test.dart --plain-name "AuditActionCodes mirrors every Node AUDIT_ACTIONS value"` passes.
- **Committed in:** `eeb9fc1`

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** Keeps the existing drift guard green; no behavior change beyond the plan.

## Issues Encountered

- `gsd_run`/`gsd-tools` is not available in this subagent environment, so the SDK state handlers could not be invoked; STATE.md and ROADMAP.md are updated directly in the final docs commit (same as 07-01..07-04 and 08-01).
- Sequential dispatch on the main working tree (`SEQUENTIAL=true`): commits landed on `master` as instructed.
- The first run of the cancel-route unit test 500'd because the route test did not inject a fake notifier and the real notifier tried to reach Firestore; the test now injects one (the project's unit convention), and the assertion itself was unchanged.
- `A-08-10` limitation documented in the route comment: cancelling is metadata only and cannot eject participants already inside the public meet.jit.si room.

## TDD Gate Compliance

| Task | RED | GREEN | Notes |
|------|-----|-------|-------|
| Task 1 | `27053dc` | `eeb9fc1` | RED: 7 failing tests (`cancelMeeting is not a function`, route 404) |
| Task 2 | `d7554a0` | `fd10b09` | RED: 3 failing tests (join released room info on cancelled, setStatus moved a cancelled meeting, MEETING_STATUSES undefined) |
| Task 3 | `8c856d4` | `8e49217` | RED: 1 failing test (cancelled kind dropped, zero events written) |

Raw RED output is preserved in `.gsd/tdd-evidence/08-02/task{1,2,3}-red.txt` (the strict `gsd_run check tdd-red-evidence` classifier is unavailable here). Every RED run failed on assertions, never on a compile error.

## Verification Evidence

- Unit (plan verification): `node --test functions/test/meeting-cancel.test.js functions/test/notificationService.test.js functions/test/student-meetings.test.js` → 27 pass / 0 fail.
- Full Functions unit suite: `node --test functions/test/*.test.js` → 193 pass / 0 fail.
- Integration (auth,functions,firestore emulators): `meeting-join.integration.test.js` → 10 pass / 0 fail (includes the cancelled 409 with no room fields and the outsider 403).
- Regression (fresh emulator session): `notification-events.integration.test.js` → 1 pass / 0 fail.
- Structural drift (Flutter): `AuditActionCodes mirrors every Node AUDIT_ACTIONS value` → pass.

## Threat Model Notes

- T-08-06: the join gate runs after membership; the emulator test asserts `MEETING_CANCELLED` 409 with no `jitsi_room_name`/`join_url` key and no room name in the serialized body.
- T-08-07: the cancellation payload is exactly `{kind, classId, meetingId}`; unit tests assert the exact key set on both the notifier call and the persisted event.
- T-08-08: the claim transaction makes the audit row exactly-once; the retry-seam test proves one audit entry and one notification after a forced retry; the repeat test proves no second push.
- T-08-09: ownership is checked inside the transaction; a mismatched admin picker is 409 `TARGET_MISMATCH` and a foreign teacher is 403 before any write.
- T-08-SC: no package was added.

## Next Phase Readiness

- 08-03 (revoke cascade) can call `cancelMeeting` per scheduled meeting with a per-call notifier, and `closeExam`/`unpublishExam` for exams.
- 08-04 still owns the client mirrors: `knownDesktopEventKinds`, the cancelled status chip label, the Join CTA suppression and the admin cancel/unpublish buttons.
- Phase 9's class-delete cascade can reuse `cancelMeeting` unchanged.
- No blockers.

## Self-Check: PASSED

- Created files exist: `functions/test/meeting-cancel.test.js`.
- Task commits exist on HEAD: `27053dc`, `eeb9fc1`, `d7554a0`, `fd10b09`, `8c856d4`, `8e49217`.
- All verification commands above ran in this session with the recorded results.

---
*Phase: 08-exam-continuity-cancel-unpublish*
*Completed: 2026-12-12*
