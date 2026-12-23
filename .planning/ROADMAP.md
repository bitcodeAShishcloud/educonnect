# Roadmap: EduConnect

## Completed Milestones

- [v1.1 — Admin Control Center](milestones/v1.1-ROADMAP.md) — shipped 2026-12-14; 6 phases, 22 plans, 64 tasks; 20/20 requirements satisfied. Full details and phase artifacts are in `.planning/milestones/`.
- [v1.0 — EduConnect MVP](milestones/v1.0-ROADMAP.md) — shipped 2026-11-28; 5 phases, 26 plans, 62 tasks; 38/38 requirements satisfied.

## v1.2 Deploy & Scale (In Progress)

**Milestone Goal:** Take EduConnect from partial deployment to a fully deployed app: one Altare Always Free app serves the API and the Flutter web build, users can sign in with Google, the read/write hot paths are bounded, and a Valkey cache measurably cuts Firestore reads without weakening server authority. Firebase Auth, Firestore and FCM stay on Google's free tier.

**Phase numbering:** continues from v1.1 (which ended at Phase 11) and never resets within the project.

**Ordering:** Deployment is the hub — Google's web popup needs the Altare origin authorized, Valkey's `REDIS_URL` comes from Altare, and a cache must sit on bounded paths. So: deploy → identity → hot-path fixes → caching. Capacity validation (`CAPACITY-01`/`LOAD-01`) is deferred to v2.

## Phases

- [ ] **Phase 12: Altare Deployment Foundation** - One Altare app serves `/health`, `/api/*` and the Flutter web build on a single origin, with compile-time `API_BASE_URL`, loud secret validation, authorized domains and a Vercel rollback.
- [ ] **Phase 13: Google Social Login** - Google sign-in on web (popup) and native mobile, one least-privilege server-bootstrapped profile, a terminal pending-access screen, and a typed account-conflict link flow.
- [x] **Phase 14: Read/Write Hot-Path Fixes** - Student exam listing bounded by enrolled classes, debounced/coalesced draft autosave, and cursor-paginated admin lists. (completed 2026-12-23)
- [x] **Phase 15: Valkey Caching Layer** - Allow-listed non-authoritative reads cached in Valkey with TTLs, delete-on-write invalidation, fail-open reads, and a documented hit ratio. (completed 2026-12-23; live Valkey/TLS/hit-ratio + device UAT deferred)

## Phase Details

### Phase 12: Altare Deployment Foundation
**Goal**: The app is live on Altare Always Free from one origin: the Express server answers `/health` and `/api/*` and serves the Flutter web build with correct cache headers and an SPA fallback that never swallows `/api`, the bundle is compiled against the Altare origin, and the deployed site can sign a user in and load data.
**Depends on**: Nothing (first phase of v1.2; builds on the shipped v1.1 backend)
**Requirements**: DEPLOY-01, DEPLOY-02, DEPLOY-03, DEPLOY-04
**Success Criteria** (what must be TRUE):
  1. The single Altare app answers `/health` and `/api/*` from the same origin as the Flutter web build; an unknown `/api/*` path returns a JSON 404 (never the SPA HTML), and a deep link or refresh on any app route returns the app shell — Express 5 catch-all is `app.get('/{*splat}')` ordered health → API → static → fallback.
  2. A missing or mangled base64 service-account secret fails startup loudly with a visible error (never a silent ADC fallback behind a green `/health`), and a clean clone at the documented deploy root passes `rm -rf node_modules && npm ci && npm start`.
  3. The web bundle is built with `API_BASE_URL` set to the Altare origin only — never localhost and no `/api` suffix (`FIREBASE.md §10` corrected) — so requests hit `<origin>/api/...` with no `/api/api/...` double prefix.
  4. A user can sign in and load data from the deployed Altare site: the Altare host is an authorized Firebase domain, static assets carry the right cache headers (hashed assets long-lived; `index.html` and the service worker revalidated), and requests go to the same origin.
  5. The operator has a documented, usable rollback (Vercel or the previous deployment) that stays in place until Altare is verified, and the Altare Always Free app-slot count is resolved from the console — the one-app Express-serves-both layout is the default because it works under either answer.
**Research flags**: Timeboxed spike on Altare Always Free limits (docs say 4 server slots / 6 GB / 150%; help pages say one app / 4 GB / 125%) and header control for the static build; resolve in the console. Fix `FIREBASE.md §10` and `docs/BUILD.md` (`.../api` → origin only; `ApiClient.buildUri` already appends `/api/`).
**Operator UAT**: The Flutter web build is produced on a toolchain-equipped machine (no Flutter SDK in this environment). Operator verifies the build against the Altare origin, deep-link refresh, sign-in, and data load from the deployed URL.
**Plans:** 4/4 plans executed
**Wave 1**
- [x] 12-01-PLAN.md — Single-origin Express host (static/SPA/API JSON 404 with per-API-group auth + cache headers), loud service-account validation, plain-Node boot precondition
- [x] 12-02-PLAN.md — Repo-root deploy manifest: four exact root deps, generated root lockfile, root Procfile, `.altareignore` check and parity test
- [x] 12-03-PLAN.md — Fail-loud web build script (origin-only API_BASE_URL, `public/` sync + stamp), corrected FIREBASE.md §10–§13 and docs/BUILD.md, doc-contract test

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 12-04-PLAN.md — Operator checkpoint: Altare app + authorized domain, bundle built against the Altare origin and committed to `public/`, live UAT + Vercel rollback

