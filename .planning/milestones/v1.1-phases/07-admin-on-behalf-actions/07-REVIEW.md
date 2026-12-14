---
phase: 07-admin-on-behalf-actions
reviewed: 2026-12-12T09:40:26Z
depth: standard
files_reviewed: 22
files_reviewed_list:
  - app/lib/features/admin/acting_as_provider.dart
  - app/lib/features/admin/admin_read_providers.dart
  - app/lib/features/admin/all_results_providers.dart
  - app/lib/features/admin/all_results_screen.dart
  - app/lib/features/admin/audit_log_screen.dart
  - app/lib/features/admin/on_behalf_providers.dart
  - app/lib/features/admin/on_behalf_screen.dart
  - app/lib/features/admin/overview_screen.dart
  - app/lib/features/teacher/exam_builder_screen.dart
  - app/lib/features/teacher/exam_composer.dart
  - app/lib/features/teacher/meeting_composer.dart
  - app/lib/features/teacher/meetings_screen.dart
  - functions/src/constants/auditActions.js
  - functions/src/middleware.js
  - functions/src/routes/adminRoutes.js
  - functions/src/routes/teacherRoutes.js
  - functions/src/services/auditService.js
  - functions/src/services/examService.js
  - functions/src/services/meetingService.js
  - functions/test/on-behalf-meetings.test.js
  - functions/test/on-behalf-exams.test.js
  - functions/test/exam-close.test.js
findings:
  critical: 0
  warning: 6
  info: 8
  total: 14
  necessity: 0
status: issues_found
---

# Phase 07: Code Review Report

**Reviewed:** 2026-12-12T09:40:26Z
**Depth:** standard
**Files Reviewed:** 22
**Status:** issues_found

## Summary

Reviewed all 22 Phase 7 files against the focus list: subject-derived attribution, body-target mismatch 409s, class-teacher consistency, admin bypass without silent attribution, `on_behalf_of` projection, the in-window close guard, picker/session separation, meeting metadata projection, idempotent claims, the audit summary whitelist, and credentials.

The core on-behalf design holds up. `resolveActionContext` derives identity only from `req.caller` (fresh profile read), never the body; ownership is written to `ctx.teacherUid`; every admin mutation co-writes exactly one audit entry inside the same transaction with `on_behalf_of` read from the subject document; mismatch and class-ownership checks abort before any write; the meeting metadata projection carries `teacher_id` and no room secret; the audit summary allow-list covers the five new actions; the in-window close guard is server-clock based and tested; and I found no credentials or secret material in the reviewed files. The 30 Node unit tests in scope pass when run.

The defects below are lifecycle and client-state reconciliation gaps rather than authorization holes: a closed exam can be silently reopened, the on-behalf meeting list double-renders a newly created row, every 404 is misread as "teacher gone", and the shared composers have validation and draft-tracking gaps. The Flutter toolchain was not available in this review environment, so Dart findings come from source reading, not `flutter analyze`.

## Warnings

### WR-01: Publishing a closed exam silently reopens it

**File:** `functions/src/services/examService.js:535-538` (publish), `functions/src/services/examService.js:601-607` (close)

**Issue:** `publishExam` treats only `published` as a repeat. Every other status, including `closed`, falls through to `tx.update(ref, { status: 'published' })`. Phase 7 declares close a terminal transition (`draft -> published -> closed`), but a publish after close reopens the exam, leaves the stale `closed_at`, re-exposes it through `getExamForStudent`/`saveDraft` (which gate only on `status === 'published'`), and allows a second `exam.close` audit row. I proved this with a throwaway unit test against the real service: close -> publish -> `status: 'published'` with `closed_at` still set -> close -> two `exam.close` entries.

**Fix:** Make the lifecycle explicit instead of treating "not published" as publishable:

```js
if (exam.status === 'published') {
  return { claimed: false, classId: exam.class_id };
}
if (exam.status !== 'draft') {
  throw new ApiError('INVALID_STATUS', 409, 'only a draft exam can be published');
}
tx.update(ref, { status: 'published' });
```

Add a unit test for publish-after-close.

### WR-02: A newly created meeting renders twice

**File:** `app/lib/features/admin/on_behalf_screen.dart:281-287`, `app/lib/features/admin/on_behalf_screen.dart:952-955`

