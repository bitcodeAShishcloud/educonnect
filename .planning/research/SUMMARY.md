# Project Research Summary

**Project:** EduConnect
**Domain:** Cross-platform Ed-Tech (Flutter 6-target client + one Express API over Firebase Auth / Firestore / FCM), milestone **v1.2 Deploy & Scale**
**Researched:** 2026-12-22
**Confidence:** MEDIUM

## Executive Summary

EduConnect v1.2 is not a greenfield build. It layers four scaling capabilities onto a shipped Ed-Tech app whose RBAC deliberately re-reads fresh authority on every privileged request: full hosting on Altare, Google social login, a Valkey cache in front of Firestore, and a documented 100-user capacity validation, plus the read/write hot-path fixes that make the last two meaningful. The researched consensus is that **deployment is the hub of the milestone**: the web origin must exist before Google's popup can be authorized, Valkey's `REDIS_URL` is injected by Altare, and capacity numbers only describe reality if they are measured against the final deployment. The correct build order is therefore deploy foundation → identity → hot-path fixes → caching → measurement, even though the brief lists the features in a different order.

The recommended technical approach is deliberately narrow. Google login is `google_sign_in` 7.2.0 on Android/iOS/macOS only and `signInWithPopup(GoogleAuthProvider())` on web; no SDK is added for web. Valkey is reached with one lazy node-redis 6.4.0 singleton over `rediss://` against the 64 MB Always Free instance (~38 MB usable with persistence). Capacity is proven with k6 2.4.0 against the Firebase emulator plus a counting Firestore proxy, never against the real project. Hosting is Altare App Hosting for the Express API (Node 24, `$PORT`, `/health`), with the Flutter web build served either by a second Altare app or by the same Express app. No new database, no session store, no job queue, no paid service.

The dominant risk is not performance; it is correctness under caching. The v1.1 decision that caller permissions are re-read per request exists so revocation is instant, and a naive cache of `users/{uid}` would silently reverse it. The second risk is identity plumbing: a fresh Google user has an Auth record but no `users/{uid}` document and no role claim, so without an explicit provisioning policy and a terminal "pending access" screen the user spins forever behind a 403. The third risk is deployment mechanics that look healthy but are dead: a deploy root that cannot resolve `express`, a `API_BASE_URL` compiled to localhost, or a mangled service-account variable that silently falls back to ADC behind a green `/health`. Each of these has a specific, testable prevention in PITFALLS.md, and the roadmap should treat those tests as acceptance criteria, not as documentation.

## Key Findings

### Recommended Stack

Only four additions are needed (details in `STACK.md`): `google_sign_in` 7.2.0 (mobile only), `redis` (node-redis) 6.4.0 in `functions/`, k6 2.4.0 as a local binary, and Altare App Hosting + managed Valkey 8 as the deployment target. The existing Flutter 3.50.1 / Riverpod 3.5 / Express 5.3 / Node 24 / firebase-admin 14.5.1 stack is locked and unchanged.

**Core technologies:**
- **`google_sign_in` 7.2.0** — native Google account picker on Android/iOS/macOS. Its 7.x API is `initialize()` → `authenticate()`; v6 `signIn()` snippets no longer compile. It has **no Linux or Windows implementation**, so those desktop targets keep email/password with honest copy.
- **`firebase_auth` 7.1.0 (`signInWithPopup`)** — the web Google path. Do not use `google_sign_in` on web (its 7.x web plugin cannot authenticate) and do not use `signInWithProvider` for Google (that is the native path for Apple/Microsoft/GitHub). Prefer popup over redirect: redirect hits "missing initial state" under third-party storage partitioning.
- **`redis` (node-redis) 6.4.0** — Altare's own Valkey docs use it; one client multiplexes every command over one socket. Pick exactly one client (not ioredis too). Requires an `error` listener or the Node process exits.
- **Altare App Hosting (Node 24) + managed Valkey 8 (64 MB)** — matches the repo's `engines.node: 24`; TLS-only `rediss://`; 128 clients. Always Free pool is 6 GB memory / 150 % CPU / 4 server slots per docs, though some help pages still say 4 GB / 125 % / one app slot.
- **k6 2.4.0** — free, scriptable, arrival-rate scenarios with thresholds; a binary, not an app dependency. `autocannon` is optional for single-endpoint throughput.

**Version facts are HIGH confidence (read from pub.dev, npm, Altare docs on 2026-12-22); integration recommendations are MEDIUM.**

