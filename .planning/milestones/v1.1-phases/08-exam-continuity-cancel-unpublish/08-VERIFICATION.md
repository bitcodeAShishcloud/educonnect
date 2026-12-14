---
phase: 08-exam-continuity-cancel-unpublish
verified: 2026-12-13T00:23:39Z
status: passed
score: 30/30 must-haves verified
covered_files:
  - ".planning/phases/08-exam-continuity-cancel-unpublish/08-01-PLAN.md"
  - ".planning/phases/08-exam-continuity-cancel-unpublish/08-01-SUMMARY.md"
  - ".planning/phases/08-exam-continuity-cancel-unpublish/08-02-PLAN.md"
  - ".planning/phases/08-exam-continuity-cancel-unpublish/08-02-SUMMARY.md"
  - ".planning/phases/08-exam-continuity-cancel-unpublish/08-03-PLAN.md"
  - ".planning/phases/08-exam-continuity-cancel-unpublish/08-03-SUMMARY.md"
  - ".planning/phases/08-exam-continuity-cancel-unpublish/08-04-PLAN.md"
  - ".planning/phases/08-exam-continuity-cancel-unpublish/08-04-SUMMARY.md"
  - "app/lib/core/notifications/local_platform.dart"
  - "app/lib/features/admin/admin_read_providers.dart"
  - "app/lib/features/admin/on_behalf_screen.dart"
  - "app/lib/features/student/home_screen.dart"
  - "app/lib/features/student/meeting_screen.dart"
  - "app/lib/features/teacher/meetings_screen.dart"
  - "app/test/desktop_notifications_test.dart"
  - "app/test/on_behalf_screen_test.dart"
  - "app/test/student_home_test.dart"
  - "app/test/student_meeting_test.dart"
  - "app/test/teacher_screens_test.dart"
  - "firestore.indexes.json"
  - "firestore.rules"
  - "functions/src/constants/auditActions.js"
  - "functions/src/routes/adminRoutes.js"
  - "functions/src/services/auditService.js"
  - "functions/src/services/examService.js"
  - "functions/src/services/meetingService.js"
  - "functions/src/services/notificationService.js"
  - "functions/src/services/permissionService.js"
  - "functions/test/exam-attempt-continuity.test.js"
  - "functions/test/exam-close.test.js"
  - "functions/test/exam-draft.test.js"
  - "functions/test/examService.test.js"
  - "functions/test/integration/meeting-join.integration.test.js"
  - "functions/test/integration/on-behalf-exams.integration.test.js"
  - "functions/test/integration/permission-cascade.integration.test.js"
  - "functions/test/integration/permissions.integration.test.js"
  - "functions/test/meeting-cancel.test.js"
  - "functions/test/notificationService.test.js"
  - "functions/test/permission-revoke-cascade.test.js"
  - "scripts/test-firestore-rules.adversarial.test.js"
covered_digest: "v4:sha256:2664d73e288f8b40f9f915ca8be0f721fca92da967f9cfde85344225f4e68330"
behavior_unverified: 0
overrides_applied: 0
deferred:
  - truth: "Visual UAT: the cancelled chip, Join suppression, MEETING_CANCELLED copy and the admin Cancel/Unpublish controls on a running app at phone and wide widths with seeded roles."
    addressed_in: "End-of-phase operator UAT"
    evidence: "Widget tests assert the copy, keys and button suppression (flutter test 212/212 re-run in this verification); actual rendering and hit regions need human eyes on a running app. Same operator-UAT class as Phases 1-7."
  - truth: "Real Firebase credentials and FCM delivery of the meeting-cancelled push on physical devices (no room secret in the delivered data payload)."
    addressed_in: "End-of-phase operator UAT"
    evidence: "Only the demo-educonnect emulator and injected notifiers are available here; the payload is proven secret-free by unit tests and the per-kind FCM filter (notificationService.js FCM_FIELDS_BY_KIND, WR-04). Production credentials are operator-supplied."
  - truth: "WR-01 under true concurrent Firestore transaction contention: a first fetch racing an unpublish on the real backend retries and aborts the attempt write."
    addressed_in: "Phase 11 adversarial hardening / operator UAT"
    evidence: "ensureAttempt now reads the exam document inside its transaction and aborts on a fresh draft read (examService.js:98-103), with unit tests simulating the draft landing between the gates and the attempt transaction (exam-attempt-continuity.test.js WR-01 tests, green in the 209/209 run). 08-REVIEW-FIX.md records that the unit fake and emulator cannot force the true interleaving; the contention step itself rests on Firestore's documented read-set conflict retry, already relied on by Phases 6-7."
  - truth: "Participants already inside a public meet.jit.si room are not ejected when a scheduled meeting is cancelled (metadata-only cancel)."
    addressed_in: "Documented limitation (A-08-10)"
    evidence: "08-01..08-04 plans and adminRoutes.js:618-619 scope cancel to scheduled meetings as a metadata transition; ongoing meetings are refused 409 rather than force-ended. Revisit only if a self-hosted Jitsi with server-side ejection is adopted."
