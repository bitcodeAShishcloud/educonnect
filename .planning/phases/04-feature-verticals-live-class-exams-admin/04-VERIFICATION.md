---
phase: 04-feature-verticals-live-class-exams-admin
verified: 2026-11-27T19:52:36Z
status: gaps_found
score: 30/31 must-haves verified
covered_files:
  - ".planning/phases/04-feature-verticals-live-class-exams-admin/04-01-PLAN.md"
  - ".planning/phases/04-feature-verticals-live-class-exams-admin/04-01-SUMMARY.md"
  - ".planning/phases/04-feature-verticals-live-class-exams-admin/04-02-PLAN.md"
  - ".planning/phases/04-feature-verticals-live-class-exams-admin/04-02-SUMMARY.md"
  - ".planning/phases/04-feature-verticals-live-class-exams-admin/04-03-PLAN.md"
  - ".planning/phases/04-feature-verticals-live-class-exams-admin/04-03-SUMMARY.md"
  - ".planning/phases/04-feature-verticals-live-class-exams-admin/04-04-PLAN.md"
  - ".planning/phases/04-feature-verticals-live-class-exams-admin/04-04-SUMMARY.md"
  - ".planning/phases/04-feature-verticals-live-class-exams-admin/04-05-PLAN.md"
  - ".planning/phases/04-feature-verticals-live-class-exams-admin/04-05-SUMMARY.md"
  - ".planning/phases/04-feature-verticals-live-class-exams-admin/04-06-PLAN.md"
  - ".planning/phases/04-feature-verticals-live-class-exams-admin/04-06-SUMMARY.md"
  - ".planning/phases/04-feature-verticals-live-class-exams-admin/04-07-PLAN.md"
  - ".planning/phases/04-feature-verticals-live-class-exams-admin/04-07-SUMMARY.md"
  - ".planning/phases/04-feature-verticals-live-class-exams-admin/04-08-PLAN.md"
  - ".planning/phases/04-feature-verticals-live-class-exams-admin/04-08-SUMMARY.md"
  - ".planning/phases/04-feature-verticals-live-class-exams-admin/04-09-PLAN.md"
  - ".planning/phases/04-feature-verticals-live-class-exams-admin/04-09-SUMMARY.md"
  - ".planning/phases/04-feature-verticals-live-class-exams-admin/04-10-PLAN.md"
  - ".planning/phases/04-feature-verticals-live-class-exams-admin/04-10-SUMMARY.md"
  - "app/lib/core/api/api_client.dart"
  - "app/lib/core/api/api_providers.dart"
  - "app/lib/core/notifications/local_platform.dart"
  - "app/lib/core/routing/adaptive_shell.dart"
  - "app/lib/core/routing/app_router.dart"
  - "app/lib/core/routing/section_provider.dart"
  - "app/lib/core/theme/app_theme.dart"
  - "app/lib/features/admin/classes_screen.dart"
  - "app/lib/features/admin/overview_screen.dart"
  - "app/lib/features/admin/products_screen.dart"
  - "app/lib/features/admin/users_screen.dart"
  - "app/lib/features/dashboard/admin_dashboard.dart"
  - "app/lib/features/dashboard/student_dashboard.dart"
  - "app/lib/features/dashboard/teacher_dashboard.dart"
  - "app/lib/features/student/exam_attempt_screen.dart"
  - "app/lib/features/student/home_screen.dart"
  - "app/lib/features/student/meeting_screen.dart"
  - "app/lib/features/student/result_screen.dart"
  - "app/lib/features/teacher/exam_builder_screen.dart"
  - "app/lib/features/teacher/meetings_screen.dart"
  - "app/lib/features/teacher/results_screen.dart"
  - "app/lib/features/teacher/roster_screen.dart"
  - "app/lib/features/video/jitsi_external_platform.dart"
  - "app/lib/features/video/jitsi_iframe_bindings_stub.dart"
  - "app/lib/features/video/jitsi_iframe_bindings_web.dart"
  - "app/lib/features/video/jitsi_iframe_platform.dart"
  - "app/lib/features/video/jitsi_meeting_room.dart"
  - "app/lib/features/video/jitsi_native_platform.dart"
  - "app/lib/features/video/jitsi_webview_platform.dart"
  - "app/pubspec.lock"
  - "app/pubspec.yaml"
  - "app/test/admin_classes_products_test.dart"
  - "app/test/admin_products_test.dart"
  - "app/test/admin_users_test.dart"
  - "app/test/api_client_test.dart"
  - "app/test/exam_attempt_test.dart"
  - "app/test/jitsi_platform_test.dart"
  - "app/test/navigation_sections_test.dart"
  - "app/test/student_home_test.dart"
  - "app/test/student_meeting_test.dart"
  - "app/test/teacher_exams_test.dart"
  - "app/test/teacher_screens_test.dart"
  - "firestore.rules"
  - "functions/src/routes/adminRoutes.js"
  - "functions/src/routes/examRoutes.js"
  - "functions/src/routes/studentRoutes.js"
  - "functions/src/routes/teacherRoutes.js"
  - "functions/src/services/examService.js"
  - "functions/src/services/firestoreService.js"
  - "functions/src/services/meetingService.js"
  - "functions/src/services/notificationService.js"
  - "functions/test/adminRoutes.test.js"
  - "functions/test/exam-draft.test.js"
  - "functions/test/examService.test.js"
  - "functions/test/push-triggers.test.js"
  - "functions/test/teacher-exams.test.js"
  - "scripts/test-firestore-rules.test.js"
