---
phase: 14-read-write-hot-path-fixes
plan: 01
subsystem: backend-exams
tags: [bounded-reads, student-exams, chunked-in-query]
depends_on: []
requires:
  - phase: 12
    provides: shipped backend on the single-altare app layout
provides:
  - listStudentExams bounded by enrolled class ids via chunked class_id in + status == published
  - bounded-read regression tests with a strict fake Firestore query surface

# Actuals (#2632)
actuals:
  tasks: 1
  commits: 1

requirements-completed: [HOTPATH-01]

# Coverage metadata (#1602)
coverage:
  - id: D1
    description: "listStudentExams dedupes enrolled class ids, returns [] without an exams query for zero enrollment, chunks class_id in by at most 10 with status == published, keeps the in-memory enrolled/published defense filter, metadata projection and (start_time, examId) sort"
    requirement: HOTPATH-01
    verification:
      - kind: unit
        ref: "functions/test/student-exams.test.js (bounded read counts, chunk boundaries, strict operators)"
        status: pass
      - kind: unit
        ref: "npm --prefix functions test (356 pass after Phase 14 backend)"
        status: pass
    human_judgment: false

duration: 10min
completed: 2026-12-22
status: complete
---

# Phase 14: Read/Write Hot-Path Fixes — Plan 01 Summary

**Bound the student exam list by enrolled class ids instead of scanning every published exam**

## Performance

- **Duration:** ~10 min
- **Completed:** 2026-12-22
- **Tasks:** 1
- **Files modified:** 2 source + 1 new test file + spec shared with 14-03

## Accomplishments
- `functions/src/services/examService.js` `listStudentExams(uid)` now:
  - reads only classes where `student_ids array-contains uid`;
  - dedupes `class_id`s (falling back to the doc id) and returns `[]` without any exams query when enrolled nowhere;
  - chunks the ids into `class_id in` queries of at most 10 values paired with `status == published`, reusing the existing `exams(class_id, status)` composite index;
  - keeps the defense-in-depth `enrolledClassIds.has(exam.class_id)` / `status === 'published'` filter, the metadata projection (no questions/answer key) and the `(start_time, examId)` sort.
- `functions/test/student-exams.test.js` uses a strict fake Firestore query surface that rejects unknown operators (`whereIn` would throw), asserts zero-enrollment does not query exams, 11 enrolled classes produce exactly two chunk queries (10 + 1) each with `status == published`, unrelated/draft exams are excluded, duplicate class ids are deduped and the metadata projection/sort stay intact.

## Task Commits

1. **Task 1: bounded student exam list** — `a137f22` (shared backend commit with 14-03; see git log)

## Files Created/Modified
- `functions/src/services/examService.js` — chunked `class_id in` + `status == published` listing
- `functions/test/student-exams.test.js` — new bounded-read and strict-operator tests

## Decisions Made
- Reused the existing `exams(class_id, status)` composite index; no index or response-shape change.
- Query shape stays inside the allow-listed Firestore operators (`in` with ≤10 values).

## Deviations from Plan

None - plan executed as written.

## Issues Encountered
- `student-exams.test.js` required a fake that accepts `where('class_id', 'in', [...])` and `where('status', '==', ...)` while rejecting invalid operators; added alongside the route tests.

## Next Phase Readiness
- Backend suite green at 356 pass / 0 fail before Phase 15 work began.
- Real-emulator/live verification remains deferred (no credentials in this environment).

---
*Phase: 14-read-write-hot-path-fixes*
*Completed: 2026-12-22*