### Expected Features

From `FEATURES.md`. The milestone's launch set is P1 for everything:

**Must have (table stakes):**
- **One Altare deployment serving Flutter web and the API** with correct cache headers, SPA fallback that excludes `/api` and assets, `/health`, platform secrets, authorized domains and a rollback story.
- **Google sign-in on web + Android/iOS/macOS**, honestly hidden on Linux/Windows, with a decided first-sign-in provisioning path, admin-assign-role-by-uid, and an account-exists link flow (pending credential → sign in with existing method → link). Never provision a privileged role.
- **Valkey fail-open cache-aside** on a small allow-list of non-authoritative reads, with TTLs, `allkeys-lru`, invalidation on the owning write paths, and a documented hit ratio.
- **A written capacity model** covering every traffic class (not just admin), with a reproducible 100-user scenario, headroom %, the binding constraint and a max-load estimate.
- **Hot-path fixes:** bounded student exam query, debounced/coalesced draft autosave, cursor-paginated admin lists.

**Should have (after validation):** Google link-from-profile and provider badges, cache single-flight/negative caching/warmer, automated load harness with per-route instrumentation, CI build+deploy pipeline with previews and uptime alerts, `--web-content-hash`.

**Defer (v2+):** blocking `beforeSignIn` (needs Identity Platform), extra social providers/SSO, multi-region or paid hosting, wider caching once invalidation discipline is proven. Sign in with Apple is a P3 decision if iOS ships Google login.

**Anti-features confirmed by research:** role inferred from a Google email domain or display name; a default `teacher`/`admin` role for social sign-ups; a separate Google-only user collection; client-created `users` documents; caching the caller profile or exam authority; write-behind caching; treating Valkey as durable storage; offset/increasing-limit pagination; proving capacity on emulator latency alone; running the load test against production; two Altare apps on a one-app plan; long cache lifetimes on `index.html` or service workers; runtime configuration of `API_BASE_URL`.

### Architecture Approach

From `ARCHITECTURE.md`. The target architecture keeps one Express API on Altare (Node 24, `$PORT`, `0.0.0.0`, `/health` before auth) talking to Firebase through a service-account JSON, plus a managed Valkey instance in the same region. The cache is governed by an **authority boundary enforced structurally**: every cache key must come from a builder in `cacheKeys.js`, and a unit test asserts the exported set equals the allow-list. Cacheable: sanitized student exam metadata, student meeting metadata, teacher class lists, admin dashboard counts (TTL 30–60 s). Never cacheable: `users/{uid}` caller profile/permissions, exam questions/answer key/window, `exam_attempts`, `submissions`, Jitsi room names, drafts, audit/rate-limit docs, ID tokens.

**Major components (new/modified):**
1. **`config/cache.js` + `services/cacheService.js` + `constants/cacheKeys.js`** (new) — lazy singleton Valkey client, fail-open read-through/delete-on-write with counters, and the closed key allow-list.
2. **`services/sessionBootstrapService.js` + `POST /auth/bootstrap`** (new) — idempotent first-sign-in identity reconciliation: create exactly one least-privilege `users/{uid}` in a transaction with a duplicate-email guard, then write a merged custom claim; the client forces one token refresh. Body carries nothing.
3. **`app/lib/core/auth/google_sign_in.dart` + `session_bootstrap.dart` + `pending_access_screen.dart`** (new) and `auth_gate.dart`/`auth_providers.dart` (modified) — platform-branched Google credential, bootstrap participation in role resolution, and a three-state gate that distinguishes "resolving" from "no role" (a terminal pending screen with Retry/Sign out, not an endless spinner).
4. **Domain services `examService`, `meetingService`, `classService`, `permissionService`, `firestoreService`** (modified) — bounded queries, cache invalidation after commit, cursor listing helpers.
5. **`scripts/loadtest/`** (new) — seed, emulator token minting, counting Firestore `Proxy` injected through existing `__setFirestoreProvider` seams, scenarios, and a report that maps operations → quota % → max users.
6. **`docs/CAPACITY.md` and `docs/CACHING.md`** (new) — operational documentation; `BUILD.md §10` cross-links rather than duplicating.

### Critical Pitfalls

From `PITFALLS.md` (33 items; the top ones):

