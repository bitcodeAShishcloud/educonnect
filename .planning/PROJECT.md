# EduConnect

## What This Is

EduConnect is a cross-platform Ed-Tech application built from a single Flutter codebase that runs on Web (responsive, installable PWA), Android (APK/AAB), iOS, Linux desktop, Windows, and macOS desktop. It serves three roles — Admin, Teacher, and Student — with Role-Based Access Control enforced by Firebase custom claims, in Firestore Security Rules, and in every Cloud Function/API route. Teachers schedule embedded Jitsi Meet live classes and publish MCQ exams; students join classes and take timed exams inside the app; admins manage users, classes, batches, and digital product assignments. The backend is a Node.js Gen 2 Express app that can serve `/api/*` and the committed Flutter web build from one origin; Google social login, cursor-paginated admin lists, bounded exam reads/autosave, and a fail-open Valkey cache for allow-listed non-authoritative reads are implemented. All notifications are push-based via FCM (with a Firestore-listener + local-notification desktop fallback), and all infrastructure stays inside free-tier limits. Live Altare deployment, live Valkey/TLS measurement and real-device Google/hot-path checks remain operator UAT.

## Core Value

A teacher can run a live class and an exam for their students, and every student can join and be graded, on any device, without the platform costing a cent to operate.

## Current Milestone: v1.2 Deploy & Scale (Archived 2026-12-23)

v1.2 completed its in-repo scope across Phases 12–15 and was archived with an explicit override closeout: 7/16 requirements checked Complete (HOTPATH-01..03, CACHE-01..04); DEPLOY-01..04 and GOOGLE-01..05 remain unchecked/Pending live operator UAT. No next milestone is planned yet.

**Operator-deferred scope / known gaps:**
- Live Altare Always Free deployment from repo root `.`: `/health`, `/api/*` JSON 404, deep-link refresh, cache headers, sign-in/data load, authorized Firebase domain, Vercel rollback configured origin-only, and app-slot answer.
- Live Google social login: web popup from the deployed authorized origin, real Android/iOS/macOS device sign-in, both account-conflict orders/link flow, linked-provider status, and Linux/Windows honest copy.
- Live Valkey 8 Always Free (64 MB, `rediss://` TLS, same region): Altare-injected `REDIS_URL`, TLS/CA verification, console `allkeys-lru` confirmation, revoke/demotion adversarial recheck and production hit-ratio sampling over a stated per-process window (local sample is not live).
- Real-device hot-path UAT (autosave debounce/flush, admin Load more append/dedupe) and re-run of the 19 Functions integration emulator files (not re-run at v1.2 HEAD; last green baseline Phase 11, 2026-12-14).
- 100-user capacity/load validation (`CAPACITY-01`/`LOAD-01`) was deferred to v2 on 2026-12-22.

## Requirements

### Validated

- ✓ Firebase setup contract with placeholder-only config, VAPID/service-account guidance, custom-claims script and fail-closed rules draft — Phase 1
- ✓ Gen 2 Functions on Blaze with documented real spend guardrails (`maxInstances`, 256 MiB, emulator-first, no hard cap claim) — Phase 1
- ✓ Complete server-authoritative HTTPS contract: RBAC middleware, claims, Admin/Teacher/Student/Meetings/Exams routes, FCM service, sanitized exams and server-time grading — Phase 2
- ✓ Server-generated unguessable Jitsi room names with no client-controlled room field — Phase 2
- ✓ Flutter client core: sign-in, role routing, three adaptive dashboards, FCM token lifecycle, PWA/SW, desktop fallback and claims refresh — Phase 3
- ✓ Full role feature verticals: admin CRUD/classes/products/monitoring, teacher meetings/exams/results, student home/live join/timed exam/result, fail-closed rules and all three push triggers — Phase 4
- ✓ Finalized fail-closed Firestore rules with adversarial emulator proof, six-target build/run docs, honest test/build matrix and PWA limitations — Phase 5
- ✓ Admin Control Center: teacher permissions, on-behalf actions, class overrides, cancellations, announcements and the privileged audit log (20/20 requirements) — v1.1 milestone
- ✓ Altare Deployment Foundation in-repo: single-origin Express host (`/health` before auth, `/api/*` JSON 404, SPA fallback, revalidate headers, no COOP), loud service-account validation, repo-root deploy manifest, fail-loud origin-only `scripts/build-web.sh`, docs and Altare-origin web bundle — Phase 12 / v1.2 (live deployment, authorized domain and rollback pending operator UAT)
- ✓ Google Social Login in-repo: platform-branched web popup/redirect + native SDK + honest desktop copy, idempotent server student-only bootstrap, typed 409 account conflict, terminal pending-access screen, Account provider rows/Link Google, admin assign-by-UID and additive error details — Phase 13 / v1.2 (live popup/device/link UAT pending)
- ✓ Read/Write Hot-Path Fixes: bounded chunked student exam list, debounced/coalesced draft autosave with flush-before-submit, cursor-paginated admin users/classes/teachers APIs with composite index, and append/dedupe/Load more Flutter consumers — Phase 14 / v1.2 (device and integration-emulator re-run pending)
- ✓ Valkey Caching Layer in-repo: four-namespace allow-list/TTLs, lazy fail-open TLS client (250 ms), single-flight/negative caching/per-process stats, delete-on-write invalidation, admin-only never-cached stats route, adversarial proofs, cached teacher-roster API path, `docs/CACHING.md` and placeholder env docs — Phase 15 / v1.2 (live Valkey/TLS/`allkeys-lru`/production hit-ratio and device UAT pending)

