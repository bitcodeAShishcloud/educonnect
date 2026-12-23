# Phase 12: Altare Deployment Foundation - Pattern Map

**Mapped:** 2026-12-22
**Files analyzed:** 12 new/modified artifacts (+ 1 reference-only config)
**Analogs found:** 10 strong / 12 (2 partial: new bash build script, generated `public/` bundle)

> All analog paths cited below were verified as git-tracked source (`git ls-files -- <path>` non-empty). The existing local `app/build/web` output is gitignored build output and is referenced only as the generation source for the new committed `public/`, never as a pattern analog. `vercel.json` is tracked but is a reference-only pattern source — no Phase 12 change is required to it.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `package.json` (modify) | config / manifest | static declaration | `package.json` (self) + `functions/package.json` | exact |
| `package-lock.json` (new) | config / lockfile | static declaration | `functions/package-lock.json` | role-match |
| `Procfile` (new, repo root) | config / deploy descriptor | startup | `functions/Procfile` | exact |
| `functions/app.js` (modify) | server assembly / middleware | request-response + static file-I/O | `functions/app.js` (self) + `vercel.json` | exact |
| `functions/server.js` (modify) | server entry / bootstrap | request-response + startup | `functions/server.js` (self) | exact |
| `functions/src/config/firebase.js` (modify) | config / provider init | startup | `functions/src/config/firebase.js` (self) | exact |
| `scripts/build-web.sh` (new) | script / build tool | batch + file-I/O | `scripts/setClaims.js` + `vercel.json` | partial (no shell analog) |
| `public/` (new, generated & committed) | static asset bundle | file-I/O (served) | `app/web/index.html` + `vercel.json` | role-match (no build artifact analog) |
| `functions/test/*.test.js` (new) | test | request-response / config assertions / process spawn | `functions/test/scaffold.test.js`, `adminRoutes.test.js`, `authorize.test.js` | exact (except child_process/temp-dir: new) |
| `.altareignore` (verify; comment opt.) | config / deploy exclusion | static declaration | `.altareignore` (self) | exact |
| `FIREBASE.md` §10 (modify) | documentation | n/a | `FIREBASE.md` existing §10 | exact |
| `docs/BUILD.md` (modify) | documentation | n/a | `docs/BUILD.md` §2 / §1 | exact |
| `vercel.json` (reference only) | config / deploy headers | static declaration | `vercel.json` (self) | exact |

---

## Pattern Assignments

### `package.json` (root, modify)

**Analog:** `package.json` (current root) + `functions/package.json`

**Current root manifest** (`package.json` lines 1-11):
```json
{
  "name": "educonnect",
  "private": true,
  "engines": {
    "node": "24"
  },
  "scripts": {
    "start": "node functions/server.js",
    "test": "npm --prefix functions test"
  }
}
```

**Exact pins to duplicate** (`functions/package.json` lines 13-18):
```json
  "dependencies": {
    "cors": "2.8.6",
    "express": "5.3.0",
    "firebase-admin": "14.5.1",
    "firebase-functions": "7.4.0"
  }
```

**Pattern to copy:** exact pins only — no caret, no `latest_version`. `functions/test/scaffold.test.js` lines 35-45 enforce this on `functions/package.json`:
```js
test('dependencies are exact registry-verified pins (no caret, no latest_version)', () => {
  assert.deepEqual(pkg.dependencies, {
    cors: '2.8.6',
    express: '5.3.0',
    'firebase-admin': '14.5.1',
    'firebase-functions': '7.4.0',
  });
  const raw = fs.readFileSync(pkgPath, 'utf8');
  assert.ok(!raw.includes('latest_version'), 'must not use latest_version');
  assert.ok(!/\^\d/.test(raw), 'must not use caret ranges');
});
```

**Rules:**
- Keep `"engines": { "node": "24" }`, `"private": true`, `"start": "node functions/server.js"`, and `"test": "npm --prefix functions test"` unchanged.
- Add the four dependencies at the exact versions above (parity asserted by a new test — see test pattern below).
- Do not add `"type": "module"`; the entire server tree is CommonJS (`'use strict'` + `require`).
- Optional (discretion): add `"build:web": "bash scripts/build-web.sh"` script; not required by CONTEXT.
- `functions/package-lock.json` stays untouched for Firebase tooling; the root gets its own lockfile.
- Optional hardening (not required by CONTEXT): mirror `functions/.npmrc` (`engine-strict=true`, lines 1-5) at the repo root so a clean `npm ci` fails fast on a non-Node-24 runtime.

---

### `package-lock.json` (root, new)

**Analog:** `functions/package-lock.json` (tracked, lockfileVersion 3)

Header shape (`functions/package-lock.json` lines 1-17):
```json
{
  "name": "functions",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "functions",
      "dependencies": {
        "cors": "2.8.6",
        "express": "5.3.0",
        "firebase-admin": "14.5.1",
        "firebase-functions": "7.4.0"
      },
      "engines": {
        "node": "24"
      }
    },
```

**Pattern to copy:** never hand-write a lockfile. Generate it at the repo root with `npm install` (or `npm install --package-lock-only`) after `package.json` gains the four exact deps; it will have `"name": "educonnect"`, `lockfileVersion: 3`, and a `packages[""]` entry carrying the same dependency map and `engines.node: "24"`. The deploy contract is verified with `rm -rf node_modules && npm ci && npm start` from the repo root (ROADMAP SC-2 / PITFALL 11).

---

### `Procfile` (repo root, new)

**Analog:** `functions/Procfile` line 1:
```
web: node server.js
```

**Pattern to copy:** root `Procfile` line 1 is:
```
web: npm start
```
This is the fallback descriptor only; the Altare console start command is `npm start` and root `package.json` `"start"` resolves to `node functions/server.js`. Keep `functions/Procfile` in place for the legacy functions-root path.