covered_digest: "v4:sha256:2e7c21e6a16542b9725111c1cdc9e7bf73b73f94a18ecc8088a051ee1a7e7ab7"
behavior_unverified: 0
overrides_applied: 0
gaps:
  - truth: "T31 — the Phase 4 structural Firestore-rules guard `scripts/test-firestore-rules.test.js` passes 8/8 and proves the fail-closed rule shape is maintained (04-08 Task 2 must-have artifact and `<verify>` command)."
    status: failed
    reason: "The rules themselves are correct and fail-closed (T30 is VERIFIED), but the code-review fixes CR-01/WR-01/WR-02/WR-03 changed `firestore.rules` without updating the older Phase 1/2 structural guard. `node --test scripts/test-firestore-rules.test.js` now exits 1 with 4 pass / 4 fail. Every failing assertion encodes the PRE-fix rule shape: it expects the removed `ownsSubmission(doc)` helper and `ownsSubmission(resource)` submission read/create/update grants (the exact forgery path CR-01/WR-02 closed), the literal phrase 'sanitized projection' in the exams comment, and a users-update regex that omits the WR-01 `.diff(...).hasOnly(['fcm_tokens'])` clause. 04-08-SUMMARY.md's '8/8 pass' claim is stale; no planning doc acknowledges the regression."
    artifacts:
      - path: "scripts/test-firestore-rules.test.js"
        issue: "Four assertions (helper list at line 43, exams comment at line 54, users-update regex at line 60, submissions block at lines 69/74/77) still assert the pre-review rule shape and fail against the current fail-closed firestore.rules. The artifact exists and runs; it is a stale-test defect, not a missing file."
    missing:
      - "Update the four stale assertions in `scripts/test-firestore-rules.test.js` to the post-review fail-closed shape: drop the `ownsSubmission(doc)` helper assertion; assert the exams block points at Cloud Function sanitized metadata (not the removed phrase); assert users self-update allows only `fcm_tokens` via `affectedKeys().hasOnly(['fcm_tokens'])` with `roleUnchanged()`; assert `submissions` grants `allow read: if false;` / `allow write: if false;` with no client create/update path. Then re-run `node --test scripts/test-firestore-rules.test.js` to 8/8 green."
deferred:
  - truth: "SC5 / NOTIF-04 — real push delivery of all four kinds to intended recipients, and confirmation that no email is sent (product-assigned, meeting-created/started, exam published)."
    addressed_in: "End-of-phase operator UAT — 04-USER-SETUP.md"
    evidence: "All four payloads, recipient resolution and the shared field/kind whitelist are proven by `push-triggers.test.js` with an injected sender (npm 56/56). Actual FCM/desktop delivery needs a real Blaze project and physical devices; AGENTS.md states no credentials exist here."
  - truth: "SC1 — live admin CRUD/claims-role refresh/class assignment against a real project; SC2 — live meeting schedule/start push with the same join URL; SC4 — real exam publish push."
    addressed_in: "End-of-phase operator UAT — 04-USER-SETUP.md"
    evidence: "Routes, ownership guards, transactional merge and UI states are source-verified and covered by 56/56 npm + 116/116 Flutter tests; real ID tokens and enrolled devices are unavailable in this environment."
  - truth: "SC3 — real Jitsi joins on Android, iOS, Chrome Web, macOS, Windows and Linux, the Web IFrame-blocked fallback copy, teacher best-effort-moderator copy, non-enrolled 403 with no room data, and zero server-side video recording on a live project."
    addressed_in: "End-of-phase operator UAT — 04-USER-SETUP.md"
    evidence: "The kIsWeb-first resolver, four strategies, blocked-IFrame fallback, fail-closed 403 and source gates (SDK imports = 1, recording refs = 2 unchanged, no FCM in video) are verified; no platform SDKs or real meet.jit.si session were available."
  - truth: "SC4/EXAM-04 — real device-clock tamper, crash/reconnect owner-draft reload, and late-submit rejection with the OUTSIDE_WINDOW copy."
    addressed_in: "End-of-phase operator UAT — 04-USER-SETUP.md"
    evidence: "The offset/shuffle/auto-submit state transitions are exercised by named tests in `app/test/exam_attempt_test.dart` (offset resync, deterministic order, zero-time submit, autosave retry); a deployed server window and a real crash require a live project."
  - truth: "Backstop visual states — long-text truncation with tap-to-detail, Jitsi chat/toast clamping, and long exam/option text wrapping without horizontal scrolling."
    addressed_in: "End-of-phase operator UAT — declared `verification: backstop` in the Phase 4 plans"
    evidence: "Declared backstops are held-out visual checks; source-level maxLines/ellipsis wiring exists but no held-out/property test or observed behavior is available. Not a code defect."
  - truth: "Six-target build matrix and Android/iOS/macOS/Windows/Linux builds (Web build proven in Phase 3/4); adversarial Firestore emulator tests."
    addressed_in: "Phase 5 — PLAT-01, PLAT-05 and ROADMAP.md Phase 5 SC1/SC3"
    evidence: "Phase 5 explicitly owns finalized rules plus adversarial emulator tests and per-platform build/run docs. Platform SDKs are absent on this host."
  - truth: "In-app notification center (UI-SPEC UI-Considerations ⚠ unresolved row)."
    addressed_in: "v2 — NOTF-01"
    evidence: "Phase 4 deliberately ships push/toast presentation only; no notification-center surface was introduced. Tracked as an explicit planner assumption in every Phase 4 plan (A-UI-NOTIF-CENTER)."
