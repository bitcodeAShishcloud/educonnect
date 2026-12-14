---
phase: 08-exam-continuity-cancel-unpublish
fixed_at: 2026-12-13T00:14:34Z
review_path: /home/oncehuman/Ashish/teaching_app/.planning/phases/08-exam-continuity-cancel-unpublish/08-REVIEW.md
iteration: 1
findings_in_scope: 7
fixed: 7
skipped: 0
status: all_fixed
---

# Phase 8: Code Review Fix Report

**Fixed at:** 2026-12-13T00:14:34Z
**Source review:** /home/oncehuman/Ashish/teaching_app/.planning/phases/08-exam-continuity-cancel-unpublish/08-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 7 (WR-01..WR-07; `fix_scope: critical_warning` — the six Info findings IN-01..IN-06 were out of scope and remain in REVIEW.md)
- Fixed: 7
- Skipped: 0

Execution notes: `workflow.use_worktrees` is `false`, so all fixes were applied, verified, and committed (normal commits, hooks on, no `--no-verify`) in the main checkout at `/home/oncehuman/Ashish/teaching_app` — every gate below therefore ran in the main checkout and is reproducible from this tree. One atomic commit per finding, in severity order. This report file itself is intentionally left uncommitted for the orchestrator.

## Fixed Issues

### WR-01: Unpublish attempt guard can be raced by a concurrent first fetch (phantom insert)

**Files modified:** `functions/src/services/examService.js`, `functions/test/exam-attempt-continuity.test.js`
**Commit:** 8a8cc56
**Applied fix:** `ensureAttempt`'s transaction now also reads the exam document — the shared read/write set with `unpublishExam`'s status write — so a racing unpublish forces a conflict/retry whose fresh status decides the outcome. A fresh `draft` (or missing) read aborts the attempt write (`ensureAttempt` returns false and `getExamForStudent` reports 404, undisclosing the draft); a fresh `closed` read still writes, preserving Pitfall-8 close-continuity. An existing attempt still short-circuits untouched. New tests simulate the unpublish landing between the enrollment gates and the attempt transaction (draft → no attempt, 404) and the equivalent close (attempt still recorded). Note: **fixed: requires human verification** of the real Firestore transaction-contention semantics — the unit fake and emulator cannot force the true interleaving, though both suites pass with the shared-read shape.

### WR-02: A post-commit push failure loses notifications forever and aborts cascade continuation

**Files modified:** `functions/src/services/permissionService.js`, `functions/src/services/meetingService.js`, `functions/src/services/examService.js`, `functions/src/routes/adminRoutes.js`, `functions/test/meeting-cancel.test.js`, `functions/test/permission-revoke-cascade.test.js`, `functions/test/examService.test.js`
**Commit:** d742076
**Applied fix:** Every post-commit push is now decoupled from its already-committed transition: failures are caught, logged with their class/meeting/exam ids (`console.error`), and the success result stands. The cascade's `pushCancelledMeetings` attempts each meeting independently, so one failure neither skips the remaining meetings in the pass nor prevents the continuation passes from running. The same guard covers `cancelMeeting`, `setStatus`, `createMeeting`, `publishExam`, and the product-assign route — all sites where the claim had already committed and a retry would be a no-op. New tests throw from the notifier at each named site (cancel, status, publish, 51-meeting cascade) and assert the committed state and caller success.

### WR-03: Cascade silently stops after MAX_CASCADE_PASSES, leaving revoked classes joinable

**Files modified:** `functions/src/services/permissionService.js`, `functions/test/permission-revoke-cascade.test.js`
**Commit:** 8e14935
**Applied fix:** Continuation passes now drain until a pass reports `truncated=false` — no leftover scheduled meetings or published exams — instead of stopping at the old 10-pass ceiling. `MAX_CASCADE_PASSES` is retained (exported) only as a high safety bound (1,000 passes × 50 = 50,000 documents per collection) against a pathological non-progressing loop; a zero-progress pass while still truncated breaks the loop the same way. Both abnormal exits log an error with the target uid, pass count, and exact per-collection transitioned totals accumulated across all passes (`meetings_cancelled`, `exams_unpublished`, `exams_closed`), so an incomplete revoke is visible instead of indistinguishable from a complete one. New test: 601 scheduled meetings (past the old 550 hard stop) all end cancelled with 601 unique pushes and per-pass counts summing to 601.

### WR-04: Desktop-event writer copies joinUrl for every kind, including meeting-cancelled

