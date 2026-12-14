---
phase: 08-exam-continuity-cancel-unpublish
reviewed: 2026-12-12T16:54:05Z
depth: standard
files_reviewed: 25
files_reviewed_list:
  - functions/src/services/examService.js
  - functions/src/services/meetingService.js
  - functions/src/services/permissionService.js
  - functions/src/services/auditService.js
  - functions/src/services/notificationService.js
  - functions/src/routes/adminRoutes.js
  - functions/src/constants/auditActions.js
  - functions/test/exam-attempt-continuity.test.js
  - functions/test/exam-close.test.js
  - functions/test/exam-draft.test.js
  - functions/test/meeting-cancel.test.js
  - functions/test/notificationService.test.js
  - functions/test/permission-revoke-cascade.test.js
  - functions/test/integration/meeting-join.integration.test.js
  - functions/test/integration/on-behalf-exams.integration.test.js
  - functions/test/integration/permission-cascade.integration.test.js
  - functions/test/integration/permissions.integration.test.js
  - firestore.rules
  - firestore.indexes.json
  - app/lib/core/notifications/local_platform.dart
  - app/lib/features/admin/admin_read_providers.dart
  - app/lib/features/admin/on_behalf_screen.dart
  - app/lib/features/student/home_screen.dart
  - app/lib/features/student/meeting_screen.dart
  - app/lib/features/teacher/meetings_screen.dart
findings:
  critical: 0
  warning: 7
  info: 6
  total: 13
  necessity: 0
status: issues_found
---

# Phase 8: Code Review Report

**Reviewed:** 2026-12-12T16:54:05Z
**Depth:** standard
**Files Reviewed:** 25
**Status:** issues_found

## Summary

Adversarial standard-depth review of the Phase 8 exam-continuity / meeting-cancel / permission-cascade slice. The headline invariants largely hold under tracing: attempt records are write-once with `deadline = started_at + duration_minutes + 60s` (`functions/src/services/examService.js:65,71-96`) and are never re-stamped on refetch; closed-exam read/draft/submit acceptance is gated on a live recorded attempt (`examService.js:254-271,300-310,374-394`); a cancelled meeting refuses the join route with 409 `MEETING_CANCELLED` after the membership check and with no room field (`functions/src/services/meetingService.js:202-211`), and both cancel push sites send only `{kind, classId, meetingId}` (`meetingService.js:485-489`, `functions/src/services/permissionService.js:217`); the revoke cascade fires only on a stored `true -> false` transition (`permissionService.js:254`), performs every read before any write in each pass (`readCascade` at `:97-136` completes before the user update at `:268-286`), writes no deletes anywhere, and `setPermissions` still resolves to the merged map (`:290`, returned verbatim by `adminRoutes.js:518-519`). The four mirrors agree exactly: `EVENT_KIND_WHITELIST` (`notificationService.js:85-93`) == `knownDesktopEventKinds` (`local_platform.dart:32-38`), `statusChipLabel('cancelled')` (`meetings_screen.dart:97-98`), and `AuditActionCodes` (`admin_read_providers.dart:87-127`) == `AUDIT_ACTIONS` (17 codes, same order, `auditActions.js:7-25`). The desktop cancelled-copy branch never reads `joinUrl` (`local_platform.dart:65-72`), `exam_attempts` is deny-all for clients (`firestore.rules:97-99`), and composite indexes back the cascade equality queries (`firestore.indexes.json:96-111`). All 65 in-scope unit tests pass (executed); the four integration suites are emulator-only and were reviewed statically, not executed. The necessity rubric was read; no necessity findings are raised. The defects below are concentrated in failure/race handling around the new transitions: a phantom-insert race in unpublish, post-commit push failures that silently lose notifications and abort cascade continuation, and a cascade bound that can leave a revoke silently incomplete.

## Warnings

### WR-01: Unpublish attempt guard can be raced by a concurrent first fetch (phantom insert)