---

# Phase 8: Exam Continuity & Cancel/Unpublish Verification Report

**Phase Goal:** An admin can cancel any meeting or unpublish any exam without destroying in-progress attempts, drafts or grades.
**Verified:** 2026-12-13T00:23:39Z
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
| --- | ----- | ------ | -------- |
| 1 | [SC1] Admin can cancel any meeting; a cancelled meeting no longer releases the Jitsi room secret and students cannot join it | ✓ VERIFIED | `cancelMeeting` claim transaction `meetingService.js:437-500` (scheduled → `cancelled` + `cancelled_at`, one `meeting.cancel` audit row); join gate after membership throws 409 `MEETING_CANCELLED` before any room field is returned `meetingService.js:221-230`, room fields returned only after the gate `:232-240`; admin route `POST /on-behalf/meetings/:meetingId/cancel` `adminRoutes.js:620-628` |
| 2 | [SC2] Admin can unpublish or close any exam; a student who already started can finish and be graded, while new starts are blocked | ✓ VERIFIED | Attempt-first authorization: live recorded attempt skips release/enrollment/window gates for fetch `examService.js:322-323`, autosave `:276-279` and submit `:398-418` with server-key grading `:428-433`; without a live attempt the legacy gates apply unchanged (`:326-350`, `:401-418`); close always allowed `:733-785`, unpublish attempt-guarded `:794-853` |
| 3 | [SC3] Revoking a teacher's permission blocks future scheduling/creation, unpublishes not-started exams, and leaves in-progress attempts finishable | ✓ VERIFIED | True→false filter `permissionService.js:278`; cascade drafts published exams with zero attempts and closes published exams with an attempt `:178-193`, so recorded attempts keep finishing via truth 2; `setPermissions` still returns the merged map `:315,372`, surfaced verbatim by the PATCH route `adminRoutes.js:526-527` |
| 4 | [SC4] Cancel and unpublish are soft state transitions: no submission, draft or grade is ever deleted | ✓ VERIFIED | All three services transition with `transaction.update` on status only (`examService.js:768,837`; `meetingService.js:477-480`; `permissionService.js:163-166,181-191`); grep for `.delete(` across `examService.js`, `meetingService.js`, `permissionService.js`, `notificationService.js` returns nothing (the only `.delete(` calls in `adminRoutes.js` are the pre-existing user/class-delete routes, untouched by this phase) |
| 5 | [08-01] A student's first in-window fetch writes one `exam_attempts/{examId_uid}` record with a server `started_at` and a deadline snapshot; later fetches never change either value | ✓ VERIFIED | `ATTEMPT_GRACE_MILLIS = 60_000` and `deadlineFor(now, exam) = now + duration_minutes*60000 + 60000` `examService.js:65-72`; write-once transaction sets `started_at`/`deadline` from the injected server clock only when the document is absent `:90-111`, existing document returned untouched `:93-95`; `exam-attempt-continuity.test.js` asserts `deadline - started_at` and second-fetch deep-equality (green in the 209/209 run) |
| 6 | [08-01] A student holding an unexpired attempt can autosave, re-read the sanitized exam and submit even after the exam is closed, and the submission is graded server-side | ✓ VERIFIED | Resume read `examService.js:322-323` returns `projectExam` (answer key stripped `:149-154`); `saveDraft` attempt branch `:276-279`; `submitExam` live-attempt branch `:398-400` with marks computed from the server-held `correct_option_index` `:429-433`, never from the body |
| 7 | [08-01] An expired attempt authorizes nothing: the legacy published/enrolled/window gates apply and no answer is persisted after the deadline | ✓ VERIFIED | `saveDraft` throws 422 `OUTSIDE_WINDOW` before any write when the attempt is expired `examService.js:277-278`; `submitExam` falls back to published/enrolled/`isWithinWindow` gates when `liveAttempt` is false `:401-418`; `getExamForStudent` falls through to the same legacy gates `:326-350` and never extends the attempt |
| 8 | [08-01] Closing an exam is allowed at any time (the mid-window refusal is gone) and remains exactly-once with one audit entry | ✓ VERIFIED | `closeExam` claim transaction `examService.js:745-782` contains no window refusal (grep `EXAM_WINDOW_ACTIVE` in `functions/src` = 0 hits); repeat close is a no-op `:752-755`; one `exam.close` `recordWithin` co-write `:769-781` |
| 9 | [08-01] Unpublishing to draft is refused with 409 once any attempt exists; with no attempts it is an audited draft transition | ✓ VERIFIED | Attempt-existence query inside the transition transaction throws 409 `EXAM_HAS_ATTEMPTS` `examService.js:826-835`; no-attempt path sets `draft` and co-writes `exam.unpublish` `:837-850`; draft repeat no-op `:813-816`, closed exam 409 `INVALID_STATUS` `:817-819`; route `adminRoutes.js:672-680`; `SUMMARY_KEYS` row `['status']` in `auditService.js:90` |
| 10 | [08-02] A scheduled meeting can be cancelled once, by its owner or an admin acting on behalf of its owner, and the transition is audited exactly once | ✓ VERIFIED | `cancelMeeting` ownership branches (admin override 409 `TARGET_MISMATCH` / teacher 403) `meetingService.js:444-459`; repeat cancel returns `claimed:false` with no write/audit/push `:461-464`; ongoing/ended refused 409 `:465-475`; one `meeting.cancel` entry inside the claim transaction `:482-497` |
| 11 | [08-02] A cancelled meeting refuses the join route with 409 `MEETING_CANCELLED` and releases no room name or join URL | ✓ VERIFIED | Membership check runs first (`meetingService.js:221-223`, outsiders get 403 and never learn the status), then the cancelled gate throws before the room-secret return block `:228-240`; `meeting-cancel.test.js` asserts no room field on the 409 (green in the 209/209 run) |
| 12 | [08-02] The cancellation notification and desktop event carry only `kind`, `classId` and `meetingId` | ✓ VERIFIED | Both push sites send exactly that payload shape: `meetingService.js:506-512` and `permissionService.js:231`; server-side per-kind enforcement keeps `joinUrl`/`roomName` out of both the persisted event and the FCM data even for a smuggled payload `notificationService.js:102-133,171-173,207` (WR-04, truth 27) |
| 13 | [08-02] A cancelled meeting cannot be moved back to any other status; the teacher-settable status list is unchanged | ✓ VERIFIED | `setStatus` rejects terminal-cancelled transitions with 409 `meetingService.js:357-360` and still rejects the `cancelled` value itself with 422 via `LOCKED_STATUSES` `:25,314-320`; persisted enum `MEETING_STATUSES = [...LOCKED_STATUSES, 'cancelled']` `:28` |
| 14 | [08-03] Revoking `scheduleClasses` cancels the teacher's scheduled meetings and notifies each class once; ongoing meetings are untouched | ✓ VERIFIED | Cascade read filters `teacher_id == target && status == 'scheduled'` `permissionService.js:110-119` (ongoing never selected); guarded write with explicit status re-check `:160-172`; one post-commit secret-free push per cancelled meeting `:227-240` |
| 15 | [08-03] Revoking `createExams` sends published exams with no attempt back to draft and closes published exams that have an attempt, so no new start is possible while attempts finish | ✓ VERIFIED | Per-exam attempt probe in the read phase `permissionService.js:133-141`; no-attempt → `draft`, with-attempt → `closed` + `closed_at`, never draft-with-attempts `:178-193`; attempts then finish under truth 6 |
| 16 | [08-03] A grant or a repeated revoke performs no cascade and writes no cascade audit entry | ✓ VERIFIED | `revoked` is computed strictly as stored `true` → patched `false` `permissionService.js:278`; the `permission.cascade` entry is written only when a pass transitioned something `:196-213`; unit tests for grant-only and repeated-revoke quiet are green in the 209/209 run |
| 17 | [08-03] The cascade and its summary audit commit in the permission transaction; pushes run only after commit | ✓ VERIFIED | All cascade reads precede all writes inside the retried transaction (`readCascade` `:106-145` completes before the permission update `:292` and `applyCascade` `:310`); `permission.update` and `permission.cascade` are transactional `recordWithin` co-writes `:201-212,297-308`; pushes run after `await` of the transaction `:318` and per continuation pass `:352` |
| 18 | [08-03] A cascade larger than one transaction continues in idempotent follow-up batches without double pushes | ✓ VERIFIED | `CASCADE_LIMIT + 1` truncation probe `permissionService.js:115,129`; continuation passes re-read with the same status guards until drained `:329-370`; per-attempt state is overwritten, never appended (`:311,348`), so retries cannot double-push; 51-meeting and 601-meeting unit tests green |
| 19 | [08-04] A cancelled meeting renders a cancelled chip, never the scheduled default, and offers no Join CTA | ✓ VERIFIED | `statusChipLabel('cancelled')` returns `'cancelled'` before the `default: 'scheduled'` arm `meetings_screen.dart:91-99`; student home suppresses the Join button from the server status field (`isCancelled`, `home_screen.dart:68-69`, chip rendered instead of the button `:301-307`); widget tests green in the 212/212 run |
| 20 | [08-04] The desktop notification for a cancelled class is presented from the kind alone and never builds a join URL | ✓ VERIFIED | `desktopEventCopyFor` `meeting-cancelled` branch returns fixed copy and never reads `data['joinUrl']` `local_platform.dart:65-72`; unknown kinds stay silent via `knownDesktopEventKinds` `:32-38,225-227` |
| 21 | [08-04] The Dart audit-action mirror contains every new Node action code, proven by the existing drift test | ✓ VERIFIED | Script comparison in this verification: `AuditActionCodes` (Dart) equals `AUDIT_ACTIONS` (Node) — same 17 codes, same order, including `meeting.cancel`, `exam.unpublish`, `permission.cascade`; the drift test parses `functions/src/constants/auditActions.js` directly (`audit_log_screen_test.dart:258-270`) and passed in the 212/212 run |
| 22 | [08-04] The student meeting screen maps 409 `MEETING_CANCELLED` to fixed cancelled copy and mounts no Jitsi room | ✓ VERIFIED | Error-code mapping to the distinct `meetingCancelled` phase `meeting_screen.dart:170-176`; that phase renders only the fixed copy key `'meeting-cancelled'` `:264-273`; `JitsiMeetingRoom` appears only in the `joined` phase `:220-233` |
| 23 | [08-04] An admin can cancel a scheduled meeting and unpublish a published exam from the on-behalf screen, with the server's 409 shown as copy | ✓ VERIFIED | Cancel flow posts to `admin/on-behalf/meetings/{id}/cancel` with the selected `teacher_id` after confirmation `on_behalf_screen.dart:403-442`; unpublish posts to `admin/on-behalf/exams/{id}/unpublish` `:664-706` and renders fixed close-instead copy on `EXAM_HAS_ATTEMPTS` `:50-51,695`; chips move only on confirmed responses (widget tests, including the 409-keeps-published-chip test, green in the 212/212 run) |
| 24 | [WR-01, 8a8cc56] Unpublish cannot be raced by a concurrent first fetch (phantom insert) | ✓ VERIFIED | `ensureAttempt`'s transaction also reads the exam document — the shared read/write set with `unpublishExam`'s status write — and aborts without writing on a fresh `draft`/missing read, while a fresh `closed` read still records the attempt `examService.js:98-103`; WR-01 unit tests simulate both landings (green in the 209/209 run); commit `8a8cc56` is an ancestor of HEAD `a4081de`. True-backend contention residue is deferred (frontmatter) |
| 25 | [WR-02, d742076] A post-commit push failure neither fails the committed transition nor aborts cascade continuation | ✓ VERIFIED | `notifyAfterCommit` swallows and logs push errors `meetingService.js:62-72`, used by create/status/cancel (`:184,394,506`); `publishExam` try/catch `examService.js:709-721`; product-assign try/catch `adminRoutes.js:481-490`; cascade pushes are per-meeting try/catch and continuation runs regardless `permissionService.js:229-239,318,352`; WR-02 unit tests throw from the notifier at each site and assert committed success (green in the 209/209 run); commit `d742076` is an ancestor of HEAD |
| 26 | [WR-03, 8e14935] The revoke cascade drains to completion instead of silently stopping at a pass bound | ✓ VERIFIED | Continuation loop runs `while (truncated)` until a pass reports nothing left `permissionService.js:329-370`; `MAX_CASCADE_PASSES = 1000` is now only a safety bound whose abnormal exits (bound reached, zero-progress pass) log an error with exact transitioned totals `:50,330-340,359-369`; WR-03 test drains 601 meetings past the old 550 hard stop with 601 unique pushes (green); commit `8e14935` is an ancestor of HEAD |
| 27 | [WR-04, 2c9be1c] Secret-freedom for `meeting-cancelled` is enforced per kind at the service boundary, not by caller discipline | ✓ VERIFIED | `EVENT_FIELDS_BY_KIND['meeting-cancelled'] = ['kind','classId','meetingId']` gates `persistDesktopEvent` `notificationService.js:102-108,171-188`; the matching `FCM_FIELDS_BY_KIND` filter gates the FCM data payload `:113-133,207`; the test smuggles `joinUrl` (not just `roomName`) into a cancelled payload and asserts it reaches neither sink (`notificationService.test.js:380-407`, green); commit `2c9be1c` is an ancestor of HEAD |
| 28 | [WR-05, ededfb0] `submitExam` stores only whitelisted answers and results reads are projected field-by-field | ✓ VERIFIED | Stored map is now `projectDraftAnswers(exam, answers)` — real question ids, in-range integer options only `examService.js:233-250,428` — with grading unchanged (`:429-433`); `listSubmissions` maps through `projectSubmission`, which re-whitelists stored answers `:860-887`; WR-05 tests cover a smuggled submit and a legacy submission row (green); commit `ededfb0` is an ancestor of HEAD |
| 29 | [WR-06, 2385e1f] The End button is not offered for cancelled meetings in either meeting card | ✓ VERIFIED | Admin card renders End only under `status != 'cancelled'` `on_behalf_screen.dart:1085-1093`; teacher card applies the same guard `meetings_screen.dart:287-295`; widget tests assert no End button for cancelled (and End present for scheduled on the teacher screen), green in the 212/212 run; commit `2385e1f` is an ancestor of HEAD |
| 30 | [WR-07, 77e2353] `LocalPlatform.start()` for the same uid preserves dedupe state instead of re-notifying the event window | ✓ VERIFIED | `_activeUid`/`_pendingStart`/`_listenGeneration` tracking `local_platform.dart:134-136`; same-uid restart while listening is a no-op that leaves the subscription and `_seenEventIds` untouched `:151-166`; dedupe clears only on account switch or explicit `stop()` `:168-176,250-256`; WR-07 widget test asserts no second subscription and no re-notification, green in the 212/212 run; commit `77e2353` is an ancestor of HEAD |