**Issue:** `_scheduleMeeting` appends the create response to `_createdMeetings` and then invalidates `onBehalfMeetingsProvider(teacherUid)`. When the refetch completes, the same meeting exists in both `_createdMeetings` and `stored`, so `[..._createdMeetings.where(...), ...stored]` renders two cards for one meeting (with duplicated start/end action keys). The widget test does not catch it because its stub returns a static meetings body that never includes the created row.

**Fix:** De-duplicate by meeting id when merging, or drop the local echo and rely on the invalidated provider:

```dart
final seen = <String>{};
final meetings = <TeacherMeeting>[
  ..._createdMeetings.where((m) => m.teacherId == uid),
  ...stored,
].where((m) => seen.add(m.meetingId)).toList();
```

### WR-03: Every 404 is reported as "teacher no longer exists" and clears the selection

**File:** `app/lib/features/admin/on_behalf_screen.dart:240-247` (`_handleActionError`), `app/lib/features/admin/on_behalf_screen.dart:358-365` (`_handleExamError`)

**Issue:** The server uses 404 `NOT_FOUND` for a missing teacher (`functions/src/middleware.js:189`) but also for a missing class (`functions/src/services/meetingService.js:123`, `functions/src/services/examService.js:468`) and a missing meeting/exam (`functions/src/services/meetingService.js:306`, `functions/src/services/examService.js:531`, `:597`). The client maps any 404 to `kOnBehalfTeacherGoneCopy`, clears `actingAsProvider` and hides both sections. A typo in the class id, or a meeting deleted by another admin, therefore wipes the teacher selection and the admin's form context while claiming the teacher is gone.

**Fix:** Only clear the selection when the target resolution itself failed. Either give the target read a distinct code (e.g. `TARGET_NOT_FOUND` in `resolveActionContext`) and branch on `error.code`, or keep the selection for action 404s and show a retryable "this item no longer exists" message.

### WR-04: A "complete" question can point its correct answer at an empty option

**File:** `app/lib/features/teacher/exam_composer.dart:40-49`, `functions/src/services/examService.js:350-359`

**Issue:** `BuilderQuestion.isComplete` requires only two non-empty options and `answerIndex < options.length`. With options `['A', 'B', '']`, an answer of 3 (1-based) is "complete". The server's `validateQuestions` has the same gap: it accepts any string option (including empty) and only bounds the index. The exam is then created with an invisible correct option that students cannot meaningfully choose.

**Fix:** Require the selected option to be non-empty on both sides.

```dart
final index = answerIndex;
if (index == null || index < 0 || index >= options.length) return false;
if (options[index].trim().isEmpty) return false;
```

```js
if (!options[answer].trim()) {
  throw new ApiError('INVALID_QUESTION', 422, `question ${index} correct option must not be empty`);
}
```

### WR-05: total_marks is trusted from the request instead of derived from the questions

**File:** `functions/src/services/examService.js:434-436`, `functions/src/services/examService.js:455`

**Issue:** The client sends `total_marks` and the server stores it without comparing it to the sum of question marks, even though grading (`submitExam`) uses the per-question marks. A teacher, or an admin on behalf, can persist an exam whose advertised total disagrees with the maximum achievable score, so student-facing totals and `marks_obtained` can contradict each other. This predates Phase 7 but lives in a reviewed file.

**Fix:** Derive it from the validated question set and either reject a mismatch or ignore the body value:

```js
const questions = validateQuestions(body.questions);
const totalMarks = questions.reduce((sum, question) => sum + question.marks, 0);
```

### WR-06: Duplicate question ids are accepted and corrupt grading

**File:** `functions/src/services/examService.js:335-371` (validation), `functions/src/services/examService.js:309-314` (grading), `functions/src/services/examService.js:173-190` (draft projection)

**Issue:** `validateQuestions` never checks id uniqueness. `submitExam` grades by reducing over `exam.questions` and reading `selected[question.id]`, so two questions sharing an id both score from the same selected answer; `projectDraftAnswers` also collapses them into one map entry. A crafted create request therefore produces an exam whose marks are double-counted from one answer.

**Fix:** Track ids while mapping and reject a repeat:

```js
const ids = new Set();
// inside the map:
if (ids.has(id)) throw new ApiError('INVALID_QUESTION', 422, `question ${index} duplicates id '${id}'`);
ids.add(id);
```

## Info

### IN-01: closeExam writes an audit entry even for a non-admin context

