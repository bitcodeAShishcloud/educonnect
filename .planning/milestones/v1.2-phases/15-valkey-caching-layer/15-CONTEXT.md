# Phase 15 Context: Valkey Caching Layer

**Requirements:** CACHE-01, CACHE-02, CACHE-03, CACHE-04 (P2)
**Depends on:** Phases 12, 13, 14 (`REDIS_URL` from Altare, fresh-authority middleware, bounded hot paths)
**Research:** Design fixed by `.planning/research/`; implementation + adversarial proofs only.

## Locked decisions

### Dependency & config

- Add `redis` **6.4.0** exact pin to `functions/package.json` and root `package.json`, regenerating both lockfiles. Update the hardcoded pin lists in `functions/test/deploy-root.test.js` and `functions/test/scaffold.test.js` (4 → 5 deps). Root and functions dependency objects stay identical.
- `.env.example` gains placeholder-only `REDIS_URL=` and `REDIS_TLS_CA=` lines. No real URL/password/CA is ever committed or echoed in logs/docs.
- `functions/src/config/cache.js`:
  - Pure `parseCacheConfig(env = process.env)` returning `{ enabled, url, projectId, tlsCa, reason }`.
  - `REDIS_URL` absent/empty → `enabled: false` silently (Cloud Functions has none; app import must never connect or throw).
  - Non-empty invalid URL / unsupported scheme / missing host → `enabled: false` with a safe `reason` naming only `REDIS_URL`, never the raw value or password. Log once via `console.warn`; never throw at module load.
  - Accept `rediss://` (TLS, default for Altare) and `redis://` (local/dev only; docs require `rediss://` in production).
  - TLS stance: verify certificates by default (`rejectUnauthorized: true`, system CAs). Optional `REDIS_TLS_CA` env (PEM text, may contain escaped `\n`) pins a private Altare CA. Never default to `rejectUnauthorized: false`.
  - `projectId`: `GOOGLE_CLOUD_PROJECT` / `GCLOUD_PROJECT` / service-account `project_id` / fallback `'educonnect'`.
  - Lazy singleton node-redis client created only when enabled and first needed: `socket.connectTimeout` ~1000 ms, bounded `reconnectStrategy` (retry a few times with small backoff then stop), `disableOfflineQueue: true`, and an `error` listener attached BEFORE `connect()`. No network at module import. Export `getRedisClient()`, `closeCache()` (idempotent `quit`/`disconnect`), and test-only `__setRedisClientFactory`, `__resetCacheConfigForTests`.
- `functions/server.js`: capture the `app.listen(...)` server handle; on `SIGTERM`/`SIGINT` close the server and `await closeCache()` (bounded, catch errors) before exit. `functions/index.js` and `functions/app.js` keep import-time no-network behavior.

### Allow-list & cache service

- `functions/src/constants/cacheKeys.js` exports the ONLY cache namespaces and TTLs:
  - `student-exams` → 30 s
  - `student-meetings` → 30 s
  - `teacher-classes` → 60 s
  - `dashboard` → 60 s
  - Negative cache TTL: `NEGATIVE_TTL_SECONDS = 5` for empty list results (`[]` in the three list namespaces only).
  - Key format: `edu:v1:<projectId>:<namespace>:<encodeURIComponent(scope)>`. Export `CACHE_NAMESPACES`, `CACHE_ALLOWLIST` (namespace → `{ ttlSeconds, negativeTtlSeconds }`), `buildCacheKey`, and reject unknown namespaces / empty or oversized scopes with a programmer error.
- `functions/src/services/cacheService.js`:
  - `getOrLoad({ namespace, scope, route, loader })` cache-aside read.
  - Unknown namespace → never cache (log + call loader) so a bug cannot widen the allow-list at runtime.
  - Disabled/absent config → call loader directly, no client creation.
  - Enabled: `GET` with a 250 ms timeout; hit parses JSON and returns. Miss executes loader through a per-key single-flight map (`coalesced` counter increments for waiters; loader runs once). After a successful loader, cache JSON with the namespace TTL; empty arrays in list namespaces cache as `[]` with 5 s negative TTL; empty dashboard object is not negative-cached; loader errors propagate unchanged and are never cached; single-flight entry is removed in `finally`.
  - Every cache operation is fail-open: connect/GET/SET/DEL errors or 250 ms timeouts increment `errors`, log safely, and never fail the request. A failed GET proceeds to loader; failed SET returns loaded value; failed invalidation is swallowed. Attach `.catch` to abandoned timed-out promises so no unhandled rejection/crash occurs.
  - Invalidation helpers (all no-op immediately when cache is disabled, so tests/Cloud Functions without `REDIS_URL` do no extra Firestore reads): `invalidateForUsers(uids, namespaces)`, `invalidateTeacherClasses(uids)`, `invalidateDashboard()`, `invalidateUserCaches(uid)`, `invalidateClassStudents(classId, namespaces)` (best-effort post-commit class doc read when student ids are not already known), `invalidateAllClassAdminCache()`. Use `DEL` on exact keys with the same 250 ms timeout and fail-open behavior.
  - Counters (per process, reset on cold start/deploy): module counters for hits, misses, errors, coalesced, negative_hits total and by route/namespace.
  - `getCacheStats()` exact JSON shape (snake_case):
    ```json
    {
      "enabled": true,
      "hits": 0,
      "misses": 0,
      "errors": 0,
      "coalesced": 0,
      "negative_hits": 0,
      "hit_ratio": 0,
      "by_route": { "student.exams": { "hits": 0, "misses": 0, "errors": 0, "coalesced": 0, "negative_hits": 0, "hit_ratio": 0 } },
      "by_namespace": {},
      "window_started_at": "ISO-8601"
    }
    ```
    `hit_ratio = hits / (hits + misses)`, rounded to 4 decimals, 0 when denominator is 0.
  - Test seams: `__setCacheClientProvider`, `__setCacheTimeoutMs`, `__resetCacheForTests` (client override, stats, single-flight, timeout).