---

### `functions/app.js` (modify)

**Analog:** `functions/app.js` (self) + `vercel.json` (cache headers / SPA rewrite reference)

**Imports and assembly** (lines 1-19):
```js
'use strict';

// Single Express assembly for the one Gen 2 onRequest(app) deployment.
// Later phase plans mount their routers here so they inherit authenticate()
// and the error envelope structurally instead of duplicating middleware.

const express = require('express');
const cors = require('cors');

const { authenticate, requireRole, authorizePrivileged, errorHandler } = require('./src/middleware');
const { createAuthRouter } = require('./src/routes/authRoutes');
const { createAdminRouter } = require('./src/routes/adminRoutes');
const { createTeacherRouter } = require('./src/routes/teacherRoutes');
const { createStudentRouter } = require('./src/routes/studentRoutes');
const { createExamRouter } = require('./src/routes/examRoutes');
const { createMeetingRouter } = require('./src/routes/meetingRoutes');
const { createAnnouncementRouter } = require('./src/routes/announcementRoutes');

function createApp(options = {}) {
  const { stripApiPrefix = false } = options;
  const app = express();
```

**Prefix stripping** (lines 23-36) — note it mutates `req.url`:
```js
  if (stripApiPrefix) {
    app.use((req, _res, next) => {
      if (req.url === '/api') {
        req.url = '/';
      } else if (req.url.startsWith('/api/')) {
        req.url = req.url.slice(4);
      }
      next();
    });
  }
```

**Health + global chain** (lines 38-47):
```js
  // Health check for deployment platforms (Altare App Hosting / Cloud Run).
  // Mounted before authenticate so probes need no token; returns only a
  // liveness flag — no project, version or credential detail leaks.
  app.get('/health', (req, res) => {
    res.status(200).json({ ok: true });
  });

  app.use(cors({ origin: true }));
  app.use(express.json());
  app.use(authenticate);
```

**Mount-time route groups** (lines 53-92): auth router at root (`/auth/...`), `/admin` with `requireRole(['admin']), authorizePrivileged`, `/teacher` with `requireRole(['teacher','admin']), authorizePrivileged`, `/student` with `requireRole(['student'])`, `/exams` with `requireRole(['student'])`, `/meetings` with no mount-time role guard, `/announcements` with `authorizePrivileged`. **Error handler last** (lines 94-96):
```js
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
```

