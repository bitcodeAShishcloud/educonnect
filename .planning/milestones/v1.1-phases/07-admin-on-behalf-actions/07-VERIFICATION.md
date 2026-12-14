---
phase: 07-admin-on-behalf-actions
verified: 2026-12-12T10:25:29Z
status: passed
score: 37/37 must-haves verified
covered_files:
  - ".planning/phases/07-admin-on-behalf-actions/07-01-PLAN.md"
  - ".planning/phases/07-admin-on-behalf-actions/07-01-SUMMARY.md"
  - ".planning/phases/07-admin-on-behalf-actions/07-02-PLAN.md"
  - ".planning/phases/07-admin-on-behalf-actions/07-02-SUMMARY.md"
  - ".planning/phases/07-admin-on-behalf-actions/07-03-PLAN.md"
  - ".planning/phases/07-admin-on-behalf-actions/07-03-SUMMARY.md"
  - ".planning/phases/07-admin-on-behalf-actions/07-04-PLAN.md"
  - ".planning/phases/07-admin-on-behalf-actions/07-04-SUMMARY.md"
  - "app/lib/features/admin/acting_as_provider.dart"
  - "app/lib/features/admin/admin_read_providers.dart"
  - "app/lib/features/admin/all_results_providers.dart"
  - "app/lib/features/admin/all_results_screen.dart"
  - "app/lib/features/admin/audit_log_screen.dart"
  - "app/lib/features/admin/on_behalf_providers.dart"
  - "app/lib/features/admin/on_behalf_screen.dart"
  - "app/lib/features/admin/overview_screen.dart"
  - "app/lib/features/teacher/exam_builder_screen.dart"
  - "app/lib/features/teacher/exam_composer.dart"
  - "app/lib/features/teacher/meeting_composer.dart"
  - "app/lib/features/teacher/meetings_screen.dart"
  - "app/test/all_results_screen_test.dart"
  - "app/test/audit_log_screen_test.dart"
  - "app/test/on_behalf_screen_test.dart"
  - "app/test/teacher_exams_test.dart"
  - "functions/src/constants/auditActions.js"
  - "functions/src/middleware.js"
  - "functions/src/routes/adminRoutes.js"
  - "functions/src/routes/teacherRoutes.js"
  - "functions/src/services/auditService.js"
  - "functions/src/services/examService.js"
  - "functions/src/services/meetingService.js"
  - "functions/test/audit-query.test.js"
  - "functions/test/auditService.test.js"
  - "functions/test/exam-close.test.js"
  - "functions/test/exam-draft.test.js"
  - "functions/test/examService.test.js"
  - "functions/test/integration/exam-teacher.integration.test.js"
  - "functions/test/integration/meeting-join.integration.test.js"
  - "functions/test/integration/on-behalf-exams.integration.test.js"
  - "functions/test/integration/on-behalf.integration.test.js"
  - "functions/test/on-behalf-exams.test.js"
  - "functions/test/on-behalf-meetings.test.js"
  - "functions/test/push-triggers.test.js"
  - "functions/test/student-meetings.test.js"
  - "functions/test/teacher-exams.test.js"
covered_digest: "v4:sha256:9592ccef288b4e3c03cb8a6f16fe23875166e463e1b1af138a67264c7136fbd6"
behavior_unverified: 0
overrides_applied: 0
deferred:
  - truth: "Visual UAT: Act on behalf, All results and the Audit log on-behalf chip at <600dp and >=600dp on a running app with seeded roles."
    addressed_in: "End-of-phase operator UAT"
    evidence: "Widget tests assert phone and wide layouts, overflow handling and the exact copy; actual visual rendering and hit regions still need human eyes on a running app. Same operator-UAT class as Phases 1-6."
  - truth: "Real Firebase credentials and FCM delivery for meeting/exam notifications on physical devices."
    addressed_in: "End-of-phase operator UAT"
    evidence: "Only the demo-educonnect emulator is available here; notifications are proven by injected notifier tests (one push per claim winner, none on close). Production credentials are operator-supplied."
---

# Phase 7: Admin-on-Behalf Actions Verification Report

