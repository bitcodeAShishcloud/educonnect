---
phase: 15-valkey-caching-layer
plan: 03
subsystem: flutter-teacher
tags: [roster, api-client, provider-tests, cached-route]
depends_on: [15-02]
requires:
  - phase: 13
    provides: authenticated apiClientProvider/token path and ApiException conventions
  - phase: 15-02
    provides: cached GET /api/teacher/classes route
provides:
  - teacherClassesProvider reads GET teacher/classes via apiClientProvider instead of Firestore
  - strict bare-array/list-of-maps parse with typed ApiException(502, INVALID_RESPONSE)
  - missing-uid no-request short-circuit, disabled auto-retry, defensive ownership render filter
  - provider-level and widget tests for API path, malformed bodies, missing uid and Retry

# Actuals (#2632)
actuals:
  tasks: 3
  commits: 1

requirements-completed: [CACHE-01, CACHE-03]

# Coverage metadata (#1602)
coverage:
  - id: D1
    description: "teacherClassesProvider calls apiClientProvider.getJson('teacher/classes'), parses the bare JSON array of maps with TeacherClass.fromJson, maps non-list/malformed entries/invalid JSON to ApiException(statusCode 502, code INVALID_RESPONSE), returns [] with no request when uid is missing/empty, keeps retry: (_, __) => null and the defensive teacherId == uid render filter; UI keys/copy unchanged"
    requirement: CACHE-01
    verification:
      - kind: widget
        ref: "app/test/teacher_screens_test.dart (targeted 18 pass: provider parse, missing uid, malformed bodies, no auto-retry, widget API path, error/Retry)"
        status: pass
      - kind: widget
        ref: "cd app && /home/oncehuman/flutter-350/bin/flutter test (431 pass)"
        status: pass
    human_judgment: false

duration: 15min
completed: 2026-12-23
status: complete
---

# Phase 15: Valkey Caching Layer — Plan 03 Summary

**Teacher roster now reads the cached `GET teacher/classes` API path instead of Firestore directly**

## Performance

- **Duration:** ~15 min
- **Completed:** 2026-12-23
- **Tasks:** 3
- **Files modified:** 1 source + 1 test file

## Accomplishments
- `app/lib/features/teacher/roster_screen.dart`:
  - `teacherClassesProvider` now calls `ref.watch(apiClientProvider).getJson('teacher/classes')` — the single authenticated client path — and no longer queries `FirebaseFirestore` directly.
  - Parses the bare JSON array strictly: non-list bodies, non-map entries, bad field casts, and invalid JSON all map to `ApiException(statusCode: 502, code: 'INVALID_RESPONSE', message: 'Malformed teacher classes response')`.
  - Keeps the missing/empty uid `[]` short-circuit with zero requests, `retry: (_, __) => null`, the `teacherId == uid` render-boundary filter, and existing loading/empty/error/archived copy and Retry invalidation.
  - Retains defensive `archived_at` parsing for `Timestamp`, string, number, and `{seconds,nanoseconds}`/`{_seconds,_nanoseconds}` JSON shapes.
- `app/test/teacher_screens_test.dart`:
  - Added provider-level tests with a stub `http.Client`: parsed classes (including a JSON-serialized archive timestamp), missing/null/empty uid makes no request, malformed bodies throw typed `INVALID_RESPONSE`, and a malformed response is not auto-retried.
  - Added widget tests using the real provider path (no `teacherClassesProvider` override): classes load from `GET /api/teacher/classes` with ownership filtering, and a 500 shows the canonical error + Retry that re-requests exactly once.
  - Existing provider-override roster/scoping/archive tests remain unchanged and green.
- Full Flutter suite: **431 pass / 0 fail**; targeted `teacher_screens_test.dart`: 18 pass.

## Task Commits

1. **Task 1: Flutter roster cached API migration + tests** — `0959f3a` (shared `feat(15)` commit)

## Files Created/Modified
- `app/lib/features/teacher/roster_screen.dart` — API-backed provider + strict parse
- `app/test/teacher_screens_test.dart` — provider/widget coverage updates

## Decisions Made
- Kept the defensive `teacherId == uid` filter at the render boundary as a second line of defence behind server token scoping.
- Invalid JSON success bodies are converted to the same typed `INVALID_RESPONSE` ApiException as shape errors.

## Deviations from Plan

None - plan executed as written.

## Issues Encountered
- No real-device run in this environment; real-device roster UAT remains deferred to the operator.

## Next Phase Readiness
- Phase 15-04 documents the cache contract, rebuilds the committed web bundle for the roster client change, and runs full verification.

---
*Phase: 15-valkey-caching-layer*
*Completed: 2026-12-23*