---

# Phase 4: Feature Verticals — Live Class, Exams & Admin Verification Report

**Phase Goal:** Teachers can run live classes and publish exams, students can join and be graded, and admins can manage the roster — all through finished in-app flows.
**Verified:** 2026-11-27T19:52:36Z
**Status:** gaps_found
**Re-verification:** No — initial verification (no prior `04-VERIFICATION.md` existed)

## Goal Achievement

All three role verticals are implemented end to end and every authoritative runnable check is green: `npm --prefix functions test` = **56/56** (exit 0), `flutter test` from `app/` with `/home/oncehuman/flutter-350/bin/flutter` = **116/116** (exit 0), and `flutter analyze` = **No issues found!** (exit 0). All 12 code-review fixes from `04-REVIEW-FIX.md` (CR-01/02, WR-01..10), the three UI-review/analyzer fix commits (`6b709da`, `e263343`, `625ed4c`), and the security threat register (`04-SECURITY.md`, `threats_open: 0`) are present in HEAD and validated by `gsd_run query verify.commits` (15/15 valid). `firestore.rules` is fail-closed: `exams`, `meetings`, and `submissions` deny all client reads and writes (Admin-SDK-only), `exam_drafts` is owner-read/no client write, `notification_events` is recipient-read/no write, users self-update is limited to `fcm_tokens`, and there is no `if true` or catch-all. The room secret is generated server-side by `generateJitsiRoomName()` and released only by the authorization-checked join route; the client never constructs, logs, or persists it. Grading is server-authoritative: marks come from server-held `correct_option_index` values and server time, and an existing submission is replayed only after its `student_id`/`exam_id` identity is verified.

One must-have verification artifact is broken: the Phase 4 code-review fixes changed `firestore.rules` but did not update the older structural guard `scripts/test-firestore-rules.test.js`. Its declared `<verify>` command now fails 4/8 with assertions that encode the pre-fix (and for `submissions`, less secure) rule shape. Per the goal-backward method this is a real gap in the phase's verification contract, so the status is `gaps_found` despite all capability truths being verified. The gap is narrow and fully specified below; it is a stale-test defect, not a product or rules defect.

Real Firebase credentials, platform SDKs, Jitsi device smoke tests, and visual backstop observations are honest operator handoffs. Consistent with Phases 1–3, these are recorded as `deferred:` UAT items (and Phase 5 deferrals where a later phase owns them) and do not drive the status.

### Observable Truths