1. **A Google-first user lands on an infinite spinner** (Auth user, no `users` doc, no role claim; `AuthGate` renders `_pending()` forever and `/auth/me` is behind `requireRole`). Avoid: explicit provisioning policy, distinct pending screen with sign-out and "Check again", a role-less recovery read behind `authenticate` only, admin assign-role-by-uid. Test a fresh Google user end to end.
2. **The admin-created email account collides with Google sign-in (both orders).** Admin `createUser({email})` registers a password provider with no password; Google later gets `account-exists-with-different-credential` with no recovery. Reverse order makes `POST /admin/users` throw a generic 500. Avoid: `getUserByEmail` first, typed `409 USER_EXISTS` offering "assign role to this account", explicit linking policy, never auto-merge.
3. **Caching the caller profile/permissions or exam authority** resurrects revoked access or leaks the answer key. Avoid: write the rule down next to `authorizePrivileged`, enforce via the key allow-list test, adversarial tests (revoke → retry must 403; demote → must `TOKEN_STALE`; cancel/unpublish mid-attempt → server still enforces).
4. **The web Google popup hangs or reports `popup-closed-by-user` while open** (strict COOP header, unauthorized Altare domain, lost user gesture). Avoid: no COOP or `same-origin-allow-popups`, authorized domains for every serving host, call `signInWithPopup` directly in the tap handler, redirect fallback with `getRedirectResult()`.
5. **The 100-user load test burns the real quota.** Avoid: `demo-` project id + emulator, pre-minted tokens, dummy FCM tokens, operation counts via the counting proxy; at most a tiny snapshotted live smoke test.
6. **Altare deploys the repo root while the API's dependencies live in `functions/`** → `MODULE_NOT_FOUND` behind a green health check. Avoid: choose and document one deploy root; verify a clean clone with `rm -rf node_modules && npm ci && npm start`.
7. **The web bundle is built with the default localhost `API_BASE_URL`.** It is a compile-time `--dart-define`; a runtime env var does nothing. Avoid: build with the Altare URL, copy the artifact where `.altareignore` includes it, stamp the build visibly.
8. **Express 5 SPA fallback** (`app.get('*')` throws at startup on path-to-regexp v8; ordering can swallow the API). Avoid: `health → API routers → static → app.get('/{*splat}') → JSON 404 for /api/*`.
9. **Mangled service-account env var silently falls back to ADC** behind a green `/health`. Avoid: base64 JSON or careful `\n` handling, validate at startup and fail loudly, assert emulator vars are absent, post-deploy authenticated read+write smoke test.
10. **Valkey operational traps** (`noeviction` fills at 38 MB; TTL-less keys; per-request clients; cache outage becoming API outage; stampede at TTL expiry; serialization drift; TTL-only invalidation). Avoid: `allkeys-lru` set in the console (CONFIG is managed), TTL everywhere, one client, 100–300 ms timeouts with fail-open, jitter + single-flight, cache the exact response payload, delete-on-write after commit.

## Implications for Roadmap

The four research files converge on a five-phase milestone. Ordering differs from the brief's listing in one important way: **hot-path fixes precede caching and capacity validation**, because a cache built over an unbounded scan validates the wrong system, and capacity numbers measured before the fixes describe the old system.

### Phase 1: Altare Deployment Foundation
**Rationale:** Everything else lands on this origin. The frontend host must exist before Google's popup can be authorized, Valkey connection is provisioned here, and capacity measurement is meaningless until the shipped deployment is the measured one. It is also where the "looks done but isn't" deploy failures live.
**Delivers:** A live Altare deployment: chosen and documented deploy root with one lockfile; Express serving `/health`, `/api/*`, the Flutter web build with correct cache headers and SPA fallback exclusions; `API_BASE_URL` baked at build time; base64 service-account secret with startup validation; `REDIS_URL` connected (cache plumbing present but disabled/no-op); authorized domains for the Altare host; rollback path; Valkey set to `allkeys-lru` with memory-only persistence in the app's region.
**Addresses:** One-app Altare deploy, cache headers, SPA fallback, health check, secrets, authorized domains.
**Avoids:** Pitfalls 11–14, 25, 26, 29, 32, 33; also prepares 3.
**Research flag:** **Needs a timeboxed spike first.** The Always Free app-slot question is unresolved (docs say 4 server slots / 6 GB; help pages say one app / 4 GB). The safe default is a single Express app that serves both the static build and `/api` — it works under either answer. Static-site runtime header control is also under-documented.

