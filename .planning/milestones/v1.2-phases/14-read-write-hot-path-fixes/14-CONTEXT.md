# Phase 14 Context: Read/Write Hot-Path Fixes

**Requirements:** HOTPATH-01, HOTPATH-02, HOTPATH-03
**Depends on:** Phase 12; independent of Phase 13 (uses final 13-06 Users screen/admin conflict UI)
**Research:** Skipped per roadmap (existing cursor projection shipped twice; `exams(class_id, status)` index exists).

## Locked decisions

- **HOTPATH-01:** `listStudentExams(uid)` queries enrolled classes (`student_ids array-contains uid`), deduplicates class ids, and if none returns `[]` without an `exams` query. Otherwise chunks class ids by at most 10 and queries `exams.where('class_id', 'in', chunk).where('status', '==', 'published')`; keeps the in-memory defense filter, metadata projection and `(start_time, examId)` sort. No route/response-shape change. Reuse existing `exams(class_id, status)` composite index.
- **HOTPATH-02:** `ExamAttemptController` autosave defaults: 2 s trailing debounce, 5 s max wait from first unsaved change, in-flight coalescing (one request at a time; changes during flight schedule exactly one follow-up snapshot), unchanged-payload skip against last successfully saved answers, and a flush before `POST exams/submit`. A failed save leaves last-saved unchanged so reconnect retry keeps working, but never retries forever by itself. Cancels timers and guards late completions after disposal. Existing status/copy and submit body `{examId, answers, autoSubmitted}` unchanged.
- **HOTPATH-03 API:** `GET /api/admin/users`, `/admin/classes`, `/admin/teachers` return the shipped envelope `{items, has_more, next_cursor}` with default limit 25, max 100, cursor base64url `${createdAtMillis}:${docId}`, ordering `created_at DESC, documentId DESC`, `limit + 1` probe. Invalid limit → 422 `INVALID_QUERY`; invalid/oversized cursor → 422 `INVALID_CURSOR`. Item projections unchanged; `/admin/teachers` keeps exact `{uid,email,name,permissions}` keys and filters `role == 'teacher'` (add `users(role ASC, created_at DESC)` composite index). Empty result is the envelope, not `[]`.
- **HOTPATH-03 Flutter:** add `AdminListPage<T>` / `parseAdminListPage<T>` shared parser; all consumers parse envelopes. Users, classes, and teachers/permissions screens append pages and dedupe rows (`uid`/`classId`). Load-more buttons: `admin-users-load-more`, `admin-classes-load-more`, `admin-permissions-load-more` with label `Load more`; inline loading indicator while loading; next-page failure keeps loaded rows and renders canonical error with retry (no data loss). Active-before-archived ordering preserved on classes across pages. First-page pickers (products, announcement pickers, class teacher/student pickers, all-results dropdown, on-behalf teacher picker) parse the envelope and keep working.

## Constraints

- Free-tier only; no new packages.
- Never cache/weaken server authority; pagination changes reads only.
- No hand edits to `public/`; bundle rebuild happens via `scripts/build-web.sh` when applicable.
- Real-device UAT deferred; local toolchain at `/home/oncehuman/flutter-350/bin/flutter`.
