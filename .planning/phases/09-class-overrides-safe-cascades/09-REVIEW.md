---
phase: 09-class-overrides-safe-cascades
reviewed: 2026-12-13T05:49:23Z
depth: standard
files_reviewed: 26
files_reviewed_list:
  - functions/src/services/classService.js
  - functions/src/services/examService.js
  - functions/src/services/firestoreService.js
  - functions/src/services/meetingService.js
  - functions/src/services/notificationService.js
  - functions/src/services/auditService.js
  - functions/src/routes/adminRoutes.js
  - functions/src/constants/auditActions.js
  - functions/test/class-reassign.test.js
  - functions/test/class-archive.test.js
  - functions/test/class-membership.test.js
  - functions/test/exam-close.test.js
  - functions/test/admin-audit.test.js
  - functions/test/adminRoutes.test.js
  - functions/test/integration/class-overrides.integration.test.js
  - firestore.indexes.json
  - app/lib/core/notifications/local_platform.dart
  - app/lib/features/admin/admin_read_providers.dart
  - app/lib/features/admin/classes_screen.dart
  - app/lib/features/student/home_screen.dart
  - app/lib/features/teacher/roster_screen.dart
  - app/test/admin_classes_products_test.dart
  - app/test/admin_class_overrides_test.dart
  - app/test/desktop_notifications_test.dart
  - app/test/student_home_test.dart
  - app/test/teacher_screens_test.dart
findings:
  critical: 1
  warning: 2
  info: 6
  total: 9
  necessity: 0
status: issues_found
---

# Phase 9: Code Review Report

**Reviewed:** 2026-12-13T05:49:23Z
**Depth:** standard
**Files Reviewed:** 26
**Status:** issues_found

## Summary

I reviewed all 26 Phase 9 files at standard depth. The core contracts are implemented as specified: reassignment claims the class and co-writes one `class.reassign` entry before a bounded drain that cancels scheduled meetings and transfers only draft/published exams (closed exams keep their owner, ongoing meetings are never force-ended, and the old teacher loses access through the existing class-keyed gates, not a new mechanism); membership edits are explicit deltas validated against live users inside a class-only transaction that never reads or writes attempts, drafts or submissions; archive is a claim-once soft marker with a draining cascade that closes only published exams and cancels only scheduled meetings, with the single `class.archive` entry and single `class-archived` notification set guarded by the claim; the archived-class 409 guard is present on create-meeting, create-exam, publish (draft only), membership and reassign. The mirrors agree exactly: `AuditActionCodes` (Dart) equals `AUDIT_ACTIONS` (21 codes, same order), the server `EVENT_KIND_WHITELIST`/`EVENT_FIELDS_BY_KIND`/`FCM_FIELDS_BY_KIND` equal the client `knownDesktopEventKinds` and `desktopEventCopyFor` branches, and the two new copy branches never read a join URL. No credentials or secrets are present in the reviewed files (the Auth emulator `fake-api-key` and the Windows activation GUID are documented non-secrets). The `meetings(class_id,status)` and `exams(class_id,status)` composites are declared and match the archive queries exactly. I read the necessity rubric; no necessity findings were raised.

The defects below are concentrated where the cascade's two halves are not atomic with each other: index coverage for the reassign drain, a claim-vs-drain race, and the unrecoverability of a partial cascade. Note that the Flutter/Dart toolchain is absent in this checkout, so the Dart files were reviewed statically; the Node suites were also not executed here.

## Critical Issues

### CR-01: Reassign exam drain has no matching composite index