**Critical ordering hazards to solve (call out in PLAN actions):**
1. **Global `authenticate` at line 47 will block static/SPA requests if static is mounted after it.** The new ordering is `/health` → API routers → static → `app.get('/{*splat}')`, but static files and the SPA shell are public (no Bearer token) and must not inherit `authenticate`. Restructure so API routes carry `authenticate` (e.g. an API sub-router with `authenticate` + the existing routers, or path-scoped auth) and static + SPA fallback are mounted outside that auth chain. Preserve the existing mount-time role guards and `/health` before auth.
2. **`stripApiPrefix` erases the `/api` prefix before routing** (lines 27-36). Capture an API-request flag **before** slicing (e.g. `req.isApiRequest = true` when `req.url === '/api' || req.url.startsWith('/api/')`) and use it to return the JSON 404 for unknown `/api/*`. Without the flag, `/api/unknown` is rewritten to `/unknown` and gets swallowed by the SPA fallback; `/api` exact is rewritten to `/` and would serve `index.html`. This matters only when `stripApiPrefix: true` (Altare plain Node), not the Cloud Function path (`functions/index.js` calls `createApp()` with no option).
3. **Express 5 wildcard:** never `app.get('*', ...)` (path-to-regexp v8 throws at startup). Use `app.get('/{*splat}', ...)` (matches `/` too) or path-less middleware. Register the JSON 404 for API-flagged requests before the SPA fallback.
4. **JSON 404 envelope must match** `errorHandler` (`functions/src/middleware.js` lines 208-214):
```js
function errorHandler(err, _req, res, _next) {
  const owned = err instanceof ApiError;
  const status = owned ? err.status : 500;
  const code = owned ? err.code : 'INTERNAL';
  const message = owned ? err.message : 'Internal server error';
  res.status(status).json({ error: { code, message } });
}
```
So unknown `/api/*` returns e.g. `404 { "error": { "code": "NOT_FOUND", "message": "..." } }`, `Content-Type: application/json` — never HTML.
5. **Test seam — static dir option:** extend `createApp(options = {})` with e.g. `staticDir = null` (name is planner's choice). When `staticDir` is absent (Cloud Function `functions/index.js` and existing route tests), behave exactly as today. `functions/server.js` passes `path.join(__dirname, '..', 'public')`; new tests can pass a temp dir. Do not hardcode the path inside `app.js`.

**Cache header reference** (`vercel.json` lines 12-39):
```json
  "headers": [
    {
      "source": "/flutter_service_worker.js",
      "headers": [
        { "key": "Cache-Control", "value": "public, max-age=0, must-revalidate" },
        { "key": "Service-Worker-Allowed", "value": "/" }
      ]
    },
    {
      "source": "/firebase-messaging-sw.js",
      "headers": [
        { "key": "Cache-Control", "value": "public, max-age=0, must-revalidate" },
        { "key": "Service-Worker-Allowed", "value": "/" }
      ]
    },
    {
      "source": "/index.html",
      "headers": [
        { "key": "Cache-Control", "value": "public, max-age=0, must-revalidate" }
      ]
    },
    {
      "source": "/main.dart.js",
      "headers": [
        { "key": "Cache-Control", "value": "public, max-age=0, must-revalidate" }
      ]
    }
  ]
```
Implement equivalent behavior in Express `express.static(staticDir, { setHeaders(res, filePath) { ... } })` (or middleware before static). Per CONTEXT decisions + PITFALL 25: revalidate (`no-cache` / `public, max-age=0, must-revalidate`) for `index.html`, `main.dart.js`, `flutter_bootstrap.js`, `flutter_service_worker.js`, `firebase-messaging-sw.js`; `Service-Worker-Allowed: /` for the two service workers; long-lived `immutable` (e.g. `public, max-age=31536000, immutable`) for hashed assets. The no-cache list must win over any broad asset matcher. `app/web/index.html` lines 20-27 register `/firebase-messaging-sw.js` at root scope, so both workers must be served at the root path (they are when `public/` is the static root). Do **not** set a strict COOP header (no `helmet`; leave `Cross-Origin-Opener-Policy` absent or `same-origin-allow-popups`) for the Phase 13 Google popup.

---

### `functions/server.js` (modify)

**Analog:** `functions/server.js` (self, full file lines 1-17):
```js
'use strict';

// Altare App Hosting entry point (plain Node server).
//
// The Gen 2 Cloud Function mounts this same Express app under the `api`
// function name, so public paths already carry `/api` (e.g. /api/auth/me).
// On Altare there is no function-name prefix, so createApp strips an
// optional leading `/api` segment before routing (see app.js).

const { createApp } = require('./app.js');

const app = createApp({ stripApiPrefix: true });

const port = Number(process.env.PORT) || 8080;
app.listen(port, '0.0.0.0', () => {
  console.log(`educonnect-api listening on 0.0.0.0:${port}`);
});
```

**Pattern to preserve/extend:**
- Keep `0.0.0.0` bind + `Number(process.env.PORT) || 8080` (PITFALL: hardcoded host/port) and the startup log line.
- Add `const path = require('path');` and pass `staticDir: path.join(__dirname, '..', 'public')` into `createApp` (CONTEXT decision; repo-root `public/`).
- Ensure startup credential validation runs before `listen`: `require('./app.js')` transitively loads `src/middleware.js` → `src/config/firebase.js`, so validation at `firebase.js` module scope already throws during `require`. If `firebase.js` exports an explicit assertion helper, call it at the top of `server.js` for a clear boot-time failure before binding. Loud failure = nonzero exit + visible error (no listening socket).
- `/health` stays liveness-only, before auth, `{ok:true}`, no Firebase/Valkey dependency (PITFALL 29; existing `app.js` lines 41-43).

---

### `functions/src/config/firebase.js` (modify)

**Analog:** `functions/src/config/firebase.js` (self, full file lines 1-45):
```js
'use strict';

// Modular Firebase Admin SDK wiring (firebase-admin 14 removed the legacy
// root auth()/firestore()/messaging() namespaces). Importing this module must
// never perform a network call: initializeApp() only registers the app, and
// the service accessors stay lazy so nothing is constructed until a route or
// a test actually asks for it. Emulator hosts are honoured automatically via
// the FIREBASE_*_EMULATOR_HOST environment variables set by emulators:exec.

const { getApps, initializeApp } = require('firebase-admin/app');

const { getAuth: adminGetAuth } = require('firebase-admin/auth');
const { getFirestore: adminGetFirestore } = require('firebase-admin/firestore');
const { getMessaging: adminGetMessaging } = require('firebase-admin/messaging');

if (getApps().length === 0) {
  // Altare App Hosting (and similar plain Node hosts) cannot rely on ADC
  // files, so allow the full service-account JSON via FIREBASE_SERVICE_ACCOUNT_JSON.
  // On Cloud Functions / emulators this branch stays the plain ADC default.
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (raw) {
    try {
      const serviceAccount = JSON.parse(raw);
      initializeApp({ credential: require('firebase-admin/app').cert(serviceAccount) });
    } catch {
      initializeApp();
    }
  } else {
    initializeApp();
  }
}

function getAuth() {
  return adminGetAuth();
}

function getFirestore() {
  return adminGetFirestore();
}

function getMessaging() {
  return adminGetMessaging();
}

module.exports = { getAuth, getFirestore, getMessaging };
```

**Bug to fix (PITFALL 14):** lines 22-27 silently swallow parse/cert errors and fall back to `initializeApp()` (ADC). On Altare there is no ADC file, so `/health` stays green while every request 500s.

**Pattern to copy/keep:**
- Keep `'use strict'`, modular `firebase-admin/*` imports, the import "no network call" invariant (lines 3-8 comment), lazy accessors `getAuth`/`getFirestore`/`getMessaging`, and `module.exports = { getAuth, getFirestore, getMessaging }`. Do not break existing consumers (`functions/src/middleware.js` line 7; `functions/src/services/firestoreService.js` line 10; `functions/test/integration/rbac.integration.test.js` line 9; `functions/index.js` loads `createApp` at module scope lines 13-19).
- Accept `FIREBASE_SERVICE_ACCOUNT_JSON` as raw JSON **or** base64-encoded JSON: trim; try `JSON.parse` first; on failure decode `Buffer.from(raw, 'base64').toString('utf8')` and `JSON.parse`; throw a clear `Error` naming `FIREBASE_SERVICE_ACCOUNT_JSON` (never echoing the secret value) on still-invalid input.
- Normalize PEM newlines: `private_key.replace(/\\n/g, '\n')` so literal `\n` pasted through the console works.
- Validate required service-account fields at startup (e.g. `type === 'service_account'`, non-empty `project_id`, `client_email`, `private_key` containing a PEM header). Exact messages/fields are agent discretion.
- **Loud failure:** if the env var is present and invalid/undecodable/incomplete, `throw` at module load (server exits nonzero). Never silently fall back to ADC in that case. If the env var is absent, keep the existing ADC/emulator path (`initializeApp()`) so `functions/index.js` on Cloud Functions and the emulator integration suite keep working. Optionally assert `FIRESTORE_EMULATOR_HOST` / `FIREBASE_AUTH_EMULATOR_HOST` are absent in a production-like boot (PITFALL 33) — be careful not to break emulator tests, which do set them.
- **Test seam (discretion):** extract and export a pure parser helper (e.g. `parseServiceAccountEnv(raw)`) so unit tests can prove raw JSON, base64, escaped-newline and malformed inputs without initializing Firebase; alternatively/additionally use a `node:child_process` `spawnSync` test that requires this module in a child with a bad env and asserts a nonzero exit + message. There is no existing `child_process` test analog (see No Analog Found).

---

### `scripts/build-web.sh` (new)

**Analogs:** `scripts/setClaims.js` (CLI usage/exit semantics) + `vercel.json` (actual Flutter command). No shell script exists in the repo — match the fail-loud CLI contract.

**CLI fail-loud pattern** (`scripts/setClaims.js` lines 40-50):
```js
if (require.main === module) {
  const [uid, role] = process.argv.slice(2);
  if (!uid || !role) {
    console.error('usage: node scripts/setClaims.js <uid> <role>');
    process.exit(1);
  }
  setClaim(uid, role).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
```

**Flutter build command reference** (`vercel.json` lines 3-5):
```json
  "installCommand": "git clone --depth 1 --branch 3.50.1 https://github.com/flutter/flutter.git /tmp/flutter && cd app && /tmp/flutter/bin/flutter pub get",
  "buildCommand": "cd app && if [ -n \"$API_BASE_URL\" ]; then /tmp/flutter/bin/flutter build web --release --dart-define=API_BASE_URL=\"$API_BASE_URL\"; else /tmp/flutter/bin/flutter build web --release; fi",
  "outputDirectory": "app/build/web",
```

**Requirements (CONTEXT + prompt):**
- Shebang `#!/usr/bin/env bash`, `set -euo pipefail`, executable bit (`chmod +x`).
- Resolve repo root from script location, not cwd: `REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"` (covers "run from anywhere").
- **Pre-flight validation before invoking Flutter** (so guard tests can exercise it with no Flutter toolchain):
  - Require `API_BASE_URL` non-empty; print a clear error to stderr and `exit 1` when missing.
  - Validate **origin only**: `^https?://[^/]+$` (or strip one trailing `/`), reject any path/query, reject an `/api` suffix, reject `localhost`, `127.0.0.1`, `0.0.0.0`, `[::1]` as host.
- Flutter binary override: `FLUTTER_BIN="${FLUTTER_BIN:-flutter}"` (operator sets `FLUTTER_BIN=/home/oncehuman/flutter-350/bin/flutter`; `flutter` must not be hardcoded). CONTEXT notes `/home/oncehuman/flutter` is 3.47.2 and fails the pubspec `sdk: '>=3.14.0 <4.0.0'` (`app/pubspec.yaml` line 16), so documentation should name the 3.50 toolchain / override.
- Build from `app/`: `"$FLUTTER_BIN" build web --release --dart-define=API_BASE_URL="$API_BASE_URL"` (matches `vercel.json`; no `--web-resources-cdn` per CONTEXT - full bundle).
- Sync into repo-root `public/`: replace the directory (`rm -rf "$REPO_ROOT/public" && mkdir -p "$REPO_ROOT/public" && cp -a "$REPO_ROOT/app/build/web/." "$REPO_ROOT/public/"`). Do not leave stale files from a prior build.
- Stamp the build (format is discretion): e.g. write `public/build-info.json` (or extend `version.json`) with git commit sha (`git -C "$REPO_ROOT" rev-parse --short HEAD` with fallback), UTC build time, and the compiled `API_BASE_URL` origin; app version source is `app/pubspec.yaml` line 13 (`version: 0.1.0+1`). Keep Flutter's emitted `version.json` intact if writing a separate stamp file.
- **Reject localhost in the built bundle:** after copying, grep the bundle (at minimum `main.dart.js`, ideally recursively) for the default base URL forms (`localhost:5001`, `127.0.0.1:5001` / `http://localhost`) and `exit 1` with a clear message if found. Avoid generic `localhost` false positives if any Flutter runtime text contains it — target the base-URL strings.
- `scripts/` is excluded from the Altare deploy (`.altareignore` line 4), so this script is local/operator-only and never runs on the host.

---

### `public/` (new, committed Flutter web bundle)

**Tracked analogs:** `app/web/index.html` (root service-worker registration), `app/web/firebase-messaging-sw.js` (root-served worker), `vercel.json` line 5 (`outputDirectory: "app/build/web"`). No tracked committed build artifact exists yet; `public/` is generated by `scripts/build-web.sh` from the untracked local `app/build/web` (42 MB) — this is an output extension, not a copy-from-source pattern.

Key tracked source behavior that the served bundle must preserve — `app/web/index.html` lines 20-27:
```html
  <script>
    // Root-served service worker: the worker's scope and the Dart getToken()
    // flow must agree. Keep this registration at root scope and over HTTPS.
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('/firebase-messaging-sw.js');
      });
    }
  </script>
```
Because `public/` is the Express static root, `/firebase-messaging-sw.js` and `/flutter_service_worker.js` are served at `/` with proper scope and cache headers.

**Hygiene/interaction:**
- `.gitignore` line 10 `build/` ignores `app/build/`, but does not ignore repo-root `public/` — so the bundle is committable (do not name it `build/`).
- `.altareignore` has no `public/` pattern, so the bundle is uploaded; see `.altareignore` section below.
- Expected bundle contents mirror the current local `app/build/web`: `index.html`, `main.dart.js`, `flutter_bootstrap.js`, `flutter.js` (+ map), `flutter_service_worker.js`, `firebase-messaging-sw.js`, `manifest.json`, `version.json`, `assets/`, `canvaskit/`, `icons/`. Do not hand-edit generated files; regenerate via the script.
- PWA icon binaries remain operator-supplied (docs/BUILD.md §5 lines 119-135); do not invent them.

---

### `functions/test/*.test.js` (new tests)

**Analogs:**
- Config / parity assertions: `functions/test/scaffold.test.js`
- Express HTTP tests: `functions/test/adminRoutes.test.js`
- Injection seams / reset in `finally`: `functions/test/authorize.test.js` (and `claimsService.test.js`)
- Source-regex assertions for scripts: `scripts/test-setClaims.test.js`

**Style header + path constants** (`functions/test/scaffold.test.js` lines 1-16):
```js
'use strict';

// Toolchain-free proof of the Gen 2 skeleton. Uses only Node built-ins so
// `npm --prefix functions test` works on a fresh checkout with no install.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const FUNCTIONS_DIR = path.resolve(__dirname, '..');
const pkgPath = path.join(FUNCTIONS_DIR, 'package.json');
const indexPath = path.join(FUNCTIONS_DIR, 'index.js');

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const indexSource = fs.readFileSync(indexPath, 'utf8');
```
For root files from `functions/test/`: `const REPO_ROOT = path.resolve(__dirname, '..', '..');`.

**Exact-pin parity assertion pattern** (`scaffold.test.js` lines 35-45, quoted above). New parity test should assert:
- root `package.json` `dependencies` deep-equals `functions/package.json` `dependencies` (exact object);
- root `engines.node === '24'`, root `scripts.start === 'node functions/server.js'`, root `test` script unchanged;
- root `Procfile` equals/contains `web: npm start`;
- root `package-lock.json` exists (lockfileVersion 3, root package entry carries the same four deps);
- optionally `.altareignore` has no `public/` exclusion and does not exclude `functions/`.

**Express HTTP test harness** (`adminRoutes.test.js` lines 177-214):
```js
function makeApp() {
  const app = express();
  app.use(express.json());
  // The real app.js calls authenticate(); this stub keeps the same contract so
  // the mount-time requireRole guard is exercised, not bypassed.
  app.use((req, _res, next) => {
    const token = /^Bearer\s+(\S+)$/i.exec(req.get('Authorization') || '')?.[1];
    if (!token) return next(new ApiError('UNAUTHENTICATED', 401, 'Missing token'));
    req.user = { uid: 'caller', role: token === 'admin-token' ? 'admin' : 'student' };
    return next();
  });
  app.use('/admin', requireRole(['admin']), createAdminRouter());
  app.use(errorHandler);
  return app;
}

async function withServer(fn) {
  const server = await new Promise((resolve) => {
    const instance = makeApp().listen(0, '127.0.0.1', () => resolve(instance));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function request(base, method, path, token, body) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return fetch(`${base}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}
