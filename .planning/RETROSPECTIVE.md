# Project Retrospective

*A living document updated after each milestone. Lessons feed forward into future planning.*

## Milestone: v1.2 — Deploy & Scale

**Shipped:** 2026-12-23 (override closeout — live operator UAT deferred)
**Phases:** 4 | **Plans:** 18 | **Sessions:** not tracked separately (autonomous execution across 4 phases)

### What Was Built
- Single-origin Express Gen 2 host (`functions/app.js`/`server.js`): `/health` before auth, per-API-group RBAC, JSON 404 for unknown `/api/*`, SPA fallback, revalidate shell/worker headers with immutable only content-hashed assets, no strict COOP, and loud `FIREBASE_SERVICE_ACCOUNT_JSON` validation.
- Repo-root Altare Always Free deploy manifest (`package.json`, generated `package-lock.json`, `Procfile`, `.altareignore`) in dependency parity with `functions/`, plus fail-loud origin-only `scripts/build-web.sh` and a committed `public/` bundle stamped at `dfa3fe0` / `2026-12-23T02:23:08Z` for `https://educonnect.go.altare.global`.
- Google social login: platform-branched web popup with redirect fallback, native `google_sign_in` 7.2.0, honest Linux/Windows email/password note; server-only idempotent least-privilege `POST /auth/bootstrap`; typed `409 USER_EXISTS` with additive `details.uid`; terminal pending-access screen; Account linked-provider display and Link Google; admin assign-by-UID with typed feedback.
- Read/write hot-path bounds: student exam list uses chunked `class_id in` (≤10) + `status == published` on the existing composite index; exam draft autosave is debounced/coalesced (2 s trailing, 5 s max wait, single-flight, flush before submit); cursor-paginated admin users/classes/teachers APIs (`limit + 1`, opaque `(createdAtMillis:docId)` cursor, `{items, has_more, next_cursor}`) and Flutter append/dedupe/Load more consumers.
- Valkey 8 caching layer (`redis@6.4.0`): four-namespace allow-list/TTLs (`student-exams`/`student-meetings` 30 s, `teacher-classes`/`dashboard` 60 s; 5 s negative TTL on empty list arrays only), lazy TLS client with optional `REDIS_TLS_CA`, 250 ms fail-open timeouts, error listener, per-key single-flight, delete-on-write invalidation, per-process stats behind admin-only never-cached `GET /api/admin/cache/stats`; teacher roster migrated to cached `GET /api/teacher/classes`; `docs/CACHING.md` runbook and placeholder-only env docs.
- Closeout artifacts: four phase `VERIFICATION.md` reports, `.planning/milestones/v1.2-MILESTONE-AUDIT.md` (`status: tech_debt`), archived v1.2 roadmap/requirements/phases, and refreshed `docs/TEST-RESULTS.md`/`docs/BUILD.md`.

### What Worked
- Automated doc-contract tests (FIREBASE.md, docs/BUILD.md, docs/SETUP.md, docs/CACHING.md, deploy-root manifest, deploy docs) locked operator runbooks and env placeholders so code and docs could not drift silently.
- Test seams — strict fake Firestore query/operator invariants, injectable Redis/Auth/link seams, and widget write-count tests — caught scope, projection, revocation, and timing regressions without live credentials.
- Reproducible web builds via `scripts/build-web.sh` with pre-flight origin/loopback guards and post-build bundle scans gave committed provenance (`public/build-info.json`).
- Deferred-UAT discipline: verification reports recorded `deferred:` entries and `docs/TEST-RESULTS.md` separated observed local suites from unrerun integration emulator suites and unperformed live/device checks.

### What Was Inefficient
- Live/unautomatable verification depends on external Altare/Valkey/Google/device access unavailable here, leaving nine requirements and several operator UAT items open at closeout and requiring an override closeout.
- Integration emulator files (19 files / 88 checks, including two files edited in Phase 14) were not re-run at final HEAD, leaving a verification gap carried as tech debt.
- Placeholder/TBD metrics in `STATE.md` survived earlier updates until closeout cleanup.
- Closeout and verification reports were produced inline without a parallel subagent audit (usage-limit constraint).

### Patterns Established
- Repo-root deploy manifest parity tests (root `package.json`/lockfile must mirror runtime deps in `functions/`) and origin-only compile-time `API_BASE_URL` validation in the build script.
- Strict client API envelope parsing with typed `502 INVALID_RESPONSE` and additive `ApiException.details`.
- Cursor pagination envelope `{items, has_more, next_cursor}` with base64url `(timestampMillis:docId)` tie-break and `limit + 1` probe.
- Cache policy: closed allow-list keys, verified caller scope before any cache read, fail-open bounded timeout, error listener before connect, post-commit delete-on-write invalidation, and per-process stats with an explicit measurement-window caveat.
- Verification reports with truthful in-repo scores and `deferred:` operator-UAT entries instead of claiming live verification.

### Key Lessons
1. Keep an explicit boundary between "tested in-repo" and "verified live": override closeouts must list known gaps (`DEPLOY-01..04`, `GOOGLE-01..05`, production cache measurement, unrerun integration emulator suites) rather than turning pending items green.
2. Never commit real credentials; document raw/base64 `FIREBASE_SERVICE_ACCOUNT_JSON` handling and validate loudly at startup so a broken deploy cannot hide behind a green `/health`.
3. Cache only non-authoritative allow-listed reads; fresh-read caller authorization and instant revocation must never depend on cache invalidation, and fail-open behavior must be tested for hangs/errors.
4. Bounded reads/writes need invariant tests (query count/operators, write counts), not only functional assertions.
5. A real-device and live-provider UAT checklist belongs in the operator runbooks (`docs/CACHING.md` §7, `docs/TEST-RESULTS.md`) with honest per-process measurement caveats.

### Cost Observations
- Model mix: not tracked (runtime model profile inherits configured model; no token metering captured)
- Sessions: not tracked separately for this milestone
- Notable: Emulator-first/local-only verification protected the $0 free-tier budget; avoided load testing against real Firebase/Altare quotas; no paid services added.

---

## Cross-Milestone Trends

### Process Evolution

| Milestone | Sessions | Phases | Key Change |
|-----------|----------|--------|------------|
| v1.0 | not tracked | 5 | Initial MVP foundation, rules and backend contract |
| v1.1 | not tracked | 6 | Admin control center and adversarial verification |
| v1.2 | not tracked | 4 | Single-origin Altare deploy foundation, Google login, hot-path bounds, Valkey cache; override closeout with live UAT deferred |

### Cumulative Quality

| Milestone | Tests | Coverage | Zero-Dep Additions |
|-----------|-------|----------|--------------------|
| v1.0 | 60 Functions + 118 Flutter + 16 rules (recorded baseline) | recorded in TEST-RESULTS | — |
| v1.1 | green suites re-run at Phase 11 closeout (recorded in TEST-RESULTS) | recorded in TEST-RESULTS | — |
| v1.2 | 419 Functions unit + 432 Flutter + 18 rules source + 88 rules harness; integration emulator suites not re-run (last green Phase 11 baseline) | in-repo tests; live UAT deferred | — |

### Top Lessons (Verified Across Milestones)
1. Automated proof at seams (strict fakes, emulator rules tests, doc-contract tests) is the reliable gate; manual/live verification must be recorded separately and never claimed from static checks.
2. Override closeouts are acceptable only with explicit known-gap tracking and preserved evidence; keep deferred items visible in STATE.md/MILESTONES.md.
