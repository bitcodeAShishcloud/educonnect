# Pitfalls Research

**Domain:** Adding full Altare deployment, Google social login, Valkey caching, 100-user capacity validation and read/write hot-path fixes to an existing Flutter + Firebase Ed-Tech app (EduConnect v1.2)
**Researched:** 2026-12-22
**Confidence:** MEDIUM overall. Codebase-grounded findings are HIGH (verified against `functions/src/**`, `app/lib/**`, `firestore.rules`, `package.json`, `.altareignore`, `vercel.json`). Platform behavior backed by official Firebase / Altare / Valkey / Express docs is MEDIUM. Community-only patterns are tagged LOW inline.

> **Scope.** v1.2 only, and specifically the mistakes made when *adding* these features to a shipped system: Google sign-in next to admin-provisioned email/password + custom claims, caching in an app whose RBAC re-reads fresh state on every privileged request, capacity testing against a hard free quota, and moving hosting. v1.0 pitfalls are in `.planning/research/PITFALLS.md`; v1.1 pitfalls are in `.planning/research/v1.1-PITFALLS.md`. Nothing here repeats those.
>
> **Provisional phase map.** The v1.2 ROADMAP does not exist at research time. Numbering follows the target-feature order in `PROJECT.md`; renumber when the roadmap is written:
> - **v1.2-1 Altare Full Deployment** — one app serving the Flutter web build + the Express API, health check, env vars
> - **v1.2-2 Google Social Login** — web popup + native mobile flow, provisioning of Google users
> - **v1.2-3 Valkey Caching Layer** — 64 MB cache, scoped to non-authoritative reads
> - **v1.2-4 100-User Capacity Validation** — documented max-load numbers against Firestore quotas
> - **v1.2-5 Read/Write Hot-Path Fixes** — student exam list scan, draft autosave debounce, admin list pagination
>
> **Dependency note:** capacity validation is only meaningful *after* caching and the hot-path fixes have landed. If the roadmap numbers them differently, keep that dependency: measure the fixed system, not the old one. The hard quota facts used throughout: Firestore free quota is **50,000 reads / 20,000 writes / 20,000 deletes per day**, reset around midnight Pacific.

---

## Critical Pitfalls

### Pitfall 1: [Google] A Google-first user lands on an infinite spinner (no `users` doc, no role claim)

**What goes wrong:**
Google sign-in creates a Firebase Auth user automatically, but nothing creates `users/{uid}` or sets a `role` claim. `AuthGate` (`app/lib/core/auth/auth_gate.dart:89-100`) treats "signed in but role null" as `_pending()` — the same 40 dp spinner used for bootstrap — so the user spins forever with no message. Every privileged request also fails with `403 caller profile missing` from `authorizePrivileged` (`functions/src/middleware.js:90-100`), which re-reads `users/{uid}` on each call. `GET /api/auth/me` cannot rescue them either: it sits behind `requireRole(['admin','teacher','student'])`, so a role-less token never reaches the handler.

**Why it happens:**
Email/password in this app is admin-provisioned end to end: `POST /api/admin/users` creates the Auth user, calls `setRole`, and writes the document (`functions/src/routes/adminRoutes.js:97-152`). Google adds a second, self-service origin of Auth users, and the old invariant "every Auth user has a profile and a role" silently stops being true.

**How to avoid:**
- Decide the provisioning policy explicitly and document it: (a) Google users are "pending" until an admin approves and assigns a role (recommended for an Ed-Tech app), or (b) first Google sign-in self-provisions a `users/{uid}` doc with a safe default (e.g. `student`) and a matching claim.
- Split the client state: signed-in-with-null-role must render a distinct "Pending access" screen with a sign-out action and a "Check again" button, not the bootstrap spinner. `AuthStatus.unknown` currently conflates the two.
- Add a role-less recovery read (e.g. `GET /api/auth/profile` behind `authenticate` only, not `requireRole`) that returns `{hasProfile, role, permissions}` so the client can explain the state and the server can log it.
- Extend the admin UI from "create user by email" to "assign role to an existing Auth uid": if `users/{uid}` is missing but the Auth user exists, create the document from the Auth record.
- Emulator test: fresh Google user → pending screen (not spinner), typed API state (not raw 403), admin assigns role → forced token refresh → dashboard.

**Warning signs:**
- The Google popup completes but the app spins.
- Function logs show `caller profile missing`.
- A uid exists in Auth but not in the `users` collection (the admin user list is Firestore-driven, so the person is invisible to admins).
- `auth/me` returns 403 for a freshly signed-in user.

**Phase to address:** v1.2-2 (policy, client state, admin path); the domain/header prerequisites in v1.2-1.

---

### Pitfall 2: [Google] The admin-created email account collides with Google sign-in (and the reverse order too)

**What goes wrong:**
`createAuthUser` calls Admin `createUser({ email })` (`functions/src/services/firestoreService.js:43-50`), which registers the **password** provider for that email even though no password is ever set. With Firebase's default "one account per email address" setting, a later Google sign-in for that email fails with `auth/account-exists-with-different-credential`. The documented recovery is to sign in with the existing provider and then link the pending Google credential — impossible for a user who has no password. The reverse order also breaks: if the user signed in with Google first, `POST /api/admin/users` throws `auth/email-already-exists`, which surfaces as a generic 500 (not a typed conflict), so the admin concludes the backend is down.

**Why it happens:**
Provisioning was written when the admin route was the only way an Auth account could come into existence. Google adds a second origin keyed by the same email with no coordination between them.

**How to avoid:**
- In the admin create route, call `getUserByEmail(email)` first. If an Auth user already exists, do not create: return a typed `409 USER_EXISTS` including the uid, and offer "assign role to this account" (the path from Pitfall 1) instead of failing.
- Write down the linking policy before shipping: Google-first + admin assigns role (simplest), or password-first + user links Google later via `linkWithCredential` after signing in.
- Never auto-link by email in the client without proving ownership of both credentials.
- Catch `auth/email-already-exists`, `auth/account-exists-with-different-credential` and `auth/credential-already-in-use` explicitly and map them to fixed UI copy.
- Test both orders in the Auth emulator with the same email.

**Warning signs:**
- Admins report "user already exists" for new hires.
- The Google button errors only for people who were supposed to already have accounts.
- Two Auth users share one email.
- The uid in `users/{uid}` is not the uid the person signs in with.

**Phase to address:** v1.2-2.

---

### Pitfall 3: [Google] The web popup hangs or reports `popup-closed-by-user` while the popup is still open