### Phase 2: Google Social Login
**Rationale:** Identity changes the invariant "every Auth user has a profile and a role", so it needs the deployed origin to be tested for real and must land before caching (cache invalidation hooks include role changes).
**Delivers:** `POST /auth/bootstrap` with the transactional duplicate-email guard and merged claim; admin assign-role-by-uid and typed 409 on create-user; platform-branched Google button (web popup, mobile SDK, hidden on Linux/Windows) with account-exists link flow; three-state `AuthGate` with a pending-access screen (Retry / Sign out); FCM side effects still driven by `authStateChanges`.
**Addresses:** Google social login table stakes; role-pending recovery.
**Avoids:** Pitfalls 1–5, 15, 16, 30.
**Uses:** `google_sign_in` 7.2.0, `firebase_auth` popup, `claimsService.setRole`.
**Research flag:** Light research; patterns are well documented. The one thing to verify against the real project is the "one account per email" setting and trusted-provider behavior for @gmail.com vs other domains.

### Phase 3: Read/Write Hot-Path Fixes
**Rationale:** These are prerequisites for both the cache and the capacity model. Fixing them first gives the cache stable, bounded paths to sit on and shrinks the model's biggest lines.
**Delivers:** `listStudentExams` constrained by the student's class ids (chunked `in`, existing composite index) instead of scanning all published exams; client autosave with 2 s trailing debounce + 5 s max wait + in-flight coalescing + unchanged-skip + flush on submit; cursor pagination (`limit + 1`, opaque `(ts, id)` cursor, `{items,next_cursor,has_more}`) copied from the shipped announcements/audit pattern for admin users/classes/teachers, with Flutter providers appending and de-duplicating.
**Addresses:** The three hot-path fixes.
**Avoids:** Pitfalls 22–24.
**Research flag:** **Standard patterns — skip research-phase.** The cursor pattern is already proven twice in this repo; the composite index already exists.

### Phase 4: Valkey Caching Layer
**Rationale:** Only after the authority boundary is documented and the hot paths are bounded. Caching before Phase 3 would cache an unbounded scan; caching before Phase 2 would miss the role-change invalidation hook.
**Delivers:** `config/cache.js`, `cacheService`, `cacheKeys` with the allow-list test; cache-aside on student exam list, student meeting list, teacher classes, admin dashboard counts; delete-on-write invalidation from exam publish/close, meeting changes, class membership/archive, and permission revoke; fail-open with 250 ms command timeout and error listener; hit/miss/error counters exposed at admin-only `GET /admin/cache/stats`; documented hit-ratio definition and measurement window.
**Addresses:** Valkey caching table stakes and the documented hit ratio.
**Avoids:** Pitfalls 6–9, 17–20, 27, 31.
**Uses:** node-redis 6.4.0, Valkey 8 (64 MB, TLS, `allkeys-lru`).

### Phase 5: 100-User Capacity Validation
**Rationale:** It is a measurement, not a feature; it depends on Phases 1–4 being done so the numbers describe the fixed, cached, deployed system.
**Delivers:** `scripts/loadtest/` (seed of 100 users / 10 classes / 50 exams, emulator token minting, counting Firestore proxy, scenarios for baseline day / exam day / announcement burst / admin paging), and `docs/CAPACITY.md` with assumptions, per-action operation counts, daily totals, % of 50K reads / 20K writes / 20K deletes, headroom %, binding constraint, `max_users` formula and the exact reproduce command. Cross-link from `BUILD.md §10`. A short budgeted live cross-check against Altare with console usage snapshot is an operator step.
**Addresses:** The capacity model, scenario, max-load estimate, separate estimates from measurements.
**Avoids:** Pitfalls 10, 21, 28.
**Research flag:** **Needs research-phase support** if the harness instrumentation (Proxy over Firestore, aggregation weighting convention) proves tricky during planning.

### Phase Ordering Rationale

- **Deployment first** because Google web login (authorized domains), Valkey (`REDIS_URL`) and capacity measurement all hang off the deployed origin. It is the only ordering all four research files agree on.
- **Identity before caching** because invalidation hooks must include role/permission changes, and the pending-access state is a prerequisite for testing revocation scenarios.
- **Hot-path fixes before caching and capacity** because a cache over an unbounded scan and a model over the old code both validate the wrong system.
- **Capacity last** because it consumes everything before it; `PITFALLS.md` explicitly keeps this dependency even if the roadmap renumbers.
- **One-app deploy is the safe default** for Phase 1: it satisfies the one-app reading of Always Free and still works if 4 slots exist.

### Research Flags