**File:** `functions/src/services/examService.js:624-636`

**Issue:** Meeting create/status and exam create/publish all audit only when `ctx.actorRole === 'admin'`, but close records unconditionally with `on_behalf_of: exam.teacher_id`. No teacher close route exists today, so it is unreachable; if one is added, a teacher's own close would be logged "on behalf of self" and contradict the Phase 7 decision to leave teacher self-actions unaudited.

**Fix:** Wrap the `recordWithin` in `if (ctx.actorRole === 'admin')`, matching the other Phase 7 mutations.

### IN-02: buildEntry does not validate onBehalfOf

**File:** `functions/src/services/auditService.js:187`

**Issue:** `action`, `targetType`, `targetId` and `outcome` are validated, but `onBehalfOf` is stored as-is. A non-string value would be persisted, and the Dart projection drops it (`text()` returns null for non-strings), producing an attributed action whose attribution disappears from the UI.

**Fix:** Validate it like `targetId`: when provided, it must be a non-empty string.

### IN-03: Dead code in the shared exam composer

**File:** `app/lib/features/teacher/exam_composer.dart:125`, `:129-130`, `:138-140`

**Issue:** `_QuestionInput.oldOptions` is never written to, and `_QuestionInput.addOption()` is never called (the widget goes through `ExamComposerController.addOption`). Both are leftovers that suggest an abandoned option-removal feature.

**Fix:** Delete `oldOptions`, its dispose loop, and the unused `addOption()` method.

### IN-04: Draft guard misses option/marks-only edits

**File:** `app/lib/features/teacher/exam_composer.dart:246-250`

**Issue:** `hasContent` only inspects the title, class id, question text and answer index. If the admin types only an option or marks, the guard stays false and switching teachers discards that content without the "Switch teacher?" confirmation.

**Fix:** Include option and marks text:

```dart
_questions.any((q) =>
    q.text.text.trim().isNotEmpty ||
    q.answer.text.trim().isNotEmpty ||
    q.marks.text.trim().isNotEmpty ||
    q.options.any((o) => o.text.trim().isNotEmpty));
```

### IN-05: Teacher exam list is left stale after create/publish

**File:** `app/lib/features/teacher/exam_builder_screen.dart:134-213`, `app/lib/features/teacher/exam_builder_screen.dart:285-330`

**Issue:** Neither `_createDraft` nor `_publish` invalidates `teacherExamsProvider`, and `_draftCard` always renders a const 'draft' chip. After a successful publish the screen still claims draft, offers Publish again, and the list shows no new state until an unrelated reload.

**Fix:** Invalidate `teacherExamsProvider` after both mutations and reset `_examId` (or track the returned status) after a successful publish.

### IN-06: setState after await without a mounted check

**File:** `app/lib/features/admin/audit_log_screen.dart:160-163`

**Issue:** The date button awaits the date picker and then calls `onChanged` (a parent `setState`) with no `mounted` check. If the screen leaves the tree while the picker is open, the callback throws.

**Fix:** `if (picked != null && mounted) onChanged(picked);`

### IN-07: Meeting status 403 is not mapped to permission copy

**File:** `app/lib/features/teacher/meetings_screen.dart:193-200`

**Issue:** `_setStatus` handles `TOKEN_STALE` but not a 403 `PERMISSION_REQUIRED` (for example `scheduleClasses` revoked while the screen is open): it shows generic copy and does not invalidate `callerProvider`, so Start class stays enabled. `_schedule` in the same file does map it.

**Fix:** Mirror `_schedule`: call `handlePermissionDenied(ref.invalidate, error)` before `handleStaleSession`.

### IN-08: Meeting composer silently substitutes a hardcoded timestamp

**File:** `app/lib/features/teacher/meeting_composer.dart:10`, `app/lib/features/teacher/meeting_composer.dart:116-123`

**Issue:** `kDefaultMeetingTime` (1_800_000_000_000, Jan 2027) is both the field prefill and the fallback for unparsable text. Clearing or mistyping the field persists a guessed `scheduled_time` with no validation feedback (nothing in the UI displays it, so the wrong value is invisible). Pre-existing behavior moved into the shared composer.

**Fix:** Validate the field instead of guessing: disable submit when it is non-numeric, or show the same inline error style used for empty title/class, and never send a fallback timestamp.

---

_Reviewed: 2026-12-12T09:40:26Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