**File:** `functions/src/services/classService.js:291-298` (and `firestore.indexes.json:112-127`)
**Issue:** The reassign drain reads exams with three filters in one query: `where('class_id','==',classId)`, `where('teacher_id','==',oldTeacherId)`, `where('status','in',['draft','published'])`. The declared exams composites are `(teacher_id, start_time)`, `(teacher_id, status)` and `(class_id, status)` - none contains `class_id` + `teacher_id` + `status`. Firestore's index merging covers equality filters only; it does not apply to `in` (or `array-contains`) queries, so a deployed project rejects this query with `FAILED_PRECONDITION: The query requires an index`. The emulator auto-serves it, and the Phase 9 index assertion (`functions/test/class-archive.test.js:438-456`) only pins the two 2-field archive indexes, so nothing catches this locally. This is exactly the failure mode the phase's own research flagged as Pitfall 4 and the reason `(class_id,status)` was added - the `teacher_id` filter was introduced later as the drain-termination fix (`09-01-SUMMARY.md`, "Reassign exam drain never terminated at scale") without a matching index. The consequence is worse than the archive case because the claim transaction has already committed when the drain runs: the class is flipped to the new teacher while the old teacher's live exams keep the old owner, and a retry is a same-teacher no-op that never drains (see WR-02).
**Fix:**
```json
{
  "collectionGroup": "exams",
  "queryScope": "COLLECTION",
  "fields": [
    { "fieldPath": "class_id", "order": "ASCENDING" },
    { "fieldPath": "teacher_id", "order": "ASCENDING" },
    { "fieldPath": "status", "order": "ASCENDING" }
  ]
}
```
Add it to `firestore.indexes.json` and extend the index test to assert this shape against the reassign query source (same pattern as `scripts/test-firestore-rules.test.js:148-175`).

## Warnings

### WR-01: Concurrent reassignments can leave exams owned by a teacher who no longer owns the class

**File:** `functions/src/services/classService.js:272-357`
**Issue:** The drain transactions never read the class document, so the claim that authorized them is not re-validated. Trace: reassign 1 (A -> B) commits its claim; before its first drain pass runs, reassign 2 (B -> C) commits its claim and drains (finding no B-owned exams yet); then reassign 1's drain transfers A's draft/published exams to B. Final state: `classes.teacher_id` is C while the exams are owned by B - the exact "split ownership" invariant the reassign route claims to guarantee (`adminRoutes.js:430-434`). B keeps teacher-level access to those exams' results (`listSubmissions`/`listTeacherExams` authorize on `exams.teacher_id`) despite no longer teaching the class. Firestore only aborts a transaction on documents it read, and the drains read no shared document with the claim, so no retry corrects this.
**Fix:** In each reassign drain transaction, re-read `classes/{classId}` and stop the drain (zero counts, `truncated: false`) when `teacher_id !== newTeacherId`. That read conflicts with any later reassign claim, so a superseded drain retries, sees the new owner and aborts instead of transferring stale ownership.

### WR-02: A partial cascade after the claim is unrecoverable, and archive can leave an archived class with joinable meetings and startable exams

**File:** `functions/src/services/classService.js:262-270`, `433-441`, `167-184`
**Issue:** The claim commits before the drain, and the claim is the only idempotency key: if a drain pass throws (transient Firestore error, contention, process death) or the drain stops at the zero-progress/`MAX_CASCADE_PASSES` bound, every retry returns `claimed:false` with zero counts and neither drains nor re-notifies. Consequences:
- Archive: scheduled meetings remain scheduled and published exams remain published in an archived class. `getJoinInfo` (`meetingService.js:208-247`) checks membership and `cancelled` status but not `archived`, so students can still open the room; `getExamForStudent`/`submitExam` have no archived gate, so students can still start a published exam. The `class-archived` push is never sent to students or the teacher.
- Reassign: live exams stay owned by the old teacher permanently - a later reassign is scoped to the new teacher and never picks them up - so the old teacher keeps results access.
- When the bounded drain stops (safety bound / no progress) the route still returns 200 with partial counts, so the admin has no signal (`classService.js:167-184`).
**Fix:** Make the repeat path resumable: on `claimed:false`, if scheduled/published documents still match, continue the same bounded drain (the per-document guards make it idempotent) and push only what was not already done, or persist a `cascade_pending` marker on the class and retry until cleared. At minimum return the `INCOMPLETE` condition in the response instead of a success shape with partial counts.