**Score:** 30/30 truths verified (0 present, behavior-unverified)

### Deferred Items

Items not yet met but explicitly operator UAT or documented limitations, as in Phases 1-7.

| # | Item | Addressed In | Evidence |
| --- | --- | ------------- | -------- |
| 1 | Visual UAT of cancelled chip / Join suppression / admin controls on a running app | End-of-phase operator UAT | Widget tests assert copy and suppression; rendering needs human eyes |
| 2 | Real credentials + FCM delivery on physical devices | End-of-phase operator UAT | Emulator/injected-notifier proof only here; credentials are operator-supplied |
| 3 | WR-01 true-backend transaction contention | Phase 11 / operator UAT | Unit simulation green; `08-REVIEW-FIX.md` flags the interleaving as needing human verification |
| 4 | No ejection of participants already inside a public Jitsi room | Documented limitation (A-08-10) | Plans scope cancel to scheduled meetings; ongoing refused 409 |

### Decision Coverage

Not evaluated: the `check.decision-coverage-verify` gate returned `skipped: true, reason: "no trackable decisions"` for `08-CONTEXT.md` (its decisions are prose, not trackable entries). The three user-resolved decisions (cancelled status + join gate, server-written attempt records with deadline snapshot, scheduled-only revoke cancel) are each implemented and verified under truths 1, 5 and 14 above.

