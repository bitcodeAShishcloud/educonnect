# Stack Research

**Domain:** v1.2 additions to an existing Flutter 3.50 + Firebase + Express application (Altare deployment, Google social login, Valkey caching, 100-user capacity validation)
**Researched:** 2026-12-22
**Confidence:** HIGH for versions and provider facts (read today from pub.dev, the npm registry, Altare docs and Firebase docs); MEDIUM for integration recommendations.

> **Scope:** only what the NEW v1.2 features need. The existing stack is locked and is not re-researched: Flutter 3.50.1 / Dart 3.14, Riverpod 3.5, Material 3; Node 24 + Express 5.3 in `functions/`; Firebase Auth (email/password), Firestore, FCM; `firebase-admin` 14.5.1 / `firebase-functions` 7.4.0.

## Bottom Line

Four additions, nothing more:

1. **`google_sign_in` 7.2.0 for Android/iOS only** (and macOS if ever needed). On **Web**, do not use it at all: use `FirebaseAuth.instance.signInWithPopup(GoogleAuthProvider())` from the already-installed `firebase_auth` 7.1.0.
2. **`redis` (node-redis) 6.4.0** in `functions/` to talk to Altare Valkey over `rediss://` TLS. Do not add ioredis as well.
3. **k6 2.4.0** as a local dev tool (a binary, not a project dependency) plus a seeded emulator harness for the 100-user capacity test. No load test may touch real Firestore.
4. **Altare App Hosting as a second deploy target**: one Node app for the API (`functions/`) and one Static Site app for the Flutter web build. No new Flutter or npm package is required for deployment itself.

No new Firebase products, no second database, no session store, no job queue, no paid load-testing service.

---

## Recommended Stack

### Core Technologies

| Technology | Version | Purpose | Why Recommended |
|------------|---------|---------|-----------------|
| `google_sign_in` | **7.2.0** (flutter.dev, published 2025-09-17) | Native Google account picker on Android/iOS (macOS also supported) | The official plugin. Supports Android SDK 21+, iOS 12+, macOS 10.15+, Web. 7.x API is `GoogleSignIn.instance.initialize()` → `authenticate()` → `authentication.idToken`. On Web it **cannot authenticate** (see below), so it is mobile-only in this project. |
| `firebase_auth` | **7.1.0** (already pinned) | Web Google sign-in (`signInWithPopup`) and native `signInWithCredential` | Firebase's own SDK runs the OAuth flow on web; no Google client ID or meta tag is needed there. |
| `redis` (node-redis) | **6.4.0** | Valkey client in `functions/` | Altare's own Valkey docs use node-redis (`createClient({ url, socket: { tls: true } })`). One client multiplexes every command over one socket, and it speaks RESP to Valkey 8 unchanged. Requires Node ≥ 20 (project runs 24). |
| Altare App Hosting | Node.js **24** runtime (Altare default; 26/24/22/20 available) | API hosting | Matches the repo's `engines.node: 24`. Health checks, HTTPS subdomain, env vars, Valkey Connect, rollbacks. |
| Altare Static Site | Built with Node.js 24 | Flutter web hosting | Flutter web output is static files. The app uses hash-based routing (no `usePathUrlStrategy` in `app/lib`), so no SPA rewrite is needed. The build command must install Flutter itself (not preinstalled). |
| Altare managed Valkey | **Valkey 8**, Always Free **64 MB** | Cache for non-authoritative reads | TLS required (`rediss://`), 128 clients, `REDIS_URL` injected when the instance is connected to the app. 38 MB usable for data with default RDB persistence (48 MB memory-only). |

### Supporting Libraries

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `google_sign_in_web` | **1.1.3** (transitive) | Google Identity Services web button | Only if you ever need Google API scopes outside Firebase Auth. **Not for login.** |
| `google_sign_in_android` | **7.2.20** (transitive, 2026-11-30) | Android implementation | Automatic via `google_sign_in`. Needs a web OAuth client entry in `google-services.json` (or `serverClientId`) and SHA-1/SHA-256 fingerprints. |
| `google_sign_in_ios` | **6.3.8** (transitive) | iOS/macOS implementation | Automatic. Needs the reversed client ID URL scheme. |
| k6 | **2.4.0** (2026-11-12, binary) | Scriptable load scenarios, thresholds | Capacity validation against the emulator. Not an app dependency. |
| `autocannon` | **9.0.0** (optional devDependency) | One-endpoint throughput check | Quick baseline of a single route. No auth or scenario logic. |