**File:** `functions/src/services/examService.js:784-795`
**Issue:** `unpublishExam` protects the draft transition with a transaction query `exam_attempts.where('exam_id','==',examId).limit(1)` at `:784-786`, on the stated assumption (`:782-783`) that the query read pessimistically locks the collection so "no attempt can be created between this check and the status write." But `ensureAttempt` (`:79-96`) opens its own transaction that reads **only** the attempt document — it never reads the exam document that unpublish writes. The two transactions therefore share no read/write document to force a conflict or retry: a student fetch that passed the published/enrollment/window gates at `getExamForStudent:308-326` and then loses the race can commit a brand-new attempt document after unpublish's query has already returned empty. Both transactions commit, producing the exact state the guard exists to prevent — a draft exam with a live attempt (`examService.js:748-754` names this hazard) — and the attempt-first paths then let that student read, autosave and submit+be graded on an exam the teacher believes is withdrawn to draft, until the attempt deadline.
**Fix:** Give the two transactions a shared read. In `ensureAttempt`'s transaction, also `tx.get` the exam document; if the fresh read shows `status === 'draft'`, abort without writing the attempt (a `closed` fresh read still writes, preserving the deliberate close-continuity/Pitfall-8 behavior). The conflicting exam write then forces a retry whose fresh status decides correctly for both close and unpublish.

### WR-02: A post-commit push failure loses notifications forever and aborts cascade continuation

**File:** `functions/src/services/permissionService.js:293`
**Issue:** Post-commit side effects are awaited with no error handling, so a transient FCM/Firestore failure turns an already-committed transition into a 500 whose retry is a silent no-op. In the cascade, `await pushCancelledMeetings(cancelledMeetings)` at `:293` runs **before** the bounded continuation loop (`:298-311`): if the first pass's pushes throw (and `pushCancelledMeetings` at `:211-219` aborts on the first failing meeting, skipping the rest), the exception escapes, passes 2+ never run, and any meetings beyond the first 50 stay `scheduled`. The admin's retry PATCH is now `false -> false`, so `revoked` is empty (`:254`) and the cascade can never re-fire — the revoke is permanently incomplete with no signal beyond the original 500. The same shape exists in `cancelMeeting` (`meetingService.js:481-490`: notify throws after the cancelled commit; the idempotent retry returns 200 `claimed:false` and never re-pushes, so students are never told) and `publishExam` (`examService.js:677-682`).
**Fix:** Decouple push success from the committed transition: wrap each post-commit push phase in try/catch, log the failure with meeting ids, and still return the success result (and, for the cascade, still run the continuation passes). Long-term, record pending pushes for retry instead of relying on claim-winner-only sends.

### WR-03: Cascade silently stops after MAX_CASCADE_PASSES, leaving revoked classes joinable

**File:** `functions/src/services/permissionService.js:298-311`
**Issue:** Continuation is capped at `MAX_CASCADE_PASSES = 10` (`:41`) on top of the first pass, i.e. at most 11 × 50 = 550 meetings and 550 exams per revoke. When the bound is hit, the `while (truncated && passes < MAX_CASCADE_PASSES)` loop simply exits and `setPermissions` returns the merged permissions map as a plain 200 (`:313`) — no log, no audit marker, no incomplete signal. Leftover `scheduled` meetings for a teacher whose `scheduleClasses` was revoked remain fully joinable, because `getJoinInfo` authorizes on class membership/ownership only and never consults the permission map (`meetingService.js:196-204`). The revoke therefore silently fails at exactly the scale (a prolific teacher) where it matters most.
**Fix:** At minimum, emit a structured server log/metric (and ideally a follow-up audit or retryable failure) when the loop exits with `truncated` still true, so an incomplete revoke is visible instead of indistinguishable from a complete one. Prefer continuing until drained with progress persistence over a silent hard stop.

### WR-04: Desktop-event writer copies joinUrl for every kind, including meeting-cancelled