### Required Artifacts

| Artifact | Expected | Status | Details |
| -------- | -------- | ------ | ------- |
| `functions/src/services/examService.js` | Attempt records, attempt-first fetch/save/submit, close/unpublish | ✓ VERIFIED | 906 lines; `ensureAttempt` `:85-114`, gates `:257-449`, `closeExam` `:733-785`, `unpublishExam` `:794-853`; wired into `adminRoutes.js` and student routes, exercised by the 209/209 unit run |
| `functions/src/services/meetingService.js` | `cancelMeeting`, join gate, terminal guard | ✓ VERIFIED | 533 lines; `getJoinInfo` gate `:225-230`, `cancelMeeting` `:424-516`; wired via `adminRoutes.js:47,620-628` |
| `functions/src/services/permissionService.js` | True→false revoke cascade with continuation | ✓ VERIFIED | 381 lines; `readCascade` `:106-145`, `applyCascade` `:152-216`, drain loop `:329-370`; wired via `adminRoutes.js:39,526-527` |
| `functions/src/services/notificationService.js` | `meeting-cancelled` kind, per-kind secret-freedom | ✓ VERIFIED | 302 lines; whitelists `:85-133`, per-kind persist/FCM filters `:164-191,198-238`; compiled equality with the Dart kind set verified in this session |
| `functions/src/routes/adminRoutes.js` | Cancel/unpublish routes, merged permissions return | ✓ VERIFIED | Cancel `:620-628`, unpublish `:672-680`, permissions PATCH returns `setPermissions` result verbatim `:526-527` |
| `functions/src/constants/auditActions.js` + `functions/src/services/auditService.js` | `meeting.cancel`, `exam.unpublish`, `permission.cascade` codes and summary keys | ✓ VERIFIED | 17 frozen codes; `SUMMARY_KEYS` rows `auditService.js:69-91`; compiled JS↔Dart equality in this session |
| `firestore.rules` | `exam_attempts` deny-all | ✓ VERIFIED | `match /exam_attempts/{attemptId} { allow read, write: if false; }` `:97-99`; adversarial harness re-run: 45/45 checks pass including all 12 `exam_attempts` denials |
| `firestore.indexes.json` | Composite indexes for cascade equality queries | ✓ VERIFIED | `meetings(teacher_id ASC, status ASC)` and `exams(teacher_id ASC, status ASC)` present (parsed in this session) |
| `app/lib/core/notifications/local_platform.dart` | `meeting-cancelled` kind + secret-free copy, WR-07 dedupe | ✓ VERIFIED | Kind set `:32-38` equals the server whitelist; cancelled copy branch `:65-72`; same-uid restart no-op `:149-166` |
| `app/lib/features/teacher/meetings_screen.dart` | Cancelled chip label | ✓ VERIFIED | `statusChipLabel` `:91-99`; End guard `:287-295` (WR-06) |
| `app/lib/features/admin/admin_read_providers.dart` | `AuditActionCodes` mirror | ✓ VERIFIED | 17 codes in Node order `:87-127`; drift test parses the Node source directly |
| `app/lib/features/student/home_screen.dart` + `meeting_screen.dart` | Join suppression, 409 cancelled state | ✓ VERIFIED | `isCancelled` chip instead of Join button `home_screen.dart:301-307`; fixed-copy phase with no room mount `meeting_screen.dart:264-273` |
| `app/lib/features/admin/on_behalf_screen.dart` | Admin Cancel/Unpublish controls | ✓ VERIFIED | Cancel `:378-442`, unpublish `:632-706`, End guard `:1085-1093`; posts carry the selected `teacher_id` (widget tests green) |
| Phase 8 test files | Unit/widget/emulator proof per plan | ✓ VERIFIED | `exam-attempt-continuity.test.js`, `exam-close.test.js`, `meeting-cancel.test.js`, `permission-revoke-cascade.test.js`, `notificationService.test.js`, four emulator integration suites, five app widget suites — all executed green in this session (see Behavioral Spot-Checks); no skipped tests found |