Truths T1–T5 are the ROADMAP.md success criteria (non-negotiable); T6–T31 are PLAN frontmatter truths deduplicated where they restate a success criterion. "VERIFIED (phase scope)" means the capability is implemented, wired, data-flowing, and backed by the named automated tests on this host; live/device/visual proof is recorded as a deferred operator handoff.

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| T1 | SC1 — admin CRUD accounts (claims-based role writes), classes/assignments, product-by-email push (no email), three monitoring counts | ✓ VERIFIED (phase scope) | `users_screen.dart`, `classes_screen.dart`, `products_screen.dart`, `overview_screen.dart`, `adminRoutes.js`, `firestoreService.js`; role only via `POST auth/claims` (`users_screen.dart:174-175`); transactional class merge; 56/56 npm + 116/116 Flutter tests. Live ID-token E2E deferred. |
| T2 | SC2 — teacher schedules meeting → class push; creates/publishes timed MCQ → publish push | ✓ VERIFIED (phase scope) | `meetings_screen.dart` POST then `PATCH .../status` ongoing; `exam_builder_screen.dart` POST + publish gating; `examService.publishExam` claims status in a transaction and notifies; push-triggers.test.js 4 kinds. Live delivery deferred. |
| T3 | SC3 — student in-app Jitsi join via one reusable `JitsiMeetingRoom` (native/IFrame/webview/external), P2P zero server recording, best-effort moderation | ✓ VERIFIED (phase scope) | `jitsi_meeting_room.dart` kIsWeb-first resolver + four strategies; `jitsi_platform_test.dart` 9/9; source gates SDK-import=1, recording=2 (unchanged), FCM-in-video=0; persistent no-recording + teacher-only best-effort notices. Six-target joins deferred. |
| T4 | SC4 — in-window exam, server-offset countdown resync, deterministic shuffle, auto-submit, immediate grade; teacher views submissions | ✓ VERIFIED (phase scope) | `exam_attempt_screen.dart` offset/shuffle helpers + controller; `app/test/exam_attempt_test.dart` exercises offset resync, shuffle stability, zero-time submit, autosave retry; `results_screen.dart` read-only/403 fail-closed. Real clock tamper/crash deferred. |
| T5 | SC5 — all three push triggers fire end-to-end via one whitelist | ✓ VERIFIED (phase scope) | `notificationService.js` `EVENT_KIND_WHITELIST` + field whitelist; `push-triggers.test.js` proves product-assigned, meeting-created, meeting-status, exam-published with injected sender and exact recipients. Real FCM delivery deferred. |
| T6 | Admin Overview: three labeled numeric cards (zero→0), Display 28px tabular, 200→cards, error→canonical+Retry; bearer header, no authority fields in body; 40dp loading + disabled actions | ✓ VERIFIED | `overview_screen.dart`, `api_client.dart` (`assertNoAuthorityFields`), `api_providers.dart`; `api_client_test.dart` 6/6. |
| T7 | Nav destination switches section at 600/840dp; sign-out never changes section; #0D47A1 indicator + 48×48 targets | ✓ VERIFIED | `section_provider.dart`, `adaptive_shell.dart`, `app_router.dart`; `navigation_sections_test.dart` 9/9. |
| T8 | Role changes only via `POST auth/claims`; role immutable on user PATCH | ✓ VERIFIED | `users_screen.dart:174-175`; `adminRoutes.js` PATCH whitelist; `admin_users_test.dart`. |
| T9 | Class CRUD via verified-token routes; `runTransaction` union merge preserves concurrent member; repeat create updates one doc; Unassigned chip; two named destructive dialogs | ✓ VERIFIED | `adminRoutes.js`, `firestoreService.js`, `classes_screen.dart`; `adminRoutes.test.js` 7/7, `admin_classes_products_test.dart` 6/6. |
| T10 | Product assignment by email: server-resolved uid, 404 unknown, `Set`-union no duplicate, one push + one desktop event exact recipients, no email | ✓ VERIFIED | `adminRoutes.js:289` `notifyUser`; `notificationService.js`; `push-triggers.test.js`; no email-send path found. |
| T11 | Four notification kinds share one field/kind whitelist + one desktop copy helper; unknown kinds dropped; remove-product named destructive dialog | ✓ VERIFIED | `notificationService.js`, `local_platform.dart` (`desktopEventCopyFor`), `products_screen.dart`; `admin_products_test.dart` 7/7. |
| T12 | `JitsiMeetingRoom` selects exactly one strategy per platform (kIsWeb first); mobile SDK confined to one file, none in Web/desktop | ✓ VERIFIED | `jitsi_meeting_room.dart`, `jitsi_native_platform.dart`; `jitsi_platform_test.dart` 9/9; source gate SDK-import=1. |
| T13 | Web IFrame blocked → exact copy + Open in browser; macOS webview loads server URL; Linux/Windows external launch validates meet.jit.si base; no client-built room name | ✓ VERIFIED | `jitsi_iframe_platform.dart`, `jitsi_webview_platform.dart`, `jitsi_external_platform.dart`; `jitsi_platform_test.dart` blocked/off-base tests 9/9. |
| T14 | Control bar six 48×48dp targets with 8px gaps; persistent no-recording + teacher-only best-effort notices | ✓ VERIFIED | `jitsi_meeting_room.dart` control bar + notices; `jitsi_platform_test.dart`. WR-06 wires commands via `controller.executeCommand` (`jitsi_meeting_room.dart:104,110`). |
| T15 | Teacher roster ownership-filtered; schedule forwards only class_id/title/scheduled_time (server echoes room name); Start class PATCH triggers status push; drafts retained on failure | ✓ VERIFIED | `roster_screen.dart`, `meetings_screen.dart`; `teacher_screens_test.dart` 7/7; no room-like key in request body. |
| T16 | `GET /api/teacher/exams` metadata-only field-by-field projection, no questions/answer key, ownership from verified token, `[]` when empty | ✓ VERIFIED | `teacherRoutes.js`, `examService.projectExamMetadata`; `teacher-exams.test.js` 4/4 + `examService.test.js`. |
| T17 | Exam builder X of Y gating; create response reduced to id, answer key never persisted/rendered; reload via metadata; failure keeps draft + Retry | ✓ VERIFIED | `exam_builder_screen.dart` (`examIdFromCreateResponse`, split literal for answer key); `teacher_exams_test.dart`. WR-04 replaced hardcoded far-future start with server-derived now+60s (`examService.js:415-418`). |
| T18 | Results read-only, ownership-scoped, student/marks/submit-time/auto chip; 403 fail-closed; exact empty/error copy | ✓ VERIFIED | `results_screen.dart`; `teacher_exams_test.dart` 11/11. |
| T19 | `GET /api/student/exams`: published, enrollment-scoped metadata only, no questions/answer key | ✓ VERIFIED | `studentRoutes.js`, `projectExamMetadata`; `exam-draft.test.js` 8/8. |
| T20 | Draft autosave writes `exam_drafts/examId_uid` with student_id/whitelisted answers/server timestamp only; repeats overwrite one doc; unenrolled uid → 403 zero writes; client writes denied | ✓ VERIFIED | `examRoutes.js` POST /draft, `examService.saveDraft`/`projectDraftAnswers`, `firestore.rules:78-81`; `exam-draft.test.js` + `test-firestore-rules.test.js` draft tests 2/2. |
| T21 | `autoSubmitted` strict-boolean hint copied only after server window check; never changes marks/deadline/replay | ✓ VERIFIED | `examService.submitExam`; `exam-draft.test.js` (non-authority, cannot open window early, non-boolean→false). |
| T22 | Projection carries `serverTime` + `start_time` epoch millis for offset countdown | ✓ VERIFIED | `examService.projectExam`/`projectExamMetadata`; `exam-draft.test.js` serverTime assertion. |
| T23 | Student home four sections, each with own empty copy/skeleton/error+Retry; exams whitelisted from metadata route | ✓ VERIFIED | `home_screen.dart` (`StudentHomeSource`), `student_home_test.dart` 7/7; no answer key in state. |
| T24 | Countdown offset = serverTime − injected device clock, resync on every fetch/reconnect; never bare device clock | ✓ VERIFIED | `exam_attempt_screen.dart` `serverOffsetMillis`/`remainingMillis`; `exam_attempt_test.dart` offset + tampered-clock cases. WR-05 wires reconnect on resume (`didChangeAppLifecycleState`, line 449) + error-view Retry. |
| T25 | Deterministic FNV-1a examId+uid shuffle preserves order across rebuilds; answers keyed by question id | ✓ VERIFIED | `exam_attempt_screen.dart:99` shuffle helper; `exam_attempt_test.dart` deterministic-order test. |
| T26 | Zero → Time's up overlay → hint-only submit → immediate grade with Auto-submitted chip; OUTSIDE_WINDOW/ALREADY_SUBMITTED exact copy; Submit-anyway neutral dialog; autosave Saving→All saved + reconnect retry | ✓ VERIFIED | `exam_attempt_screen.dart`; `exam_attempt_test.dart` 9/9. |
| T27 | Result screen: server marks, Your answer/Correct answer labels, accent check + neutral outline, no new color/answer key | ✓ VERIFIED | `result_screen.dart`; `exam_attempt_test.dart` result test. |
| T28 | Authorized join: `GET /api/meetings/:id/join`, body carries no role/uid; room name/URL projected field-by-field, forwarded verbatim, never constructed/logged/persisted | ✓ VERIFIED | `meeting_screen.dart:64,203`, `meetingService.js`; `student_meeting_test.dart` 9/9. |
| T29 | 403 → fail-closed copy, no room widget/data; connecting overlay with 48dp Cancel + rejoin; cancelled future ignored | ✓ VERIFIED | `meeting_screen.dart` connecting/denied/cancelled states; `student_meeting_test.dart` fail-closed + overlay tests. |
| T30 | Firestore rules fail-closed in code: exams/meetings/submissions read+write false (Admin-SDK-only); exam_drafts owner-read/no client write; notification_events recipient-read/no write; users fcm_tokens-only self-update; no `if true`/catch-all | ✓ VERIFIED | Direct read of `firestore.rules:44-94`; source gate `if true` = 0; CR-01 replay identity guard at `examService.js:273-278`; WR-10 fail-closed actor at `examService.js:370-381`. |
| T31 | Structural rules guard `scripts/test-firestore-rules.test.js` passes 8/8 (04-08 Task 2 must-have `<verify>` command) | ✗ FAILED | `node --test scripts/test-firestore-rules.test.js` exits 1: 4 pass / 4 fail. Failing assertions target the removed `ownsSubmission` helper and insecure pre-review submission grants, the literal 'sanitized projection' phrase, and the pre-WR-01 users-update regex. Rules code is correct; the test is stale. See Gaps Summary. |

