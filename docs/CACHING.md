# EduConnect — Valkey Caching Runbook (Phase 15)

> **PLACEHOLDER-ONLY GUIDE.** This document contains no real `REDIS_URL`, password, TLS CA
> material, or private key. Real values live only in the operator's server-side environment and
> are never committed, logged, or echoed in responses. Everything below describes the shipped
> cache contract and the operator checks still required for live UAT.

## 1. What the cache is (and is not)

Phase 15 adds a small, fail-open cache-aside layer in front of **exactly four** read routes.
It never replaces Firestore as the source of truth, never becomes an authorization source, and
never stores caller authority, rooms, questions, or answer keys.

- **Backend:** Valkey 8 (Redis-compatible) via the pinned `redis` 6.4.0 client.
- **Always Free:** Valkey 8 Always Free instance, max memory **64 MB**, **same region** as the
  app, TLS URL (`rediss://`), and `allkeys-lru` eviction confirmed only in the provider console.
- **TLS:** production must use `rediss://`. Certificates are verified by default
  (`rejectUnauthorized: true` with system CAs); never disable certificate verification. An
  optional `REDIS_TLS_CA` pins a private CA (PEM text, literal `\n` escapes accepted).
  `redis://` is accepted only for local/emulator development.
- **No network at import:** config parsing and client creation are lazy. Cloud Functions with no
  `REDIS_URL` (or a blank value) run with caching disabled silently and never connect.
- **Graceful shutdown:** `functions/server.js` closes the cache client (`closeCache()`) on
  `SIGTERM` / `SIGINT` alongside the HTTP server; close is idempotent and bounded.

## 2. Environment variables

| Variable | Required? | Notes |
|---|---|---|
| `REDIS_URL` | Only to enable caching | Absent/blank → cache disabled silently. Non-empty invalid URL, unsupported scheme, or missing host → disabled with a safe warning that names only `REDIS_URL` (never the raw value or password). Production: `rediss://` with TLS. Local/dev only: `redis://`. |
| `REDIS_TLS_CA` | Optional | PEM CA text for a private CA, with literal `\n` escapes allowed. Leave unset to use system CAs. Never commit CA material. |

`.env.example` carries placeholder-only `REDIS_URL=` and `REDIS_TLS_CA=` lines. Altare injects
the real `REDIS_URL` as a server-side environment variable; never put it in the Flutter bundle,
docs, or source control. Logs use safe error metadata (`name` / `code`) only.

Local optional-client settings (already enforced in code): connect timeout ~1000 ms, bounded
reconnect attempts with small backoff, `disableOfflineQueue: true`, and an `error` listener
attached **before** `connect()` so an unreachable Valkey cannot crash the process with an
unhandled `'error'` event.

## 3. Allow-list, keys, and TTLs

Only these four namespaces can ever be cached. Every key has the form
`edu:v1:<projectId>:<namespace>:<encodeURIComponent(scope)>`. The project id resolves from
`GOOGLE_CLOUD_PROJECT` / `GCLOUD_PROJECT` / service-account `project_id`, falling back to
`educonnect`. Scopes are the verified uid (or `admin` for admin-wide reads), never unrelated
query/body input.

| Route | Namespace | Scope | TTL | Negative TTL (`[]`) | Stats route label |
|---|---|---|---|---|---|
| `GET /api/student/exams` | `student-exams` | verified uid | **30 s** | **5 s** | `student.exams` |
| `GET /api/student/meetings` | `student-meetings` | verified uid | **30 s** | **5 s** | `student.meetings` |
| `GET /api/teacher/classes` | `teacher-classes` | verified uid (teacher) / `admin` (admin) | **60 s** | **5 s** | `teacher.classes` |
| `GET /api/admin/dashboard` | `dashboard` | `admin` | **60 s** | never negative-cached | `admin.dashboard` |

TTLs therefore sit in the **30–60 s** range; the three list namespaces cache an empty array `[]`
for only **5 s** to damp repeated empty polls without hiding a newly assigned class/meeting/exam.
The dashboard value is an object and is not negative-cached. An unknown namespace is a
programmer error: the service logs it and calls the loader directly, bypassing the cache.