Note on the artifact verb: `verify.artifacts` returned `total: 0` for all four plans because their `must_haves.artifacts` are plain path lists without `provides` entries. Artifacts were therefore verified manually at all three levels (exists, substantive, wired), as tabled above.

### Key Link Verification

| From | To | Via | Status | Details |
| ---- | --- | --- | ------ | ------- |
| `examService.js` | `exam_attempts` | Write-once transactional upsert on first in-window fetch | ✓ WIRED | `collection('exam_attempts')` writes `:87,104-111`; reads at `:273,319,368` |
| `examService.js` | `utils/time.js` | `nowProvider()`/`toMillis()` deadline predicate, never a client clock | ✓ WIRED | `require('../utils/time')` `:17`; `nowProvider` `:25,155,277,308,369`; `toMillis(attempt.deadline)` `:277,322,400` |
| `adminRoutes.js` | `examService.js` | POST `/on-behalf/exams/:examId/unpublish` through `resolveActionContext` | ✓ WIRED | Destructured import `:49-54`; route `:672-680` |
| `auditService.js` | `auditActions.js` | `exam.unpublish` SUMMARY_KEYS row | ✓ WIRED | Import `:17`; row `auditService.js:90`; code `auditActions.js:24` |
| `adminRoutes.js` | `meetingService.js` | POST `/on-behalf/meetings/:meetingId/cancel` with `resolveActionContext` | ✓ WIRED | Destructured import `:47`; route `:620-628` |
| `meetingService.js` | `notificationService.js` | Post-commit `notifyClass` with `{kind:'meeting-cancelled', classId, meetingId}` | ✓ WIRED | Lazy require `:54`; payload `:506-512` (also `permissionService.js:231`) |
| `notificationService.js` | `notification_events` | `EVENT_KIND_WHITELIST` entry `meeting-cancelled` | ✓ WIRED | Whitelist `:85-93`; persist path `:178-189` |
| `meetingService.js` | `auditService.js` | `recordWithin MEETING_CANCEL` inside the claim transaction | ✓ WIRED | Import `:19`; co-write `:482-497` |
| `permissionService.js` | `meetings` | Guarded cancel transition written directly inside the permission transaction | ✓ WIRED | Status-filtered read `:110-119`; guarded update `:163-166` |
| `permissionService.js` | `notificationService.js` | Post-commit secret-free `meeting-cancelled` push | ✓ WIRED | Lazy require `:70`; per-meeting post-commit send `:227-240` |
| `permissionService.js` | `auditService.js` | `recordWithin permission.update` and `permission.cascade` | ✓ WIRED | Import `:40`; co-writes `:201-212,297-308` |
| `permissionService.js` | `firestoreService.js` | `db()` provider | ✓ WIRED | Import `:37`; `const firestore = db()` `:249` |
| `local_platform.dart` | `notificationService.js` | Same `meeting-cancelled` kind string on both whitelists | ✓ WIRED | Compiled equality this session: server `EVENT_KIND_WHITELIST` == client `knownDesktopEventKinds` (5 kinds, same order) |
| `admin_read_providers.dart` | `auditActions.js` | `AuditActionCodes` mirror parsed by the drift test | ✓ WIRED | Compiled equality this session: 17/17 codes, same order; drift test `audit_log_screen_test.dart:258-270` |
| `meeting_screen.dart` | `meetingService.js` | `MEETING_CANCELLED` error code from the join gate | ✓ WIRED | Client maps `error.code == 'MEETING_CANCELLED'` `meeting_screen.dart:170-176`; server throws it `meetingService.js:229` |
| `on_behalf_screen.dart` | `adminRoutes.js` | POST cancel/unpublish with `teacher_id` | ✓ WIRED | Client paths `on_behalf_screen.dart:416,677`; server routes `adminRoutes.js:620,672`; bodies carry the selected teacher (widget tests assert `teacher_id == 't1'`) |

