---
phase: 08-exam-continuity-cancel-unpublish
plan: 04
subsystem: ui
tags: [meetings, cancel, unpublish, desktop-notifications, audit-mirror, tdd]

requires:
  - phase: 08-exam-continuity-cancel-unpublish (08-01)
    provides: exam.unpublish audit action and the attempt-aware unpublish route (409 EXAM_HAS_ATTEMPTS)
  - phase: 08-exam-continuity-cancel-unpublish (08-02)
    provides: meeting.cancel audit action, cancel route, MEETING_CANCELLED join gate, meeting-cancelled server event kind
  - phase: 08-exam-continuity-cancel-unpublish (08-03)
    provides: permission.cascade audit action from the revoke cascade

provides:
  - cancelled status chip label and secret-free meeting-cancelled desktop copy
  - Student cancelled Join suppression and the 409 MEETING_CANCELLED screen state
  - Admin Cancel meeting and Unpublish exam controls on the on-behalf screen with confirmations and 409 copy

affects: [phase-9 class delete cascade, phase-11 verification]

actuals:
  tokens: 6609
  tasks: 3
  commits: 6
  plan_head_before: 0e250994d7e6d73e60e488b676f2266053deccde
  plan_head_after: 75283e25342994c60bab4fb0c1f0f7f231a45e81

tech-stack:
  added: []
  patterns:
    - "Kind-derived fixed copy for secret-bearing events: the cancellation branch never reads joinUrl"
    - "Advisory client suppression from the server status field; the server 409 remains the authority"
    - "No optimistic status: meeting/exam chips move only on a confirmed server response for the still-selected teacher"

key-files:
  created: []
  modified:
    - app/lib/core/notifications/local_platform.dart
    - app/lib/features/teacher/meetings_screen.dart
    - app/lib/features/student/home_screen.dart
    - app/lib/features/student/meeting_screen.dart
    - app/lib/features/admin/on_behalf_screen.dart
    - app/test/desktop_notifications_test.dart
    - app/test/teacher_screens_test.dart
    - app/test/student_home_test.dart
    - app/test/student_meeting_test.dart
    - app/test/on_behalf_screen_test.dart

key-decisions:
  - "The meeting-cancelled desktop branch returns fixed copy from the kind alone and never reads data['joinUrl'], so a smuggled join URL cannot leak (T-08-14)"
  - "The student meetingCancelled phase is distinct from the user-cancel rejoin phase, so a server-cancelled class offers no rejoin button"
  - "A cancelled meeting card hides Start and Cancel; the plan's behavior bullet scopes the change to those two buttons"
  - "Unpublish 409 EXAM_HAS_ATTEMPTS renders fixed close-instead copy keyed by the error code, never the server message, and leaves the published chip untouched"
  - "AuditActionCodes already mirrors all three Phase 8 codes in Node order (landed in 08-01..03 as drift-guard deviations), so Task 1 needed no Dart audit change"

patterns-established:
  - "Cancelled-class surface: chip label, Join suppression, 409 copy, secret-free push copy — all four mirrors agree"

requirements-completed: [CANC-01, CANC-02, CANC-03]

coverage:
  - id: D1
    description: "Every client mirror understands the new values: statusChipLabel('cancelled') is 'cancelled', knownDesktopEventKinds contains meeting-cancelled with fixed secret-free copy, and AuditActionCodes contains meeting.cancel/exam.unpublish/permission.cascade with the Node drift test green"
    requirement: CANC-01
    verification:
      - kind: unit
        ref: "app/test/desktop_notifications_test.dart + app/test/audit_log_screen_test.dart + app/test/teacher_screens_test.dart (37 tests; tracer verified end-to-end before expansion)"
        status: pass
    human_judgment: false
  - id: D2
    description: "A cancelled meeting row offers no join-meeting CTA while a scheduled one does, and a 409 MEETING_CANCELLED join renders 'This live class was cancelled.' with no JitsiMeetingRoom and no rejoin; the 403 denied and generic Retry paths stay green"
    requirement: CANC-01
    verification:
      - kind: unit
        ref: "app/test/student_home_test.dart + app/test/student_meeting_test.dart (19 tests)"
        status: pass
    human_judgment: false
  - id: D3
    description: "An admin can cancel a scheduled meeting and unpublish a published exam from the on-behalf screen: each confirms, posts exactly once with the selected teacher_id, and moves its chip only on the confirmed response; a 409 EXAM_HAS_ATTEMPTS shows close-instead copy and keeps the published chip"
    requirement: CANC-02
    verification:
      - kind: unit
        ref: "app/test/on_behalf_screen_test.dart (21 tests)"
        status: pass
    human_judgment: false

duration: 10min
completed: 2026-12-12
status: complete
commits: 6
plan_head_before: 0e250994d7e6d73e60e488b676f2266053deccde
plan_head_after: 75283e25342994c60bab4fb0c1f0f7f231a45e81
---

# Phase 8 Plan 4: Exam Continuity & Cancel/Unpublish Summary