**File:** `functions/src/services/notificationService.js:73-79`
**Issue:** `persistDesktopEvent` applies one global field whitelist (`EVENT_FIELD_WHITELIST`, including `joinUrl`) to every kind (`:120-125`), and `notify` forwards the caller payload verbatim to FCM (`:143`). The "cancelled is secret-free" invariant therefore rests entirely on caller discipline: both current cancel callers are clean, but any future (or mistaken) `meeting-cancelled` payload carrying `joinUrl` would persist the room bearer URL into the client-readable `notification_events` collection (readable by every listed recipient per `firestore.rules:105-108`) and onto devices. The existing test only smuggles `roomName` — a non-whitelisted field — into a cancelled payload (`functions/test/notificationService.test.js:379-388`), so it cannot catch a `joinUrl` leak.
**Fix:** Make the field filter per-kind: e.g. `meeting-cancelled` allows only `kind/classId/meetingId`, and apply the same per-kind filter to the FCM `data` payload in `notify`, so the secret-free guarantee is enforced at the service boundary rather than by convention at call sites. Add a test smuggling `joinUrl` (not just `roomName`) in a cancelled payload.

### WR-05: submitExam stores the raw, unvalidated answers map

**File:** `functions/src/services/examService.js:399-413`
**Issue:** Drafts are persisted through the strict `projectDraftAnswers` whitelist (`:215-232`, used at `:276`), whose comment cites T-04-18 for keeping client-smuggled fields out of storage. `submitExam` instead stores the request's `answers` verbatim (`selected = answers ?? {}` at `:399`, persisted at `:410`) — arbitrary keys, nested objects, and oversized values from the body land in the `submissions` document, which `listSubmissions` then returns raw (`:828`, `doc.data()` unprojected) to the teacher client. Grading is unaffected (marks come from the server key at `:400-404`), but a student controls the shape/size of a server-stored, teacher-rendered document, and a non-object `answers` (array/string) is also persisted as-is.
**Fix:** Store `projectDraftAnswers(exam, answers)` (grading compares only `selected[question.id]`, so marks are unchanged), and project submission reads field-by-field in `listSubmissions` instead of returning `doc.data()`.

### WR-06: End button is offered for cancelled meetings, which the server always refuses

**File:** `app/lib/features/admin/on_behalf_screen.dart:1083-1089`
**Issue:** In `_meetingCard`, the Start button is correctly hidden for `cancelled` (`:1062`), but the End button (`:1083-1089`) is rendered unconditionally. Tapping it PATCHes `status: 'ended'` on a terminal cancelled meeting, which `setStatus` always refuses with 409 (`meetingService.js:338-341`), surfacing only the generic action-error copy. The teacher screen has the identical defect: End is always enabled (`meetings_screen.dart:287-291`) even when the chip already reads `cancelled` via `statusChipLabel`.
**Fix:** Render End only when `status != 'cancelled'` in both cards (in `on_behalf_screen.dart` move it inside the existing `status != 'cancelled'` guard at `:1062`; in `meetings_screen.dart` apply the same guard around `:287-291`).

### WR-07: LocalPlatform.start() destroys dedupe state, re-notifying the whole event window

**File:** `app/lib/core/notifications/local_platform.dart:131-134`
**Issue:** `start(uid)` unconditionally calls `await stop()` (`:133`), and `stop()` clears `_seenEventIds` (`:206-210`, documented as logout/account-switch semantics at `notification_service.dart:62-64`). `start` is reachable from two facade entry points that can both fire within one sign-in (`register` at `notification_service.dart:47` and `startDesktopListener` at `:59`). The second `start()` for the same uid wipes the dedupe set, the fresh snapshot re-delivers up to `_eventWindow` (25) existing events, and every one is presented again as a new local notification — the exact duplicate-notification failure `_seenEventIds` exists to prevent (`:176-180`).
**Fix:** Track the active uid in `LocalPlatform` and make `start(sameUid)` a no-op while already listening; only clear dedupe state on an actual uid change or explicit `unregister`. Keep `stop()`'s clearing for logout, but do not route same-account restarts through it.

## Info

### IN-01: Retry closures capture stale arguments and can never succeed on deterministic 409s