**Files modified:** `functions/src/services/notificationService.js`, `functions/test/notificationService.test.js`
**Commit:** 2c9be1c
**Applied fix:** Field filtering is now per kind at the service boundary. `EVENT_FIELDS_BY_KIND` gives each kind its persisted allowance — `meeting-cancelled` allows only `kind/classId/meetingId`, so it can never persist `joinUrl` (or `roomName`) however the caller composed the payload; the global `EVENT_FIELD_WHITELIST` remains exported as the union for existing consumers. `notify()` applies the matching per-kind filter (`FCM_FIELDS_BY_KIND`) to the FCM data payload, while unknown kinds keep their existing verbatim FCM delivery and are still never persisted. The cancelled-payload test now smuggles `joinUrl` (not just `roomName`) and asserts it appears in neither the persisted event nor the FCM data.

### WR-05: submitExam stores the raw, unvalidated answers map

**Files modified:** `functions/src/services/examService.js`, `functions/test/examService.test.js`, `functions/test/exam-draft.test.js`
**Commit:** ededfb0
**Applied fix:** `submitExam` persists `projectDraftAnswers(exam, answers)` — the same whitelist drafts use (real question ids, in-range integer options only) — so arbitrary keys, nested objects, oversized values, and non-object bodies never reach the `submissions` document; grading compares only `selected[question.id]` against the server key and every valid correct index survives projection, so marks are unchanged. `listSubmissions` no longer returns `doc.data()` raw: each row is projected field-by-field (`projectSubmission`) with its stored answers re-whitelisted against the exam, so legacy or smuggled fields cannot reach the teacher client. New tests cover a smuggled submit payload and a legacy submission row carrying extra fields.

### WR-06: End button is offered for cancelled meetings, which the server always refuses

**Files modified:** `app/lib/features/admin/on_behalf_screen.dart`, `app/lib/features/teacher/meetings_screen.dart`, `app/test/on_behalf_screen_test.dart`, `app/test/teacher_screens_test.dart`
**Commit:** 2385e1f
**Applied fix:** The End button now renders only when `status != 'cancelled'` in both the admin on-behalf meeting card and the teacher meeting card, matching Start/Cancel and the server's terminal-cancelled 409. Existing on-behalf cancelled tests were extended to assert no End button (initial cancelled state and after a live cancel), and a new teacher widget test asserts a cancelled meeting shows no End while a scheduled one does.

### WR-07: LocalPlatform.start() destroys dedupe state, re-notifying the whole event window

**Files modified:** `app/lib/core/notifications/local_platform.dart`, `app/test/desktop_notifications_test.dart`
**Commit:** 77e2353
**Applied fix:** `LocalPlatform` now tracks the active uid (`_activeUid`), the in-flight start future, and a listen generation. `start(sameUid)` while already listening is a no-op that leaves the subscription and `_seenEventIds` untouched; concurrent starts serialize on the pending future, and a generation check prevents a superseded start from subscribing after an explicit `stop()`. Dedupe state clears only on an actual account switch (inside `_startListening`, via `stop()`) or explicit logout/`stop()`. `isListening`/`activeUid` getters were added for observability. The new test uses hand-rolled `Fake`-based Firestore/notification fakes (with explicit `subtype_of_sealed_class` suppressions for the sealed snapshot/query types): same-uid restart creates no second subscription and a re-delivered event id does not re-notify, while an account switch resubscribes with cleared dedupe and `stop()` resets both.

## Verification

After **each** fix, in the main checkout (see execution notes above):

- `npm --prefix functions test` — green every time (baseline 201/201 → 203 after WR-01 → 206 after WR-02 → 207 after WR-03/WR-04 → 209 after WR-05, unchanged through WR-06/WR-07).
- The relevant emulator suite, one file per `emulators:exec` run (`--only auth,functions,firestore --project demo-educonnect`):
  - WR-01: `exam-read.integration.test.js` — 5/5
  - WR-02: `permission-cascade.integration.test.js` — pass
  - WR-03: `permission-cascade.integration.test.js` — pass
  - WR-04: `notification-events.integration.test.js` — pass
  - WR-05: `exam-submit.integration.test.js` — pass
  - WR-06: `meeting-join.integration.test.js` — 10/10
  - WR-07: `notification-events.integration.test.js` — 1/1
- From `app/`: `flutter analyze` (clean, "No issues found!") and `flutter test` with `/home/oncehuman/flutter-350/bin/flutter` — green every time (baseline 210/210 → 211 after WR-06 → **212/212** after WR-07).

Final state: `npm --prefix functions test` 209/209, `flutter analyze` clean, `flutter test` 212/212, no skipped findings, working tree clean apart from this uncommitted report.

---

_Fixed: 2026-12-13T00:14:34Z_
_Fixer: the agent (gsd-code-fixer)_
_Iteration: 1_