```
For the static/SPA tests, prefer the real `createApp({ stripApiPrefix: true, staticDir: tmpDir })` from `../app.js` (exercises the exact mount order, `stripApiPrefix` flag, and error envelope) on an ephemeral `127.0.0.1:0` port with `fetch`; build a temp `staticDir` with `node:fs` (`mkdtempSync(path.join(os.tmpdir(), 'educonnect-public-'))`, write `index.html` + `main.dart.js` + worker files) and clean it up in `finally`. No `supertest` dependency — use `fetch` exactly like `adminRoutes.test.js`.

**Injection reset pattern** (`authorize.test.js` lines 35-47):
```js
test('a missing caller profile fails closed with 403 FORBIDDEN', async () => {
  __setCallerProfileReader(async () => null);
  try {
    ...
  } finally {
    __resetCallerProfileReader();
  }
});
```
Use the same `try/finally` discipline for any env mutation (`process.env`) in config tests, and restore `process.env` in `finally`.

**Script guard test pattern:** `scripts/test-setClaims.test.js` lines 42-47 proves source contract with regex:
```js
test('setClaims source uses ADC and spread-merges claims with no embedded secret or UID', () => {
  assert.match(source, /applicationDefault\(\)/);
  assert.match(source, /setCustomUserClaims/);
  assert.match(source, /\.\.\.\s*current/);
  assert.doesNotMatch(source, /-----BEGIN/);
  assert.doesNotMatch(source, /GOOGLE_APPLICATION_CREDENTIALS\s*=\s*["'][^"']+["']/);
});
```
For `scripts/build-web.sh`: read the script source and assert markers (`FLUTTER_BIN:-flutter`, `--release`, `--dart-define=API_BASE_URL`, public sync, localhost rejection); additionally run pre-flight failure cases with `node:child_process` `spawnSync('bash', [script], { env: {...} })` (missing `API_BASE_URL`, `https://host/api`, `http://localhost:5001`) asserting nonzero exit and stderr message **without** requiring Flutter. Tests needing a fake Flutter can set `FLUTTER_BIN` to a stub script in a temp dir; keep guard tests fast and toolchain-free.