**Phase Goal:** An admin can perform any teacher's core actions with explicit attribution, and the teacher's ownership stays coherent.
**Verified:** 2026-12-12T10:25:29Z
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| #   | Truth | Status | Evidence |
| --- | ----- | ------ | -------- |
| 1 | [SC1] Admin can select a teacher and schedule or end a meeting on their behalf, with a persistent "Acting as <teacher>" indicator | ✓ VERIFIED | `on_behalf_screen.dart:88-137` persistent banner (name, email, Stop); picker + schedule/start/end; `on-behalf.integration.test.js` 4/4; `on_behalf_screen_test.dart` meetings group |
| 2 | [SC2] Admin can create, publish or close an exam for any teacher's class | ✓ VERIFIED | `adminRoutes.js:602-637` create/publish/close routes; `examService.js` createExam/publishExam/closeExam; `on-behalf-exams.integration.test.js` 1/1 proves create→publish→close without voiding an in-window attempt |
| 3 | [SC3] Admin can view every teacher's submissions and results | ✓ VERIFIED | `all_results_providers.dart:162-205` reads admin branch of `teacher/exams` (unscoped for admin, `examService.js:122-135`) and `teacher/exams/{id}/submissions` (admin allowed by `assertTeacherOwner`); read-only screen with class/exam filters and Load more |
| 4 | [SC4] Every on-behalf action records both the admin actor and the target teacher in the audit log, and the subject's ownership is written to the teacher, never silently to the admin | ✓ VERIFIED | `meetingService.js:142-156,338-352` and `examService.js:502-519,568-578,646-661` co-write one audit entry inside the claim transaction with `actor_uid` = admin and `onBehalfOf` = subject owner; ownership fields set from `ctx.teacherUid`/subject doc (`meetingService.js:108,349`; `examService.js:468,656`), never `ctx.actorUid` |
| 5 | [07-01] An admin acting for a selected teacher creates a meeting whose teacher_id is the selected teacher's uid, never the admin's uid | ✓ VERIFIED | `meetingService.js:108` `teacher_id: ctx.teacherUid`; integration test asserts stored owner |
| 6 | [07-01] resolveActionContext rejects a missing target user with 404, a non-teacher target with 422 INVALID_TEACHER_ID, a student caller with 403, and a teacher naming another uid with 403 | ✓ VERIFIED | `middleware.js:153-206`. Note: WR-03 refined the missing-target code to 404 `TARGET_NOT_FOUND` (distinct from a missing item's `NOT_FOUND`); status code and no-write behavior unchanged |
| 7 | [07-01] An on-behalf create for a class owned by a different teacher returns 409 CLASS_TEACHER_MISMATCH and writes neither a meeting nor an audit entry | ✓ VERIFIED | `meetingService.js:126-134` inside the transaction; `on-behalf-meetings.test.js:402` |
| 8 | [07-01] An on-behalf status change whose selected teacher is not the meeting's stored teacher_id returns 409 TARGET_MISMATCH before any write | ✓ VERIFIED | `meetingService.js:310-318`; `on-behalf-meetings.test.js:504` |
| 9 | [07-01] One admin status change co-writes exactly one meeting.status audit entry carrying actor_uid = the admin and on_behalf_of = the meeting's teacher_id, even when the transaction callback is retried | ✓ VERIFIED | `recordWithin` inside `runTransaction` (`meetingService.js:338-352`); retry test in `on-behalf-meetings.test.js` |
| 10 | [07-01] Repeating the same status returns 200 with no second audit row and no second push | ✓ VERIFIED | `meetingService.js:326-334` claim no-op; `on-behalf-meetings.test.js:480` |
| 11 | [07-01] A teacher's own create/status requests keep their v1.0 behavior and write no audit entry | ✓ VERIFIED | Audit writes gated on `ctx.actorRole === 'admin'`; all teacher meeting tests remain green in the 164/164 run |
| 12 | [07-01] The on-behalf routes admit an admin whose permission map is empty, while the teacher route still rejects an ungranted teacher with 403 | ✓ VERIFIED | `middleware.js:113-125` documented admin bypass; integration test "admin bypass and teacher denial hold in the same session" |
| 13 | [07-01] Meeting list metadata includes teacher_id (never the room name) | ✓ VERIFIED | `meetingService.js:217-226` projection has teacher_id, no jitsi_room_name |
| 14 | [07-01] An admin mutating through the /teacher routes without an on-behalf target gets 422 INVALID_TEACHER_ID, while admin GETs on /teacher keep working | ✓ VERIFIED | `middleware.js:178-184`; `teacherRoutes.js:76-120` (mutations call `resolveActionContext(req, null)`, GETs do not) |
| 15 | [07-02] An admin creating an exam on behalf stores teacher_id = the target teacher uid, and the class must be owned by that teacher (409 CLASS_TEACHER_MISMATCH otherwise) | ✓ VERIFIED | `examService.js:468,486-497`; `on-behalf-exams.test.js:319` |
| 16 | [07-02] Publishing or closing with a selected teacher that differs from the exam's stored teacher_id returns 409 TARGET_MISMATCH before any write | ✓ VERIFIED | `ownerCheck` `examService.js:409-418`; `exam-close.test.js:183,317` |
| 17 | [07-02] Closing a published exam outside its server window sets status 'closed' with closed_at, writes exactly one exam.close audit entry naming the admin actor and the teacher target, and sends no student push | ✓ VERIFIED | `examService.js:645-661` (no notifier call in close); `exam-close.test.js` close group |
| 18 | [07-02] Closing an exam while the server clock is inside its window returns 409 EXAM_WINDOW_ACTIVE and leaves status and audit unchanged | ✓ VERIFIED | `examService.js:637-643` via `isWithinWindow(nowProvider(), ...)`; `exam-close.test.js:266`; emulator proves the student read still succeeds while close is refused |
| 19 | [07-02] Closing a draft returns 409 INVALID_STATUS; closing an already closed exam returns 200 with no second audit entry | ✓ VERIFIED | `examService.js:620-635`; `exam-close.test.js:302` |
| 20 | [07-02] Publishing twice sends one push and writes one audit entry; the exam list metadata includes teacherId | ✓ VERIFIED | `examService.js:549-583` claim winner only; `exam-close.test.js:175`; `examService.js:109` |
| 21 | [07-03] GET /api/admin/audit entries include on_behalf_of (null when absent) and still omit expire_at and any raw Timestamp | ✓ VERIFIED | `auditService.js:328-347` projectEntry; `audit-query.test.js` |
| 22 | [07-03] The Dart AuditEntry parses onBehalfOf, the row renders an "On behalf of {value}" chip line, and the Semantics label inserts "on behalf of {value}" after the actor | ✓ VERIFIED | `admin_read_providers.dart:264-318`; `audit_log_screen.dart:430-450`; `audit_log_screen_test.dart:610` |
| 23 | [07-03] The on-behalf uid renders exactly once per entry | ✓ VERIFIED | summary line excludes `on_behalf_of` (`audit_log_screen.dart:395-398`); test asserts exactly one occurrence |
| 24 | [07-03] AuditActionCodes.all contains meeting.create, meeting.status, exam.create, exam.publish and exam.close | ✓ VERIFIED | `admin_read_providers.dart:99-119` mirrors `functions/src/constants/auditActions.js:17-21` |
| 25 | [07-03] An admin sees every teacher's submissions in one read-only results screen, filterable by class or exam, applied on Apply filters, with initialExamId pre-applied and Load more appending without duplicates | ✓ VERIFIED | `all_results_screen.dart:195-204,420-423`; `all_results_screen_test.dart:347` and the initialExamId test |
| 26 | [07-03] A 403 on the results screen renders "You don't have access to this." with no rows, and a failed page keeps already-loaded rows | ✓ VERIFIED | `all_results_screen_test.dart:394` plus the failed-page test |
| 27 | [07-03] Results rows expose no edit, delete or status control | ✓ VERIFIED | `all_results_screen.dart` (only refresh/filters/load-more); `all_results_screen_test.dart:425` |
| 28 | [07-03] Backstop: long student/exam/class/teacher values render one-line ellipsis with the full value in tooltip or Semantics | ✓ VERIFIED | `all_results_screen_test.dart:456-490` asserts maxLines 1, ellipsis and `find.byTooltip(value)` |
| 29 | [07-04] The Overview admin tools section shows four tiles in order (Teacher permissions, Act on behalf, All results, Audit log), and each pushed route returns to Overview with the shell section intact | ✓ VERIFIED | `overview_screen.dart:86-113`; widget tests in `on_behalf_screen_test.dart` |
| 30 | [07-04] Selecting a teacher shows the persistent "Acting as {name}" banner with the email and a Stop action; with no teacher every control is disabled with the visible reason and no list fetch is issued | ✓ VERIFIED | `on_behalf_screen.dart:88-137,753-757,920-924,1005-1007`; providers short-circuit an empty uid without HTTP (`on_behalf_providers.dart:19,41`) |
| 31 | [07-04] Switching or clearing a teacher with unsaved form content asks "Switch teacher?" and only Switch discards the content | ✓ VERIFIED | `on_behalf_screen.dart:165-209`; `on_behalf_screen_test.dart:291-323` |
| 32 | [07-04] Every on-behalf request body carries the selected teacher's uid as teacher_id; the admin's uid is never sent as an owner | ✓ VERIFIED | `on_behalf_screen.dart:284,334,400,450,522` |
| 33 | [07-04] Admin controls gate on caller.role == 'admin', so an admin with an empty permission map can schedule, start, end, create, publish and close | ✓ VERIFIED | `on_behalf_screen.dart:1006`; server bypass `middleware.js:120`; integration session |
| 34 | [07-04] The teacher meetings and exam screens keep their exact existing widget keys and behavior after the composer extraction | ✓ VERIFIED | `meetings_screen.dart:218` and `exam_builder_screen.dart:271` use the shared composers; the full teacher widget suites pass in the 200/200 run |
| 35 | [07-04] Close exam opens the destructive confirmation dialog; an in-window 409 renders fixed copy and the row keeps its published chip | ✓ VERIFIED | `on_behalf_screen.dart:470-505`; `on_behalf_screen_test.dart` "a 409 in-window close keeps the published chip and shows the fixed copy" |
| 36 | [07-04] View results on an exam card opens All results pre-filtered to that exam | ✓ VERIFIED | `on_behalf_screen.dart:710`; `on_behalf_screen_test.dart` "View results opens All results pre-filtered to that exam" |
| 37 | [07-04] Backstop: long teacher names/emails in picker items and banner lines render one-line ellipsis with the full value in tooltip/Semantics | ✓ VERIFIED | `on_behalf_screen_test.dart:327` |

**Score:** 37/37 truths verified (0 present, behavior-unverified)

### Deferred Items

Items not yet met but explicitly operator UAT, as in Phases 1-6.

| # | Item | Addressed In | Evidence |
|---|------|-------------|----------|
| 1 | Visual UAT of the three admin surfaces at breakpoints on a running app | End-of-phase operator UAT | Widget tests assert layouts, overflow and exact copy; real rendering needs human eyes |
| 2 | Real credentials and FCM delivery on physical devices | End-of-phase operator UAT | Emulator-only environment; notifications are proven by injected notifier tests |

### Required Artifacts

| Artifact | Expected | Status | Details |
| -------- | -------- | ------ | ------- |
| `functions/src/middleware.js` | resolveActionContext with injectable target reader | ✓ VERIFIED | Exists, exported, used by admin and teacher routes; per-request read, no module cache |
| `functions/src/services/meetingService.js` | Context-aware create/status with audit | ✓ VERIFIED | `createMeeting(ctx, input)`, `setStatus(meetingId, status, notifierOverride, ctx)` |
| `functions/src/services/examService.js` | Context-aware create/publish, close with window guard | ✓ VERIFIED | `createExam(ctx, input)`, `publishExam(examId, notifierOverride, ctx)`, `closeExam(examId, ctx)` |
| `functions/test/on-behalf-meetings.test.js` | Meeting on-behalf unit coverage | ✓ VERIFIED | Present, part of 164/164 |
| `functions/test/on-behalf-exams.test.js` | Exam on-behalf unit coverage | ✓ VERIFIED | Present, includes WR-04/WR-05/WR-06 regressions |
| `functions/test/exam-close.test.js` | Close lifecycle coverage | ✓ VERIFIED | Present, includes WR-01 regression |
| `functions/test/integration/on-behalf.integration.test.js` | Emulator proof of attribution/bypass | ✓ VERIFIED | 4/4 run this session |
| `functions/test/integration/on-behalf-exams.integration.test.js` | Emulator proof of exam on-behalf | ✓ VERIFIED | 1/1 run this session |
| `app/lib/features/admin/acting_as_provider.dart` | Local selection state only | ✓ VERIFIED | Notifier of TeacherPermission?; no session/token writes |
| `app/lib/features/admin/on_behalf_screen.dart` | Picker, banner, meetings, exams | ✓ VERIFIED | Submits teacher_id on every request; error mapping per WR-03 |
| `app/lib/features/admin/all_results_providers.dart` | Aggregated read providers | ✓ VERIFIED | Real ApiClient reads, chunked visible rows |
| `app/lib/features/admin/all_results_screen.dart` | Read-only responsive results | ✓ VERIFIED | Filters, Load more, no mutation controls |
| `app/lib/features/teacher/meeting_composer.dart` | Shared meeting composer | ✓ VERIFIED | Used by teacher and admin surfaces |
| `app/lib/features/teacher/exam_composer.dart` | Shared exam composer | ✓ VERIFIED | `BuilderQuestion.isComplete` rejects blank correct option (WR-04) |
| `app/test/all_results_screen_test.dart` | Results widget coverage | ✓ VERIFIED | Includes 403, Load more and ellipsis tests |
| `app/test/audit_log_screen_test.dart` | Audit attribution coverage | ✓ VERIFIED | Asserts one on-behalf occurrence in the label |
| `app/test/on_behalf_screen_test.dart` | Acting-as coverage | ✓ VERIFIED | Session-repoint, switch-confirm, close and results tests |

### Key Link Verification

| From | To | Via | Status | Details |
| ---- | -- | --- | ------ | ------- |
| `adminRoutes.js` | `middleware.js` | `resolveActionContext(req, req.body.teacher_id)` on every on-behalf route | WIRED | Lines 576, 589, 606, 618, 631 |
| `meetingService.js` | `auditService.js` | `recordWithin(tx, firestore, buildEntry({... onBehalfOf}))` in the meeting transaction | WIRED | Lines 142-156, 338-352 |
| `meetingService.js` | `notificationService.js` | Post-commit `notifyClass` only for the claim winner | WIRED | Lines 167-176, 360-368 |
| `teacherRoutes.js` | `middleware.js` | `resolveActionContext(req, null)` builds the teacher self-context | WIRED | `teacherRoutes.js:94,110` |
| `examService.js` | `auditService.js` | `recordWithin` in the claim transaction | WIRED | Lines 502-519, 568-578, 646-661 |
| `examService.js` | `utils/time.js` | `isWithinWindow(nowProvider(), startMillis, duration_minutes)` guards close | WIRED | `examService.js:17,637` |
| `examService.js` | `notificationService.js` | Post-commit notifier only for the publish claim winner | WIRED | `examService.js:580-590` |
| `all_results_providers.dart` | `GET /api/teacher/exams` and `/api/teacher/exams/{id}/submissions` | Single ApiClient bearer seam | WIRED | Lines 168, 205 |
| `audit_log_screen.dart` | `auditService.js` projection | `on_behalf_of` rendered as a chip | WIRED | `audit_log_screen.dart:430-450` |
| `admin_read_providers.dart` | `auditActions.js` | Hand-maintained AuditActionCodes mirror | WIRED | `admin_read_providers.dart:99-119` |
| `all_results_screen.dart` | `all_results_providers.dart` | Staged filters and chunked visible-row count | WIRED | Lines 195-204, 420-423 |
| `on_behalf_screen.dart` | on-behalf endpoints | ApiClient bearer with teacher_id in every body | WIRED | Lines 283-284, 332-334, 399-400, 448-450, 520-522 |
| `on_behalf_screen.dart` | `acting_as_provider.dart` | Selected teacher gates every form and list | WIRED | Lines 1002-1007, 912-924, 745-757 |
| `meetings_screen.dart` | `meeting_composer.dart` | Shared composer with the teacher key set | WIRED | `meetings_screen.dart:218` |
| `exam_builder_screen.dart` | `exam_composer.dart` | Shared composer/controller with the teacher key set | WIRED | `exam_builder_screen.dart:271` |
| `overview_screen.dart` | `on_behalf_screen.dart` | Root-navigator MaterialPageRoute from the new tile | WIRED | `overview_screen.dart:93-97` |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
| -------- | ------------- | ------ | ------------------ | ------ |
| On-behalf meetings list | `onBehalfMeetingsProvider` | `GET teacher/meetings` admin branch → Firestore `meetings` query | Yes (unscoped query for admin) | ✓ FLOWING |
| On-behalf exams list | `onBehalfExamsProvider` | `GET teacher/exams` admin branch → Firestore `exams` query | Yes | ✓ FLOWING |
| All results rows | `AdminResultRow` | `GET teacher/exams` + per-exam `submissions` query | Yes | ✓ FLOWING |
| Audit on-behalf chip | `AuditEntry.onBehalfOf` | Stored audit doc → `projectEntry.on_behalf_of` → Dart model → chip | Yes | ✓ FLOWING |
| Acting-as banner | `actingAsProvider` | Teacher picker selection (teacherPermissionsProvider from the admin users API) | Yes | ✓ FLOWING |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Functions unit/integration suite | `npm --prefix functions test` | 164 tests, 164 pass, 0 fail | ✓ PASS |
| Flutter static analysis | `flutter analyze` (Flutter 3.50) | No issues found | ✓ PASS |
| Flutter widget/unit suite | `flutter test` | 200 tests, all passed | ✓ PASS |
| Emulator: on-behalf attribution + bypass | `emulators:exec ... on-behalf.integration.test.js` | 4 tests, 4 pass, 0 fail | ✓ PASS |
| Emulator: exam on-behalf + in-window close | `emulators:exec ... on-behalf-exams.integration.test.js` | 1 test, 1 pass, 0 fail | ✓ PASS |
| Emulator: teacher exam routes | `emulators:exec ... exam-teacher.integration.test.js` | 5 tests, 5 pass, 0 fail | ✓ PASS |
| Review-fix commits in HEAD | `git merge-base --is-ancestor` for f575cba, 783de14, 29cda29, 9c44898, fad0306, 95f7570 | all six are ancestors of HEAD | ✓ PASS |

### Probe Execution

No probes are declared or implied by this phase (no `scripts/*/tests/probe-*.sh`, no probe mentions in the PLANs beyond the UI-SPEC vocabulary note). Not applicable.

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| ----------- | ----------- | ----------- | ------ | -------- |
| BHLF-01 | 07-01, 07-04 | Admin can schedule or end a meeting for any teacher | ✓ SATISFIED | On-behalf meeting routes + acting-as screen; emulator 4/4 |
| BHLF-02 | 07-02, 07-04 | Admin can create, publish or close an exam for any teacher's class | ✓ SATISFIED | On-behalf exam routes + close dialog; emulator 1/1 |
| BHLF-03 | 07-03 | Admin can view all submissions and results | ✓ SATISFIED | All results providers/screen over admin branches; widget tests |
| BHLF-04 | 07-01, 07-02, 07-03, 07-04 | Every on-behalf action records the admin actor and the target teacher in the audit log | ✓ SATISFIED | Co-written audit entries with on_behalf_of; API projection; Dart chip/semantics |

No orphaned requirements: REQUIREMENTS.md maps exactly BHLF-01..04 to Phase 7 and every plan claims a subset.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| — | — | No TBD/FIXME/XXX, TODO/HACK/PLACEHOLDER, empty-implementation or hardcoded-empty-data stub patterns in the 37 files modified by this phase | — | None |

The REVIEW.md info-level items (IN-01..IN-08) remain advisory by design; the REVIEW-FIX scope was `critical_warning` and all six warnings are fixed in HEAD.

### Human Verification Required

None beyond the operator-UAT items recorded under Deferred Items.

### Gaps Summary

No gaps. The phase goal is observably achieved: the admin acts through `/api/admin/on-behalf/*` with ownership written to the selected teacher, attribution derived from the subject document, `TARGET_MISMATCH`/`CLASS_TEACHER_MISMATCH` guards before any write, a server-window close guard, and audit entries carrying both identities that surface through the audit API into the Dart UI. All re-run suites are green in this session (Functions 164/164, Flutter analyze clean, Flutter 200/200, emulator sessions 4/4, 1/1, 5/5), and all six review-fix commits are ancestors of HEAD. The remaining items are operator UAT/deploy handoffs that no local toolchain can execute, recorded under `deferred:` and not blocking the phase goal.

---

_Verified: 2026-12-12T10:25:29Z_
_Verifier: the agent (gsd-verifier)_
