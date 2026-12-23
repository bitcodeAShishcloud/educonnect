---
phase: 14-read-write-hot-path-fixes
plan: 03
subsystem: admin-pagination
tags: [cursor-pagination, admin-lists, flutter-envelopes, composite-index]
depends_on: [14-01]
requires:
  - phase: 13
    provides: final admin users screen and ApiException parsing
provides:
  - Cursor-paginated GET /api/admin/users, /classes, /teachers ({items,has_more,next_cursor}, limit+1 probe, opaque (ts,id) cursor)
  - users(role ASC, created_at DESC) composite index
  - Flutter shared AdminListPage parser, append/dedupe paginated consumers and Load more controls across admin screens
  - Updated test stubs/envelopes and pagination tests

# Actuals (#2632)
actuals:
  tasks: 1
  commits: 2

requirements-completed: [HOTPATH-03]

# Coverage metadata (#1602)
coverage:
  - id: D1
    description: "GET /admin/users, /admin/classes and /admin/teachers use limit+1 probes and opaque base64url (createdAtMillis:docId) cursors, return {items,has_more,next_cursor}, preserve projections/role filters, validate limit/cursor with 422s, and declare the users(role, created_at DESC) composite index"
    requirement: HOTPATH-03
    verification:
      - kind: unit
        ref: "functions/test/admin-pagination.test.js + updated adminRoutes/audit-query/integration tests (backend 356 pass)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Flutter admin users/classes/permissions screens and all first-page pickers parse strict envelopes, append and dedupe rows across pages (active-before-archived preserved), expose Load more with loading/error-with-retry keeping rows, and reset to first page on refresh/mutation"
    requirement: HOTPATH-03
    verification:
      - kind: widget
        ref: "app/test/admin_pagination_test.dart + admin_users/classes/permissions/on_behalf/products/announcements/all_results tests (Flutter 425 pass)"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-12-22
status: complete
---

# Phase 14: Read/Write Hot-Path Fixes — Plan 03 Summary

**Cursor-paginated admin lists on the API and every Flutter consumer**

## Performance

- **Duration:** ~25 min
- **Completed:** 2026-12-22
- **Tasks:** 1
- **Files modified:** 11 backend files + 21 Flutter files (shared commits with 14-01/14-02)

## Accomplishments
- Backend:
  - new `functions/src/services/adminListService.js` with limit validation (default 25, max 100, 422 `INVALID_QUERY`), base64url cursor validation (max 512 chars, 422 `INVALID_CURSOR`), `orderBy('created_at','desc').orderBy(documentId,'desc').startAfter(Timestamp, docId).limit(limit+1)`, envelope `{items, has_more, next_cursor}`;
  - `adminRoutes.js` `/users`, `/classes`, `/teachers` wired to the service; exact projections preserved (`/teachers`: `{uid,email,name,permissions}` with `role == 'teacher'`);
  - `firestore.indexes.json` gains `users(role ASC, created_at DESC)`;
  - `functions/test/admin-pagination.test.js` proves strict envelope/validation/tie-safe walk/bounded reads and existing tests updated from bare arrays.
- Flutter:
  - new `app/lib/features/admin/admin_pagination.dart` (`AdminListPage<T>`, strict `parseAdminListPage<T>`, `adminListPath`, `kAdminListPageSize = 25`, malformed → `ApiException(502, INVALID_RESPONSE, ...)`);
  - `admin_read_providers.dart` and `TeacherPermissionsNotifier` become AsyncNotifier paginated state with `refresh()`/`loadMore()`, dedupe, retry keeping rows, and reset-to-first-page on mutations;
  - `users_screen.dart`, `classes_screen.dart` (active-before-archived ordering preserved across pages), `permissions_screen.dart` gained Load more controls (`admin-users-load-more`, `admin-classes-load-more`, `admin-permissions-load-more`) with inline loading and error/retry preserving rows;
  - all first-page pickers updated to parse envelopes (`on_behalf_screen.dart`, `products_screen.dart`, `announcements_providers.dart`, `all_results_providers.dart`, pickers in `classes_screen.dart`);
  - `admin_pagination_test.dart` + pagination cases in existing widget tests; `navigation_sections_test.dart` stub updated to return envelopes and dashboard counts.
- Rebuilt the committed Flutter web bundle against `https://educonnect.go.altare.global` at commit `383966f`:
  - `public/build-info.json` `built_at: 2026-12-23T01:31:41Z`, `commit: 383966f`;
  - `grep -cF "https://educonnect.go.altare.global" public/main.dart.js` = 2; loopback (`localhost:5001` / `127.0.0.1:5001`) = 0.

## Task Commits

1. **Task 1: backend bounded reads + cursor pagination** — `a137f22` (shared with 14-01; see git log)
2. **Task 1: Flutter paginated lists/autosave + tests + web bundle** — `383966f` (shared with 14-02; bundle committed separately with docs)

## Files Created/Modified
- Backend: `functions/src/services/adminListService.js`, `functions/src/services/examService.js`, `functions/src/routes/adminRoutes.js`, `firestore.indexes.json`, `functions/test/admin-pagination.test.js`, `student-exams.test.js`, updated route/integration tests
- Flutter: `app/lib/features/admin/{admin_pagination.dart,admin_read_providers.dart,users_screen.dart,classes_screen.dart,permissions_screen.dart,on_behalf_screen.dart,products_screen.dart,announcements_providers.dart,all_results_providers.dart}`, `app/test/*` updated with pagination cases
- Bundle: `public/build-info.json`, `public/main.dart.js`, `public/flutter_bootstrap.js`

## Decisions Made
- Cursor stays `(createdAtMillis:documentId)` base64url, matching the shipped announcements/audit pattern; `limit + 1` probe means no extra count query.
- Malformed pagination envelopes fail closed with 502 `INVALID_RESPONSE`; screens keep already-loaded rows on next-page failures.

## Deviations from Plan

None - plan executed as written.

## Issues Encountered
- One test stub (`navigation_sections_test.dart`) still returned bare arrays/dashboard numbers; updated to the envelope + count shape.
- Flutter web release compile took ~6.5 minutes (expected).

## Next Phase Readiness
- Backend 356 pass / 0 fail; Flutter 425 pass / 0 fail on the Phase 14 tree.
- Real-device admin pagination/autosave UAT remains deferred (no devices here).
- Phase 15 caching work builds on the bounded paths.

---
*Phase: 14-read-write-hot-path-fixes*
*Completed: 2026-12-22*