**Discovery contract:** `functions/package.json` line 10 `"test": "node --test test/*.test.js"` — new test files must live directly under `functions/test/` with `.test.js` suffix (not in a subdirectory). Root `npm test` (`package.json` line 9) delegates to `npm --prefix functions test`, so no root test runner is needed.

---

### `.altareignore` (verify; comment-only edit optional)

**Analog:** `.altareignore` (self, lines 1-16):
```
# Altare App Hosting — deploy exclude (keep the Always Free deploy lean)
app/
docs/
scripts/
.planning/
.gsd/
.git/
.github/
node_modules/
**/node_modules/
**/build/
**/.dart_tool/
**/test/
*.log
firebase-debug.log
firestore-debug.log
```

**Verification for root deploy:**
- No pattern matches `public/` (none of `app/`, `docs/`, `scripts/`, `**/build/`, `**/test/`, etc.) → the committed bundle is uploaded. **Do not add `public/`.**
- `functions/` itself is not excluded; `functions/src/**`, `functions/app.js`, `functions/server.js`, `functions/src/config/firebase.js` are uploaded (required for `node functions/server.js`). `functions/node_modules` and `functions/test` are excluded by `**/node_modules/` and `**/test/`.
- `app/`, `scripts/`, `docs/`, `.planning/` remain excluded — fine: build tooling and docs are not needed at runtime.
- Optional comment update to state the deploy root is the repo root (e.g. "Root directory `.` — `public/` and `functions/` stay included"). No functional exclusion change is required; a parity/ignore test can assert no line excludes `public`.

