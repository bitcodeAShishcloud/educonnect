---
phase: 09-class-overrides-safe-cascades
fixed_at: 2026-12-13T11:55:00Z
review_path: .planning/phases/09-class-overrides-safe-cascades/09-REVIEW.md
iteration: 1
findings_in_scope: 3
fixed: 3
skipped: 0
status: all_fixed
---

# Phase 09: Code Review Fix Report

**Fixed at:** 2026-12-13T11:55:00Z
**Source review:** `.planning/phases/09-class-overrides-safe-cascades/09-REVIEW.md`
**Iteration:** 1

**Summary:**
- Findings in scope: 3 (CR-01, WR-01, WR-02)
- Fixed: 3
- Skipped: 0

## Fixed Issues

### CR-01: Reassign exam drain has no matching composite index

**Files modified:** `firestore.indexes.json`, `functions/test/class-archive.test.js`
**Commit:** `2fb1a69`
**Applied fix:** Declared the `exams(class_id ASC, teacher_id ASC, status ASC)` composite. The existing index test now parses `firestore.indexes.json`, asserts that exact three-field shape, and ties it to the reassign drain query in `classService.js` (the `class_id` + `teacher_id` + `status in [...]` chain) so a changed query cannot leave a stale index claiming coverage.

### WR-01: Concurrent reassignments can leave exams owned by a teacher who no longer owns the class

**Files modified:** `functions/src/services/classService.js`, `functions/test/class-reassign.test.js`
**Commit:** `6558a96`
**Applied fix:** Every reassign drain transaction now re-reads `classes/{classId}` and returns an empty, non-truncated pass when `teacher_id !== newTeacherId`. Because a later reassign claim writes the same document, Firestore aborts/retries the superseded drain instead of letting it transfer stale ownership. Added a regression test with a transaction hook that commits a later claim between the claim and the first drain pass: zero transfers, zero cancels, zero cascade audit rows.

### WR-02: A partial cascade after the claim is unrecoverable, and archive can leave an archived class with joinable meetings and startable exams

**Files modified:** `functions/src/services/classService.js`, `functions/src/services/examService.js`, `functions/src/services/meetingService.js`, `functions/test/class-archive.test.js`, `functions/test/class-reassign.test.js`, `functions/test/integration/class-overrides.integration.test.js`
**Commit:** `d0d0390`
**Applied fix:**
- `runBoundedDrain` now returns `{ totals, complete }`; hitting the `MAX_CASCADE_PASSES` bound or a zero-progress pass sets `complete: false` instead of silently returning partial totals. Both cascade responses carry `complete`, so an incomplete cascade is never reported as a plain success.
- Recovery marker: when a drain throws or stops incomplete, `cascade_pending` (`{kind: 'archive'}` or `{kind: 'reassign', from_teacher_id}`) is persisted on the class. A repeat call resumes that drain (archive repeat re-drains; reassign repeat-to-current-teacher resumes the recorded `from_teacher_id`) and the marker is cleared only when a drain completes. The marker is written only after a failure, so a concurrent repeat of a healthy cascade stays a no-op and cannot split the winner's counts. Marker writes/clears are transactional and never overwrite or clear a different (newer) marker.
- The `class-archived` push now runs winner-only immediately after the claim commits and before the drain, so a drain failure cannot suppress it and a resumed repeat never re-sends it.
- Archived access gates: `getJoinInfo` refuses a meeting in an archived class with 409 `CLASS_ARCHIVED` (after the existing membership and cancelled checks, which keep their priority), and `getExamForStudent` / `saveDraft` / `submitExam` refuse the non-attempt path with 409 `CLASS_ARCHIVED` once the class is archived. Attempt-first authorization is untouched, so a student with a recorded live attempt still resumes, autosaves and submits.
- Tests: archive and reassign recovery tests (a failed first drain pass leaves the marker; the repeat completes the drain, clears the marker and re-sends only the new per-meeting push), an archived-access unit test, and emulator assertions that an ongoing meeting is not joinable and a surviving published exam is not startable (with no attempt recorded) while the attempt holder still submits.

**Residual note:** the marker is written when a drain fails or truncates. A hard process death between the claim commit and the first drain pass leaves no marker, so that narrow case still needs an operator to re-drive the cascade (e.g. a later repeat with a marker-producing failure). Covering it would require writing the marker in the claim, which lets a concurrent repeat of a healthy cascade steal passes and makes the winner's reported counts non-deterministic.

## Skipped Issues

None. The Info findings (IN-01..IN-06) are out of this run's `critical_warning` scope and remain in REVIEW.md.

## Verification

All commands ran in the main checkout (`/home/oncehuman/Ashish/teaching_app`, sequential mode), with normal commits and hooks:

- `npm --prefix functions test` after each fix: 235 -> 236 -> 239 tests, all passing (baseline 235).
- Emulator integration file (`npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/class-overrides.integration.test.js"`) after each fix: 5/5 passing.
- `flutter analyze` and `flutter test` (from `app/`, Flutter 3.50 at `/home/oncehuman/flutter-350/bin/flutter`) after each fix: no issues, 240/240 passing (baseline 240).

---

_Fixed: 2026-12-13T11:55:00Z_
_Fixer: the agent (gsd-code-fixer)_
_Iteration: 1_
