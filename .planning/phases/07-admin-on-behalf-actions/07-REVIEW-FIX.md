---
phase: 07-admin-on-behalf-actions
fixed_at: 2026-12-12T10:12:18Z
review_path: .planning/phases/07-admin-on-behalf-actions/07-REVIEW.md
iteration: 1
findings_in_scope: 6
fixed: 6
skipped: 0
status: all_fixed
---

# Phase 07: Code Review Fix Report

**Fixed at:** 2026-12-12T10:12:18Z
**Source review:** `.planning/phases/07-admin-on-behalf-actions/07-REVIEW.md`
**Iteration:** 1
**Scope:** `critical_warning` (WR-01..WR-06; no critical findings, no necessity findings)

**Summary:**
- Findings in scope: 6
- Fixed: 6
- Skipped: 0

## Fixed Issues

### WR-01: Publishing a closed exam silently reopens it

**Files modified:** `functions/src/services/examService.js`, `functions/test/exam-close.test.js`
**Commit:** `f575cba`
**Applied fix:** `publishExam` now makes the lifecycle explicit: `published` stays an idempotent no-op, and any status other than `draft` (including `closed`) is rejected with 409 `INVALID_STATUS` before a write. A closed exam keeps its `closed_at`, stays hidden from student read/save paths, and cannot accumulate a second `exam.close` audit row. A unit test closes, attempts to publish (rejected), and re-closes while asserting the status, `closed_at` identity, audit count and notifier count are unchanged.
**Status:** fixed

### WR-02: A newly created meeting renders twice

**Files modified:** `app/lib/features/admin/on_behalf_screen.dart`, `app/test/on_behalf_screen_test.dart`
**Commit:** `783de14`
**Applied fix:** The meetings section de-duplicates the merged list by `meetingId` (local create echo first, then the invalidated provider's stored rows), so the same meeting can never render two cards with duplicated action keys. A widget test now stubs the create response with a meeting the refetched list also contains and asserts exactly one start button for it.
**Status:** fixed

### WR-03: Every 404 is reported as "teacher no longer exists" and clears the selection

**Files modified:** `functions/src/middleware.js`, `app/lib/features/admin/on_behalf_screen.dart`, `functions/test/on-behalf-meetings.test.js`, `functions/test/on-behalf-exams.test.js`, `app/test/on_behalf_screen_test.dart`
**Commit:** `29cda29`
**Applied fix:** `resolveActionContext` now throws 404 `TARGET_NOT_FOUND` for a missing teacher profile, distinct from the `NOT_FOUND` used for a missing class/meeting/exam. Both client handlers (`_handleActionError`, `_handleExamError`) clear `actingAsProvider` and show the teacher-gone copy only for `TARGET_NOT_FOUND`; any other 404 shows the new `kOnBehalfItemGoneCopy` with a Retry and keeps the picker/session intact. Server and widget tests cover both branches.
**Status:** fixed

### WR-04: A "complete" question can point its correct answer at an empty option

**Files modified:** `functions/src/services/examService.js`, `app/lib/features/teacher/exam_composer.dart`, `functions/test/on-behalf-exams.test.js`, `app/test/teacher_exams_test.dart`
**Commit:** `9c44898`
**Applied fix:** `validateQuestions` requires at least two non-empty options and the selected correct option to be non-empty; `BuilderQuestion.isComplete` rejects a selected option whose text is blank. Tests cover the server 422 and the client completeness rule.
**Status:** fixed

### WR-05: total_marks is trusted from the request instead of derived from the questions

**Files modified:** `functions/src/services/examService.js`, `functions/test/on-behalf-exams.test.js`
**Commit:** `fad0306`
**Applied fix:** `createExam` no longer reads or validates `total_marks` from the body; it derives the stored total from the server-validated question set (`questions.reduce((sum, q) => sum + q.marks, 0)`), so the advertised total always matches the maximum achievable score used by grading. A route test posts a bogus body total and asserts the stored value is the question sum.
**Status:** fixed

### WR-06: Duplicate question ids are accepted and corrupt grading

**Files modified:** `functions/src/services/examService.js`, `functions/test/on-behalf-exams.test.js`
**Commit:** `95f7570`
**Applied fix:** `validateQuestions` tracks ids in a `Set` while mapping and rejects a repeated id with 422 `INVALID_QUESTION`, so grading and the draft projection can no longer collapse two questions onto one selected answer. A route test posts two questions sharing an id and asserts the rejection with no exam or audit write.
**Status:** fixed

## Verification

Run from the main working tree (`/home/oncehuman/Ashish/teaching_app`; `workflow.use_worktrees` is `false` in this project's config, so no isolated worktree was used and the numbers below are reproducible from this checkout).

| Check | Result |
|-------|--------|
| `npm --prefix functions test` | 164 tests, 164 pass, 0 fail (baseline 160 + 4 new regression tests) |
| Emulator: `on-behalf-exams.integration.test.js` (own `emulators:exec` session) | 1 test, 1 pass, 0 fail |
| Emulator: `exam-teacher.integration.test.js` (own `emulators:exec` session) | 5 tests, 5 pass, 0 fail |
| Emulator: `permissions.integration.test.js` (own `emulators:exec` session) | 6 tests, 6 pass, 0 fail |
| Emulator: `on-behalf.integration.test.js` (own `emulators:exec` session) | 4 tests, 4 pass, 0 fail |
| `flutter analyze` (app/, Flutter 3.50) | No issues found |
| `flutter test` (app/) | 200 tests, all passed (baseline 197 + 3 new regression tests) |

---

_Fixed: 2026-12-12T10:12:18Z_
_Fixer: the agent (gsd-code-fixer)_
_Iteration: 1_