Note: the `verify.key-links` verb checks for the literal target path string inside the source file and undercounts lazy requires and cross-language mirrors (1/4 per plan). Every link above was instead verified manually against the import, call and payload sites cited; all 16 are wired.

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
| -------- | ------------- | ------ | ------------------ | ------ |
| `examService.js` attempt gates | `attemptSnap.data().deadline` | `exam_attempts/{examId}_{uid}` written by `ensureAttempt` from the server clock | Yes — real stored snapshot, read in fetch/save/submit | ✓ FLOWING |
| `examService.js` grading | `marks_obtained` | Server-held `exam.questions[].correct_option_index` | Yes — computed server-side from the attempt-holder's whitelisted answers | ✓ FLOWING |
| `meetingService.js` join gate | `meeting.status` | Stored meeting document | Yes — cancelled status refuses before room fields are built | ✓ FLOWING |
| `notificationService.js` cancelled push | FCM `data` + persisted event | Caller payload filtered per kind (`FCM_FIELDS_BY_KIND` / `EVENT_FIELDS_BY_KIND`) | Yes — real fan-out with the secret structurally excluded | ✓ FLOWING |
| `permissionService.js` cascade | Cancelled meeting ids per pass | Status-filtered reads in the permission/continuation transactions | Yes — pushes derive from actually transitioned documents | ✓ FLOWING |
| `local_platform.dart` desktop copy | Event `kind` | `notification_events` snapshot filtered by `recipient_uids` | Yes — fixed copy from the kind; no join URL read on the cancelled branch | ✓ FLOWING |