---

### `FIREBASE.md` §10 (modify)

**Analog:** current `FIREBASE.md` §10 sections (note duplicate `## 10.` headings).

**Current incorrect content** (lines 173-210 excerpts):
```markdown
## 10. Vercel par env vars set karo

Vercel → Project → **Settings → Environment Variables**:

| Variable | Value |
|----------|-------|
| `API_BASE_URL` | `https://api-<hash>-uc.a.run.app` (step 8 wala URL) |
...
## 10. Backend host karo — Altare (Always Free, NO billing) ⭐
...
**Altare console mein steps:**
1. https://console.altare.gg → **Apps → New app → GitHub repository** → `bitcodeAShishcloud/educonnect` connect karo
2. **Root directory:** `functions/` (backend yahan hai)
3. **Build and run** check karo: Runtime Node 24, Start command `node server.js` (Procfile se auto)
4. **Deployments → Settings → Health and caching** mein **Health check path:** `/health` set karo
5. **Variables** mein ye daalo:
   - `FIREBASE_SERVICE_ACCOUNT_JSON` = service account JSON ka poora content (step 6 se, secret rakho)
...
**Firestore access Altare se:** `functions/src/config/firebase.js` pehle `FIREBASE_SERVICE_ACCOUNT_JSON` env padhta hai, nahi to ADC (`initializeApp()` default). Isliye Altare env mein JSON dena **zaroori** hai — warna backend Firestore ko access nahi karega.

**Vercel env mein:** `API_BASE_URL=https://<app-name>.go.altare.global/api`
```

**Corrections required (ROADMAP SC-3 / CONTEXT):**
- Resolve the duplicate `## 10.` numbering (Vercel env at line 173 vs Altare at line 187) — renumber/merge; keep the Vercel note as rollback guidance.
- Altare console steps: **Root directory: `.`** (repo root, not `functions/`); runtime **Node 24**; start command **`npm start`** (root `Procfile` fallback `web: npm start`); health path `/health`.
- Variable `FIREBASE_SERVICE_ACCOUNT_JSON` accepts **raw JSON or base64-encoded JSON**; startup validates and fails loudly (never silent ADC); never paste secrets into docs or logs.
- Add Firebase Auth **Authorized domains** step: add `https://<app-name>.go.altare.global` host's domain (`<app-name>.go.altare.global`, exact host, no scheme/port) in Firebase Auth → Settings → Authorized domains (DEPLOY-04).
- **Remove the `/api` suffix**: `API_BASE_URL` is the Altare **origin only** (`https://<app-name>.go.altare.global`); `ApiClient.buildUri` (`app/lib/core/api/api_client.dart` lines 80-87) already appends `/api/`, so `/api/api/...` was the bug (line 210).
- Build/web step: web bundle is built locally with `scripts/build-web.sh` against the Altare origin and committed to repo-root `public/`; runtime env vars cannot change the compiled URL.
- Vercel rollback: keep the Vercel deployment as documented rollback until Altare is verified; set Vercel's `API_BASE_URL` to the Altare origin only (no `/api`) and redeploy; note rollback is an env edit.
- Update checklist lines 224-236 to reflect root deploy, `API_BASE_URL` origin only, Altare verified; preserve Hinglish tone, numbered steps, tables, bold labels, `---` separators, and the last-updated footer (line 250).

---

### `docs/BUILD.md` (modify)

**Analog:** `docs/BUILD.md` web build section (§2, lines 32-44) + doc conventions.

**Current web section** (lines 32-44):
```markdown
### Web (installable PWA)

```bash
flutter build web --release   # Web target -> build/web
```

The Web build actually executed here used the non-default dry-run flag; its exact command, duration, and exit code are recorded in [`docs/TEST-RESULTS.md`](TEST-RESULTS.md):

```bash
flutter build web --no-wasm-dry-run   # Web build executed here -> build/web (exit 0)
```

A passing Web build proves only that `build/web` was emitted. It is **not** proof of PWA installability or push delivery — see §5.
```

**Doc style rules already present:**
- §2 preamble lines 28-30: every shell command stands alone in its own fenced block with the target named in a comment; never inline multi-command sequences into prose.
- §1 prerequisites table (lines 13-20) pins Flutter 3.50.x / Dart 3.14.x / Node 24; a new row or note can reference `FLUTTER_BIN` / `/home/oncehuman/flutter-350/bin/flutter` (3.50.1).
- Honest-reporting tone: "Documentation-only deliverable"; verification status belongs in `docs/TEST-RESULTS.md` (lines 1-5, 183-185); never claim a build/audit was run when it was not.