### Phase 13: Google Social Login
**Goal**: A user can sign in with Google on web (popup) and native mobile, a first-time Google user gets exactly one least-privilege profile, and a signed-in user with no role lands on a terminal pending-access screen instead of an endless spinner — without breaking the existing sign-in FCM token lifecycle.
**Depends on**: Phase 12 (the Altare origin must be an authorized Firebase domain for the web popup)
**Requirements**: GOOGLE-01, GOOGLE-02, GOOGLE-03, GOOGLE-04, GOOGLE-05
**Success Criteria** (what must be TRUE):
  1. A user can sign in with Google on web (popup from the Altare origin, with no strict COOP header or `same-origin-allow-popups` and the host in Firebase authorized domains) and on Android/iOS/macOS (native `google_sign_in` SDK); Linux and Windows show honest email/password copy instead of a broken Google button.
  2. A first-time Google user gets exactly one least-privilege profile (never teacher or admin) via the server `POST /auth/bootstrap` route — idempotent, transactional, body carries nothing — and a duplicate email is refused with a typed `409 USER_EXISTS` in both orders (admin-created email account first, or Google first).
  3. A signed-in user with no role sees a terminal pending-access screen with Retry and Sign out (never an endless spinner), and an admin can assign a role by uid so Retry enters the right dashboard.
  4. A user whose email already has a password account can resolve the conflict by signing in with the existing method and linking Google, with no auto-merge.
  5. (P2) A signed-in user can link Google from their profile and see which providers are linked.
**Research flags**: Verify the project's "one account per email" setting and trusted-provider behavior against the real Firebase project; confirm the popup path from the Altare origin and the unproven macOS `google_sign_in` path.
**Operator UAT**: Google sign-in on real Android/iOS devices, the web popup on the deployed origin, the account-conflict link flow, and the Linux/Windows copy need an operator device run (no devices or live Google credentials here).
**Plans:** 7 plans
**Wave 1**
- [x] 13-01-PLAN.md
- [x] 13-03-PLAN.md

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 13-02-PLAN.md
- [x] 13-04-PLAN.md
- [x] 13-05-PLAN.md

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 13-06-PLAN.md

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 13-07-PLAN.md
**UI hint**: yes

### Phase 14: Read/Write Hot-Path Fixes
**Goal**: The three highest-volume read/write paths are bounded so Firestore reads and writes no longer grow with total data.
**Depends on**: Phase 12; independent of Phase 13
**Requirements**: HOTPATH-01, HOTPATH-02, HOTPATH-03
**Success Criteria** (what must be TRUE):
  1. `listStudentExams` reads only published exams in the student's enrolled class ids — chunked `class_id in` (at most 10 per chunk) + `status == published` on the existing `exams(class_id, status)` composite index — instead of reading every published exam; a test proves the read count stays bounded.
  2. Draft autosave is debounced and coalesced — 2 s trailing, 5 s max wait, in-flight coalescing, unchanged-payload skip, and a flush on submit — proven by tests that count writes.
  3. Admin users / classes / teachers lists are cursor-paginated with bounded page reads: `limit + 1` probe, opaque `(ts, id)` cursor, `{items, next_cursor, has_more}`, matching the shipped announcements/audit projection (replacing the unbounded `listDocuments` calls on `GET /admin/users` and peers).
  4. Admin list screens append and de-duplicate rows across pages with no gaps and no duplicate rows on timestamp ties, and existing first-page consumers keep working.
**Research flags**: Standard patterns — skip research-phase. The cursor projection ships twice already (announcements, audit log) and `exams(class_id, status)` is already declared in `firestore.indexes.json`.
**Operator UAT**: The Flutter client changes (autosave in the exam attempt screen, paginated admin lists) need a device run (no devices here; the local Flutter toolchain runs widget tests).
**Plans:** 3/3 plans executed
- [x] 14-01-PLAN.md — Bound student exam list by enrolled class ids (chunked `class_id in` + `status == published`) with bounded-read tests
- [x] 14-02-PLAN.md — Debounced/coalesced exam draft autosave (2 s trailing, 5 s max wait, in-flight coalescing, skip unchanged, flush on submit)
- [x] 14-03-PLAN.md — Cursor-paginated admin users/classes/teachers API + Flutter append/dedupe consumers and Load more UI
**UI hint**: yes