### Behavioral Spot-Checks

Re-run fresh in this verification session (not taken from SUMMARY.md):

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Functions unit suite (attempt continuity, cancel, cascade, WR-01..WR-05) | `npm --prefix functions test` | 209 tests, 209 pass, 0 fail, 0 skipped (`duration_ms 20418`) | ✓ PASS |
| Flutter static analysis | `cd app && /home/oncehuman/flutter-350/bin/flutter analyze` | `No issues found!` | ✓ PASS |
| Flutter widget/unit suite (mirrors, cancelled surfaces, WR-06/WR-07) | `cd app && /home/oncehuman/flutter-350/bin/flutter test` | `+212: All tests passed!` | ✓ PASS |
| Firestore rules adversarial harness (`exam_attempts` deny-all for admin/teacher/student × read/create/update/delete) | `NODE_PATH=scripts/rules-harness/node_modules npx --yes firebase-tools@15.37.0 emulators:exec --only firestore --project demo-educonnect -- "node --test scripts/test-firestore-rules.adversarial.test.js"` | `ALL 45 EMULATOR RULE CHECKS PASSED`, exit 0 | ✓ PASS |
| Review-fix commits present in HEAD | `git merge-base --is-ancestor <each> HEAD` for `8a8cc56 d742076 8e14935 2c9be1c ededfb0 2385e1f 77e2353` | All seven ancestors of HEAD `a4081de` | ✓ PASS |
| Mirror equality (audit codes, desktop kinds) | Scripted extraction/comparison of `auditActions.js` vs `AuditActionCodes` and `EVENT_KIND_WHITELIST` vs `knownDesktopEventKinds` | 17/17 audit codes equal in order; 5/5 desktop kinds equal in order | ✓ PASS |

### Probe Execution

