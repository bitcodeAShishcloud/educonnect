# Feature Research

**Domain:** Deploy & Scale for a cross-platform, free-tier Ed-Tech app — EduConnect v1.2 (subsequent milestone on an existing app)
**Researched:** 2026-12-22
**Confidence:** MEDIUM overall. The four v1.2 feature areas come from the authoritative `PROJECT.md` milestone brief (HIGH). Platform behavior was verified against official Firebase, Flutter, Altare and Valkey documentation via web search (MEDIUM per the source-classification seam; web sources are MEDIUM, community blogs LOW). Facts about the existing codebase come from reading this repository directly (HIGH): `functions/src/routes/authRoutes.js`, `services/claimsService.js`, `services/firestoreService.js`, `services/examService.js`, `routes/adminRoutes.js`, `app.js`, `server.js`, `functions/index.js`, `firestore.rules`, `app/lib/core/auth/*`, `app/lib/core/api/api_providers.dart`, `app/lib/core/routing/app_router.dart`, `docs/BUILD.md` §10 and `docs/BILLING.md`.
**Scope:** Features dimension only, limited to the NEW v1.2 capabilities: Google social login, Valkey caching in front of Firestore, 100-user capacity validation, and single-host deployment. Email/password auth, custom-claim RBAC, dashboards, classes, Jitsi, exams, announcements, audit log and push are already shipped in v1.0/v1.1 and are treated as existing dependencies.

## Feature Landscape

### 1. Google social login

The existing system has email/password sign-in, custom-claim roles (`admin`/`teacher`/`student`), an Admin-SDK-only `users` collection (`allow create: if roleIs('admin')` in `firestore.rules`) and a `NoRoleView` fallback. Google login must slot into that model without creating a second authorization path.

#### Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **"Continue with Google" on the sign-in screen** | The milestone names it; every consumer Ed-Tech product offers it | MEDIUM | Web: `FirebaseAuth.instance.signInWithPopup(GoogleAuthProvider())` — no `google_sign_in` needed on web. Android/iOS/macOS: `google_sign_in` 7.x (`GoogleSignIn.instance.initialize(...)` → `authenticate()` → `GoogleAuthProvider.credential(idToken: ...)` → `signInWithCredential`). One platform-branched auth service, not two flows. |
| **Platform-honest availability** | A button that throws is worse than no button | MEDIUM | `google_sign_in` 7.2 supports Android, iOS, macOS and Web only — there is no Linux or Windows implementation. On desktop Linux/Windows show the option as unavailable with fixed copy; email/password remains. On web, `authenticate()` is unsupported by design; the Firebase popup path is the web implementation. |
| **Existing claims/role model is unchanged** | Role is the whole authorization model; it is verified in rules and every function | LOW | Custom claims live on the Firebase user (uid), not on a provider. A linked Google account keeps `role`. Never derive a role from the Google profile or email. `requireRole`, `authorizePrivileged` and `firestore.rules` need no change. |
| **First-time Google user is either provisioned or clearly refused** | A fresh Google uid has no `users/{uid}` document and no `role` claim; `users` create is Admin-SDK-only | MEDIUM | Preferred: admin pre-provisions the user by email (existing `POST /admin/users`). For self-service, a server route may create a doc with a non-privileged default and an audit row. Otherwise `AuthGate` sends them to `NoRoleView` ("Ask an administrator to assign one") with a Refresh action (`refreshRole`). Never let the client create the profile. |
| **Account-exists conflict handled without dead-ending** | A teacher who registered with a password and later taps Google must be able to continue | MEDIUM–HIGH | Catch `account-exists-with-different-credential`, keep the pending credential in memory, ask the user to sign in with their existing method, then `linkWithCredential(pending)`. Do **not** use `fetchSignInMethodsForEmail` to decide: it is deprecated and returns an empty list when email-enumeration protection is on (default for projects created after 2023-09-15). |
| **Trusted-provider semantics are understood and tested** | Google can silently take over an unverified password account | MEDIUM | Google is a trusted provider only for @gmail.com addresses. For a verified existing account the trusted provider links into the same uid and keeps credentials; for an unverified account it overwrites the account and removes the password. For non-Gmail domains Google is not trusted → the link flow above. Document and test both. |
| **Same sign-out and token-refresh path** | Google users must leave the FCM topic and clear local state exactly like password users | LOW | Reuse `signOut()` in `auth_providers.dart` (unsubscribe topic before FirebaseAuth sign-out). After sign-in force one `getIdToken(true)` so a role assigned mid-session appears; `RoleRouter` already swaps shells on the refreshed claim. |
| **Non-leaking error copy; cancellation is not an error** | Auth errors must not reveal whether an account exists; closing the popup is normal | LOW | Reuse the generic banner copy. Treat `popup-closed-by-user`, `cancelled` and `sign_in_canceled` as no-ops. Never render the SDK payload. |
| **Authorized domains configured for the hosted origin** | The Google popup refuses unknown origins | MEDIUM | Add the Altare domain (`<app>.go.altare.global`) to Firebase Auth → Settings → Authorized domains and to the Google OAuth client's authorized JavaScript origins. This couples Google login to the deployment phase. |

#### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Provider badge in the admin user list | Admins can answer "does this teacher sign in with Google or a password?" | LOW | Read `providerData` from the Admin SDK user record; expose only provider ids, never tokens. |
| In-app "Link Google" for signed-in users | One-tap sign-in next time, on the same uid and role | MEDIUM | `linkWithPopup` on web, `linkWithCredential` elsewhere; requires recent re-authentication for sensitive changes. |
| Admin pre-provision-by-email guidance | Matches how roles are assigned today and avoids self-service roles entirely | LOW | UI copy: "Create the user with the Google address, then they can use either method." Works cleanly for @gmail.com; document the link step for other domains. |
| Google display name/photo mirrored into the profile | Better admin UX and friendlier dashboards | LOW | Additive fields only; keep the locked schema fields unchanged. |
| Post-sign-in "role pending" screen with Refresh | Turns a dead end into a recoverable state | LOW | `refreshRole` already exists; add explicit copy and a retry button. |
| Blocking `beforeSignIn` to reject unknown users | Strongest place to fail closed | HIGH | Requires upgrading Firebase Auth to Identity Platform; a deleted blocking function that is still registered can lock every user out. Defer until the provisioning model is stable. |

#### Anti-Features

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Role inferred from the Google email domain (`@school.edu` → teacher) | "Teachers have school addresses" | Any Google account with that domain gets a privileged role; a complete auth bypass | Admin assigns roles in the existing claims route; social users start with no role. |
| A default `admin` or `teacher` role for social sign-ups | Convenience during demos | One click to privilege; violates fail-closed RBAC | No role → `NoRoleView`; admin assigns. |
| Separate Google-only user collection or role map | "Keep providers apart" | Forks identity, breaks audit, doubles every lookup | One `users/{uid}` per firebase uid; link providers to that uid. |
| Client-created `users` document on first Google sign-in | The SDK gives you the profile for free | Rules deliberately deny client create; accepting it reopens privilege injection | Server bootstrap route or admin provisioning. |
| Deciding the UI with `fetchSignInMethodsForEmail` | Classic tutorial pattern for the conflict flow | Deprecated; returns empty under email-enumeration protection → always the wrong branch | Catch the error, keep the pending credential, ask the user to sign in with their existing method, link. |
| Disabling email-enumeration protection to make linking easier | One setting fixes the tutorial | Reopens account enumeration across the whole project | Handle the error without the lookup. |
| Showing the Google button on Linux/Windows desktop | "All six targets" | `google_sign_in` has no implementation there; it throws | Hide/disable with honest copy; email/password still works. |
| Storing Google ID or access tokens | "Use them for APIs later" | New secret to leak; Firebase already owns the session | Exchange for a Firebase credential immediately, keep nothing. |
| Silent account merge by email | Users expect one account | Merging without proving ownership is account takeover | Explicit sign-in-with-existing-method-then-link. |
| Treating the Google email as verified for role selection | It looks verified | Firebase's trusted-provider rules are email/domain-specific; role is still admin-owned | Admin assigns roles; the claim is the only authority. |

### 2. Valkey (Redis-compatible) caching in front of Firestore

Altare's Always Free Valkey instance is 64 MB total: ~38 MB usable for data with RDB persistence (the default) or 48 MB memory-only, 128 clients max. That is a small cache: it must hold small, bounded, disposable projections. The Firebase Admin SDK bypasses rules, so a cache placed in the API can serve data that rules would never have allowed a client to read directly — authorization must always be checked before any cache lookup.

#### Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **Cache-aside helper with namespaced, versioned keys** | One place to get/set/invalidate; prevents ad-hoc key sprawl | MEDIUM | `educonnect:v1:<entity>:<scope>` with JSON values, `SET ... EX` TTL, `DEL` on invalidation. A version segment allows a deploy-time global flush without scanning. |
| **Allow-list scope: non-authoritative reads only** | The milestone explicitly scopes the cache; a cache is a copy, never the source of truth | MEDIUM | Safe candidates: class lists, sanitized exam metadata lists, announcement history pages, audit-log pages and label lookups, dashboard counts with a short TTL. Every cached read must still run its normal role/ownership checks first. |
| **Never cache authority or secrets** | One stale entry can grant access or leak an answer key | LOW–MEDIUM | Excluded: caller role/permissions, `correct_option_index`, exam window/deadline/attempt state, submissions and grades, Jitsi room names/join URLs, FCM tokens, service-account material, invite/idempotency keys. |
| **Fail-open with tight timeouts** | A cache outage must degrade to Firestore, not take the API down | MEDIUM | Wrap every cache call; on error/timeout return a miss and read Firestore. Configure connect/command timeouts (a default Redis client reconnect can hold a request for seconds), and never retry a cache read on the request path. |
| **TTL on every key + cache eviction policy** | 38 MB fills quickly; without eviction writes start failing | LOW | `allkeys-lru` (Valkey's own recommendation for a cache), TTL as the staleness bound, small values, bounded key cardinality. Monitor `evicted_keys` and memory. |
| **Invalidation on the write paths that change cached data** | Otherwise the cache is a random stale view | MEDIUM | Delete keys after the Firestore write commits (announcement send, exam publish/close, class archive/reassign, role change). If a path cannot invalidate, use a short TTL and document the staleness window. |
| **Connection from `REDIS_URL` only; TLS; lazy singleton** | Altare injects the variables on connect; secrets never live in code | LOW | `rediss://` URL (Altare sets `REDIS_TLS=true`), `socket.tls` via the URL, one shared client, connect lazily (no command at import), close on shutdown. |
| **Per-scope keys so users cannot share entries** | Cache poisoning/leakage between roles | MEDIUM | Include uid/class/role/audience in the key; never a bare `exams:list` shared across users. |
| **Hit/miss counters and a documented hit ratio** | The milestone requires a documented hit ratio, not a vibe | LOW | Counters per route (or `INFO stats` keyspace hits/misses) recorded in the phase results; state the measurement window and route mix. |
| **Cache is optional at boot** | The app must run before Valkey is attached and in local dev | LOW | Missing `REDIS_URL` → cache disabled with a log line; never a startup crash. |
| **No secrets in health output** | `/health` is unauthenticated | LOW | At most `{ok:true}` plus a coarse `cache: "up"|"down"|"disabled"`; never the URL, host or password. |

#### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Single-flight lock on a miss | Prevents a stampede of identical Firestore reads when a hot key expires | MEDIUM | `SET lock NX PX` then double-check; keep it best-effort (waiters fall back to Firestore) and never a correctness dependency. |
| Cache the expensive student exam-list projection per class | Directly attacks the known hot path (`listStudentExams` reads every published exam) | MEDIUM | Key by class (or uid) + exam-status version; invalidate on publish/close/unpublish; the sanitized projection is safe to cache. |
| Negative caching for short-lived not-found lookups | Saves repeated misses for deleted/missing ids | LOW | Very short TTL (seconds), only where 404 is not security-sensitive. |
| Per-route hit ratio metrics/logs | Turns the hit-ratio requirement into an operational signal | LOW | Structured log line `cache route=X result=hit|miss|error`; aggregate offline. |
| Warmer after deploy | Avoids a cold first hour | LOW–MEDIUM | Warm only bounded keys (e.g., admin list page 1) after the app starts; never all users. |
| Version bump as instant invalidation | Deploy-time correctness without key scans | LOW | Change the namespace version on a deploy that changes cached shapes. |

#### Anti-Features

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Caching the caller's role/permissions/profile | It is read on every privileged request (the biggest repeated read) | v1.1's deliberate decision is that permissions are re-read per request so revocation is instant; a cache delays revoke by its TTL | Keep the fresh read for authorization; cache only non-authoritative projections. If ever revisited, it needs explicit invalidation on every permission/role write and a very short TTL, documented as a security trade-off. |
| Serving protected data from cache before authorization | Faster hot path | A cache hit would bypass the ownership/role check; the Admin SDK has no rules | Authorize first, then read the cache. |
| Caching Firestore realtime listener results | "Realtime is expensive" | Valkey cannot push updates to clients; listeners are billed per delivered update regardless of where the data came from | Scope listeners narrowly; cache the one-shot API projections instead. |
| Write-behind (writes go to Valkey first) | Feels fast | Data loss on eviction/restart; the cache becomes authority | Firestore writes stay synchronous; invalidate after commit. |
| Using the cache for exam-attempt claims or idempotency locks | Distributed lock looks natural | Timing, grading and exactly-once attempts must be transactional in Firestore | Firestore transactions (already used for attempts, claims, rate limits). |
| No TTL / no eviction policy | "We'll delete when it changes" | On 38 MB the instance fills and then writes fail (with `noeviction`), or keys silently vanish | TTL everywhere + `allkeys-lru`. |
| Treating Valkey as durable storage | It has backups | It is a cache with nightly RDB snapshots and 3-day backup retention; a restart can lose recent keys | Firestore is the source of truth; the cache must be rebuildable. |
| Caching PII, ID tokens or answer keys | Convenience | Expands the breach surface and can leak via key inspection | Cache only sanitized projections; never credentials or answer keys. |
| Caching everything without measurement | "Redis is free, use it" | Complexity and stale-data bugs with no proven read reduction | Add a path to the cache only with a measured read count before/after. |

### 3. 100-user capacity validation against the free quotas

The Google-side free quotas are unchanged in v1.2: Firestore 50K reads / 20K writes / 20K deletes per day (resets ~midnight Pacific, no rollover, one free database per project), Auth 50K MAU, FCM free, Firestore egress 10 GiB/month. The API itself moves to Altare (4 GB RAM, 125% CPU, one app), so Cloud Functions invocation quotas only matter for any function that remains on Firebase. `docs/BUILD.md` §10 already models the admin control plane (~834 reads and 35 writes on an example busy day) but explicitly excludes student exam-taking traffic, client listeners and the v1.2 hot paths.

#### Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **A written cost model with assumptions, arithmetic and totals** | The milestone asks for documented max-load numbers, not a claim | MEDIUM | Per-operation read/write counts × assumed volumes, every multiplication shown, mapped against 50K/20K/20K per day. Follow the §10 style so it is auditable. |
| **Cover every traffic class, not just admin** | The current §10 estimate is admin-only; 100 users mostly generate student and listener traffic | MEDIUM | Include: privileged caller reads, student exam fetch/save/submit, exam attempt writes, realtime listeners (web/mobile, and the desktop fallback), announcement fan-out N+1, audit/history paging, dashboard `count()` aggregations, Google first-sign-in bootstrap, and security-rule `get()` (currently zero in this ruleset). |
| **Listener cost modeled explicitly** | Desktop fallback is listener-based and listeners are the classic silent read multiplier | MEDIUM | One read per document in the initial result set and per delivered add/update/removal; reconnect is billed as a new query (with offline persistence, only after 30 minutes offline). Multiply by concurrent viewers and update rate. |
| **Identify the binding constraint and compute max load** | "Validated for 100" needs a headroom statement and a limit beyond it | MEDIUM | Reads are expected to bind first; compute `max users ≈ daily read quota ÷ reads per user-day` (also per peak day, not average) and show headroom % at 100 users. Repeat for writes and deletes. |
| **Quota reset and overflow semantics documented** | Behavior at the limit is part of capacity | LOW | Midnight PT reset, no rollover. On Spark, operations fail until reset; on Blaze, usage is billed and only alerts fire (a budget alert is not a cap). |
| **A reproducible 100-user scenario** | A number without a scenario is not validation | MEDIUM–HIGH | Deterministic script/checklist: 100 users, stated role mix, N exam sessions, dashboards, listeners, announcements, admin pages; run against emulator for correctness and against a staging project (or with counters) for quota counts. |
| **Separate estimates from measurements** | The console Usage dashboard is an estimate; billing report is authoritative | MEDIUM | Tag every number `estimate` or `measured`, name the source and date, and note that zero-result queries and aggregation index reads are billed but not shown in the dashboard. |
| **Functions/API capacity note** | Moving the API to Altare changes what "server capacity" means | LOW–MEDIUM | At 100 concurrent users: Altare 4 GB/125% CPU for the API; if Gen 2 functions remain, `maxInstances: 5`, 256 MiB, 60 s are the ceilings (cold starts/latency, not quota). Auth MAU 50K is far from binding. |
| **A recorded result with headroom and a max-load estimate** | The milestone's explicit deliverable | LOW | A results section in `docs/` (or `BUILD.md`) with date, inputs, totals, headroom, what runs out first, and how to re-run. |

#### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Automated load harness (k6/artillery/locust) | Repeatable scenario instead of a hand-waved spreadsheet | MEDIUM | Scripts per flow (exam burst, dashboard, announcement) against the emulator or a staging project with thresholds; record results as artifacts. |
| Per-route read/write instrumentation | Replaces assumptions with observed counts | MEDIUM | Middleware counters around the Admin SDK helpers; log per request. Firestore does not expose per-query counts to the app, so count at the service-call level. |
| Worst-case burst scenario | 100 students starting the same exam at once is the real stress | MEDIUM | Same exam, same minute: attempt writes, draft autosaves, submissions; watch transaction contention and quota. |
| Headroom table per feature + "what runs out first" | Turns the model into a planning tool | LOW | e.g. reads: listeners X%, exam Y%, admin Z%.
| CI check that recomputes totals from constants | Model drifts when routes change | LOW–MEDIUM | A Node script asserts totals against the constants and fails on drift.
| Cost per active user/day and per exam session | Easy to communicate and compare | LOW | Derived from the model.

#### Anti-Features

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| "Free tier means unlimited" / a hard $0 guarantee | It is the product promise | Blaze has no hard cap; a budget alert only notifies; a spike can bill | Document the quota and the Blaze caveat honestly, as v1.0 did. |
| Proving capacity on the emulator alone | It is free and fast | The emulator does not bill; it cannot demonstrate quota headroom | Use the emulator for correctness/load behavior; derive quota numbers from the documented billing rules plus a real usage source. |
| Load-testing the production project | It is the only real backend | It burns the very daily quota being validated and can break real classes | Staging project, or bounded synthetic runs off-hours with a documented budget.
| Extrapolating one endpoint to all traffic | Fast to write | Exam-taking and listeners have completely different profiles from admin paging | Per-traffic-class lines.
| Counting only Cloud Function reads, ignoring client listeners | The API is the only code we wrote | Listeners are direct Firestore reads and often the largest multiplier | Inventory every listener and multiply by update rate × viewers.
| Assuming Auth MAU (50K) is the limit at 100 users | It is the famous free quota | Off by 500×; it hides the real bottleneck (Firestore reads) | Report every quota, but rank by % consumed.
| A single "max users" number without assumptions or date | Easy to cite | Misleading and unverifiable | Always ship the assumptions, date and scenario.
| Treating the Usage dashboard as authoritative | It is the visible number | It is an estimate; billing report takes precedence; some billed operations are not shown | Use the dashboard for spikes, state estimates as estimates.
| Ignoring security-rule `get()` reads | The ruleset does none today | Any future rule that reads a document bills per request | Keep the "no rule get()" invariant visible in the model.
| Optimizing writes when reads are the bottleneck | Writes feel expensive | Effort spent where the quota is not consumed | Rank by % of quota consumed first.

### 4. Deploying Flutter web + the Node API to one host (Altare)

Altare's Always Free team gets **one app** (plus one server slot), 4 GB RAM, 125% CPU and 15 GB disk. App Hosting deploys from GitHub, gives an HTTPS address on `*.go.altare.global` (custom domains via DNS + proxy), keeps apps always-on with no idle sleep, and runs Node.js 24 by default. Because there is only one app, the Flutter web build and the Express API must ship as one deployable unit: one Express server that serves the static build and mounts `/api`.

#### Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **One app serves both static web and API** | Always Free allows a single app; two apps would split the product | MEDIUM | `express.static(build/web)` + the existing routers under `/api` (the server's `stripApiPrefix` already makes `/api/*` and bare paths equivalent). Same origin removes CORS from the deployed path. |
| **SPA fallback that excludes API and asset paths** | Flutter web is a single page; deep links must load it | MEDIUM | Fallback to `index.html` only for navigation-like requests. Never for `/api/*`, `/health`, `/firebase-messaging-sw.js`, or a missing asset with an extension (return 404). Express 5 (5.3.0 here) uses path-to-regexp v8: `app.get('*')` throws — use `app.use(...)` or `app.get('/{*splat}', ...)`. |
| **Correct cache headers per Flutter's guidance** | A stale `main.dart.js` after deploy is the classic Flutter-web bug | MEDIUM | Hashed assets (`main.dart.<hash>.js`, `assets/**` with `--web-content-hash`): `public, max-age=31536000, immutable`. Unhashed bootstrap (`index.html`, `flutter_bootstrap.js`, `flutter.js`, `flutter_service_worker.js`, `manifest.json`, `version.json`): `no-cache`. `/api/**`: `no-store`/`private`. |
| **`API_BASE_URL` wired at build time** | The app reads `String.fromEnvironment('API_BASE_URL')` | LOW | Build with `--dart-define=API_BASE_URL=https://<app>.go.altare.global/api` (or `/api` on the same origin). It is compile-time: document that changing it requires a rebuild, not an env edit.
| **A reproducible Flutter web build in the deploy pipeline** | Altare's Node runtime has no Flutter SDK | MEDIUM–HIGH | Three viable shapes: (a) CI (GitHub Actions) builds `app/build/web` and the artifact is committed/uploaded; (b) Altare build command downloads the pinned Flutter SDK (slow, large, but works); (c) Docker image built in CI. Choose one and document it; never expect `flutter` to exist at runtime.
| **Secrets as platform variables** | Nothing real in the repo | LOW | `FIREBASE_SERVICE_ACCOUNT_JSON` (read by `functions/src/config/firebase.js`), `REDIS_URL` (added by Valkey connect), and any VAPID key. `PORT` comes from the platform; never hardcode. |
| **Bind `0.0.0.0` and the platform port** | The most common "works locally, not on Altare" cause | LOW | Already correct in `functions/server.js` (`process.env.PORT || 8080`, `0.0.0.0`). |
| **Authorized domains for the hosted origin** | Google popup and FCM web both care about origin | MEDIUM | Firebase Auth authorized domains += Altare host; Google OAuth JS origins += Altare host; service worker scope at `/`.
| **Health check** | Platform probes and the milestone's "live health check" | LOW | `/health` exists before auth and returns `{ok:true}`; add an Altare uptime check (alert to Discord/Slack is a plus).
| **PWA + messaging service worker served correctly** | The web app is installable and receives push | MEDIUM | `manifest.json`, icons, `firebase-messaging-sw.js` at the root with the current compat SDK version and config; VAPID key supplied at build/run.
| **`.altareignore` excludes sources but keeps the build** | Lean deploys without shipping the Flutter SDK or docs | LOW | Current ignore excludes `app/`, `docs/`, `.planning/`, `node_modules`, `**/build/` — that last pattern would exclude `app/build/web` if the build is committed there. Adjust or place the artifact where it is included.
| **Retire or mark legacy deploy configs** | `vercel.json` describes a different host | LOW | Keep as history or delete; the Altare deployment is the source of truth from v1.2 on.
| **A rollback story** | Deploys go wrong | LOW–MEDIUM | Altare keeps the old version serving until the new one builds and starts; use deploy hooks/snapshots and document the rollback step.

#### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| CI pipeline: test → build Flutter → build Node → deploy | One push, reproducible artifact, no local state | MEDIUM | GitHub Actions with Flutter pin 3.50.x; run Flutter tests and `npm --prefix functions test`; deploy via `altr` CLI or a deploy hook.
| `flutter build web --web-content-hash` | Immutable caching without stale-build bugs | LOW | Flutter 3.50+; produces hashed entrypoints and a `precache_manifest.json`.
| Preview deployments | Review UI changes before prod | LOW | Altare gives 3 previews per app on Always Free.
| Uptime/alerting to Discord/Slack | Know when the app is down | LOW | Altare uptime checks + webhook.
| `/version` endpoint with build id + git sha | Support can identify what is deployed without secrets | LOW | No config or credential detail.
| Docker image for reproducible runtime | Dev/prod parity | MEDIUM | Altare Docker Apps; still one app.
| Automated smoke test after deploy | Health + one authenticated read | MEDIUM | Run from CI against the new URL.

#### Anti-Features

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Two apps (web static + API) on Always Free | Clean separation | Always Free gives one app (and one server slot); the second deploy will not fit | One Express app serving both, or a paid plan. |
| Serving `index.html` for missing `/api/*` or missing asset files | "The SPA fallback handles everything" | Masks 404s as 200 HTML, breaks API clients and debugging, and can cache HTML as JS | Fallback only for navigation paths; explicit 404 for API/asset misses. |
| Long `max-age` on `index.html`, bootstrap or service worker | Fewer requests | Users stay on the old build for hours; service worker updates never land | `no-cache` for unhashed files; immutable only for hashed assets. |
| Runtime configuration of `API_BASE_URL` | "Change the API without rebuilding" | It is `String.fromEnvironment`, compiled in; an env file cannot change the built artifact | Build-time `--dart-define` per environment (or same-origin relative URL).
| Committing real service-account JSON, VAPID private key or `.env` | Convenience | Credential leak in Git history; violates the project's out-of-scope list | Platform variables/secrets; placeholders in the repo.
| Building Flutter inside the running app process | "One process does everything" | Flutter SDK is huge; the app has a memory budget and no SDK; requests would time out | Build in CI or at deploy time, serve the static output.
| Keeping `vercel.json` as the deploy truth | It already exists | Wrong host, wrong build model; doubles maintenance | Altare config/docs; delete or archive it.
| Assuming a custom domain has HTTPS automatically | Altare gives HTTPS on go.altare.global | Docs say custom domains need DNS and a proxy for HTTPS | Use the provided domain, or configure the proxy deliberately.
| Depending on CORS between two origins | Habit from separate hosts | Same-origin deployment makes it unnecessary; CORS misconfig is a classic outage | Same origin; keep the permissive dev CORS only for local tooling.
| Uploading `node_modules` or the Flutter SDK to the host | "Everything works offline" | Wastes disk and deploy time; platform installs dependencies | Use the platform's dependency install; `.altareignore`.
| Hardcoding the port | Local habit | The platform assigns `PORT`; a mismatch means no traffic | `process.env.PORT`.
| Using Altare cron for high-frequency tasks | Cron exists | Always Free's shortest interval is 5 minutes | In-process work, or accept 5-minute granularity.

## Feature Dependencies

```
Deploy on Altare (web + API in one app)
    ├──requires──> Flutter web build pipeline (CI artifact or pinned SDK at build)
    ├──requires──> API_BASE_URL build-time wiring (app/lib/core/api/api_providers.dart)
    ├──requires──> /health endpoint (exists) + authorized domains (Google popup, FCM web)
    ├──requires──> Platform secrets (FIREBASE_SERVICE_ACCOUNT_JSON; REDIS_URL from Valkey)
    └──enables──> Valkey attach and live capacity measurement

Google social login
    ├──requires──> A users/{uid} provisioning path (admin create exists; self-service needs a server route)
    ├──requires──> Existing role claim assignment (claimsService.setRole) and refreshRole
    ├──requires──> NoRoleView / role-pending recovery (exists)
    ├──requires──> Account-exists conflict UX (pending credential → sign in → link)
    └──requires──> Authorized domains from the deployment phase

Valkey caching
    ├──requires──> Deployed app + Valkey instance (REDIS_URL injected)
    ├──requires──> Invalidation on the write paths of every cached entity
    ├──enhances──> Hot-path fixes (student exam list, admin pagination)
    └──enables──> Capacity headroom and a documented hit ratio

100-user capacity validation
    ├──requires──> Hot-path fixes (measurable read reductions)
    ├──requires──> Valkey hit ratio if caching is claimed in the model
    ├──requires──> A listener inventory (web/mobile + desktop fallback)
    └──requires──> A measurement source beyond the emulator (staging usage/counters)

Hot-path fixes (already in v1.2 scope)
    ├──requires──> Admin list pagination (GET /admin/users and peers use unbounded listDocuments today)
    ├──requires──> Bounded student exam query (listStudentExams reads every published exam today)
    └──requires──> Client draft-autosave debounce (saveDraft costs 2–4 reads + 1 write per call)
```

### Dependency Notes

- **Deployment is the hub:** Google login's web popup depends on the Altare origin being authorized, Valkey depends on the app being connected to the instance, and capacity numbers depend on where the API actually runs. A roadmap that puts deployment first unblocks the other three.
- **Google login depends on provisioning, not on Firebase Auth:** the provider itself is one function call; the hard part is that `users` docs and roles are Admin-SDK/admin-only. Decide the first-sign-in path (admin pre-provision vs server bootstrap vs NoRoleView) before building UI.
- **The conflict flow cannot use the old tutorial API:** email-enumeration protection is on by default, so `fetchSignInMethodsForEmail` returns empty; the pending-credential → re-sign-in → link sequence is the supported path.
- **Trusted-provider behavior is asymmetric:** @gmail.com Google sign-ins can silently take over unverified password accounts (same uid, password removed); other domains hit the conflict error. Both need tests and copy.
- **Caching depends on invalidation:** a cache entry without an invalidation point is a documented staleness window. Prefer the few entities whose write paths are centralized (exam publish/close, announcement send, class archive/reassign).
- **The v1.1 permission decision constrains caching:** teacher permissions are re-read per request so revocation is instant. Caching the caller profile would reverse that decision and must not be smuggled in as "just a cache".
- **Capacity validation depends on hot-path fixes:** fixing the unbounded student exam scan and admin lists both reduces the measured load and makes the model's biggest lines real.
- **Listeners are the wildcard:** the desktop fallback deliberately uses Firestore listeners; at 100 concurrent desktop users, each delivered update is a read. The capacity model must multiply updates × viewers, not count one listener as one read.
- **One Altare app is a hard dependency:** web static and API cannot be separate Always Free apps, so the Express server must become the single entry point regardless of what the old Vercel config says.

## MVP Definition

### Launch With (v1.2)

- [ ] Single Altare app: Express serves the Flutter web build and /api, with correct cache headers, SPA fallback exclusions, `/health`, platform secrets and authorized domains
- [ ] Google sign-in on web + Android/iOS/macOS, honestly hidden on Linux/Windows, with a decided first-sign-in path and the account-exists link flow
- [ ] Valkey connected with fail-open cache-aside on a small set of non-authoritative read paths, TTL/eviction configured, hit ratio recorded
- [ ] Capacity model covering all traffic classes with 100-user scenario, headroom, binding constraint and a documented max-load estimate
- [ ] Hot-path fixes: bounded student exam query, debounced draft autosave, paginated admin lists

### Add After Validation (v1.x)

- [ ] Google link-from-profile, provider badges, role-pending refresh polish
- [ ] Cache single-flight lock, negative caching, warmers and per-route hit metrics
- [ ] Automated load harness with per-route instrumentation and a CI drift check
- [ ] CI build/deploy pipeline, preview deployments, uptime alerts, `--web-content-hash`
- [ ] Sign in with Apple if Google login ships on iOS (App Store review may require an equivalent option)

### Future Consideration (v2+)

- [ ] Blocking `beforeSignIn` (requires Identity Platform) to reject unknown users at the auth layer
- [ ] Additional social providers or SSO
- [ ] Multi-region or paid hosting when the free tier stops fitting
- [ ] Cache-aside for more entities once the hit ratio and invalidation discipline are proven

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| One-app Altare deploy with health check and API_BASE_URL | HIGH | MEDIUM | P1 |
| Google sign-in with first-sign-in path and link flow | HIGH | MEDIUM–HIGH | P1 |
| Valkey fail-open cache on non-authoritative reads | HIGH (milestone requirement) | MEDIUM | P1 |
| 100-user capacity model + scenario + max-load estimate | HIGH | MEDIUM | P1 |
| Paginated admin lists | MEDIUM | LOW | P1 |
| Bounded student exam query | HIGH | MEDIUM | P1 |
| Debounced draft autosave | MEDIUM | LOW | P1 |
| Cache headers + SPA fallback correctness | HIGH (silent breakage otherwise) | LOW–MEDIUM | P1 |
| Google provider badges / link-from-profile | MEDIUM | LOW–MEDIUM | P2 |
| Cache single-flight + metrics | MEDIUM | MEDIUM | P2 |
| Automated load harness | MEDIUM | MEDIUM | P2 |
| CI build/deploy + previews + uptime alerts | MEDIUM | MEDIUM | P2 |
| `--web-content-hash` immutable assets | LOW | LOW | P2 |
| Blocking functions / Identity Platform | MEDIUM | HIGH | P3 |
| Sign in with Apple (iOS) | MEDIUM | MEDIUM | P3 (decision at iOS release) |

**Priority key:**
- P1: Must have for the v1.2 milestone
- P2: Should have, add when possible
- P3: Nice to have, future consideration

## Competitor Feature Analysis

| Feature | Google Classroom | Moodle | Canvas LMS | Our Approach |
|---------|------------------|--------|------------|--------------|
| Social login | Google-only identity | OAuth2 plugins (Google/Microsoft) | Google via SSO/identity providers | Google added to existing email/password, same uid/claims, admin-owned roles |
| Caching | Fully managed Google infrastructure | Moodle cache stores (Redis/Memcached) in front of DB | Managed Redis/Memcached layers for sessions and queries | Valkey cache-aside for non-authoritative projections only; Firestore stays authoritative |
| Capacity planning | N/A to customers | Self-host sizing guides | Enterprise infrastructure | Explicit documented model against fixed free quotas, with headroom and max load |
| Hosting | Google-hosted | Self-host / partner host | SaaS | One Altare Always Free app serving Flutter web + Express API, Firebase for Auth/Firestore/FCM |

## Sources

Official documentation (MEDIUM confidence per the source-classification seam):

- Firebase Authentication: *Users in Firebase Projects* (trusted providers, automatic linking), *Error handling* (account-exists-with-different-credential), *Federated identity and social sign-in*, *Control Access with Custom Claims*, *Extend Firebase Authentication with blocking functions*, *Email enumeration protection*.
- Firebase documentation: `fetchSignInMethodsForEmail` deprecation; Flutter account-linking docs.
- Flutter: `google_sign_in` 7.2.0 README / MIGRATION / pubspec (Android, iOS, macOS, Web only); *Build and release a web app* (cache-header table, `--web-content-hash`); Flutter web FAQ.
- Altare: App Hosting docs; *What does Altare's Always Free plan include?*; Valkey docs (64 MB size, 38 MB with persistence, 128 clients, `REDIS_URL` variables, eviction policy); hosting guides (*How to host a web app*, *How to host a static website with a small Node server*); pricing page.
- Valkey / Redis: *Configuring Valkey as a cache* (`allkeys-lru`), key-eviction and memory-optimization docs, cache-aside pattern guides, node-redis vs ioredis client guidance.
- Firestore: *Understand Cloud Firestore billing* (free quota, listeners, security-rule reads, aggregation queries, index entries), *Usage and limits*, *Monitor usage*.

First-party repository evidence (HIGH): `functions/src/routes/adminRoutes.js` (unbounded `listDocuments('users')`), `services/examService.js` (`listStudentExams` reads all published exams; `saveDraft` reads), `services/claimsService.js` (merge-safe claims), `services/firestoreService.js` (user doc creation), `routes/authRoutes.js`, `app.js`, `server.js`, `functions/index.js`, `firestore.rules`, `app/lib/core/auth/*`, `app/lib/core/api/api_providers.dart`, `app/lib/core/routing/app_router.dart`, `docs/BUILD.md` §10, `docs/BILLING.md`, `FIREBASE.md`.

Community sources (LOW): Flutter/Firebase blog posts on web Google sign-in, Express SPA serving, and cache stampedes; used only as corroboration.

---

*Feature research for: EduConnect v1.2 Deploy & Scale*
*Researched: 2026-12-22*