**The Phase 8 client surface: a cancelled chip and secret-free `meeting-cancelled` desktop copy, student Join suppression with a fixed 409 cancelled state, and admin Cancel/Unpublish controls with confirmations and refusal copy — all four mirrors in agreement, proven by 210 passing Flutter tests**

## Performance

- **Duration:** 10 min
- **Started:** 2026-12-12T16:36:37Z
- **Completed:** 2026-12-12T16:46:22Z
- **Tasks:** 3
- **Files modified:** 10

## Accomplishments

- `statusChipLabel('cancelled')` returns `'cancelled'` instead of falling through to the scheduled default, and `meeting-cancelled` joins `knownDesktopEventKinds` with a copy branch that returns the fixed title/body `Live class cancelled` / `Your live class was cancelled.` without ever reading `data['joinUrl']` — the test passes a smuggled `https://meet.jit.si/x` payload and still gets the fixed body with no jit.si string.
- `StudentMeetingInfo.isCancelled` (server status only) swaps the Join button for a cancelled Chip on the student home row, and the meeting screen maps `409 MEETING_CANCELLED` — classified before the 403 check — to `kMeetingCancelledCopy` in a new `meetingCancelled` phase with no room mounted and no rejoin button. The 403 denied copy and the generic Retry path are unchanged (the Retry regression test is new; no such test existed).
- The on-behalf screen gains `Cancel meeting` (scheduled meetings only) and `Unpublish exam` (published exams only), each behind a destructive confirmation (`cancel-meeting-dialog-confirm` / `unpublish-exam-dialog-confirm`), each POSTing exactly once with the selected `teacher_id` under `withStaleTokenRetry`, each applying its chip only when the selected teacher still matches, and each disabled while busy. A cancelled meeting card shows no Start or Cancel button. A `409 EXAM_HAS_ATTEMPTS` unpublish response renders the fixed copy "This exam has attempts, so it cannot be unpublished. Close it instead." and leaves the chip published.
- All four mirrors agree: server `EVENT_KIND_WHITELIST` (08-02), client `knownDesktopEventKinds`, `statusChipLabel`, and the Dart `AuditActionCodes` mirror — the last already carrying `meeting.cancel`, `exam.unpublish` and `permission.cascade` in Node order from 08-01..03, proven again by the drift test that parses `functions/src/constants/auditActions.js`.

## Task Commits

Each task was committed atomically (TDD: RED then GREEN):

1. **Task 1 RED: failing cancelled chip and meeting-cancelled desktop kind tests** - `90d0f59` (test)
2. **Task 1 GREEN: cancelled chip and secret-free meeting-cancelled desktop kind** - `3872cd0` (feat) — tracer verified end-to-end before expansion
3. **Task 2 RED: failing student cancelled Join and MEETING_CANCELLED join tests** - `2c3976a` (test)
4. **Task 2 GREEN: student cancelled Join suppression and MEETING_CANCELLED state** - `ec2539b` (feat)
5. **Task 3 RED: failing admin cancel and unpublish on-behalf tests** - `e16eea9` (test)
6. **Task 3 GREEN: admin cancel meeting and unpublish exam on-behalf controls** - `75283e2` (feat)

**Plan metadata:** this docs commit

## Files Created/Modified

- `app/lib/core/notifications/local_platform.dart` - `meeting-cancelled` in `knownDesktopEventKinds` plus the secret-free copy branch
- `app/lib/features/teacher/meetings_screen.dart` - `statusChipLabel` cancelled case
- `app/lib/features/student/home_screen.dart` - `StudentMeetingInfo.isCancelled` and the cancelled Chip replacing the Join button
- `app/lib/features/student/meeting_screen.dart` - `kMeetingCancelledCopy`, `meetingCancelled` phase, 409 classification before the 403 check, keyed cancelled state
- `app/lib/features/admin/on_behalf_screen.dart` - `_cancelMeeting`/`_confirmCancelMeeting`, `_unpublishExam`/`_confirmUnpublishExam`, conditional buttons, `kOnBehalfUnpublishHasAttemptsCopy`
- `app/test/desktop_notifications_test.dart` - cancelled-kind, smuggled-joinUrl copy and audit-mirror assertions
- `app/test/teacher_screens_test.dart` - `statusChipLabel('cancelled')` assertion
- `app/test/student_home_test.dart` - cancelled row has no `join-meeting-m2`
- `app/test/student_meeting_test.dart` - 409 MEETING_CANCELLED fixed copy with no room/rejoin, generic Retry guard
- `app/test/on_behalf_screen_test.dart` - cancel success/absent, unpublish success and 409 close-instead copy tests

## Decisions Made