## Info

### IN-01: Dead parameter on the section error widget

**File:** `app/lib/features/student/home_screen.dart:447-458`
**Issue:** `_SectionError` takes `required this.message` but never reads it - the banner always renders `kStudentHomeErrorCopy`. The call site at line 428 passes `emptyCopy`, which is silently discarded.
**Fix:** Remove the `message` field and its argument, or render it (`ErrorBanner(message: message)` if the empty copy is the intended text).

### IN-02: Archived-class copy and archive-marker parsing duplicated across three Dart files

**File:** `app/lib/features/admin/classes_screen.dart:35-37,154-169`; `app/lib/features/student/home_screen.dart:40-42,63-86`; `app/lib/features/teacher/roster_screen.dart:20-22,36-52`
**Issue:** `kArchivedClassReason` is declared three times and `archived_at` is parsed three times with drifting implementations - the student-home Map branch ignores the `nanoseconds` component that the other two add. A future copy or parsing change must be made in three places or the surfaces disagree.
**Fix:** Move the copy and one `parseArchivedAt` helper into a shared module (e.g. `shared/` or `core/`) and import it from all three screens.

### IN-03: Archive dialog copy overstates access loss

**File:** `app/lib/features/admin/classes_screen.dart:57-62`
**Issue:** `archiveClassDialogBody` says "Teachers and students will lose access to this class", but the implementation deliberately preserves membership and read access: the integration test asserts a student still lists the archived class's meetings (`class-overrides.integration.test.js:588-596`) and `getJoinInfo` still releases an ongoing meeting. Only writes are removed.
**Fix:** Align the copy with behaviour (e.g. "will lose the ability to change this class; existing records stay readable"), or have the UI-SPEC decision recorded if the copy is intentional.

### IN-04: Class creation accepts unvalidated teacher/student ids

**File:** `functions/src/routes/adminRoutes.js:304-350`; `app/lib/features/admin/classes_screen.dart:891-905`
**Issue:** `POST /admin/classes` accepts any non-empty `teacher_id` and any array of string `student_ids` without checking the users documents exist or have the right role - unlike reassign and membership, which validate inside a transaction. A typo creates an orphan class no teacher can see or manage, and the client still posts the teacher id as free text while the rest of the screen uses real account pickers.
**Fix:** Validate teacher/student uids against `users` (exists + role) inside the create transaction, and use the existing teacher/student choice providers in the create form. (Predates Phase 9, but the file is in scope and the inconsistency is now visible.)

### IN-05: A combined batch_name + membership patch audits only the membership counts

**File:** `functions/src/routes/adminRoutes.js:407-423`; `functions/src/services/firestoreService.js:252-259`
**Issue:** When a patch carries `batch_name` and `add_student_ids`/`remove_student_ids` together, both are written but the audit action is `class.students` with `{students_added, students_removed}` only - the batch rename leaves no audit trail.
**Fix:** Either reject mixed patches (422) or include the changed field names in the audit summary for a mixed patch.

### IN-06: Missing regression coverage for the reassign drain scoping and claim concurrency

**File:** `functions/test/class-reassign.test.js:232-514`
**Issue:** The drain's `teacher_id == oldTeacherId` filter was added to fix non-termination, but no test seeds a mixed-owner class (an exam in the class already owned by another teacher) to pin that behaviour, and there is no concurrent-claim test for reassign although archive has one (`class-archive.test.js:689-739`). A regression here is invisible: the 120/120 test passes with a status-only filter replacement only by hitting the safety bound.
**Fix:** Add a case with one exam owned by a third teacher in the class (asserted untouched and the drain terminating in one pass) and a `Promise.all` double-reassign case asserting one `class.reassign` audit row and one pair of teacher pushes.

---

_Reviewed: 2026-12-13T05:49:23Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