### Development Tools

| Tool | Purpose | Notes |
|------|---------|-------|
| Firebase Local Emulator Suite (existing) | Zero-quota Auth + Firestore for load tests | `firebase emulators:start --only auth,firestore --project demo-educonnect` |
| k6 2.4.0 | 100-VU scenarios | Install the binary from grafana/k6 releases; scripts live in `load/` |
| `valkey-server` / `redis-server` (local, optional) | Exercise the cache path without touching Altare | Altare Valkey itself is fine for a dev smoke test; never load-test production |
| `altr` CLI (optional) | Deploy/inspect Altare apps from the terminal | `altr deploy`, `altr logs`, `altr env set`, `altr valkey url` |
| Node `--cpu-prof` / `clinic` (optional) | Profile hot paths before optimizing | Use only if the load test shows a CPU-bound route |

---

## Google Social Login

### Web: popup, and no `google_sign_in`

```dart
final provider = GoogleAuthProvider();
// Call directly from onPressed so the popup keeps the user gesture.
final cred = await FirebaseAuth.instance.signInWithPopup(provider);
```

- **Popup, not redirect.** `signInWithPopup` is Firebase's recommended web path. `signInWithRedirect` hits the "missing initial state" failure on Chrome 115+, Firefox 109+ and Safari 16.1+ when `authDomain` is a different origin, because of third-party storage partitioning. Use redirect only if popups are impossible *and* `authDomain` is served from your own domain.
- **Why not `google_sign_in` on web:** in 7.x the web plugin returns `false` for `supportsAuthenticate` and `authenticate()` throws. Google Identity Services only allows a button the SDK itself renders (`renderButton()` from `google_sign_in_web/web_only.dart`). Firebase Auth already handles the popup, so the `google-signin-client_id` meta tag is unnecessary on web.
- **`signInWithProvider` vs `signInWithPopup`:** `signInWithProvider` is the native path for providers such as Apple, Microsoft, Twitter and GitHub. For Google, the Firebase docs use `signInWithPopup` on web and `google_sign_in` + `signInWithCredential` on native. Do not use `signInWithProvider(GoogleAuthProvider())`.
- **Authorized domains:** add `localhost`, the Vercel domain and the new Altare frontend domain under Firebase Console → Authentication → Settings → Authorized domains, or you get `auth/unauthorized-domain`.
- **Popup blockers:** call `signInWithPopup` synchronously in the tap handler (no `await` before it). Handle `auth/popup-blocked` by telling the user to allow popups, or by falling back to redirect.
- **COOP header:** if the host sends `Cross-Origin-Opener-Policy: same-origin`, the popup can hang (flutterfire issue #18299). Do not set COOP on the frontend; if one is required, use `same-origin-allow-popups`.

### Android / iOS: `google_sign_in`, then a Firebase credential

```dart
await GoogleSignIn.instance.initialize(/* clientId on iOS; serverClientId on Android if needed */);
final account = await GoogleSignIn.instance.authenticate();
final idToken = account.authentication.idToken;
await FirebaseAuth.instance.signInWithCredential(
  GoogleAuthProvider.credential(idToken: idToken),
);
```

- **Android:** register SHA-1/SHA-256 fingerprints for every build config (debug and release) in Firebase. `google-services.json` must contain a *web* OAuth client (`client_type: 3`) or `initialize` must receive `serverClientId`; otherwise you get "serverClientId must be provided on Android".
- **iOS/macOS:** add the reversed client ID URL scheme to `Info.plist`.
- **Platforms:** Android, iOS, macOS and Web only. **Linux and Windows are not supported** by `google_sign_in` 7.2.0 → Google login is web + mobile as required; keep email/password on desktop and document it.
- **Provisioning is the hidden work:** `users/{uid}` creation is admin-only in `firestore.rules`, and `requireRole` needs a custom claim. A brand-new Google user therefore has no role and is denied. Choose one: (a) admin pre-creates the user by email (Firebase's trusted-provider behavior keeps the same uid when the user later signs in with Google), or (b) add an idempotent server endpoint that creates a missing `users/{uid}` with a **fixed default role** (`student`) and sets the claim via `claimsService`; never accept a role from the client. Teachers/admins stay admin-created.

---

## Valkey Caching (Altare 64 MB)

### Client choice: node-redis 6.4.0, not ioredis

| | `redis` (node-redis) 6.4.0 | `ioredis` 6.2.0 |
|---|---|---|
| Altare documented | **Yes** — their Valkey page shows node-redis | No |
| Single instance over `rediss://` | Yes | Yes |
| Sentinel / Cluster | Yes, separate helpers | Yes, built in |
| Maintenance | Official Redis client, v6 current | Now under Redis Inc. maintainers; v6 current |
| Why pick it here | One managed instance, no cluster, Altare's own example | Only if you already use ioredis or need Sentinel/Cluster |

**Pick exactly one.** Adding both duplicates connection handling for zero benefit.

### Connection configuration

```js
const { createClient } = require('redis');

const client = createClient({
  url: process.env.REDIS_URL,                 // rediss://default:<password>@host:port
  socket: {
    tls: true,                                // implied by rediss://, explicit is safe
    rejectUnauthorized: false,                // Altare's cert is instance-specific;
                                             // pass the downloaded CA instead if you want verification
    servername: process.env.REDIS_HOST,       // only if the TLS handshake fails without SNI
    connectTimeout: 5000,
    reconnectStrategy: (retries) => Math.min(retries * 100, 3000),
  },
  disableOfflineQueue: true,                   // fail fast during an outage instead of queuing
  commandOptions: { timeout: 250 },            // a slow cache must never slow the API
});

client.on('error', (err) => logger.warn('valkey', err.message)); // MANDATORY: without a listener the process exits
await client.connect();
```

All of these options (`socket.tls`, `socket.servername`, `socket.connectTimeout`, `socket.reconnectStrategy`, `disableOfflineQueue`, `commandOptions.timeout`) are documented node-redis client configuration.

### Altare Valkey facts that shape the design

- **TLS is mandatory** and the URL starts with `rediss://`; username is `default` with a password. Connect the instance to the app and Altare injects `REDIS_URL`, `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_USERNAME`, `REDIS_TLS`.
- **Memory:** Always Free is 64 MB, but with the default RDB persistence only **38 MB** is available for data (48 MB memory-only). Keep values small, cap cache entries, and never cache whole collections.
- **Eviction:** the default is `noeviction`, which makes writes fail once memory is full. For a cache set `allkeys-lru` in Settings → Data.
- **TTL on every key** (30–300 s + jitter for lists, shorter for volatile data). A cache without TTL is a memory leak.
- **Clients:** 128 max. Use **one client per Node process** (node-redis multiplexes commands over one socket; pooling is unnecessary). Altare allows up to 8 processes per app, still far below 128. Never create a client per request.
- **Regions:** US, Europe, Asia. Pick the region closest to users and to Firestore `asia-south2`.

### What to cache (and what never to)

| Cache | Never cache |
|-------|-------------|
| Exam list per class, sanitized exam metadata/questions **without** `correct_option_index` | Correct answers, grading results, submissions |
| Class metadata, teacher listings for admin pages | Auth tokens, custom claims, permission decisions that must revoke instantly |
| Dashboard aggregate counts with a short TTL | User PII collections, FCM tokens |

Key scheme: `v1:<resource>:<id>` with explicit invalidation on writes (publish/edit/delete). A fail-open wrapper (`get`/`set`/`del`/`invalidate`, hit/miss/error counters, 250 ms timeout, `isReady` check) must return `null` on any cache error so a cache outage never 500s the API.

---

## Capacity / Load Validation

### Tooling

- **k6 2.4.0** — recommended. Free OSS, JavaScript scenarios, arrival-rate executors, thresholds, no server dependency. Install the binary; do not add it to the app.
- **autocannon 9.0.0** — optional, for one-endpoint raw throughput. It cannot log in users or model an exam flow.
- **artillery 2.0.34** — unnecessary. YAML is nice, but it is a heavier install (requires Node ≥ 22.18, pulls Playwright), and 100 VUs of HTTP is well within k6's comfort zone.

### Emulator-first harness (zero Firestore quota)

1. Start `firebase emulators:start --only auth,firestore --project demo-educonnect` (or wrap the whole test in `emulators:exec`).
2. Seed with the Admin SDK: 100 students, 5 teachers, classes, one or two published exams, attempts.
3. Run the API directly against the emulators:
   `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 node functions/server.js`
   (`functions/src/config/firebase.js` already documents that the Admin SDK honours these variables.)
4. In k6 `setup()`, obtain an ID token per virtual user from the Auth emulator REST endpoint (`accounts:signInWithPassword`); no real credentials are needed.
5. Scenarios: exam list, exam detail, draft autosave, dashboard; ramp 0 → 100 VUs; thresholds p95 < 500 ms locally and error rate < 1 %.

### Measuring capacity honestly

The emulator enforces **no quota**, so latency alone is not a capacity result. Instrument `functions/src/services/firestoreService.js` (or a test-only wrapper) to count document reads and writes per route, then multiply by a documented 100-user day and compare with the free quotas: **50K reads, 20K writes, 20K deletes per day** (they reset daily and do not roll over).

Illustrative budget for one 60-minute exam with 50 students (to be replaced by measured counts):

| Path | Requests/hour | Firestore reads | Firestore writes |
|------|---------------|-----------------|------------------|
| Exam list (cached 95 %) | 6,000 | ~300 | 0 |
| Exam detail (cached 90 %) | 6,000 | ~600 | 0 |
| Draft autosave every 10 s | 18,000 | 0 | **18,000** |
| Submit | 50 | 50 | 50 |

This is why the write quota, not CPU, is the limit: a 5-second autosave would alone exceed the 20K daily write quota with 50 students in one hour. Debounce to 10 s or more, write only changed answers, and never write on unchanged keystrokes. Reads are the other limit: uncached collection scans multiply fast, which is exactly what the Valkey layer and the hot-path fixes address.

- **Real-network smoke only:** 5–10 VUs for a few minutes against Altare with a dedicated test Firebase project (or strict alerts). Never run the 100-VU scenario against production Firestore. Emulator latency is not production latency; conclusions from the emulator are about operation counts and correctness, not milliseconds.
- **Watch the per-document write rate** (~1 sustained write/s). Per-student submission documents are fine; shared counters or fan-out documents are the risk.

### Hot paths to fix alongside the tests

The current code shows exactly where the reads and writes go:

- `examService.js`: student exam list does `classes where student_ids array-contains uid` **plus** `exams where status == published` (a full scan of every published exam) → query exams by the student's class IDs, cache the per-class result, invalidate on publish.
- `examService.js`: draft autosave `exam_drafts.doc(draftId).set(...)` on every autosave → debounce and diff answers.
- `adminRoutes.js`: `users where role == teacher .get()` with no limit → `limit()` + `startAfter()` cursor pagination.

---

## Altare Deployment

### Backend app (`functions/`)

- **Root directory:** `functions/`; **Runtime:** Node 24 (Altare's default; matches `engines`).
- **Start command:** from `Procfile` (`web: node server.js`) or `node server.js`.
- **Health check path:** `/health` (already implemented in `functions/app.js`).
- **Variables:** `FIREBASE_SERVICE_ACCOUNT_JSON` (secret), `REDIS_URL` (injected by Connect), `CORS_ORIGINS` (frontend + Vercel origins), `NODE_ENV=production`. `PORT` is injected by Altare; `server.js` already reads it.
- **Region:** the Altare region nearest your users and Firestore (`asia-south2`).
- **Always Free pool:** 6 GB memory, 150 % CPU, 10 GB disk, 4 server slots. The API needs only 256–512 MB; the Flutter build is build-time only.

### Frontend app (Flutter web)

**Recommended: a separate Altare Static Site app.** Flutter is not in Altare's Node 24 build image, so the build command installs it exactly like the proven `vercel.json` does:

```bash
git clone --depth 1 --branch 3.50.1 https://github.com/flutter/flutter.git /tmp/flutter
cd app && /tmp/flutter/bin/flutter pub get
/tmp/flutter/bin/flutter build web --release --dart-define=API_BASE_URL="$API_BASE_URL"
```

Output directory: `app/build/web`. Hash-based routing means no SPA fallback is required.

**Fallback:** a tiny Express static-server app if you need a SPA fallback, custom COOP/cache headers for the Google popup, or the static runtime cannot build Flutter. That adds only `express` to a small `web/` package, no Flutter package.

**Wiring:** `API_BASE_URL=https://<api-app>.go.altare.global/api` (the server strips an optional `/api` prefix). Add the frontend origin to the backend CORS allow-list and to Firebase Auth authorized domains. **Keep `vercel.json` until Altare is verified** as a rollback target.

---

## Installation

```bash
# Flutter (new in v1.2)
cd app
flutter pub add google_sign_in          # resolves 7.2.0

# Backend
cd functions
npm install redis@6.4.0                 # exact pin, matching the repo's exact-pin style
npm install -D autocannon@9.0.0         # optional quick throughput check

# k6 is a binary, not npm:
# https://grafana.com/docs/k6/latest/set-up/install-k6/   (v2.4.0)

# Altare CLI (optional; the console works too)
curl -fsSL https://altare.gg/install.sh | sh
```

---

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| `signInWithPopup` (web) | `signInWithRedirect` | Only when popups are impossible **and** `authDomain` is served from your own domain (avoids storage-partitioning failures). |
| `google_sign_in` + `signInWithCredential` (mobile) | `signInWithProvider(GoogleAuthProvider())` | Not for Google. `signInWithProvider` is the native path for Apple/Microsoft/Twitter/GitHub. |
| node-redis 6.4.0 | ioredis 6.2.0 | If you already use ioredis elsewhere or need Sentinel/Cluster. Not here. |
| k6 2.4.0 | artillery 2.0.34 | If the team strongly prefers YAML config; it is heavier and buys nothing at 100 VUs. |
| k6 2.4.0 | autocannon 9.0.0 | Quick single-endpoint throughput only; no auth or multi-step scenarios. |
| Altare Static Site | Vercel (current) | Stay on Vercel if Altare's Flutter build time or static-runtime headers become a problem. Both are free; Vercel is already proven. |
| Altare Valkey | In-process `Map` / `lru-cache` | Only for per-process micro-caching; it does not survive restarts or share across processes. |
| Altare App Hosting (API) | Cloud Functions Gen 2 | Keep Gen 2 for push triggers or Blaze-only features; Altare hosts the HTTP API without Blaze. |
| Emulator load tests | Real-project load tests | Never at 100 VUs; a 5–10 VU smoke test on a dedicated test project is the maximum. |

---

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| `google_sign_in` on **Web** | 7.x web cannot authenticate (`authenticate()` throws); GIS only offers its own button | `FirebaseAuth.instance.signInWithPopup(GoogleAuthProvider())` |
| `signInWithRedirect` as the default web flow | "missing initial state" with third-party storage partitioning | Popup |
| `signInWithProvider` for Google | Wrong path for Google | Popup (web) / `google_sign_in` (native) |
| Adding the `google-signin-client_id` meta tag | Only needed by `google_sign_in_web`, which we do not use for login | Nothing |
| `ioredis` **and** `redis` together | Two clients, duplicated connection handling | `redis` 6.4.0 only |
| `connect-redis` / `express-session` | The API is stateless bearer-token auth | Existing middleware |
| `redis-om`, `bullmq`, `@upstash/redis`, `@vercel/kv` | Extra layers or external services for a 64 MB cache | Plain node-redis |
| Cache entries with no TTL, or default `noeviction` | 38 MB fills and writes start failing | TTL on every key + `allkeys-lru` |
| A Redis client per request | Exhausts the 128-client allowance | One singleton client per process |
| `express-rate-limit` backed by Valkey in this milestone | Adds write load to a 64 MB cache for a feature that is not required | Skip it; revisit if abuse appears |
| Running load tests against production Firestore | Burns the 50K reads / 20K writes daily quota and can break real users | Emulator + counted operations |
| Artillery or a SaaS load-testing service | Cost and complexity for 100 users | k6 OSS |
| Docker just to deploy the app | Altare runs GitHub repos directly | App Hosting |
| Switching Altare off Node 24 | Repo `engines` are 24; 20/22 add deprecation risk | Node 24 |
| Deleting `vercel.json` early | Removes the working rollback path | Keep until Altare is verified |
| `dotenv` in production | Altare injects variables | Read `process.env` directly |

---

## Stack Patterns by Variant

**If the Altare frontend build is too slow:** build Flutter web in CI (or locally) and deploy a prebuilt static directory from a `web-deploy` branch. Never commit build output to `main`.

**If TLS to Valkey fails with `ECONNRESET`:** set `socket.servername` to `REDIS_HOST` (SNI). If certificate validation fails, download the instance certificate in the console and pass it as `socket.ca` instead of disabling verification.

**If Valkey is unavailable:** fail open to Firestore, log and count errors, and never block sign-in or exam submission.

**If the Google popup is blocked:** confirm `authDomain` is on your own domain before falling back to redirect; otherwise prompt the user to allow popups.

**If a desktop build needs Google login:** it is unsupported on Linux/Windows by `google_sign_in`; keep email/password there and document the limitation.

---

## Version Compatibility

| Package A | Compatible With | Notes |
|-----------|-----------------|-------|
| `google_sign_in` 7.2.0 | Flutter 3.50.1 / Dart 3.14, `firebase_auth` 7.1.0 | Android 21+, iOS 12+, macOS 10.15+, Web (button only); **not Linux/Windows** |
| `google_sign_in_android` 7.2.20 | `google_sign_in` 7.2.0 (`^7.1.0`) | Latest transitive, published 2026-11-30 |
| `google_sign_in_web` 1.1.3 | `google_sign_in` 7.2.0 (`^1.1.0`) | GIS-based; `renderButton` only |
| `redis` 6.4.0 | Node ≥ 20 (project Node 24) | RESP2/RESP3; works with Valkey 8 unchanged |
| `ioredis` 6.2.0 | Node ≥ 20 | Alternative only; do not add both |
| k6 2.4.0 | Independent binary | Scripts using `http` are unchanged |
| `artillery` 2.0.34 | Node ≥ 22.18 | Not recommended |
| `firebase-admin` 14.5.1 | Node 24 on Altare | Already requires Node ≥ 22 |
| Altare Valkey 64 MB | node-redis 6.4.0 | 128 clients, 38 MB data with RDB, TLS required |

---

## Sources

- pub.dev `google_sign_in` 7.2.0, `google_sign_in_web` 1.1.3, `google_sign_in_android` 7.2.20 (fetched 2026-12-22) — HIGH for versions and platform support.
- Firebase docs, Social authentication for Flutter (`firebase.google.com/docs/auth/flutter/federated-auth`, fetched 2026-12-22) — HIGH for popup vs provider guidance.
- Firebase docs, signInWithRedirect best practices + FlutterFire issue #18299 (COOP) via WebSearch, 2026-12-22 — MEDIUM.
- npm registry: `redis` 6.4.0, `ioredis` 6.2.0, `autocannon` 9.0.0, `artillery` 2.0.34 (fetched 2026-12-22) — HIGH.
- node-redis README and `docs/client-configuration.md` (fetched 2026-12-22) — HIGH for TLS and client options.
- Altare docs: App Hosting (`docs.altare.gg/apps`), Valkey (`docs.altare.gg/databases/valkey`), Plans, Resources and limits (fetched 2026-12-22) — HIGH.
- k6 v2.4.0 release notes (GitHub API, published 2026-11-12) — HIGH.
- Repo `docs/BILLING.md` for Firestore quota cycles, plus Firebase emulator guidance via WebSearch (2026-12-22) — HIGH for the emulator/quota reasoning.

---
*Stack research for: EduConnect v1.2 Deploy & Scale*
*Researched: 2026-12-22*