**Score:** 30/31 truths verified (T31 failed — stale structural rules guard). **Behavior-unverified:** 0 — the state transitions and invariants within host reach (offset resync, deterministic shuffle, autosave retry, zero-time auto-submit, cancellation guard, replay identity, transactional concurrency, 403 fail-closed) are exercised by named tests in the passing suites; the remaining runtime items are external/device/visual operator handoffs recorded as deferred.

### Deferred Items

Items not proven here but explicitly handed off to operator UAT or a later milestone phase. Per Step 9b these do not affect the status determination; the full structured list with evidence is in the `deferred:` frontmatter above.

| # | Item | Addressed In | Evidence |
|---|------|--------------|----------|
| 1 | Push delivery of all four kinds / no email | Operator UAT — 04-USER-SETUP.md | Payloads + whitelist unit-tested (56/56); needs live FCM + devices |
| 2 | Admin/teacher live CRUD, role refresh, schedule/start/publish pushes | Operator UAT — 04-USER-SETUP.md | Routes + UI verified; needs real ID tokens + enrolled devices |
| 3 | Six-target Jitsi joins, blocked-IFrame fallback, 403, zero recording | Operator UAT — 04-USER-SETUP.md | Facade + fail-closed states tested; needs SDKs + live room |
| 4 | Clock tamper, crash/reconnect draft reload, late-submit rejection | Operator UAT — 04-USER-SETUP.md | Named client tests pass; needs deployed server window |
| 5 | Backstop visual states (truncation, clamping, wrapping) | Operator UAT — declared `verification: backstop` | Source wiring present; held-out visual observation |
| 6 | Six-target build matrix + adversarial Firestore emulator tests | Phase 5 — PLAT-01, PLAT-05, SC1/SC3 | SDKs absent; Phase 5 owns final rules/tests + build docs |
| 7 | In-app notification center | v2 — NOTF-01 | Deliberate Phase 4 assumption; no surface introduced |

**Not deferred:** the T31 gap. ROADMAP.md Phase 5 SC1 owns "finalized firestore.rules … and adversarial emulator tests", which is a distinct emulator-based deliverable; it does not specifically cover a currently-red Phase 4 structural source guard. Per the conservative matching rule, the stale-test gap stays with Phase 4.

### Advisory (New Scope, Unevidenced)

No re-verification ran, so the Step 7 evidence gate is a no-op and no `advisory:` frontmatter is emitted. The one new finding (T31) has deterministic evidence — a reproduced failing command with output — and is therefore a gap, not an advisory.

### Required Artifacts