No probes declared: `find scripts -path '*/tests/probe-*.sh'` returns nothing and no Phase 8 plan mentions a probe. Step 7c not applicable.

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| ----------- | ----------- | ----------- | ------ | -------- |
| CANC-01 | 08-02, 08-04 | Admin can cancel any meeting; a cancelled meeting no longer releases the Jitsi room secret | ✓ SATISFIED | Truths 1, 10-13, 19-20, 22-23, 27, 29; cancel claim + join gate + secret-free push chain verified in source and tests |
| CANC-02 | 08-01, 08-04 | Admin can unpublish/close any exam; attempts already started can finish and be graded | ✓ SATISFIED | Truths 2, 5-9, 23-24, 28; write-once attempt, attempt-first gates, always-allowed close, 409-guarded unpublish |
| CANC-03 | 08-03, 08-04 | Revoking a permission blocks future scheduling/creation, unpublishes not-started exams, and leaves in-progress attempts finishable | ✓ SATISFIED | Truths 3, 14-18, 25-26; true→false-only cascade, draft/closed split by attempt existence, drain-to-completion continuation |

No orphaned requirements: `REQUIREMENTS.md` maps exactly CANC-01..03 to Phase 8, and all three appear in plan frontmatter.

All plan `must_haves.prohibitions` were checked against deterministic evidence (not left as judgment calls): attempt write-once and post-deadline rejection (truths 5, 7), no deletion (truth 4), `exam_attempts` client denial (rules + 45/45 harness), no room secret on cancelled join or in any cancellation payload (truths 11-12, 27, 20), no force-end of ongoing meetings (truths 10, 14), no transition out of `cancelled` (truth 13), no cascade on grant/repeat and no pushes inside the transaction (truths 16-17), no draft-with-attempt (truth 15), no client-side authority and no optimistic status (truths 19, 23; the server 409 remains authoritative). No prohibition is flagged.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| — | — | No `TBD`/`FIXME`/`XXX`/`TODO`/`HACK`/`PLACEHOLDER` markers in any Phase 8 source file; no skipped tests in Phase 8 test files | — | None |
| `app/test/on_behalf_screen_test.dart` | 760 | Stale `EXAM_WINDOW_ACTIVE` fixture simulating a legacy close-409 response | ℹ️ Info | Test-only stub data for the generic 409-copy path; the server emits no such code (0 hits in `functions/src`). Rename when the close-control tests are next touched |
| `functions/src/services/examService.js` | 277,322,400 | IN-02 (review Info, out of fix scope): attempt paths trust the stored `deadline` without verifying `student_id`/`exam_id`; a corrupt deadline would throw `TypeError` → 500 | ℹ️ Info | Server is the only writer and the document id is deterministic, so this needs out-of-band corruption; fail-closed hardening recommended but no must-have is violated |
| `functions/src/services/permissionService.js` | 329-370 | IN-06 (review Info, out of fix scope): continuation passes reuse the captured revocation set without re-reading permissions | ℹ️ Info | A re-grant between passes could still cascade the remaining documents; no must-have as written is violated (the cascade correctly fires on the original true→false transition) |
| `app/lib/features/admin/on_behalf_screen.dart` | 696 | IN-01 (review Info, out of fix scope): `EXAM_HAS_ATTEMPTS` retry closure re-runs the same deterministic 409 | ℹ️ Info | Futile Retry button only; state remains correct |

The six Info findings (IN-01..IN-06) were explicitly out of the `critical_warning` fix scope in `08-REVIEW-FIX.md` and remain recorded in `08-REVIEW.md`; none contradicts a must-have above. All seven Warning findings (WR-01..WR-07) are fixed in HEAD and verified as truths 24-30.

### Human Verification Required

None blocking. The deferred UAT items in frontmatter (visual rendering on a running app, real-credential FCM delivery, true-backend WR-01 contention, public-room ejection limitation) are operator handoffs recorded under `deferred:`, following the Phases 6-7 precedent; they do not block the phase goal because every behavior they cover is already proven by the re-run unit, widget and emulator suites.

### Gaps Summary

No gaps. The phase goal is observably achieved: attempt records are write-once with a `started_at + duration + 60s` server deadline and are never re-stamped; closed exams accept recorded (unexpired) attempts only — fetch, autosave and graded submit — while expired attempts authorize nothing; cancelled meetings refuse the join route with 409 after the membership check and leak no room secret into responses, push payloads or desktop events (enforced per kind at the notification boundary); the revoke cascade fires only on true→false, reads before writes, drains to completion with logged escalation instead of a silent stop, and `setPermissions` still returns the merged map; nothing is deleted by cancel, unpublish or cascade; and all four mirrors (audit codes, desktop kinds, cancelled chip/status, `MEETING_CANCELLED` handling) are consistent across server and client. All three re-run suites are green in this session (Functions 209/209, `flutter analyze` clean, Flutter 212/212, rules harness 45/45), and all seven review-fix commits are ancestors of HEAD. The remaining items are operator UAT / documented limitations recorded under `deferred:`.

---

_Verified: 2026-12-13T00:23:39Z_
_Verifier: the agent (gsd-verifier)_