- The cancelled meeting card hides Start and Cancel only; End remains rendered exactly as before, per the plan's behavior bullet.
- The unpublish confirmation mirrors the existing close dialog (destructive FilledButton, `unpublish-exam-dialog-confirm`).
- The 409 EXAM_HAS_ATTEMPTS error keeps the standard retry affordance wired to the same unpublish call; the refusal copy is keyed by status code + error code, never by server text.
- RED tests used literal copy strings (not the new constants) so every RED failure is an assertion failure, never a compile error.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Dart audit mirror already complete from 08-01..03**
- **Found during:** Task 1 RED/GREEN
- **Issue:** The plan assigns adding `meetingCancel`/`examUnpublish`/`permissionCascade` to `AuditActionCodes` to this task, but 08-01, 08-02 and 08-03 each landed one entry as a drift-guard deviation, so the mirror already matches the Node constants in order and the drift test was green before any Task 1 change.
- **Fix:** No Dart audit change was needed; Task 1 adds an explicit mirror assertion test and keeps the drift test as the proof. `admin_read_providers.dart` is therefore unchanged by this plan.
- **Files modified:** none (test assertions in `app/test/desktop_notifications_test.dart`)
- **Verification:** `AuditActionCodes mirrors every Node AUDIT_ACTIONS value` passes; the new Phase 8 mirror test passes.
- **Committed in:** `90d0f59` (test), `3872cd0` (feat notes)

---

**Total deviations:** 1 auto-fixed (1 blocking, already-resolved upstream)
**Impact on plan:** None on behavior; the mirror deliverable is present and test-proven.

## Issues Encountered

- One new test assertion of mine initially expected exactly one `draft` chip after unpublishing e3, but the seeded e1 draft makes two; corrected to assert two draft chips plus the e3 Publish button before the GREEN commit. No production code was affected.
- Sequential dispatch on the main working tree (`SEQUENTIAL=true`, `branching_strategy: none`): commits landed on `master` with hooks (no `--no-verify`), as instructed.

## TDD Gate Compliance

| Task | RED | GREEN | Notes |
|------|-----|-------|-------|
| Task 1 (tracer) | `90d0f59` | `3872cd0` | RED: 2 failing tests (cancelled chip fell through to scheduled; meeting-cancelled kind missing). Tracer feedback gate: verify re-ran end-to-end after GREEN — pass, then expanded. The audit-mirror assertion was already green upstream (see Deviation 1) |
| Task 2 | `2c3976a` | `ec2539b` | RED: 2 failing tests (cancelled row still offered Join; 409 rendered no cancelled copy) |
| Task 3 | `e16eea9` | `75283e2` | RED: 4 failing tests (cancel/unpublish buttons absent) |

Raw RED output is preserved in `.gsd/tdd-evidence/08-04/task{1,2,3}-red.txt`. Every RED run failed on assertions/widget finders, never on a compile error.

## Verification Evidence

- Task 1 verify: `flutter test test/desktop_notifications_test.dart test/audit_log_screen_test.dart test/teacher_screens_test.dart` → 37 pass / 0 fail.
- Task 2 verify: `flutter test test/student_home_test.dart test/student_meeting_test.dart` → 19 pass / 0 fail.
- Task 3 verify: `flutter test test/on_behalf_screen_test.dart` → 21 pass / 0 fail.
- Plan verification: `flutter analyze` → No issues found. `flutter test` (full suite) → 210 pass / 0 fail.
- Server regressions: `node --test functions/test/meeting-cancel.test.js functions/test/exam-attempt-continuity.test.js functions/test/permission-revoke-cascade.test.js` → 27 pass / 0 fail.

## Threat Model Notes

- T-08-14: the `meeting-cancelled` copy branch reads only the kind; the test supplies a `joinUrl` payload and asserts the fixed body with no jit.si URL.
- T-08-15: `knownDesktopEventKinds` remains the whitelist gate before presentation; unknown kinds still yield empty copy.
- T-08-16: the Join CTA is suppressed from the server status field; the widget test asserts `join-meeting-{id}` is absent for a cancelled meeting while the server 409 remains authoritative.
- T-08-SC: no package was added; `flutter pub get` resolves the existing lockfile only.

## User Setup Required

None - no external service configuration required. No Firebase credentials are needed: every check runs against injected fakes.

## Next Phase Readiness

- Phase 8 is complete: attempts survive close/revoke, meetings cancel with a secret-free push and join gate, and every role's UI understands the new states.
- Phase 9's class-delete cascade can reuse `cancelMeeting`/`closeExam` server primitives; the client cancelled surfaces are already in place.
- No blockers.

## Self-Check: PASSED

- Created/modified files exist: `app/lib/core/notifications/local_platform.dart`, `app/lib/features/teacher/meetings_screen.dart`, `app/lib/features/student/home_screen.dart`, `app/lib/features/student/meeting_screen.dart`, `app/lib/features/admin/on_behalf_screen.dart`, and the five updated test files (all FOUND).
- Task commits exist on HEAD: `90d0f59`, `3872cd0`, `2c3976a`, `ec2539b`, `e16eea9`, `75283e2` (all FOUND via `git merge-base --is-ancestor`).
- All verification commands above ran in this session with the recorded results.

---
*Phase: 08-exam-continuity-cancel-unpublish*
*Completed: 2026-12-12*