`gsd_run query verify.artifacts` returned `total: 0` for the sampled plan because Phase 4 plans declare artifacts as plain paths rather than `{path, provides}` objects — not applicable on this stack, the same result Phase 3 recorded. An independent existence + non-empty + substance + compile check was performed across all 57 changed implementation files: all present and substantive, compiling under `flutter analyze` (0 issues) and exercised by the passing suites. No MISSING or STUB artifact; the one defective artifact is the stale assertions inside `scripts/test-firestore-rules.test.js` (T31).

| Artifact group | Count | Status | Details |
|---------------|-------|--------|---------|
| `app/lib/**` screens, routing, API, theme, video facade | 28 | ✓ VERIFIED | All exist, non-empty, compile clean; no placeholder returns |
| `app/test/**` focused suites | 12 | ✓ VERIFIED | 116/116 pass; no skipped tests |
| `functions/src/**` routes + services | 9 | ✓ VERIFIED | 56/56 npm tests pass |
| `functions/test/**` suites | 5 | ✓ VERIFIED | Whitelist/ownership/grading/draft proof |
| `firestore.rules` | 1 | ✓ VERIFIED | Fail-closed, no `if true`/catch-all |
| `scripts/test-firestore-rules.test.js` | 1 | ✗ STALE ASSERTIONS | Runs but 4/8 fail against post-review rules (T31) |
| `app/pubspec.yaml` / `app/pubspec.lock` | 2 | ✓ VERIFIED | Exact `http: 1.6.0` and `url_launcher: 6.3.3` pins |

### Key Link Verification

`gsd_run query verify.key-links` reported 1/19 false negatives because Dart uses relative imports rather than full path strings (same false-negative mode as Phase 3). All 10 declared key links were traced manually at both ends and are **10/10 WIRED**.

| From | To | Via | Status |
|------|----|-----|--------|
| `api_providers.dart` | `api_client.dart` | `import 'api_client.dart'` + `ApiClient(` (line 8/24) | ✓ WIRED |
| `users_screen.dart` | `api_client.dart` | `postJson('auth/claims')` (line 174-175) | ✓ WIRED |
| `adminRoutes.js` | `firestoreService.js` | `require('../services/firestoreService')` → `patchClassInTransaction` (line 32/237) | ✓ WIRED |
| `adminRoutes.js` | `notificationService.js` | `require('../services/notificationService')` → `notifyUser` (line 34/289) | ✓ WIRED |
| `jitsi_meeting_room.dart` | `jitsi_iframe_platform.dart` / `jitsi_external_platform.dart` | imports + `JitsiIframePlatform(` / `JitsiExternalPlatform(` (lines 13-15, 136, 158) | ✓ WIRED |
| `meetings_screen.dart` | `teacherRoutes.js` | POST `teacher/meetings` then `PATCH .../status` ongoing | ✓ WIRED |
| `exam_builder_screen.dart` | `examService.js` | POST `teacher/exams` + publish; reload `GET teacher/exams` (line 167/339) | ✓ WIRED |
| `studentRoutes.js` / `examRoutes.js` | `examService.js` / `firestore.rules` | metadata projection; Admin-SDK draft write vs owner-read rule | ✓ WIRED |
| `exam_attempt_screen.dart` | `studentRoutes.js` / `examRoutes.js` | `getJson('student/exams/:id')` (235), `postJson('exams/draft')` (313), `postJson('exams/submit')` (353) | ✓ WIRED |
| `meeting_screen.dart` | `meetingRoutes.js` / `jitsi_meeting_room.dart` | `getJson('meetings/:id/join')` (64) → `JitsiMeetingRoom(` (203) | ✓ WIRED |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
|----------|---------------|--------|--------------------|--------|
| `exam_attempt_screen.dart` | countdown offset / remaining | `serverTime` + `start_time` from sanitized `GET student/exams/:id` → offset vs injected clock | Yes — server projection, not device clock | ✓ FLOWING |
| `exam_attempt_screen.dart` | shuffled questions / answers | sanitized question list + FNV-1a examId+uid seed; answers keyed by question id | Yes — server projection | ✓ FLOWING |
| `exam_attempt_screen.dart` | restored draft | owner-pinned `exam_drafts/examId_uid` read via `readOwnDraft` | Yes — server-written doc | ✓ FLOWING |
| `meeting_screen.dart` | room name / join URL | `GET meetings/:id/join` field-by-field projection after role/enrollment checks | Yes — server-only bearer capability | ✓ FLOWING |
| `products_screen.dart` / `notificationService.js` | push + desktop event | server email→uid resolution → `notifyUser` → whitelisted event | Yes — server-resolved identity | ✓ FLOWING |
| `overview_screen.dart` / all lists | counts + rows | `GET admin/dashboard`, `admin/*`, `teacher/*`, `student/exams` → API projections | Yes — API/server data | ✓ FLOWING |