**Additions/corrections:**
- Add the web deploy build command in its own fenced block, e.g.:
  ```bash
  API_BASE_URL=https://<app>.go.altare.global scripts/build-web.sh   # Web bundle -> public/ (origin only, no /api)
  ```
  and mention `FLUTTER_BIN` override for the pinned 3.50 toolchain.
- State explicitly that `API_BASE_URL` is a **compile-time** `--dart-define` (source: `app/lib/core/api/api_providers.dart` lines 13-18, 27-36; default `http://localhost:5001`), must be the Altare **origin only** (no `/api` suffix), and a runtime env var does nothing (PITFALL 12). `ApiClient.buildUri` (`app/lib/core/api/api_client.dart` lines 80-87) appends `/api/`.
- Document the deploy root as repo root with `npm start` (`node functions/server.js`), the committed `public/` output, and the clean-clone check `rm -rf node_modules && npm ci && npm start` (plus `curl`/health expectation if operator step). Note `docs/BUILD.md` currently has no Altare/API_BASE_URL content at all (grep confirmed), so add the deployment subsection without duplicating `FIREBASE.md §10` operator steps; cross-link instead.
- Preserve §5 PWA installability caveats and icon requirements (lines 119-148).

---

## Shared Patterns

### API error envelope
**Source:** `functions/src/middleware.js` lines 208-214 (`errorHandler`) and `ApiError` lines 13-20.
**Apply to:** Unknown `/api/*` JSON 404 handler in `functions/app.js`; client decodes `{ error: { code, message } }` (`app/lib/core/api/api_client.dart` lines 152-176).
```js
res.status(status).json({ error: { code, message } });
```

### Fail-loud config / CLI errors
**Source:** `scripts/setClaims.js` lines 40-50 (usage message to stderr + `process.exit(1)`) and `functions/src/middleware.js` `ApiError` lines 13-20.
**Apply to:** `functions/src/config/firebase.js` (throw `Error` naming env var / missing field, never echoing the secret; no silent ADC fallback) and `scripts/build-web.sh` (stderr message + `exit 1` for missing/malformed `API_BASE_URL`). Never log `process.env` or key material (PITFALL 31).

### Injectable test seams, reset in `finally`
**Source:** `functions/src/middleware.js` lines 64-74 (`__setCallerProfileReader` / `__resetCallerProfileReader`), `functions/src/services/claimsService.js` lines 14/43, `functions/test/authorize.test.js` lines 35-47, `functions/test/claimsService.test.js` lines 34-54.
**Apply to:** `createApp({ staticDir })` option (tests pass temp dir), `firebase.js` pure parser helper (if exported), env-var mutation in tests restored in `finally`, `FLUTTER_BIN` override in build-script tests.

### HTTP test harness (no supertest)
**Source:** `functions/test/adminRoutes.test.js` lines 177-214 (`makeApp` / `withServer` ephemeral `127.0.0.1:0` / `fetch` request helper).
**Apply to:** static serving, cache headers, SPA fallback, `/health`, JSON 404 tests using the real `createApp({ stripApiPrefix: true, staticDir })`.

### Config contract assertions (exact pins, tracked files)
**Source:** `functions/test/scaffold.test.js` lines 11-24 and 35-45; source-regex assertions in `scripts/test-setClaims.test.js` lines 42-47.
**Apply to:** root/functions dependency parity, root lockfile/Procfile presence, `.altareignore` sanity, `build-web.sh` directive markers. Use `node:test` + `node:assert/strict`, `path.resolve(__dirname, ...)`, Node built-ins only.

### Cache-header policy
**Source:** `vercel.json` lines 12-39.
**Apply to:** Express `express.static(..., { setHeaders })` in `functions/app.js` — revalidate `index.html`, `main.dart.js`, `flutter_bootstrap.js`, `flutter_service_worker.js`, `firebase-messaging-sw.js`; `Service-Worker-Allowed: /` on both workers; immutable 1y for hashed assets. Per CONTEXT/PITFALL 3: no strict `Cross-Origin-Opener-Policy` header.

### `API_BASE_URL` origin-only contract
**Source:** `app/lib/core/api/api_providers.dart` lines 13-18 (`String.fromEnvironment('API_BASE_URL', defaultValue: 'http://localhost:5001')`) and lines 27-36 (same default in `buildDefaultApiClient`); `app/lib/core/api/api_client.dart` lines 80-87:
```dart
  Uri buildUri(String path) {
    final base = baseUrl.endsWith('/')
        ? baseUrl.substring(0, baseUrl.length - 1)
        : baseUrl;
    final route = path.startsWith('/') ? path.substring(1) : path;
    return Uri.parse('$base/api/$route');
  }
```
**Apply to:** `scripts/build-web.sh` pre-flight validation (reject `/api`, path, localhost), `FIREBASE.md §10` and `docs/BUILD.md` corrections, build-script guard tests, and a bundle post-build check for localhost strings. Feature-level tests can assert `buildUri` produces `<origin>/api/...` (existing Flutter tests may already cover this).

### Root deploy resolution / artifact hygiene
**Source:** root `package.json` lines 7-10, `functions/package.json` lines 13-18, `.gitignore` lines 9-11 (`node_modules/`, `build/`, `.dart_tool/`), `.altareignore` lines 2-13, `functions/.npmrc` lines 1-5.
**Apply to:** root `package.json` deps + root `package-lock.json` + root `Procfile`; `public/` committed (not ignored by `.gitignore` nor `.altareignore`); clean-clone proof `rm -rf node_modules && npm ci && npm start`; `functions/package-lock.json` retained.

---