### Active

- [ ] **DEPLOY-01..04 (live verification pending):** create/configure the Altare Always Free app at repo root `.` (Node 24, `npm start`, `/health`, raw-or-base64 `FIREBASE_SERVICE_ACCOUNT_JSON`), add the Altare host to Firebase Auth authorized domains, keep Vercel rollback origin-only until verified, confirm the app-slot count, and verify `/health`, JSON API 404, deep links, cache headers, sign-in/data load and no loopback/`/api/api/` in the deployed site. Rebuild `public/` if the real origin differs from `https://educonnect.go.altare.global`.
- [ ] **GOOGLE-01..05 (live verification pending):** verify the web popup from the deployed authorized origin, native Android/iOS/macOS sign-in (macOS unproven), both duplicate-email conflict orders and Link Google, linked-provider status, pending-access role assignment by UID, and Linux/Windows honest email/password copy on live providers/devices.
- [ ] **Live Valkey/TLS/measurement (CACHE-03 live sample pending):** confirm Altare-injected `REDIS_URL` for Valkey 8 Always Free 64 MB in the same region (`rediss://`), TLS verification/optional `REDIS_TLS_CA`, console `allkeys-lru`, live revoke/demotion adversarial behavior, real-device teacher roster, and sample `/api/admin/cache/stats` over a stated per-instance window (per-process counters reset on cold start/deploy/scale; no cross-instance aggregation).
- [ ] **Residual verification:** real-device UAT for exam autosave timing/flush and admin Load more lists; re-run all 19 Functions integration emulator suites at current HEAD (not re-run during v1.2 closeout; two changed in Phase 14).
- [ ] **Deferred to v2:** 100-user capacity validation and automated load harness (`CAPACITY-01`, `LOAD-01`).

### Out of Scope

- **Server-side video recording/storage, cloud recording, or playback archives** — explicit requirement: P2P streaming only, zero video data persisted
- **Self-hosted Jitsi / custom-branded meetings** — public `meet.jit.si` chosen for zero setup and cost; a configurable self-host URL may be added later
- **Email-based notifications** — product assignment explicitly triggers push only
- **Cloud Functions Gen 1 fallback** — Gen 2 selected with a Blaze spend cap; no runtime migration planned
- **Native push notifications on Linux/Windows/macOS** — platform limitation; Firestore listeners + local notifications fallback, documented honestly rather than faked
- **Real Firebase credentials committed to this repository** — the environment cannot create a Firebase project; setup docs, placeholder config files and scripts are provided and the operator supplies credentials
- **Paid third-party services** — hard constraint: free-tier-only infrastructure
- **Caching the caller profile/permissions or any exam authority** — attempts, submissions, answer keys, exam window, drafts, room names, audit, rate-limit docs and tokens must never enter Valkey; fresh caller reads preserve instant revocation
- **Default teacher/admin role for social sign-ups or role inferred from email domain** — privilege escalation; roles stay admin-assigned
- **Client-created `users` documents** — `users/{uid}` is Admin-SDK-only; server bootstrap/claims recovery is the only self-service path
- **Write-behind caching or Valkey as durable storage** — a cache loss must never lose data
- **Runtime configuration of `API_BASE_URL`** — it is a compile-time `--dart-define`; a runtime env var does nothing
- **Offset/increasing-limit pagination** — reads grow with data; opaque cursor pagination is the shipped pattern
- **Load testing against the real Firebase project** — burns the daily free quota; emulator/fake-seam tests plus a counted synthetic profile are the method

## Context