No rendered value terminates in a static return or hardcoded mock. The answer key never enters client state (source gate `correct_option_index` in `app/lib` = 1, the pre-existing deny-list entry in `api_client.dart:39`).

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Backend unit/integration suite | `npm --prefix functions test` (re-run this pass) | 56 pass, 0 fail, 0 skipped, exit 0 | ✓ PASS |
| Flutter unit/widget suite | `flutter test` in `app/` with `/home/oncehuman/flutter-350/bin/flutter` (re-run) | 116/116 pass, exit 0 | ✓ PASS |
| Dart static analysis | `flutter analyze` in `app/` (re-run) | "No issues found!", exit 0 | ✓ PASS |
| Structural rules guard | `node --test scripts/test-firestore-rules.test.js` (re-run) | 4 pass / 4 fail, exit 1 — stale assertions (T31) | ✗ FAIL — gap |
| Source invariants | grep gates: `if true`=0, `correct_option_index`=1, recording=2, SDK-import=1, FCM-in-video=0, no email path | 6/6 PASS | ✓ PASS |
| Review/UI fix commits in HEAD | `gsd_run query verify.commits` on 15 hashes | `all_valid: true`, 15/15 | ✓ PASS |
| Emulator adversarial rules tests | `firebase emulators:exec …` | SKIP — Firebase CLI/credentials absent | ? SKIP (deferred to operator UAT / Phase 5) |

### Probe Execution

| Probe | Command | Result | Status |
|-------|---------|--------|--------|
| — | — | No `probe-*.sh` declared or found for this phase | SKIPPED (none applicable) |

### Requirements Coverage

All 19 Phase 4 requirement IDs are claimed by plan `requirements:` fields and mapped to Phase 4 in REQUIREMENTS.md — no orphaned requirements.

| Requirement | Source Plan(s) | Description | Status | Evidence |
|-------------|----------------|-------------|--------|----------|
| ADMIN-01 | 04-03 | Account CRUD, claims-based role writes | ✓ SATISFIED | T1/T8; `admin_users_test.dart` |
| ADMIN-02 | 04-03 | Classes + membership, transactional merge | ✓ SATISFIED | T9; `adminRoutes.test.js` |
| ADMIN-03 | 04-04 | Product by email → push, no duplicate | ✓ SATISFIED | T10; `push-triggers.test.js` |
| ADMIN-04 | 04-01/02 | Three monitoring counts, error/Retry | ✓ SATISFIED | T6; `api_client_test.dart` |
| TEACH-01 | 04-06 | Ownership-filtered roster | ✓ SATISFIED | T15; `teacher_screens_test.dart` |
| TEACH-02 | 04-06 | Meeting schedule, server room name | ✓ SATISFIED | T15 |
| TEACH-03 | 04-06 | Meeting created/started push with join URL | ✓ SATISFIED | T2; `push-triggers.test.js` |
| TEACH-04 | 04-05 | Best-effort moderation copy + controls | ✓ SATISFIED | T3/T14; `jitsi_platform_test.dart` |
| TEACH-05 | 04-06/07 | Exam create/publish, gating, no answer key | ✓ SATISFIED | T16/T17; `teacher_exams_test.dart` |
| TEACH-06 | 04-07 | Read-only ownership-scoped results | ✓ SATISFIED | T18 |
| STUD-01 | 04-08/09 | Home: classes/products/meetings/exams | ✓ SATISFIED | T23; `student_home_test.dart` |
| STUD-02 | 04-05/10 | In-app platform-appropriate Jitsi join | ✓ SATISFIED | T3/T28; `student_meeting_test.dart` |
| STUD-03 | 04-08/09 | In-window exam, autosave, shuffle, auto-submit | ✓ SATISFIED | T20/T21/T25/T26; `exam_attempt_test.dart` |
| STUD-04 | 04-09 | Immediate graded result | ✓ SATISFIED | T27 |
| VID-01 | 04-05/10 | Reusable widget with screen share/chat/hand-raise/AV | ✓ SATISFIED | T14 |
| VID-02 | 04-05/10 | P2P, zero server recording/storage | ✓ SATISFIED | T3; source gate recording=2 unchanged |
| VID-03 | 04-05/10 | Web IFrame / macOS webview / Linux-Windows external | ✓ SATISFIED | T13; `jitsi_platform_test.dart` |
| NOTIF-04 | 04-04 | Three triggers / four kinds, one whitelist | ✓ SATISFIED | T5/T11; `push-triggers.test.js` |
| EXAM-04 | 04-08/09 | Server-time offset countdown, reconnect resync | ✓ SATISFIED | T22/T24; `exam_attempt_test.dart` |

### Test Quality Audit

| Test File | Linked Req | Disabled | Circular | Assertion Level | Verdict |
|-----------|-----------|----------|----------|-----------------|---------|
| `functions/test/push-triggers.test.js`, `exam-draft.test.js`, `teacher-exams.test.js`, `adminRoutes.test.js`, `examService.test.js` | ADMIN/NOTIF/TEACH/STUD/EXAM | 0 | none | Value/behavioral | ✓ adequate (56/56 re-run) |
| `app/test/exam_attempt_test.dart` | STUD-03/EXAM-04/STUD-04 | 0 | none | Behavioral (offset/shuffle/autosave/submit) | ✓ adequate |
| `app/test/student_meeting_test.dart`, `student_home_test.dart`, `teacher_exams_test.dart`, + 9 others | STUD/TEACH/ADMIN/VID | 0 | none | Widget state/value | ✓ adequate (116/116 re-run) |
| `scripts/test-firestore-rules.test.js` | STUD-03 (draft rule), rules fail-closed | 0 | none | Structural regex | ✗ 4 stale assertions fail (T31) |

Disabled tests on requirements: 0 (the `_StubClient` / `pending` grep hits are fake-client helpers, not skipped tests). Circular fixture writers: 0. Insufficient assertions: none beyond the stale structural guard captured as T31.