Phases likely needing deeper research during planning:
- **Phase 1:** Altare static-site runtime details, header control, app-slot count, deploy-root layout, `API_BASE_URL` origin-vs-`/api` documentation conflict (FIREBASE.md §10 says `.../api`; the client already appends `/api/` and would produce `/api/api/...`).
- **Phase 5:** load-harness instrumentation design and how to weight aggregation queries in the operation count.

Phases with standard patterns (skip research-phase):
- **Phase 3:** cursor pagination and debounce are established, already-shipped patterns in this repo.
- **Phase 2:** Firebase Google sign-in flows are well documented; only project-level settings need verification.
- **Phase 4:** the design is well specified by the research; the work is disciplined implementation plus adversarial tests.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | MEDIUM–HIGH | Versions and provider facts are HIGH (read from pub.dev/npm/Altare docs on 2026-12-22); integration recommendations are MEDIUM. |
| Features | MEDIUM | Milestone scope is HIGH (PROJECT.md); platform behavior verified against official docs (MEDIUM); codebase facts HIGH. |
| Architecture | MEDIUM | Repo code read directly is HIGH; Altare platform facts MEDIUM; capacity numbers are an illustrative model until measured. |
| Pitfalls | MEDIUM | Codebase-grounded findings HIGH; platform behavior MEDIUM; community-only patterns LOW. |

**Overall confidence:** MEDIUM

### Gaps to Address

- **Altare Always Free app slots / resources:** docs (4 servers, 6 GB, 150 %) disagree with help pages (1 app, 4 GB, 125 %). Resolve in the console during Phase 1; build the one-app Express-static variant, which is correct either way.
- **Altare static-site runtime specifics:** build command/output configuration, header control, whether a static app consumes a server slot. Timebox a spike; keep Vercel as fallback until Altare is green.
- **Firebase "one account per email" setting and trusted-provider behavior:** must be verified against the real project (no credentials in this environment). Decide the linking policy before building the conflict UX.
- **Valkey certificate:** decide `rejectUnauthorized:false` vs pinning the downloaded instance CA.
- **`API_BASE_URL` documentation conflict:** the deployed value must be the Altare **origin only**; fix `FIREBASE.md §10` and add a startup assertion or test.
- **Real quota usage:** only the Firebase console / Cloud Monitoring can show billed reads; the emulator model is an estimate. A short operator-run live cross-check is required to close the loop.
- **Flutter toolchain is not installed in this environment:** web build, Google button and autosave changes need operator UAT on a device.
- **macOS Google sign-in** is supported per pub.dev but unproven in this repo.

## Sources

### Primary (HIGH confidence)
- Repository code read directly (2026-12-22): `functions/src/**` (`middleware.js`, `config/firebase.js`, routes, services), `app/lib/core/**`, `firestore.rules`, `firestore.indexes.json`, `.altareignore`, `package.json`, `docs/BUILD.md §10`, `docs/BILLING.md`, `FIREBASE.md`.
- pub.dev: `google_sign_in` 7.2.0, `google_sign_in_web` 1.1.3, `google_sign_in_android` 7.2.20 (fetched 2026-12-22).
- npm registry: `redis` 6.4.0, `ioredis` 6.2.0, `autocannon` 9.0.0, `artillery` 2.0.34 (fetched 2026-12-22).
- node-redis README and client-configuration docs.
- Altare docs: App Hosting (`docs.altare.gg/apps`), Valkey (`docs.altare.gg/databases/valkey`), plans/resources (fetched 2026-12-22).
- k6 v2.4.0 release notes (2026-11-12).

### Secondary (MEDIUM confidence)
- Firebase official docs: Google/federated auth for Flutter and JS, custom claims, account linking, `fetchSignInMethodsForEmail` deprecation, authorized domains, Firestore billing/quotas/listeners/rules reads, FCM token best practices, emulator suite.
- Flutter docs: `google_sign_in` migration, build-and-release web (cache headers, `--web-content-hash`).
- Express 5 migration guide and path-to-regexp v8 routing.
- Valkey/Redis docs: LRU cache configuration, memory optimization, OOM errors.
- Google Identity / Android client authentication (SHA fingerprints, `serverClientId`).

### Tertiary (LOW confidence)
- Community write-ups on COOP/popup issues (cors.dev, firebase/flutterfire #12819/#18299, firebase-js-sdk #8541), cache stampede defenses, service-account env-var handling, Android SHA-1 troubleshooting. Used only as corroboration; needs validation during implementation.

---

*Research completed: 2026-12-22*
*Ready for roadmap: yes*