- Full technical brief supplied by the user on 2026-11-22, specifying the stack, schema, panels and features (Phases 1–4). This document captures that brief in intent; downstream phases treat it as the source of truth.
- Workspace `/home/oncehuman/Ashish/teaching_app` was empty at initialization; Git repository initialized on 2026-11-22. No existing codebase map or Firebase project existed; credentials remain absent from this environment.
- Firestore schema (as specified):
  - `users`: `uid`, `name`, `email`, `role` (`admin`|`teacher`|`student`), `fcm_tokens` (array, multi-device), `assigned_products` (array of product IDs), `created_at`
  - `classes`: `class_id`, `batch_name`, `teacher_id`, `student_ids` (array of UIDs), `created_at` (archive/drain metadata added in v1.1)
  - `meetings`: `meeting_id`, `class_id`, `teacher_id`, `title`, `scheduled_time`, `jitsi_room_name` (unique hard-to-guess string generated SERVER-SIDE), `status` (`scheduled`|`ongoing`|`ended`, plus v1.1 cancelled/continuity states)
  - `exams`: `exam_id`, `class_id`, `teacher_id`, `title`, `start_time`, `duration_minutes`, `total_marks`, `questions` (array of `{id, question_text, options[], correct_option_index, marks}`), `status` (`draft`|`published`, plus closed state), drafts/attempt snapshots added in v1.1
  - `submissions`: `submission_id`, `exam_id`, `student_id`, `answers` (map question_id → selected_option_index), `marks_obtained`, `submitted_at`, `auto_submitted` (bool)
  - v1.1 collections: `notification_events`, `announcements`, `audit_logs`, `exam_attempts`/drafts and rate-limit docs, all governed by fail-closed rules.
- Execution preference: GSD workflow with autonomous mode in v1.2; pause only for real blockers, manual verification or user decisions. Operator UAT is recorded honestly rather than skipped or claimed.
- Runtime context: OpenCode with GSD agents installed; `.planning/` artifacts are Git-tracked; v1.0/v1.1/v1.2 milestones live under `.planning/milestones/` after archival.

**Current codebase state (after v1.2):**
- Toolchain and stack observed: Flutter 3.50.1 / Dart 3.14.0 (`/home/oncehuman/flutter-350/bin/flutter`), Riverpod 3.5, Firebase Auth/Firestore/FCM, Node 22/24 Gen 2 Express 5 app, `jitsi_meet_flutter_sdk` 13.2 + web iframe/external fallback, `redis` 6.4.0 (Valkey 8), `google_sign_in` 7.2.0, `flutter_local_notifications` 23.x.
- v1.2 delivered 4 phases / 18 plans / 47 tasks; 51 commits after `0424450` at audit time; 201 files changed in the milestone range (including the generated `public/` bundle). Application/backend logic is covered by 419 Functions unit tests, 432 Flutter tests, 18 rules-source guards and 88 adversarial rules harness checks; `flutter analyze` is clean; `scripts/build-web.sh` exits 0. Integration emulator suites (19 files / 88 tests) were last observed green at the Phase 11 baseline and were not re-run at v1.2 HEAD.
- Known issues/technical debt: 9/16 v1.2 requirements await live operator UAT (DEPLOY-01..04, GOOGLE-01..05); committed web bundle is built against the documented example Altare origin and may need rebuilding for the real origin; production cache hit ratio is not yet measured; `.planning/WINDOWS.md` carries 24 open / 12 fixed / 36 total operator-UAT/environment items; Blaze budget alerts are not a hard spend cap, so keep `maxInstances`, 256 MiB and emulator-first development.

## Constraints