### Code-Review / UI-Review Fix Verification

| Commit(s) | Fix | Present? | Evidence |
|-----------|-----|----------|----------|
| `103c169` | CR-01 — deny client writes to submissions + verify replay identity | ✓ ancestor | `firestore.rules:72`, `examService.js:273-278` |
| `2f7914e` | CR-02 — deny raw meeting reads; room-name-free lists via API | ✓ ancestor | `firestore.rules:49-50`, teacher/student meeting list routes |
| `530740f` | WR-01 — self-update limited to `fcm_tokens` | ✓ ancestor | `firestore.rules:32-35` (also the cause of one stale test assertion) |
| `8c42f6e` | WR-02 — deny direct submission reads | ✓ ancestor | `firestore.rules:67` |
| `2639618` | WR-03 — exams Admin-SDK-only | ✓ ancestor | `firestore.rules:56,60` |
| `77d525a` | WR-04 — server-derived start time + builder field | ✓ ancestor | `examService.js:415-418` |
| `dee4a38` | WR-05 — reconnect on resume + error-view Retry | ✓ ancestor | `exam_attempt_screen.dart:449,555` |
| `93cd6d1` | WR-06 — dispatch Jitsi commands to active platform | ✓ ancestor | `jitsi_meeting_room.dart:104,110` |
| `8bbefcb` | WR-07 — register each iframe view factory once | ✓ ancestor | `jitsi_iframe_bindings_web.dart:30,43` |
| `6c7ff6c` | WR-08 — persist operator-entered account name | ✓ ancestor | `adminRoutes.js:60`, `firestoreService.js:31-36,90-107` |
| `13231d4` | WR-09 — real teacher dropdown, no t1..t4 | ✓ ancestor | `classes_screen.dart:22-48` |
| `a63b942` | WR-10 — fail closed when actor missing | ✓ ancestor | `examService.js:370-381` |
| `6b709da` | UI-review — 16px gaps between populated rows | ✓ ancestor | 8 screens show `SizedBox(height: 16)` separators |
| `e263343` | UI-review — map unmapped text roles + 48dp TextButton | ✓ ancestor | `app_theme.dart:69,72,82,86` |
| `625ed4c` | Analyzer cleanups in changed files | ✓ ancestor | `flutter analyze` 0 issues (re-run) |

`gsd_run query verify.commits` on all 15 hashes: `all_valid: true`, 15/15. `04-SECURITY.md` records 30/30 threats closed, `threats_open: 0`, status verified.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `scripts/test-firestore-rules.test.js` | 43, 54, 60, 69/74/77 | Stale assertions asserting superseded rule shape | 🛑 Blocker (gap T31) | Declared `<verify>` command exits 1; blocks sign-off until updated |
| `firestore.rules` | 28, 40 | `TODO Phase 5` / `TODO Phase 2` comments | ℹ️ Info | Formal phase references, not `TBD`/`FIXME`/`XXX` debt markers |
| `app/lib/firebase_options.dart`, `app/web/firebase-messaging-sw.js` | multiple | `PLACEHOLDER_*` config / pinned SDK | ℹ️ Info | Phase 1/3 deliberate flagged assumptions; no real credentials committed |

Debt-marker gate: no unreferenced `TBD`, `FIXME`, or `XXX` in phase-modified files. No stub implementations in production paths, no disabled tests, no circular fixture writers, no empty API returns. Backstop visual states and external integrations are deferred operator handoffs, not silent stubs.

### Decision Coverage

`gsd_run query check.decision-coverage-verify` returned `skipped: true` (`reason: "no trackable decisions"` — 04-CONTEXT.md uses the `[Topic] Q: … → Selected:` format rather than the trackable `D-NN` form). This is warning-only with no status impact. Manual read confirms the locked decisions are honored: server-generated unguessable room names, platform-strategy Jitsi facade, best-effort moderation copy, zero server-side video, `/api/<role>/<resource>` with no client authority, server-time offset countdown, deterministic per-student shuffle, server-written owner-only draft, external-link Web fallback, and three push triggers via the Phase 2 notification service.

### Human Verification Required

No blocking human-verification items remain for phase-scope completion. The remaining human/operator checks are recorded as deferred UAT handoffs above and in `deferred:` frontmatter: real push delivery, live admin/teacher/student flows with real ID tokens, six-target Jitsi joins and builds, clock-tamper/crash-reconnect/late-submit checks, and backstop visual observations. Per the Phases 1–3 precedent these are operator/UAT handoffs and Phase 5 deferrals, not blockers of the phase goal. The one blocking item is the stale test captured in T31, which is an automated fix, not a human check.

### Gaps Summary

One gap blocks sign-off: `scripts/test-firestore-rules.test.js` was not updated when the CR/WR security fixes rewrote `firestore.rules`, so its `node --test` command fails 4/8 with assertions encoding the pre-fix rule shape. The rules code itself is correct and more secure than the stale test expects; the fix is confined to four assertions in the test file. All other must-haves — the five roadmap success criteria, all 19 requirements, all 15 review/UI fix commits, the fail-closed rules, server-only room secret, server-authoritative grading, and the three green automated suites — are verified. Status is therefore `gaps_found`, not `passed`; structured gap details for `/gsd-plan-phase --gaps` are in the `gaps:` frontmatter above. No overrides were applied.

---

_Verified: 2026-11-27T19:52:36Z_
_Verifier: the agent (gsd-verifier)_