## No Analog Found

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| `scripts/build-web.sh` | script / build tool | batch + file-I/O | No shell scripts exist in the repo (`scripts/` holds only Node `.js`). Use `scripts/setClaims.js` for fail-loud CLI/exit semantics and `vercel.json` lines 3-5 for the Flutter build invocation; planner applies CONTEXT decisions. |
| `public/` | static asset bundle | file-I/O (served) | No committed build artifact exists; the only equivalent is the gitignored local `app/build/web` output (42 MB). Use tracked `app/web/index.html` / `app/web/firebase-messaging-sw.js` for root-path behavior and `vercel.json` for output/headers; generate via the script, never hand-edit. |
| Process-spawn / temp-dir test helpers | test | process / filesystem | No existing test uses `child_process`, `spawnSync`, `mkdtemp` or `os.tmpdir` (grep confirmed). Use Node built-ins (`node:child_process`, `node:fs`, `node:os`) while keeping the `node:test` + `node:assert/strict` style of `scaffold.test.js`. |

---

## Artifacts This Phase Produces (candidates)

**New / modified files**
- `package.json` — add exact four runtime `dependencies`; keep `start`/`test`/`engines.node: 24`.
- `package-lock.json` (new, root) — generated lock for root deps.
- `Procfile` (new, root) — `web: npm start`.
- `functions/app.js` — static serving, cache headers, SPA fallback, JSON API 404, auth-scope restructuring, `createApp` option.
- `functions/server.js` — passes repo-root `public/` static dir; boot-time validation path.
- `functions/src/config/firebase.js` — raw-or-base64 parsing, field validation, newline normalization, loud failure.
- `scripts/build-web.sh` (new, executable) — guarded Origin-only `API_BASE_URL`, `${FLUTTER_BIN:-flutter}` build, `public/` sync, version stamp, localhost-in-bundle rejection.
- `public/**` (new, committed) — Flutter web bundle + build stamp (e.g. `public/build-info.json` or extended `version.json`).
- New tests under `functions/test/*.test.js` (candidate names; planner's discretion): static/SPA/API-404 + cache-header tests, secret validation tests, root/functions dependency-parity + Procfile/lockfile tests, build-script guard/source tests.
- `FIREBASE.md` §10 — corrected root `.`, `npm start`, env format, authorized domain, `API_BASE_URL` origin only, Vercel rollback (fix duplicate §10 numbering).
- `docs/BUILD.md` — web build section with `scripts/build-web.sh`, origin-only compile-time `API_BASE_URL`, root deploy clean-clone note.
- `.altareignore` — verify `public/` and `functions/` not excluded; optional comment update.

**New exported functions / options / contracts (candidates)**
- `createApp({ stripApiPrefix, staticDir })` — new `staticDir` option (name planner's choice; `null`/unset = current behavior for Cloud Function).
- `functions/src/config/firebase.js` — optional pure helper export (e.g. `parseServiceAccountEnv(raw)`) for unit-testing raw/base64/validation; existing exports `{ getAuth, getFirestore, getMessaging }` unchanged.
- Static cache policy constants (e.g. revalidate file list, immutable max-age) — exported if tests want to import, or asserted behaviorally via HTTP headers.

**Env vars / secret formats**
- `FIREBASE_SERVICE_ACCOUNT_JSON` — accepts raw JSON or base64-encoded JSON; required on Altare; invalid value fails startup loudly; absent keeps emulator/ADC path.
- `FLUTTER_BIN` — build-script override (default `flutter`).
- `API_BASE_URL` — build-script required input: origin only (`https://<app>.go.altare.global`), no `/api` suffix, no localhost/loopback; compiled at build time.
- `PORT` — existing (`functions/server.js` line 14, default 8080).
- Emulator vars (`FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST`) — must not be present in production boot (PITFALL 33); interaction with validation is planner's discretion.

**HTTP behavior / headers**
- `GET /health` → `200 {ok:true}` before auth, dependency-free (unchanged).
- Unknown `/api/*` (and `/api`) → JSON `404 {error:{code,message}}`, never SPA HTML.
- `GET /{*splat}` → `public/index.html` (SPA deep-link/refresh).
- Static headers: `Cache-Control: no-cache` (or `public, max-age=0, must-revalidate`) on `index.html`, `main.dart.js`, `flutter_bootstrap.js`, `flutter_service_worker.js`, `firebase-messaging-sw.js`; `Service-Worker-Allowed: /` on both workers; long-lived `immutable` on hashed assets; **no strict COOP**.

**Build stamp fields (discretion)**
- Commit sha, UTC build timestamp, compiled `API_BASE_URL` origin; app version from `app/pubspec.yaml` line 13 (`0.1.0+1`) / Flutter's `version.json`.

**Docs / operator artifacts**
- Altare console settings: root directory `.`, Node 24, start `npm start`, health `/health`, env `FIREBASE_SERVICE_ACCOUNT_JSON`, authorized domain `<app>.go.altare.global`, `API_BASE_URL` origin-only rebuild; Vercel rollback env edit documented.

---

## Metadata

**Analog search scope:** repo root configs (`package.json`, `.altareignore`, `.gitignore`, `vercel.json`, `functions/package.json`, `functions/Procfile`, `functions/.npmrc`, `functions/package-lock.json`), `functions/app.js`, `functions/server.js`, `functions/index.js`, `functions/src/config/firebase.js`, `functions/src/middleware.js`, `functions/src/services/*` (seam checks), `functions/test/**` (5 representative unit files + integration header), `scripts/**`, `app/lib/core/api/*`, `app/web/*`, `app/pubspec.yaml`, `docs/BUILD.md`, `FIREBASE.md`, `.planning/research/*` + phase context.
**Files scanned:** ~35 (12 analyzed targets, 8 primary analogs, supporting references); all cited analogs verified git-tracked.
**Pattern extraction date:** 2026-12-22