Values are verified projections only:

- Student exam metadata — no questions, options, answer keys, or attempt state.
- Student/teacher meeting metadata — no `jitsi_room_name` or join URL.
- Teacher classes — exactly `class_id`, `batch_name`, `teacher_id`, `student_ids`, `archived_at`.
- Admin dashboard — only `{ users, meetings, exams }` numeric counts.

### Never cached

- Caller profile, permissions, role, claims, tokens, or any authority check.
- `/api/auth/me`, `/api/auth/bootstrap`, `/api/auth/claims`.
- `GET /api/student/exams/:examId` (questions, answer key, timing window, attempts),
  `POST /api/student/exams/:examId/attempt`, submissions, grades.
- Drafts and any error response.
- `GET /api/meetings/:id/join`, room names / join URLs.
- Audit logs, announcements, rate-limit documents, FCM tokens.
- Admin users/classes/teachers list endpoints.
- `GET /api/admin/cache/stats` itself (never cached; always computed fresh).

## 4. Delete-on-write invalidation

Writes invalidate exact keys with `DEL` **after commit** and never fail the write. Invalidations
are best-effort and skipped immediately when caching is disabled (no extra Firestore reads).
TTLs remain the backstop.

| Mutation | Invalidated scopes |
|---|---|
| Exam create | `dashboard` |
| Exam publish / close / unpublish | `student-exams` for the class's students |
| Meeting create | `dashboard` + `student-meetings` for the class's students |
| Meeting status change / cancel | `student-meetings` for the class's students |
| Class create | `teacher-classes` for the teacher + `admin` scope |
| Class membership/batch patch | `teacher-classes` owner + `admin`; `student-exams` + `student-meetings` for old + new students |
| Class reassign | `teacher-classes` old + new teacher + `admin`; class students' `student-exams` + `student-meetings` |
| Class archive | `teacher-classes` owner + `admin`; class students' `student-exams` + `student-meetings` |
| Role change (`setRole`) | every user-scoped list cache for the target uid |
| Permission revoke cascade | target user caches + affected class students' `student-exams` / `student-meetings` |
| Admin user create / delete / bootstrap | `dashboard` + all user-scoped caches for the target uid (bootstrap) / new uid |
| Admin user email/name patch | user-scoped caches for the target uid |

## 5. Runtime behavior: fail-open, single-flight, bounded timeout

- **Fail-open everywhere:** connect/GET/SET/DEL failures and timeouts increment `errors`, log
  safe metadata, and never fail an API request. A failed GET proceeds to the loader; a failed
  SET returns the freshly loaded value; a failed invalidation is swallowed. Corrupt cached JSON
  is deleted best-effort and reloaded as a miss.
- **250 ms timeout:** every Redis operation (`GET`, `SET`, `DEL`) is bounded at **250 ms**.
  Abandoned promises keep rejection handlers attached so a late failure never becomes an
  unhandled rejection. A hanging Valkey cannot hold a request open.
- **Single-flight:** concurrent misses for the same key share one loader call
  (`coalesced` increments for waiters); loader errors propagate unchanged and are never cached.
- **Error events:** the client `error` listener is attached before connect; error logs are
  rate-limited and include only error name/code.
- **Disabled behavior:** with no valid `REDIS_URL`, routes call loaders directly, the client is
  never created, invalidation helpers perform no Firestore reads, and stats report
  `enabled: false` with zero counters.

## 6. Admin stats route

`GET /api/admin/cache/stats` is mounted inside the admin router, so it inherits the verified
token, admin role guard, and fresh caller-profile check (`401` unauthenticated, `403`
non-admin, `401 TOKEN_STALE` if the profile no longer matches the token role). It is never
cached and never touches Redis itself.

`hit_ratio = hits / (hits + misses)`, rounded to 4 decimals, `0` when the denominator is 0.
The exact JSON shape (snake_case) is:

```json
{
  "enabled": true,
  "hits": 0,
  "misses": 0,
  "errors": 0,
  "coalesced": 0,
  "negative_hits": 0,
  "hit_ratio": 0,
  "by_route": {
    "student.exams": {
      "hits": 0,
      "misses": 0,
      "errors": 0,
      "coalesced": 0,
      "negative_hits": 0,
      "hit_ratio": 0
    }
  },
  "by_namespace": {},
  "window_started_at": "2026-12-23T00:00:00.000Z"
}
```

`by_route` and `by_namespace` entries appear as counters are touched and carry the same six
fields as the top-level counters; `negative_hits` counts cached `[]` hits.

### Measurement window (stated honestly)

Counters are **per process instance in memory**, starting at the current value of
`window_started_at` when that instance cold-starts. They reset on every cold start, deploy,
restart, or scale event, and there is **no cross-instance aggregation** — each Cloud Run/Altare
instance has its own window and counters. A production **hit ratio** is only meaningful as an
operator-sampled figure collected over a defined window after deploy (for example poll the stats
route across several requests/instances and aggregate the reported windows manually). It is not
a global metric and this repository claims no live Altare measurement.

### Illustrative local sample (not an Altare measurement)

The in-memory test suite exercises the stats shape. For example, the isolated local dashboard
route scenario in `functions/test/cache-routes.test.js` (fake Firestore + fake Redis, one miss
followed by one hit) observes the following **local test sample**, shown only to illustrate the
shape and formula — it is **not** a production or live Altare measurement:

```json
{
  "enabled": true,
  "hits": 1,
  "misses": 1,
  "errors": 0,
  "coalesced": 0,
  "negative_hits": 0,
  "hit_ratio": 0.5,
  "by_route": {
    "admin.dashboard": {
      "hits": 1,
      "misses": 1,
      "errors": 0,
      "coalesced": 0,
      "negative_hits": 0,
      "hit_ratio": 0.5
    }
  },
  "by_namespace": {
    "dashboard": {
      "hits": 1,
      "misses": 1,
      "errors": 0,
      "coalesced": 0,
      "negative_hits": 0,
      "hit_ratio": 0.5
    }
  },
  "window_started_at": "2026-12-23T00:00:00.000Z"
}
```

## 7. Operator UAT checklist (live Altare + real devices)

These checks require the real Altare/Valkey environment and remain operator UAT — do not mark
them verified from local tests alone:

- [ ] Altare app has Valkey 8 Always Free provisioned in the same region with **64 MB** max
      memory and TLS (`rediss://`); inject the real `REDIS_URL` as a server-side secret
      (optional `REDIS_TLS_CA` if a private CA is used). Never paste real values into docs/chat.
- [ ] Confirm **`allkeys-lru`** eviction in the Valkey/provider console (console-only
      confirmation; the app cannot set it).
- [ ] Deploy the updated server + committed web bundle, then confirm `/health` returns
      `{"ok":true}` and Google sign-in works on the Altare origin.
- [ ] Warm the allow-listed reads (student exams/meetings, teacher roster, admin dashboard)
      as the respective roles and repeat them within TTL; confirm responses succeed.
- [ ] With an admin ID token, call `GET /api/admin/cache/stats` after a known sequence and
      record `hits`, `misses`, `errors`, `coalesced`, `negative_hits`, `hit_ratio`, and
      `window_started_at`; repeat over a stated sampling window. Remember counters are
      per-instance and reset on cold start/deploy/scale.
- [ ] Adversarial checks: while a teacher roster key is warm, revoke the teacher's permission
      and confirm the next write is `403 PERMISSION_REQUIRED`; while the admin dashboard is warm,
      demote an admin profile and confirm the next admin request is `401 TOKEN_STALE` (cached
      data never authorizes).
- [ ] Real-device check: sign in as a teacher on a real device, confirm the roster loads through
      the API/cache path, and confirm an admin class change/assignment appears after a refresh
      or TTL expiry.
- [ ] Confirm no real Redis URL/password/CA or private key appears in logs, committed files, or
      the web bundle.