**File:** `app/lib/features/admin/on_behalf_screen.dart:691-698`
**Issue:** The `EXAM_HAS_ATTEMPTS` branch installs `_unpublishExam` (same teacher uid, same exam) as its own retry (`:696`) — that call provably returns the same 409 while any attempt exists, so the Retry button is futile. The same pattern recurs in `_publishExam`/`_closeExam`/`_unpublishExam` error paths (`:547,619,700`): retries re-run with the captured `teacherUid`, so a `TARGET_MISMATCH` 409 (wrong picker) can never succeed on retry either.
**Fix:** Set `_examRetry = null` for `EXAM_HAS_ATTEMPTS` and `TARGET_MISMATCH` (deterministic refusals), or rebuild the retry from current selection state instead of captured arguments.

### IN-02: Attempt paths trust the deadline field without verifying attempt identity; a corrupt deadline 500s

**File:** `functions/src/services/examService.js:304`
**Issue:** All three attempt-first paths check only `toMillis(attemptSnap.data().deadline)` (`:259`, `:304`, `:375-376`) without verifying the attempt document's `student_id`/`exam_id` — unlike the submission replay check at `:361-363`, which fails closed on a mismatched document. A corrupt/missing `deadline` makes `toMillis` throw an uncaught `TypeError` (`functions/src/utils/time.js:15-23`), surfacing as a generic 500 instead of a fail-closed denial. The deterministic document id limits this to corrupt/out-of-band-written documents, but the server-side write path is the only writer, so the check costs nothing.
**Fix:** Verify `student_id === uid && exam_id === examId` on the attempt snapshot (mirroring `:361-363`), and treat an unreadable deadline as "not live" rather than propagating the `TypeError`.

### IN-03: closeExam audits unconditionally, unlike publish/cancel which audit admin actions only

**File:** `functions/src/services/examService.js:730-742`
**Issue:** `closeExam` co-writes an `exam.close` audit entry for every actor, while `publishExam` (`:652-666`), `createExam` (`:593-608`), `cancelMeeting` (`meetingService.js:461-476`) and `setStatus` (`meetingService.js:354-368`) write on-behalf audit rows only for admins. A teacher closing their own exam therefore produces an audit row attributed `on_behalf_of` themselves, inconsistent with every sibling action and noisy in the admin audit filter.
**Fix:** Either gate the `recordWithin` on `ctx.actorRole === 'admin'` for consistency, or — if always-auditing closes is deliberate — say so in the Phase 7 audit-shape comment so the asymmetry is a decision, not drift.

### IN-04: Identical toFirestoreTimestamp helper duplicated across two services

**File:** `functions/src/services/examService.js:100-118`
**Issue:** `toFirestoreTimestamp` is copy-pasted verbatim in `meetingService.js:61-79` (same Timestamp/number/ISO-string acceptance, same error codes except the field name). Two copies of a validation helper will drift independently (e.g. bounds checks added to one path only).
**Fix:** Extract to `functions/src/utils/time.js` (or a shared validation util) parameterized by field name/error code, and import it in both services.

### IN-05: Teacher meetings list merges local creates with the server list without dedupe

**File:** `app/lib/features/teacher/meetings_screen.dart:345-346`
**Issue:** The meetings list renders `[..._created, ...stored]` with no de-duplication, while the on-behalf screen explicitly dedupes by `meetingId` for the identical merge (`on_behalf_screen.dart:1159-1163`, comment WR-02). After any `teacherMeetingsProvider` refetch (e.g. the error-retry invalidate at `meetings_screen.dart:340`) that includes a locally created meeting, the same meeting renders twice.
**Fix:** Apply the same `seen`-set dedupe by `meetingId` as `on_behalf_screen.dart:1159-1163` (or invalidate the provider after create and drop `_created`).

### IN-06: Cascade continuation passes act on stale revocation state without rechecking permissions

**File:** `functions/src/services/permissionService.js:298-311`
**Issue:** `cascadeRevoked` is captured from the first transaction (`:289`) and reused for every follow-up pass (`:304`) without re-reading the user document. If an admin re-grants `scheduleClasses`/`createExams` in the window between passes (plausible while post-commit pushes for up to 50 meetings are in flight), the remaining passes still cancel/draft/close the now-regranted teacher's content and push cancellations for it.
**Fix:** Re-read the user document inside the first continuation transaction and abort the remaining passes if the relevant flags are no longer revoked; the read is cheap relative to the pass queries already issued.

---

_Reviewed: 2026-12-12T16:54:05Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