### Phase 15: Valkey Caching Layer
**Goal**: A managed Valkey 8 Always Free instance (64 MB, TLS `rediss://`, `allkeys-lru`, same region) serves a small allow-list of non-authoritative reads cache-aside with TTLs and delete-on-write invalidation, a cache outage never fails an API request, and the hit ratio is documented — without ever caching the caller profile/permissions or exam authority.
**Depends on**: Phases 12, 13, 14 (Altare injects `REDIS_URL`; role/permission-change invalidation hooks from Phase 13; bounded hot paths from Phase 14)
**Requirements**: CACHE-01, CACHE-02, CACHE-03, CACHE-04
**Success Criteria** (what must be TRUE):
  1. Allow-listed non-authoritative reads (student exam list, student meeting list, teacher class lists, admin dashboard counts) are served cache-aside from Valkey with TTLs (30–60 s) and delete-on-write invalidation, and a structural test proves the exported cache-key allow-list is exactly that set and never includes the caller profile/permissions or any exam authority (questions, answer key, window, attempts, submissions, room names, drafts, audit, rate-limit docs, tokens).
  2. Invalidation fires on the owning write paths — exam publish/close, meeting changes, class membership/archive, and role/permission changes — and an adversarial test proves a revoked teacher is still 403 on the next request and a demoted admin still gets `TOKEN_STALE`.
  3. A cache outage or slow cache never fails an API request: fail-open with a bounded command timeout (~250 ms) and an error listener so an unreachable Valkey never crashes the process.
  4. Cache hit/miss/error counters are recorded and exposed at an admin-only stats route, and the hit ratio is documented in `docs/CACHING.md` from a stated measurement window.
  5. (P2) Cache hardening: single-flight on misses, negative caching, and per-route metrics.
**Research flags**: Design is specified by research; the work is disciplined implementation plus adversarial tests. Decide the Valkey certificate stance (`rejectUnauthorized: false` vs pinning the instance CA) and confirm `allkeys-lru` in the console (CONFIG is managed).
**Plans:** 4/4 plans executed
- [x] 15-01-PLAN.md — Cache foundation: `redis` 6.4.0 pin/parity, lazy fail-open config/TLS, four-namespace allow-list, cache service (single-flight, negative TTL, 250 ms timeout, stats, invalidation helpers)
- [x] 15-02-PLAN.md — Rollout: cached student exams/meetings, new `GET /teacher/classes`, cached admin dashboard, admin cache stats route, post-commit invalidation hooks, structural/adversarial tests
- [x] 15-03-PLAN.md — Flutter teacher roster reads the cached `GET teacher/classes` API path + tests
- [x] 15-04-PLAN.md — `docs/CACHING.md` runbook + env docs + web bundle rebuild + full verification
**Operator UAT (deferred)**: live Altare Valkey 8 Always Free TLS/CA connection, `allkeys-lru` console confirmation, production stats/hit-ratio sampling over a stated per-instance window, and a real-device teacher roster check.

## Progress

**Execution Order:**
Phases execute in numeric order: 12 → 13 → 14 → 15

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 12. Altare Deployment Foundation | 4/4 | Complete (live UAT deferred) | 2026-12-22 |
| 13. Google Social Login | 7/7 | Complete (device/live UAT deferred) | 2026-12-22 |
| 14. Read/Write Hot-Path Fixes | 3/3 | Complete (device UAT deferred) | 2026-12-23 |
| 15. Valkey Caching Layer | 4/4 | Complete (live Valkey/TLS/hit-ratio + device UAT deferred) | 2026-12-23 |

## Notes

- v1.2 research: `.planning/research/SUMMARY.md` (STACK, FEATURES, ARCHITECTURE, PITFALLS alongside it).
- Capacity validation (CAPACITY-01, LOAD-01) is deferred to v2 by the user on 2026-12-22 and has no phase in this milestone.
- Flutter toolchain is available locally at `/home/oncehuman/flutter-350/bin/flutter` (Flutter 3.50.1 / Dart 3.14.0); real-device and live-provider checks still need operator UAT at end of phase.
- v1.1 archive: `.planning/milestones/v1.1-ROADMAP.md`, `.planning/milestones/v1.1-REQUIREMENTS.md`, `.planning/milestones/v1.1-phases/`, `.planning/milestones/v1.1-MILESTONE-AUDIT.md`.
- v1.0 archive: `.planning/milestones/v1.0-ROADMAP.md`, `.planning/milestones/v1.0-REQUIREMENTS.md`, `.planning/milestones/v1.0-phases/`, `.planning/milestones/v1.0-MILESTONE-AUDIT.md`.
- Known limitations and operator UAT are recorded in `.planning/WINDOWS.md`, `docs/BUILD.md`, and `docs/TEST-RESULTS.md`.
- Closeout type (v1.1): override_closeout — Phases 6-10 verification reports are stale relative to later-phase source changes; Phase 11 re-ran every suite green on the final tree and the integration check confirmed all 20 requirements wired.