### Route allow-list (exactly these four reads)

| Route | Namespace / scope | Loader | Route metric label |
|---|---|---|---|
| `GET /api/student/exams` | `student-exams` / verified uid | `listStudentExams(uid)` | `student.exams` |
| `GET /api/student/meetings` | `student-meetings` / verified uid | `listStudentMeetings(uid)` | `student.meetings` |
| `GET /api/teacher/classes` (new additive) | `teacher-classes` / `admin` for admins, else verified uid | `listTeacherClasses(actor)` | `teacher.classes` |
| `GET /api/admin/dashboard` | `dashboard` / `admin` | 3 existing `countCollection` calls | `admin.dashboard` |

- New `listTeacherClasses(actor)` (new `classReadService.js` or in `classService.js`): role guard already enforced by `/teacher` mount; teacher gets classes where `teacher_id == actor.uid`; admin gets all classes; projection keeps exactly `class_id`, `batch_name`, `teacher_id`, `student_ids`, `archived_at` (field-by-field, no extra fields), sorted deterministically by `class_id` for stable output. Routes keep bare-array response (`GET /api/teacher/classes`), matching teacher/exam list style.
- `GET /api/admin/cache/stats` mounted inside `createAdminRouter()` (inherits `/admin` mount auth + `authorizePrivileged`), returns `getCacheStats()` and is never cached.
- Never cached: caller profile/permissions/role, `/auth/me`, `/auth/bootstrap`, `/auth/claims`, `GET /student/exams/:examId` (questions/answer key/window/attempts), `POST /student/exams/:examId/attempt`, drafts, submissions, `GET /meetings/:id/join` or room names/join URLs, audit/announcements/rate-limit docs, tokens, any error response, admin users/classes/teachers lists.

### Delete-on-write invalidation (post-commit only; never fails a write)

- Exams: `createExam` → dashboard; `publishExam` / `closeExam` / `unpublishExam` → `student-exams` for class students (reuse class snapshot student_ids when already read in the transaction; otherwise bounded post-commit lookup helper; skip when cache disabled). Permission revoke cascade unpublish/close → same student invalidation for affected class ids plus target user caches.
- Meetings: `createMeeting` → dashboard + `student-meetings` for class students; `setStatus` / `cancelMeeting` → `student-meetings` for class students.
- Classes: `createClassDocument` → `teacher-classes` for teacher + admin scope; `patchClassInTransaction` (membership/batch) → `teacher-classes` owner+admin and `student-exams` + `student-meetings` for old+new student ids; `reassignClass` → old+new teacher caches + admin scope + class students; `archiveClass` → teacher+admin + class students.
- Users/roles/permissions: `setRole` (`claimsService`) and admin user create/delete/PATCH role/email → `invalidateUserCaches(uid)`; create/delete/bootstrap also → `dashboard`. `permissionService.setPermissions` → target user caches + affected class students (from cascade classes). `teacher-classes:admin` invalidated on every class mutation.
- Invalidation uses exact `DEL`s; TTL (30–60 s) is only the backstop.

### Flutter roster migration (keeps teacher-class list on the cached server path)

- `app/lib/features/teacher/roster_screen.dart`: `teacherClassesProvider` stops reading Firestore directly and calls `apiClientProvider.getJson('teacher/classes')` through the one authenticated client. Parse the bare JSON array of maps with `TeacherClass.fromJson`; malformed body → `ApiException(statusCode: 502, code: 'INVALID_RESPONSE', message: ...)`. Keep missing-uid empty short-circuit, `retry: (_, __) => null` single-request behavior, defensive `teacherId == uid` filter, existing loading/empty/error/archived copy and Retry invalidation. No visual/copy/key changes.
- Update `app/test/teacher_screens_test.dart` (and any other roster tests) to stub `apiClientProvider` / real provider path with envelopes and assert no direct Firestore read is required; add provider parse/malformed test.

### Docs & verification

- New `docs/CACHING.md`: Valkey 8 Always Free (64 MB, TLS `rediss://`, `allkeys-lru` console confirmation, same region), allow-list table with exact keys/TTLs/negative TTL, never-cached list, invalidation matrix, fail-open/single-flight/timeout/error-listener behavior, TLS/CA env config, stats route JSON + admin-only access, hit-ratio formula and **stated measurement window** (per Cloud Run/Altare process instance since cold start; counters reset on deploy/scale; aggregate unavailable; production hit ratio requires operator measurement after deploy), sample local measurement clearly labeled from tests/local scenario (never presented as live Altare measurement), operator checklist (Altare injects `REDIS_URL`; confirm `allkeys-lru`; run deployed sign-in/read smoke + admin stats sampling window).
- `.env.example`, `FIREBASE.md` deployment env note (preserve all existing doc-contract strings/date), `docs/SETUP.md`/`docs/BUILD.md` pointer as appropriate; update `functions/test/deploy-docs.test.js` only if needed and keep existing assertions green.
- Tests: new cache config/service/policy/adversarial tests + updated route tests; full `npm --prefix functions test` and full `flutter test` must pass. Rebuild and commit `public/` via `scripts/build-web.sh` against `https://educonnect.go.altare.global` after the roster client change (no hand edits).
- Operator UAT deferred honestly: real Altare Valkey connection/TLS/CA, `allkeys-lru` console check, production hit-ratio window, real-device roster check.