**What goes wrong:**
Three independent causes, all common:
1. **COOP.** If the Altare app sends `Cross-Origin-Opener-Policy: same-origin` (helmet's default; also added for multi-threaded Flutter WASM), the popup loses `window.opener`. The Firebase JS SDK polls `popup.closed`, reads `true` as soon as the popup reaches Google, waits 8 seconds and rejects with `auth/popup-closed-by-user`. The popup is visibly still open, so the user retries forever.
2. **Unauthorized domain.** The Altare hostname (`<app>.go.altare.global`) is not in Firebase Auth's authorized domains → `auth/unauthorized-domain` even though the popup opens. Projects created after 2025-04-28 do not include `localhost` by default either.
3. **Lost gesture / popup blocker.** Calling `signInWithPopup` after any `await` (fetching a provider, refreshing a token) can lose user activation → `auth/popup-blocked` on Safari and stricter browsers.

Related traps: `authDomain` pointed at the app's own domain without proxying `/__/auth/*` (popup lands on a 404), and `signInWithRedirect` fallbacks broken by third-party storage partitioning in Chrome/Firefox.

**How to avoid:**
- Send no COOP header, or `same-origin-allow-popups` on pages that open the popup; exclude `/__/auth/*` from any site-wide header rule. Verify: `curl -sI https://<app>/ | grep -i cross-origin-opener`.
- Add the Altare hostname (and every preview host that runs sign-in) to Firebase Auth → Settings → Authorized domains before testing on the deployed URL.
- Call `signInWithPopup` directly from the tap handler; do preparation before the gesture.
- Provide a redirect fallback that calls `getRedirectResult()` at startup, and document that it needs first-party storage.
- Test in a private window, signed out, on the deployed HTTPS URL.

**Warning signs:**
- Popup opens, then the error arrives 8–10 seconds later.
- DevTools shows `Cross-Origin-Opener-Policy: same-origin`.
- `auth/unauthorized-domain` in the console.
- Works on localhost but not on Altare; works in Chrome but not Safari.

**Phase to address:** v1.2-1 (headers, authorized domains) and v1.2-2 (flow + fallback).

---

### Pitfall 4: [Google] The platform matrix is assumed to be universal

**What goes wrong:**
`google_sign_in` (needed to obtain the Google credential natively) supports Android, iOS, macOS and web only. Linux and Windows have no implementation, so an unguarded Google button throws `MissingPluginException` / `UnimplementedError` there. On Android the SHA-1 of the key that actually signed the build must be registered (debug, upload and Play app-signing keys are three different fingerprints) and `serverClientId` must be the **Web** client ID; otherwise `ApiException: 10` (old SDK) or `[28444]` (Credential Manager, `google_sign_in` 7). On iOS a missing `REVERSED_CLIENT_ID` URL scheme fails silently. `google_sign_in` 7 replaced `signIn()` with `initialize()/authenticate()`, so v6-era snippets no longer compile. On web, mixing the `google_sign_in` web plugin with `signInWithPopup` creates two identity paths and two error models.

**Why it happens:**
The project genuinely targets six platforms, and Android debug builds work on the developer's machine, which creates the illusion that the flow is cross-platform.

**How to avoid:**
- Reuse the app's existing platform-facade pattern (as it does for Jitsi): web → `signInWithPopup`; Android/iOS → `google_sign_in` 7 → `GoogleAuthProvider.credential(idToken)` → `signInWithCredential`; macOS → decide and test; Linux/Windows → hide the button and explain ("use email/password, or sign in on web/mobile"), never a broken tap.
- Register every Android signing SHA-1/SHA-256 (debug, release/upload, Play app signing), re-download `google-services.json`, pass the Web client ID as `serverClientId`.
- Add the iOS URL scheme; verify macOS entitlements.
- Test matrix: web (Chrome) + Android emulator with a real Google account at minimum; document untested targets honestly, as the project already does for desktop push.

**Warning signs:**
- Works on one machine's debug build but not on a release/Play build.
- Error 10 or [28444] only on some builds.
- Linux/Windows crash on tap.
- iOS button does nothing.

**Phase to address:** v1.2-2.

---

### Pitfall 5: [Google] Linking or switching accounts silently strands uid-keyed data

**What goes wrong:**
Everything is keyed by uid: `users/{uid}`, deterministic submission ids (`examId_uid`), `exam_drafts`, `exam_attempts`, `fcm_tokens`, audit `actor_uid`, and `classes.student_ids`/`teacher_id`. When a person signs in with Google while an account for that email already exists, the outcomes are: (a) an error and no sign-in, or (b) if the project is set to "create multiple accounts per identity provider", a **second uid for the same human**. Then they see an empty app, their old grades are unreachable, the teacher's roster still lists the old identity, and notifications may go to the old account. `linkWithCredential` can also fail with `auth/credential-already-in-use` when the Google credential already belongs to another uid; the naive recovery signs in with it, which switches the current user mid-flow and bypasses the app's sign-out seam (FCM token unregistration, announcement topic unsubscribe) in `auth_providers.dart`.

**Why it happens:**
uid is treated as an implementation detail, but it is the primary key of every document and array in the system. Account linking looks like an Auth concern, not a data migration.

**How to avoid:**
- Deliberately choose the single-account-per-email setting (recommended) and handle `account-exists-with-different-credential` with explicit UI: "This email already has an account. Sign in with your password to connect Google."
- Never auto-merge accounts. Merging uid-keyed data is an admin operation with an audit trail (move document ids, rewrite `student_ids`, re-key drafts/submissions) or an explicit support decision.
- If a credential is already in use, force a full sign-out through the existing `signOut()` seam before any new sign-in; never call `signInWithCredential` on top of an active session.
- Add an admin reconciliation view by email (both uids, providers, last sign-in).
- Test: password account exists → tap Google → clear message; sign in with password → link Google → same uid and data visible.

**Warning signs:**
- The same email appears twice in Auth.
- "My exams are gone."
- Notifications arrive on the previous account after switching.
- Submissions unreachable after a sign-in-method change.

**Phase to address:** v1.2-2.

---

### Pitfall 6: [Cache] Caching the caller profile or permissions resurrects revoked access

**What goes wrong:**
`authorizePrivileged` re-reads `users/{uid}` on every privileged request, with an explicit in-code rule that a module-scope cache is forbidden because a warm instance would keep a revoked permission alive (`functions/src/middleware.js:57-66`). The first instinct of "add a caching layer to cut Firestore reads" is to cache exactly that read. A Redis entry with a five-minute TTL means a revoked teacher permission, or a demoted admin's role, stays usable for five minutes across every instance; `TOKEN_STALE` detection can also be masked because the cached document still matches the stale claim. A previously documented security invariant quietly becomes a documented lag.

**Why it happens:**
The profile read is the most obvious repeated read in the hot path, and caching it looks like a pure win. "Authorization input" and "data" look identical in code.

**How to avoid:**
- Write the rule down before writing the cache: **never cache `users/{uid}`, permissions, roles, or any value an authorization decision depends on.** Put it as a comment next to `authorizePrivileged` and a test that greps for it.
- If the profile read ever really costs too much, use write-through invalidation on every role/permission/admin write (or a claims-only design), never a passive TTL cache.
- Cache non-authoritative aggregates instead: admin dashboard counts, authorized class metadata, sanitized exam projections.
- Test: revoke a permission then retry immediately (must fail); demote an admin then retry (must `TOKEN_STALE`).

**Warning signs:**
- `cache.get('user:' + uid)` anywhere near middleware.
- A permission revoke takes effect only after minutes.
- A TTL constant named `AUTH_TTL` or `ROLE_TTL`.
- Tests that pass with a warm cache and fail after a flush.

**Phase to address:** v1.2-3; re-checked in v1.2-4 and any hardening phase.

---

### Pitfall 7: [Cache] Caching authoritative exam state (window, attempt, submission, answer key)

**What goes wrong:**
Exam authority is computed server-side on every call: `getExamForStudent` checks the server-time window and enrollment, `submitExam` re-reads the exam, rejects duplicates via deterministic ids, grades, and writes the submission; `saveDraft` writes through the server. Caching any of that creates real failures: a cached exam outliving an unpublish/cancel grants access after the teacher closed it; a cached "no attempt yet" lets a duplicate submission through; a cached answer key in a shared cache is one console key browse or `KEYS *` away; a cached window decision accepts a late submit. Even caching the *sanitized questions* under `exam:{id}` alone serves questions to a student who was removed from the class.

**Why it happens:**
The exam read is expensive and repeated, so it is the most tempting cache target. The distinction between "projection the server already sanitized" and "authority the server must re-check" is easy to blur.

**How to avoid:**
- Allowed cache surface only: sanitized, non-authoritative projections with (a) every scope input in the key (uid where user-specific), (b) a short TTL, (c) invalidation on the owning write (publish/cancel/edit/class change), (d) never the answer key, never attempt/submission existence, never the window decision.
- The window check, duplicate check and grading stay in the function reading Firestore fresh (or re-check after any cache hit).
- Treat the cache as an accelerator, not a source of truth: `submitExam` must work with Valkey completely down.
- Test: unpublish/cancel mid-attempt, remove a student, expire the key, submit → the server still enforces.

**Warning signs:**
- `exam` or `key` appears in a cache key name.
- Grading tests pass only with a warm cache.
- Flushing the cache changes exam behavior.
- A cache TTL longer than the exam window.

**Phase to address:** v1.2-3.

---

### Pitfall 8: [Cache] Unscoped cache keys leak room names and per-user data

**What goes wrong:**
`jitsi_room_name` is released only by the authorized join route; `firestore.rules` denies all direct reads of `meetings` because the room name is a bearer capability. A cache entry like `meeting:join:{meetingId}` holding the join URL bypasses that: a student removed from the class, a teacher from another class, or anyone with a guessed meeting id gets the room from cache without the ownership/enrollment check. The same class of bug: `student:exams` without uid, `admin:users` under a shared key that a teacher path can read, or `exam:{id}` after per-user sanitization. Key injection is also possible if user-controlled ids contain the separator (`exam:123` vs `exam:123:answers`).

**Why it happens:**
Caching is added at the service layer where the authorization context (`req.caller`) is no longer in scope, so the key is built from the only thing at hand: the document id.

**How to avoid:**
- Authorize first, then read cache; or include all authorization inputs in the key and re-verify membership before serving.
- Key convention with namespace + version + every scope input: `v1:meeting:join:{uid}:{meetingId}`, `v1:student:exams:{uid}`. Validate/normalize ids (reject or hash separators).
- Never cache a response that varies by role/permission under a role-free key. A test can enumerate cache keys and assert uid is present for every per-user endpoint.
- Remember the Altare console key browser can read values: no ID tokens, no answer keys, and short TTLs even for authorized room names.

**Warning signs:**
- A cache key string without uid in code review.
- A removed student can still join.
- `KEYS *` shows one shared entry for all users.
- Cache values contain `jitsi_room_name` or tokens.

**Phase to address:** v1.2-3.

---

### Pitfall 9: [Cache] A cache outage becomes an API outage

**What goes wrong:**
With default client behavior, a Redis/Valkey outage (restart after a size change, password reset, TLS/networking problem) makes commands queue and requests hang until the function or server timeout. `redis://` instead of `rediss://` (Altare requires TLS), or certificate verification against the per-instance cert, makes every request slower and eventually 500. An unhandled client `error` event can crash the Node process. And wrapping a route in a cache call without a fallback turns a degraded dependency into a total outage.

**Why it happens:**
The cache is introduced as an optimization but wired as a dependency: `await cache.get(...)` at the top of the handler with no timeout and no catch.

**How to avoid:**
- One client per process; `rediss://`; `socket.tls` per Altare's guidance (`rejectUnauthorized:false` unless the instance CA is downloaded).
- `connectTimeout` and command timeout around 100–300 ms, `maxRetriesPerRequest` small, `enableOfflineQueue:false` (or bounded).
- Always `client.on('error', ...)`; wrap every cache operation in `try/catch` and fail open to Firestore, with a counter and a log.
- Keep `/health` independent of cache and Firebase (it currently is, `functions/app.js:41-43`); optionally report cache status separately, but a cache failure must not fail the health check.
- Test with Valkey stopped and with a wrong password.

**Warning signs:**
- Requests hang when the instance restarts.
- `ECONNREFUSED` / `OOM` storms in logs.
- The deploy health check fails because the app connects to Redis synchronously at startup.
- A cache error appears as a 500 with a stack trace.

**Phase to address:** v1.2-3.

---

### Pitfall 10: [Load] Running the 100-user test against the real Firebase project

**What goes wrong:**
A realistic 100-user exam scenario against the production project can consume a large fraction of 50K reads / 20K writes in one run, and every retry, listener update and rules `get()` adds more. On Blaze, overage is real money, which contradicts the project's $0 promise; on the free quota, real users are locked out for the rest of the day (reset at midnight Pacific). Test-data cleanup spends the 20K deletes. Auth churn (100 sign-ins per iteration) hits Identity Toolkit rate limits and pollutes the project's user list. A run that crosses midnight PT produces meaningless mixed-day numbers. A budget alert will not stop any of this.

**Why it happens:**
The deployed API is the realistic target, and it is already wired to the real project through `FIREBASE_SERVICE_ACCOUNT_JSON`. Load scripts default to whatever URL they are given.

**How to avoid:**
- Run against the emulator suite with a `demo-` project id, so unconfigured services fail instead of reaching production.
- Pre-generate ID tokens with Admin SDK custom tokens and reuse them per virtual user; never sign in per request.
- Disable FCM sends (use dummy tokens) during the test.
- Instrument operation counts in the API/client rather than consuming the real quota; if a real-project smoke test is unavoidable, keep it tiny (<1%), snapshot usage before/after, set a hard stop, and clean up on the emulator.
- Never run the load test against a project holding real users' data.

**Warning signs:**
- Firebase console usage jumps after a test run.
- Any Blaze cost after a test.
- The test script points at the production project id.
- Test users appear in the real `users` collection.
- Developers share one project for dev, demos and testing.

**Phase to address:** v1.2-4 (harness setup is part of the capacity phase, ideally before the first run).

---

### Pitfall 11: [Deploy] Altare deploys the repo root but the API's dependencies live in `functions/`

**What goes wrong:**
The root `package.json` has no dependencies (`"start": "node functions/server.js"` only), while `express`, `firebase-admin`, `firebase-functions` and `cors` are declared in `functions/package.json` with `functions/package-lock.json`. `.altareignore` excludes `node_modules/` and `**/node_modules/`, so `functions/node_modules` is not uploaded either. Altare installs at the deploy root, finds nothing, starts `node functions/server.js`, and crashes with `Cannot find module 'express'`. The health check never passes; if an old version is still running, the failure is hidden behind it.

**Why it happens:**
The repo has two Node package boundaries (Firebase Functions + a root wrapper), which is normal for Firebase projects but not for a plain Node host that installs one root.

**How to avoid:**
- Choose one root explicitly and document it. Either set Altare's Root directory to `functions/` (start command relative to it; the built web assets copied inside), or make the repo root the real app: move/copy the runtime dependencies into the root `package.json`, keep exactly one lockfile, and point `start` at a server that resolves them.
- Verify on a clean clone at the chosen root: `rm -rf node_modules && npm ci && npm start`.
- Keep `.altareignore` consistent with the choice (it currently also excludes `app/`, which contains the web build output).
- Remember Always Free has **one app slot**: the frontend and API cannot be two Altare apps. Serve the Flutter web build from the same Express app.

**Warning signs:**
- Build succeeds but runtime logs `MODULE_NOT_FOUND`.
- Two package.json files with different dependency sets.
- `npm start` works locally because a leftover `node_modules` exists.
- Deploy root not written down anywhere.

**Phase to address:** v1.2-1.

---

### Pitfall 12: [Deploy] The web bundle is built with the default `API_BASE_URL` (localhost) and never rebuilt

**What goes wrong:**
`API_BASE_URL` is a compile-time `--dart-define` (`app/lib/core/api/api_providers.dart`), defaulting to `http://localhost:5001`. On Altare, setting an environment variable named `API_BASE_URL` does nothing to the already-compiled `main.dart.js`; the deployed PWA calls the user's own localhost and every request fails (or is blocked as mixed content on an HTTPS page). `.altareignore` also excludes `app/`, so if the Flutter web output stays in `app/build/web`, it is not even uploaded; if it is uploaded from elsewhere, it may be a stale build from a previous deploy.

**Why it happens:**
"Environment variable" reads as runtime in every other part of the stack. Dart web compilation inlines `String.fromEnvironment` at build time.

**How to avoid:**
- Make the deploy pipeline build the web app with `--dart-define=API_BASE_URL=https://<app>.go.altare.global` (or a same-origin absolute base) before packaging, then copy `app/build/web` into a non-ignored `public/` directory.
- Stamp the build (version/commit) into the app or a `/version` endpoint and show it, so a stale bundle is visible.
- Log the effective base URL at startup (non-secret).
- Document in `docs/BUILD.md` that runtime env vars cannot change it.

**Warning signs:**
- The deployed app calls localhost.
- It works on the developer's machine (where the emulator is running).
- The UI does not change after a deploy.
- An `API_BASE_URL` variable sits in the Altare console with no effect.

**Phase to address:** v1.2-1.

---

### Pitfall 13: [Deploy] Express 5 SPA fallback: startup crash or swallowing the API

**What goes wrong:**
Adding `app.get('*', ...)` to serve the Flutter SPA throws `Missing parameter name` at route registration on Express 5 (this project uses express 5.3.0 + path-to-regexp v8), and the server never starts. The mirror mistake is ordering the fallback before `/api`, so an unknown API route returns `index.html` with 200 and the Dart `ApiClient` tries to `jsonDecode` HTML (or reports a confusing 502). A third variant: static middleware with an SPA extension fallback serves `index.html` for `/health` or `/api/...`.

**Why it happens:**
Every SPA-hosting tutorial is written for Express 4, where `'*'` works. The failure only appears when the server boots, i.e. at deploy time.

**How to avoid:**
- Mount order: `health → API routers → express.static(public) → app.get('/{*splat}', sendIndex) → JSON 404 for /api/*`.
- Use the named wildcard `/{*splat}` (matches `/` too) or a path-less middleware; never `app.get('*')`.
- Register an explicit JSON 404 handler under `/api` before the SPA fallback.
- Test: `/health` → JSON; `/api/unknown` → JSON 404; `/some/spa/route` → HTML 200.

**Warning signs:**
- Server exits at startup with a path-to-regexp error.
- API 404s render HTML.
- `Content-Type: text/html` on API responses.
- `/health` returns the app shell.

**Phase to address:** v1.2-1.

---

### Pitfall 14: [Deploy] Mangled service-account env var silently falls back to ADC → a healthy-looking dead API

**What goes wrong:**
`config/firebase.js:16-31` reads `FIREBASE_SERVICE_ACCOUNT_JSON`, `JSON.parse`s it and on any parse error calls plain `initializeApp()` (Application Default Credentials) with no log. Altare has no ADC file, so Auth/Firestore calls fail at request time. `/health` touches no Firebase service, so the platform health check passes and the deploy is marked live while every real request 500s. Common mangles: multi-line JSON pasted through a console that strips quotes/newlines, PEM keys with literal `\n` vs real newlines, or exceeding the 32 KB variables limit. Related: emulator variables leaked from local dev (`FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST`) make the Admin SDK dial localhost.

**Why it happens:**
The catch block was written to be graceful, but on a host without ADC "graceful" means "boots and fails later". The health check only proves the process is up.

**How to avoid:**
- Store the service account base64-encoded in one variable (`FIREBASE_SERVICE_ACCOUNT_JSON_B64`) and decode, or use three fields with `private_key.replace(/\\n/g, '\n')`.
- Validate credentials at startup and fail loudly (throw, or a `/ready` endpoint returning 503) instead of silently using ADC.
- Log the resolved project id at boot (never the key).
- Assert emulator variables are absent in production.
- Add a post-deploy smoke test that performs one authenticated read/write through the API, not just `/health`.

**Warning signs:**
- Health is green but every API call is 500.
- Logs say `Could not load the default credentials`.
- `project_id` is undefined.
- It works only in the emulator.

**Phase to address:** v1.2-1.

---

## Moderate Pitfalls

### Pitfall 15: [Google] Role granted but never visible on the client (claims refresh trigger gap)

The existing refresh triggers are app resume (`claims_refresh_observer.dart`) and a `tokenRefreshRequired` response from a request the client itself made (`token_refresh_hook.dart`). A pending Google user makes no privileged request and may never background the app, so a role grant is invisible until a manual restart; a PWA can stay open for days. **Avoid:** an explicit "Check again" action on the pending screen that calls `getIdToken(true)` and invalidates `roleProvider`; optionally a Firestore listener on the owner-readable `users/{uid}` doc while pending, or an FCM/notification event when an admin grants a role. Do not add a third unbounded refresh loop. **Warning signs:** admin says "I gave them teacher" and the spinner remains; the decoded token lacks `role`; only a full reload fixes it. **Phase:** v1.2-2.

### Pitfall 16: [Google] Post-sign-in side effects skipped or duplicated on the Google path

`AuthGate` owns the FCM token lifecycle through `ref.listen(authStateProvider)` and calls `notificationService.unregister(previousUser.uid)` on sign-out/account switch, plus announcement-topic syncing keyed by role (`auth_gate.dart:51-87`). A Google sign-in handler that writes its own navigation or calls `signInWithCredential` on top of an existing session can skip that listener transition, leaving the previous account's token registered (notifications for the old user) or the new token unregistered. The `users/{uid}.fcm_tokens` owner update also fails if the Google user's document does not exist yet. **Avoid:** let `authStateChanges` drive everything; do not sign in on top of a live session; register FCM tokens only after the user document exists; test account switching on one device. **Phase:** v1.2-2.

### Pitfall 17: [Cache] Expiry stampede: 100 users, one key, 100 Firestore scans

All 100 users hit the same dashboard/class-list key; at TTL expiry every request misses at once and runs the same Firestore query. With expensive queries (exam list scan, admin user list) this is a burst of hundreds of reads exactly when the quota is tight, and it can cascade as the origin slows. **Avoid:** TTL jitter; in-process single-flight plus a cross-instance `SET lock:{key} {token} NX PX <ms>` with Lua compare-and-delete release; stale-while-revalidate only for non-authoritative data; bounded wait then fall back to Firestore (never hang); lock TTL above worst-case query time. **Warning signs:** read spikes at round TTL boundaries; identical queries in logs at once; stampedes-suppressed counter at zero. **Phase:** v1.2-3, measured in v1.2-4.

### Pitfall 18: [Cache] 64 MB with `noeviction` (and persistence) fills up, and `CONFIG` is not yours to run

Altare's Always Free Valkey is 64 MB, of which only ~48 MB is available for data memory-only and ~38 MB with persistence (Altare docs), with 128 max clients. The default eviction policy is `noeviction`: once full, `SET` returns `OOM command not allowed` while reads keep working, so the cache silently stops storing and every miss keeps hitting Firestore. The opposite mistake: switching to `allkeys-lru` while also storing rate-limit or topic keys there, and losing them silently to eviction. Caching large payloads (full admin user lists, exam documents with questions, base64 assets) exhausts 38 MB quickly. Note `CONFIG` is a managed command on Altare, so the policy must be changed in the console (Settings → Data), not from app code. **Avoid:** `allkeys-lru` (or `volatile-lru` only if every key has a TTL), a TTL on every key, bounded value sizes, no whole collections/documents, monitoring of `INFO memory` / `evicted_keys` / hit rate, and keeping only reproducible cache data here. **Warning signs:** OOM errors; climbing `evicted_keys`; falling hit ratio; memory pinned at the cap. **Phase:** v1.2-3, verified in v1.2-4.

### Pitfall 19: [Cache] Serialization drift between Firestore objects and cached JSON

Caching Firestore document objects (Admin `Timestamp`, `DocumentReference`, `FieldValue`, undefined fields) and reading them back as JSON changes their types: `Timestamp.toDate()` no longer exists, numbers/strings flip, and `undefined` fields vanish. Client code that worked on a fresh read breaks only on a cache hit. **Avoid:** cache the exact HTTP response payload (string) or a versioned DTO with explicit converters; never cache raw Admin SDK objects; add a round-trip equality test. **Warning signs:** bugs that appear only on the second request; `_seconds` leaking to the client; a field missing after a hit. **Phase:** v1.2-3.

### Pitfall 20: [Cache] TTL-only invalidation: the cache serves data the write already changed

Every write path (teacher edits/publishes/cancels an exam, admin changes a class roster or permission, meeting cancelled, user renamed) must delete or version the affected keys. With TTL as the only invalidation, a student can see a cancelled exam or an admin a stale roster for the full TTL. Doing the delete inside a retried Firestore transaction can also fire twice or roll back while the cache delete persists. **Avoid:** write-through invalidation after commit, versioned key prefixes (`v2:` on schema change), short TTLs as a backstop only, and tests that write then read. **Warning signs:** "I changed it but the app still shows the old value"; flush fixes it. **Phase:** v1.2-3.

### Pitfall 21: [Load] Reporting emulator latency or "100 users passed" without a quota model

The emulator is fast and enforces no quotas, so "100 concurrent users, p95 20 ms" says nothing about the free tier. Conversely a latency-only test can pass while the daily read budget would be exhausted in an hour. Common counting errors: counting only explicit reads (forgetting listener updates, rules `get()`, count aggregations), equating 100 users with 100 RPS, omitting session length and exam frequency, and ignoring the cache miss ratio. **Avoid:** instrument operation counts per journey (student exam start/autosave/submit/list, teacher schedule, admin list), derive reads/writes per user-hour, then project against 50K/20K with a stated usage model and headroom percentage (e.g. 100 users × 2 h × N reads). Report peak concurrency *and* daily total. Document the hit ratio as an input. **Warning signs:** a capacity report with latency but no reads/day; "100 users" without hours; no headroom math. **Phase:** v1.2-4.

### Pitfall 22: [HotPath] Offset-style pagination re-bills every skipped document

Admin lists are to be paginated. A `startAfter`-less design (loading the first N and "showing more" by increasing the limit, or page-number based skipping) re-reads all previously skipped documents on every page, so the read count grows quadratically with depth and the 50K/day quota disappears while the UI looks fine. It also duplicates/skips rows when data changes between pages. **Avoid:** cursor pagination (`orderBy(field, 'desc').startAfter(lastDoc).limit(25)`), a stable unique tiebreaker in the ordering, and cached counts via a count aggregation instead of full scans. Cache the page only if its invalidation on writes is handled. **Warning signs:** reads per page grow on later pages; duplicate rows across pages; `listDocuments('users')` still called anywhere. **Phase:** v1.2-5.

### Pitfall 23: [HotPath] Debounced autosave drops the last answer, or writes arrive out of order

A debounce timer that is not flushed on submit, navigation or `dispose()` loses the final answer; overlapping requests can arrive out of order and overwrite newer answers with older ones; a debounce that is too short still writes per keystroke; a failed autosave that is silently swallowed shows "saved" when it is not. **Avoid:** debounce with a max-wait, flush before submit/pop/dispose, per-draft sequence numbers (or last-write-wins on a server timestamp with rejection of older sequence), visible "saved/saving/error" state, and a bounded retry. Keep the server idempotent (`examId_uid` draft key). **Warning signs:** the last answer missing from a submission; drafts older than the UI; write counts unchanged after "debounce"; no error state. **Phase:** v1.2-5.

### Pitfall 24: [HotPath] The student exam list scans the whole collection and filters client-side

Fetching every `exams` document and filtering by class/enrollment in Dart makes reads scale with total exams (all teachers, all classes), not with the student's own workload, and it often drags `questions` along. A single student opening the app twice a day can then cost hundreds of reads. **Avoid:** server-side query shaped by the student's classes (`where('class_id', 'in', [...])` or a per-student server projection), a metadata-only projection (no questions), pagination, and a cache only when the key is uid-scoped and invalidated on publish/cancel. Watch the `in` operand limit and composite indexes. **Warning signs:** reads per app open grow with global exam count; large payloads; the client filters after reading. **Phase:** v1.2-5.

### Pitfall 25: [Deploy] Stale PWA after deploy: two service workers, wrong cache headers

Flutter web registers `flutter_service_worker.js` while `app/web/index.html` also registers `/firebase-messaging-sw.js` at root scope; two workers competing for one scope, plus long-lived caching of `index.html`/`main.dart.js`, means users keep running the previous app (pointing at an old API or old auth code) after a deploy. `vercel.json` has the right no-cache headers today, but they do not apply on Altare. **Avoid:** replicate the cache headers in Express (`Cache-Control: no-cache` for `index.html`, `flutter_bootstrap.js`, `flutter_service_worker.js`, `firebase-messaging-sw.js`; long-lived for hashed assets), verify the messaging worker is actually served at root over HTTPS and is not unregistered by Flutter's worker, and test a deploy in a private window. **Warning signs:** "the fix isn't live" but the server has it; two SW registrations in DevTools; an old `main.dart.js` from cache. **Phase:** v1.2-1.

### Pitfall 26: [Deploy] Node runtime mismatch between `engines` and the Altare runtime

Root and `functions/package.json` declare `engines.node: "24"`, while Altare documentation examples show Node.js 22. If the platform selects 22, npm may warn or the deploy may fail on a strict engines check; `firebase-admin` 14 needs ≥22, so 22 is fine functionally. **Avoid:** pin `engines` to the runtime Altare actually provides (or drop the field), confirm the selected runtime in the console, and keep `firebase-functions` / `firebase-admin` versions compatible with it. **Warning signs:** engine warnings at build; runtime version in logs differs from local. **Phase:** v1.2-1.

---

## Minor Pitfalls

### Pitfall 27: Negative caching: a `null`/403 is cached and outlives the fix
Caching "user not found" or a 403 for a user who is later created or granted keeps the failure visible after the fix. Cache only successful values, or give negatives a very short TTL and invalidate on writes. **Phase:** v1.2-3.

### Pitfall 28: Hit ratio measured wrong, so the documented number is fiction
Counting `hit + miss` without separating key classes, measuring with one user, counting stale/expired entries as hits, or ignoring evictions produces a nice number that does not reflect saved Firestore reads. Instrument per endpoint, compare cached vs fresh payloads in tests, and record the actual Firestore reads saved during the capacity run. **Phase:** v1.2-4.

### Pitfall 29: Health check coupled to dependencies or leaking detail
`/health` is intentionally auth-free and dependency-free (`functions/app.js:41-43`). If it is later made to ping Firestore/Valkey, an outage blocks deploys; if it reports version/commit/project details, it leaks them publicly. Keep `/health` shallow, add `/ready` for dependency checks if needed, and configure the path in Altare's Deployments → Settings. **Phase:** v1.2-1.

### Pitfall 30: `localhost` or preview hosts left in Firebase authorized domains
Keeping `localhost` in a production project lets someone run code on their own machine against it (Firebase explicitly discourages it), and stale preview hosts widen the list. Add only the hosts actually used by the app, remove old previews, and use a separate dev project for local sign-in. **Phase:** v1.2-1/v1.2-2.

### Pitfall 31: Secrets leaking through logs, cache keys or the key browser
The service-account JSON, ID tokens, the Valkey password in `REDIS_URL`, and Jitsi room names can end up in logs (3-day retention on Always Free), in cache keys (`meeting:join:<room>`), or in cache values readable from the Altare console. Log ids only, key the cache by ids not capabilities, and never `console.log(process.env)`.

### Pitfall 32: Env vars set for one environment only, or the wrong branch deployed
Altare variables apply to Production, Previews or both; a `REDIS_URL` set only for previews plus a production deploy yields a cacheless (or crashing) production. `API_BASE_URL` is baked per Flutter build, so a preview build can point at a production API. Deploy from the intended branch and verify the deployed commit sha. **Phase:** v1.2-1.

### Pitfall 33: Emulator environment variables leaking into Altare
`FIRESTORE_EMULATOR_HOST` / `FIREBASE_AUTH_EMULATOR_HOST` copied from a local `.env` make the Admin SDK dial localhost on the host, producing connection errors that look like Firebase being down. Assert they are absent at startup. **Phase:** v1.2-1.

---

## Technical Debt Patterns

Shortcuts that look reasonable now and cost later.

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Cache `users/{uid}`/permissions to save one read per request | One less read | Revoked access lives for the TTL; breaks a documented security invariant | **Never** |
| TTL-only invalidation (no delete-on-write) | No invalidation code in every service | Users see stale/cancelled data for the whole TTL; hard to debug | Only for purely cosmetic, short-TTL data |
| One Valkey instance for cache + rate limits + topics | One connection, one bill | Eviction or `FLUSHALL` silently destroys non-reproducible state | Only if loss of the non-cache data is acceptable |
| Auto-link/merge accounts by email | "It just works" for users | uid-keyed data split or merged without an audit trail; grades at risk | **Never** without admin review |
| Load test against the production project "just once" | Realistic numbers | Quota exhaustion, Blaze charges, polluted data; violates the $0 promise | Only as a tiny, monitored, snapshotted smoke test |
| Deploy the repo root because "npm start works locally" | No restructuring | `MODULE_NOT_FOUND` on the host; deploy fails or old version keeps serving | Only if the root truly installs all runtime deps |
| Keep the service-account JSON as one pasted multiline variable | Quick setup | Silent ADC fallback, dead API behind a green health check | **Never** without startup validation |
| Client-side filtering of exam lists | Fewer backend routes | Reads scale with global data; quota burns per app open | Only while the dataset is tiny, with a documented ceiling |
| Offset/increasing-limit pagination | Simple UI | Re-bills skipped docs; quadratic reads; duplicate rows | **Never** for growing admin lists |
| Skip the Google popup fallback path | Less code | Web login fails entirely on Safari/strict browsers/COOP | Only if web is explicitly unsupported |

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| Firebase Auth + Google | Assuming an Auth user implies a `users` doc and a role claim | Pending-access state; admin role assignment by uid; typed recovery endpoint |
| Firebase Auth + Google | Admin `createUser({email})` then Google sign-in for the same email | `getUserByEmail` first; typed 409; explicit linking policy |
| Firebase Auth web | `signInWithPopup` behind a strict COOP header | `same-origin-allow-popups` or no COOP; no COOP on `/__/auth/*` |
| Firebase Auth web | Hosting domain not authorized | Add the Altare hostname to Authorized domains (exact host, no scheme/port) |
| `google_sign_in` (native) | Missing SHA-1 / wrong `serverClientId` / missing iOS URL scheme | Register all signing fingerprints; Web client ID; `REVERSED_CLIENT_ID` |
| `google_sign_in` 7.x | Using v6 `signIn()` snippets | `initialize()` + `authenticate()` |
| Firebase Admin on Altare | `GOOGLE_APPLICATION_CREDENTIALS` as a file path | Base64 JSON env var + startup validation, or split fields with `\n` handling |
| Altare App Hosting | Hardcoded port/host | `process.env.PORT`, bind `0.0.0.0` |
| Altare App Hosting | Two apps for frontend and API | One app: Express serves the Flutter web build (1 app slot on Always Free) |
| Altare Valkey | `redis://` or certificate verification | `rediss://`, TLS socket per the docs (`rejectUnauthorized:false` unless the CA is installed) |
| Altare Valkey | Changing eviction from app code | `CONFIG` is managed by Altare — change policy in console Settings → Data |
| Firestore emulator | Using the real project id with partial emulation | `demo-` project id so un-emulated services fail instead of billing |
| FCM after Google sign-in | Registering a token before the user doc exists | Ensure the profile exists first; owner update needs an existing doc |
| Flutter web build | Treating `API_BASE_URL` as a runtime env var | `--dart-define` at build time, verified in the deployed bundle |
| Express 5 static hosting | `app.get('*')` SPA fallback | `app.get('/{*splat}')` after API/static, with a JSON 404 for `/api` |
| Firebase Auth domain | Preview URLs / localhost left authorized | Separate dev project; prune preview hosts |

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Cache stampede on a hot key | Read spikes at TTL boundaries; slow dashboard | Jitter + single-flight + bounded wait | ~100 concurrent users on one key |
| Unbounded exam list scan | Reads grow with total exams, not the student's workload | Server-side filtered, metadata-only, paginated query | As soon as the exam count grows |
| Per-keystroke autosave | Write quota gone on exam day | Debounce + max-wait + flush on submit | 100 students typing |
| Rules `get()` on every query | Invisible extra reads, even on deny | Token claims; avoid per-document role lookups in rules | A class of a few dozen docs |
| Real-time listeners on big collections | One write = N reads for N listeners | Narrow listener scope; paginate; listen to what the screen shows | 100 clients on the same doc |
| Offset pagination | Later pages cost more; duplicates | Cursor `startAfter` + stable order + cached counts | First page beyond a few hundred |
| N+1 class/user reads per request | Latency and reads scale linearly | Batch `getAll`, projection, cache authorized metadata | Larger classes/lists |
| Caching huge payloads in 38 MB | Evictions, OOM writes, low hit ratio | Cache small projections only; TTL; size budgets | Very few large values |
| Redis round-trip per field | Cache adds latency instead of removing it | One `GET`/`MGET` per request, pipeline | Every request |
| Cold start after deploy | First requests slow/504 | Keep handlers light; pre-warm critical path; health check warm-up | Right after each deploy |
| Load generator sharing the app's CPU | Distorted latency/throughput | Run the generator elsewhere or against the emulator | Always on a 1-core shared pool |

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| Caching `users/{uid}` / permissions | Revoked teacher/admin keeps power for the TTL | Cache only non-authoritative data; adversarial revoke test |
| Caching exam authority (window, attempt, key) | Late/early access, duplicate submission, answer leak | Re-read authority; cache sanitized projections only |
| Room name cached under a meeting-only key | Outsider joins a live class (bearer capability leak) | Key by uid + meeting; authorize before cache; short TTL |
| Auto-merging Google and password accounts | Grades/submissions stranded or merged without audit | Admin-reviewed reconciliation only |
| Trusting a role from the Google profile or the request body | Privilege escalation | Role only from the verified token/document, set by admins |
| `localhost` / preview hosts authorized in production | Someone can run code locally against production | Separate dev project; prune domains |
| Service-account JSON in git or logs | Full project takeover | Base64 env var, never logged; check `.gitignore` and log lines |
| Cache key injection via ids | Cross-user data overwrite/read | Normalize/reject separators; hash ids |
| CORS `origin: true` with a broad surface | Any site can call the API with a stolen token | Bearer tokens limit impact; consider an allowlist for production |
| Health endpoint leaking build/project details | Reconnaissance | Return only `{ok:true}` |

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Endless spinner for a signed-in Google user with no role | User thinks the app is broken; no way out | "Pending access" screen with sign out + check again |
| Popup error with no fallback | Web users cannot sign in at all | Try popup, fall back to redirect, show actionable copy |
| Google button visible on unsupported desktop targets | Crash or no-op tap | Hide and explain per platform |
| Role granted invisibly | "Nothing happened" after an admin action | Explicit refresh / listener / notification |
| Account switch leaves old notifications | User gets another person's alerts | Drive token lifecycle from `authStateChanges`; test switching |
| Stale PWA after deploy | Users see old bugs and old API URLs | No-cache headers for entry files; version visible |
| Autosave indicator lies | Answers lost, trust lost | Real saved/saving/error state, flush before submit |
| Cache staleness shown as fact (cancelled exam still listed) | Confusing/unsafe behavior | Write-through invalidation; short TTLs; "refreshing" state |

## "Looks Done But Isn't" Checklist

- [ ] **Google button:** present in the UI but only tested on web Chrome debug. Verify Android release/Play SHA-1, iOS URL scheme, macOS entitlements, and a graceful hide on Linux/Windows.
- [ ] **Google user provisioning:** sign-in succeeds but the user spins forever. Verify a pending-access screen and an admin "assign role to uid" path.
- [ ] **Account collision:** admin-created email account vs Google sign-in. Verify both orders produce a typed message, not a 500 or a duplicate uid.
- [ ] **Role grant visibility:** admin sets the role but the client needs a restart. Verify "check again" forces the token refresh without sign-out.
- [ ] **Account switch:** sign out/in as a different Google account. Verify the old FCM token is removed and the topic membership follows the new role.
- [ ] **Valkey policy:** connected and caching, but `maxmemory-policy` is still `noeviction`. Verify in the Altare console, not from app code (CONFIG is managed).
- [ ] **Valkey TTLs:** every key has an expiry and the hit ratio is measured per endpoint, not guessed.
- [ ] **Permission revoke:** still immediate. Verify a revoke then retry fails, and that no user/permission value is cached.
- [ ] **Cache outage:** stop Valkey and retry. Verify the API still serves from Firestore within the timeout, and `/health` stays green.
- [ ] **Exam authority:** cancel/unpublish/remove-student mid-attempt with a warm cache. Verify the server still enforces.
- [ ] **Load test target:** verify the script's project id is `demo-*` or the emulator, not production; no real FCM sends; usage snapshot unchanged.
- [ ] **Capacity report:** contains reads/writes per journey, hours, cache hit ratio, headroom %, and a max-load statement. Not just latency.
- [ ] **Altare deploy root:** clean clone → `npm ci && npm start` at the deploy root works, and `.altareignore` does not exclude needed build output.
- [ ] **API_BASE_URL:** the deployed `main.dart.js` calls the Altare URL, not localhost; a runtime env var does not change it.
- [ ] **Health check:** configured path returns 200 JSON with no auth and no Firebase/Valkey dependency.
- [ ] **Firebase credentials:** `/health` green is not enough. Verify one authenticated read and one write through the deployed API.
- [ ] **SPA fallback:** `/api/unknown` returns JSON 404, not `index.html`; `/health` is not swallowed.
- [ ] **PWA freshness:** deploy a visible change and load it in a private window; verify no stale `main.dart.js` and the messaging service worker at root.
- [ ] **Authorized domains:** the Altare host is listed; `localhost` is not in production.

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Google user with no profile/role | LOW | Create the `users/{uid}` doc from the Auth record, set the claim, force refresh; add the pending screen |
| Account collision / duplicate uid | HIGH | Pick the canonical uid; move/re-key docs (submissions, drafts, attempts, class arrays, tokens) with an audit trail; notify the user; never merge silently |
| Popup failure (COOP/domain) | LOW | Fix headers in Express/Altare, add the authorized domain, redeploy; add the redirect fallback |
| Android SHA-1 mismatch | LOW | Register the correct fingerprint, re-download `google-services.json`, rebuild |
| Permission cached in Valkey | HIGH | Delete the key/cache class, fix the code, audit for access during the window, redeploy; add the revoke test |
| Exam authority cached | HIGH | Flush the exam key class, re-verify attempts/submissions for the window, patch to re-read authority; consider notifying affected teachers |
| Cache outage taking down the API | MEDIUM | Add timeouts/fail-open, or disable caching via a feature flag; restart the instance |
| Valkey OOM / full | LOW | Change to `allkeys-lru` in the console, add TTLs, trim payloads; no data loss if the cache is truly rebuildable |
| Load test burned the daily quota | HIGH | Stop the test, check the Blaze cost, wait for midnight PT or switch to a dev project; never repeat against production |
| Altare deploy fails on dependencies | LOW | Fix the deploy root or root `package.json`/lockfile; verify a clean `npm ci && npm start` |
| Wrong `API_BASE_URL` deployed | LOW | Rebuild Flutter with the right `--dart-define`, redeploy; add a visible build stamp |
| Express 5 fallback crash | LOW | Replace `'*'` with `'/{*splat}'` or path-less middleware; reorder after the API |
| Mangled service-account env | MEDIUM | Re-enter as base64, validate at startup, redeploy, run an authenticated smoke test; rotate the key if it was logged |
| Stale PWA | LOW | Set no-cache headers for entry files, redeploy; users hard-refresh once |

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| 1. Google user with no profile/role | v1.2-2 | Fresh Google sign-in shows pending, then dashboard after admin grant + refresh |
| 2. Admin/Google account collision | v1.2-2 | Both sign-in orders produce a typed message, no duplicate uid |
| 3. Web popup hangs | v1.2-1 + v1.2-2 | `curl -I` shows no strict COOP; host authorized; popup succeeds in a private window |
| 4. Platform matrix | v1.2-2 | Web + Android emulator tested; Linux/Windows hide the button; SHA-1 for release builds |
| 5. Account linking strands data | v1.2-2 | Link keeps the same uid and data; no auto-merge path exists |
| 6. Cached caller/permissions | v1.2-3 | Revoke then retry → 403; demote then retry → TOKEN_STALE |
| 7. Cached exam authority | v1.2-3 | Cancel/unpublish/remove student mid-attempt → server still enforces |
| 8. Unscoped cache keys | v1.2-3 | Key audit: uid present for every per-user endpoint; removed student cannot join |
| 9. Cache outage = API outage | v1.2-3 | Stop Valkey → API serves from Firestore within the timeout; `/health` green |
| 10. Load test on production | v1.2-4 | Script points at `demo-*`/emulator; usage unchanged; no real FCM sends |
| 11. Altare deploy root deps | v1.2-1 | Clean clone at the deploy root: `npm ci && npm start` succeeds |
| 12. Localhost API base in the bundle | v1.2-1 | Deployed app calls the Altare URL; a runtime env var has no effect |
| 13. Express 5 SPA fallback | v1.2-1 | `/health` JSON, `/api/unknown` JSON 404, SPA route HTML 200 |
| 14. Silent ADC fallback | v1.2-1 | Authenticated read + write through the deployed API, not just `/health` |
| 15. Claims refresh gap | v1.2-2 | Grant while the app is open → "check again" → dashboard without restart |
| 16. Post-sign-in side effects | v1.2-2 | Account switch removes the old FCM token; topic follows the role |
| 17. Cache stampede | v1.2-3 (measured v1.2-4) | Concurrent cold requests → one origin load; read spike flattened |
| 18. 64 MB / noeviction | v1.2-3 | Console policy = allkeys-lru; every key has TTL; evictions observed not OOM |
| 19. Serialization drift | v1.2-3 | Round-trip test: cached response equals fresh response |
| 20. TTL-only invalidation | v1.2-3 | Write then read returns the new value immediately |
| 21. Capacity model | v1.2-4 | Documented reads/writes per user-hour, hours, hit ratio, headroom %, max load |
| 22. Offset pagination | v1.2-5 | Reads per page stay flat; no duplicate rows; cursor in the query |
| 23. Autosave drops the last answer | v1.2-5 | Answer then immediately submit → final answer persisted; sequence test |
| 24. Exam list full scan | v1.2-5 | Reads per app open independent of global exam count; metadata-only payload |
| 25. Stale PWA / SW | v1.2-1 | Deploy a visible change, private window shows it; one effective SW per scope |
| 26. Node runtime mismatch | v1.2-1 | Console runtime matches `engines`; no engine warnings |
| 27–33. Minor | v1.2-1 / v1.2-2 / v1.2-3 / v1.2-4 | Covered by the checklist |

## Sources

- **Codebase (HIGH, verified 2026-12-22):** `functions/src/middleware.js` (fresh caller read rule, `authorizePrivileged`, `TOKEN_STALE`); `functions/src/config/firebase.js` (silent ADC fallback); `functions/src/routes/adminRoutes.js` (create-user flow, claims route); `functions/src/services/firestoreService.js` (`createAuthUser`, `listDocuments`); `functions/src/services/claimsService.js` (merge-safe `setRole`); `functions/app.js` (`/health`, route mounting, `cors({origin:true})`); `functions/server.js` + `functions/Procfile` + root `package.json` (Altare entry, port, dependency layout); `.altareignore`; `vercel.json` (cache headers); `firestore.rules` (server-only collections, owner update limited to `fcm_tokens`); `app/lib/core/auth/auth_gate.dart` (pending spinner, token lifecycle listener); `app/lib/core/auth/auth_providers.dart`; `app/lib/core/auth/claims_refresh_observer.dart`; `app/lib/core/api/api_providers.dart` (compile-time `API_BASE_URL`); `app/web/index.html` (service worker registration).
- **Firebase official docs (MEDIUM):** Google sign-in for JS + Flutter, account linking, `account-exists-with-different-credential`, authorized domains, custom claims propagation, Firestore quotas/pricing, Firestore emulator limits, FCM token best practices — firebase.google.com/docs/{auth,firestore,cloud-messaging,emulator-suite}.
- **Altare official docs (MEDIUM):** App Hosting (deploy from GitHub, `PORT`, health check path and 90 s window, variables limits, 1 app on Always Free), Always Free limits, Valkey (64 MB, ~48/~38 MB usable, 128 clients, TLS-only `rediss://`, default `noeviction`, managed `CONFIG`) — docs.altare.gg/apps, altare.gg/en/help/getting-started/free-package, docs.altare.gg/databases/valkey.
- **Valkey / Redis docs (MEDIUM):** `maxmemory-policy` default `noeviction`, eviction behavior, OOM command errors, LRU cache guidance — valkey.io/topics/{lru-cache,memory-optimization}, redis.io/docs/latest/develop/reference/errors/common/oom.
- **Express official docs (MEDIUM):** Express 5 migration guide and routing (`'*'` → `'/*splat'`, `'/{*splat}'`), path-to-regexp v8 — expressjs.com/en/guide/migrating-5.html, expressjs.com/en/5x/guide/routing.
- **google_sign_in official sources (MEDIUM):** flutter/packages `google_sign_in_android` README (v7 API, `serverClientId`), Google client authentication guide (SHA-1 per signing key), Firebase federated-auth docs.
- **Community (LOW, corroborated by official docs where cited):** COOP/popup discussions (cors.dev COOP guide, firebase/flutterfire#12819, #18299, firebase-js-sdk#8541); cache stampede defenses (redis.io cache-aside, shipthenfix.com, oneenv.io); service-account env var handling (Stack Overflow / firebase-admin-node discussion #2043); Android SHA-1 troubleshooting posts (nxdevsolutions.com, startdebugging.net, saymyframe.com).
- **Confidence tiers** were obtained from the GSD `classify-confidence` seam: `websearch` alone = LOW; `websearch --verified` (cross-checked against official docs or the codebase) = MEDIUM. No HIGH tier is claimed for platform behavior, only for codebase facts.

---

*Pitfalls research for: EduConnect v1.2 (Deploy & Scale)*
*Researched: 2026-12-22*