- **Tech stack**: Flutter (single codebase, all 6 targets) + Riverpod + Material 3; Node.js Firebase Cloud Functions (Gen 2) with Express-style routing (`onRequest(app)` serves `/api/*` and can serve the committed Flutter web `public/`); Firebase Auth, Firestore, FCM; Jitsi Meet via `jitsi_meet_flutter_sdk` (native) / iframe or external launch (web/desktop); Valkey via `redis` 6.4 for allow-listed non-authoritative reads only.
- **Infrastructure cost**: Free-tier-only — no paid services. Cloud Functions Gen 2 and Altare App Hosting require billing-enabled hosting backed by free Always Free allowances; Blaze budget alerts are not a hard cap. Guardrails: `maxInstances`, 256 MiB, emulator-first development, $0/$1 budget alerts and readiness to disable billing; Altare Always Free app-slot count is contradictory in docs and must be confirmed in the console.
- **Security**: Custom-claims RBAC verified in Firestore Rules AND in every Cloud Function/API route. Exam access, timing, and grading must be server-enforced; the client is never authoritative. Room names must be generated server-side and hard to guess. Caller profile/permissions are freshly read per request; Valkey may cache only the four allow-listed non-authoritative namespaces, must fail open with a bounded timeout, and must never store exam authority, room names, drafts, audit, rate-limit docs, tokens or secrets.
- **Privacy/data**: No video recording or storage anywhere server-side.
- **Firebase environment**: Fresh project setup; no real credentials are available in this environment. Docs and scripts cover email/password + Google provider, authorized domains, VAPID, raw-or-base64 `FIREBASE_SERVICE_ACCOUNT_JSON` handling and custom-claims bootstrap; `demo-educonnect` and `PLACEHOLDER_*` remain placeholders only.
- **Deployment/verification**: `API_BASE_URL` is the bare Altare origin only (never `/api`, never loopback) and is baked into the committed `public/` bundle; live Altare deployment, authorized domain, Vercel rollback, live Valkey/TLS/`allkeys-lru`/hit-ratio, live Google provider/popup/device and real-device hot-path UAT are pending operator verification and must not be claimed complete.
- **Desktop limitations**: Desktop platforms cannot receive native FCM; fallback must be real (Firestore listeners + local notifications) and the limitation documented. Native builds for Android/iOS/Windows/macOS/Linux remain toolchain-gated operator work.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Project name: EduConnect | Short, brandable; user-selected | ✓ Good |
| One Flutter codebase for all six targets | Explicit requirement; single source of truth | ✓ Good (web built/tested; native builds toolchain-gated) |
| Cloud Functions Gen 2 with Express-style routing | Explicit requirement; no separate server hosting, auto-scaling | ✓ Good (single Express app serves API and web build) |
| Blaze plan with $0 budget alert (not Spark) | Gen 2 functions require a billing account; free quota keeps cost at zero — honest handling of the free-tier constraint | ⚠️ Revisit (alert is not a hard cap; keep `maxInstances`/256 MiB/emulator-first) |
| Public `meet.jit.si` Jitsi instance | Zero setup, free, P2P; no self-hosted server needed | ✓ Good |
| Fresh Firebase project; docs + scripts + placeholders only | Environment cannot create a Firebase project or hold real credentials | ✓ Good (live provider/domain console UAT pending) |
| Phase-gated execution with user confirmation between phases | Explicit user initial instruction; v1.2 ran GSD autonomous mode and paused at real blockers | ⚠️ Revisit as workflow evolves; UAT deferral recorded explicitly |
| Desktop push fallback via Firestore listeners + local notifications | FCM unsupported natively on desktop; honest documented limitation | ✓ Good |
| Altare one-app deploy at repo root `.` (Express serves `/api/*` + committed `public/`), root manifest/lockfile/`Procfile` parity, origin-only `API_BASE_URL` baked by `scripts/build-web.sh` | One free app can serve both tiers; origin/loopback pre-flight prevents `/api/api/` and dead localhost bundles | ✓ Good (build/tests proven; live Altare origin/deploy pending; rebuild if origin differs) |
| `stripApiPrefix` API router gates auth per API group; `/health` before auth; JSON 404 before static/SPA; no pathless `authenticate` on static requests | Static assets/deep links must load without auth while every `/api/*` group stays protected and unknown API paths never return SPA HTML | ✓ Good |
| Loud `FIREBASE_SERVICE_ACCOUNT_JSON` validation (raw/base64 accepted; mangled/empty fails startup; no silent ADC fallback) | A green `/health` on broken credentials would hide a dead production path | ✓ Good |
| Cache-Control: revalidate shell/workers/manifest; immutable only on content-hashed asset basenames; no strict COOP header | Default Flutter web build does not content-hash assets, and Phase 13 web popup needs an opener | ✓ Good |
| Google auth platform matrix: web popup with redirect fallback, native `google_sign_in` SDK, Linux/Windows honest email/password note; server-only idempotent student bootstrap; memory-only pending link credential | Avoids broken web SDK/native paths, prevents privileged defaults/client profile creation, keeps role assignment server-authoritative | ✓ Good (live popup/device/link UAT pending) |
| Terminal pending-access screen with one automatic bootstrap + Check again; server role only; admin assign-by-UID with additive error `details` | No infinite spinner, no client role inference; admins can repair users by UID with typed conflict copy | ✓ Good |
| Hot-path bounds: chunked `class_id in` (≤10) + `status == published` on existing composite index; debounced/coalesced autosave with flush-before-submit; cursor pagination (`limit+1`, `(ts,id)` tie-break) on admin lists | Reads/writes stay bounded as data grows; established pagination pattern reused; existing response projections preserved | ✓ Good (device/integration-emulator UAT pending) |
| Valkey allow-list strictly four non-authoritative reads (`student-exams`/`student-meetings` 30 s, `teacher-classes`/`dashboard` 60 s; 5 s negative TTL empty lists only); 250 ms fail-open, per-key single-flight, error listener, delete-on-write invalidation, per-process snake_case stats on admin-only never-cached route | Cuts repeat Firestore reads without weakening instant revocation/exam authority; cache outage never fails requests; truthful per-process measurement window | ✓ Good (live Valkey/TLS/`allkeys-lru`/production hit-ratio and device UAT pending) |
| Capacity validation (`CAPACITY-01`/`LOAD-01`) deferred to v2 | User decision on 2026-12-22; avoid burning live quota with load tests and focus v1.2 on deploy/scale enablers | — Pending v2 decision |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-12-23 after v1.2 milestone*
