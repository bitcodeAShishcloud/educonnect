# Phase 12: Altare Deployment Foundation - Context

**Gathered:** 2026-12-22
**Status:** Ready for planning

<domain>
## Phase Boundary

The app is live on Altare Always Free from one origin: the repo-root Express server answers `/health` and `/api/*` and serves the Flutter web build with correct cache headers and an SPA fallback that never swallows `/api`, the bundle is compiled against the Altare origin, the deploy root resolves its dependencies on a clean clone, secrets fail loudly when mangled, the Altare host is an authorized Firebase domain, and a documented Vercel rollback remains. Firebase Auth, Firestore and FCM stay on Google free tier.

</domain>

<decisions>
## Implementation Decisions

### Deploy shape & build delivery
- Altare deploy root is the repo root (not `functions/`) — **Reversibility:** costly — the Altare console root directory, start command, static path and ignore rules all key off the deploy root, and moving it later requires reconfiguring the host and repackaging assets
- Root runtime deps are the same four exact deps as `functions/package.json` in root `package.json`, with a root `package-lock.json`; `functions/package-lock.json` stays for Firebase tooling, and a test asserts exact version parity between root and `functions/` — **Reversibility:** costly — the lockfiles and install boundary at the deploy root are what an Altare build runs; switching to workspaces later means deleting a lockfile and re-verifying Firebase CLI compatibility
- Flutter web bundle is built locally (Flutter 3.50 SDK at `/home/oncehuman/flutter-350/bin/flutter`) and committed into repo-root `public/` as the full bundle, no CDN flag — **Reversibility:** costly — committed build artifacts enter git history and the deploy pipeline; switching to an Altare build step or CI artifact later rewrites the delivery path
- Altare app is not created yet; the operator will create it (GitHub repo, root directory `.`, Node 24, start `npm start`, env `FIREBASE_SERVICE_ACCOUNT_JSON`, health path `/health`, authorized domain)

### Decided autonomously
- [Static dir] Q: "Where does Express serve the committed web bundle from?" → Selected: "Repo-root `public/` (served via `path.join(__dirname, '..', 'public')` from `functions/server.js`)" — moving a directory and one path constant is local
- [API base] Q: "What is `API_BASE_URL` compiled to?" → Selected: "Altare origin only, never localhost, no `/api` suffix; `ApiClient.buildUri` appends `/api/`" — rebuild and redeploy fixes it
- [Build script] Q: "How is the web build invoked?" → Selected: "`scripts/build-web.sh` requires `API_BASE_URL`, runs the Flutter 3.50 web release build, syncs to `public/`, stamps version" — script edit
- [Secrets] Q: "Which service-account formats are accepted and what happens on a bad value?" → Selected: "Accept raw JSON or base64 in `FIREBASE_SERVICE_ACCOUNT_JSON`; validate fields at startup; fail startup loudly, never silent ADC fallback" — code/config edit
- [Static headers] Q: "What cache headers do static assets get?" → Selected: "Hashed assets long-lived immutable; `index.html`, `main.dart.js`, `flutter_service_worker.js`, `firebase-messaging-sw.js` revalidate (`no-cache`)" — header edit
- [Routing] Q: "How is the SPA fallback ordered in Express 5?" → Selected: "`/health` → API routers → static → `app.get('/{*splat}')`; unknown `/api/*` returns JSON 404, never SPA HTML" — code edit
- [Health] Q: "What does `/health` check?" → Selected: "Liveness only, before auth, no Firebase/Valkey dependency" — code edit
- [Rollback] Q: "What happens to the Vercel deployment?" → Selected: "Keep it as the documented rollback and point its `API_BASE_URL` at the Altare origin" — env edit
- [COOP] Q: "Should a strict COOP header be set?" → Selected: "No strict COOP (or `same-origin-allow-popups`) so the Phase 13 Google popup can work" — header edit
- [Root start] Q: "How does Altare start the repo-root app?" → Selected: "Root `package.json` `start` stays `node functions/server.js`; add root `Procfile` (`web: npm start`) as a fallback descriptor" — file edit
- [Runtime] Q: "Which Node runtime?" → Selected: "Node 24, matching root and functions `engines`" — console setting

### the agent's Discretion
- Exact startup validation error messages and which service-account fields are required
- Whether hashed assets use `immutable` with 1y max-age and the exact header values
- Build-stamp format (version.json / commit hash) and where it is surfaced
- Root `package.json` dependency parity test placement and assertions

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `functions/app.js` — `createApp({ stripApiPrefix })`, `/health` mounted before `authenticate`, all role routers already mounted
- `functions/server.js` — plain Node entry listening on `0.0.0.0:$PORT`, passes `stripApiPrefix: true`
- `functions/src/config/firebase.js` — `FIREBASE_SERVICE_ACCOUNT_JSON` support; currently swallows parse errors and falls back to ADC
- `functions/Procfile` — `web: node server.js` (belongs to functions-root deploy; root app needs its own descriptor)
- `vercel.json` — existing header/rewrite/build reference for the web target
- `app/lib/core/api/api_providers.dart` — compile-time `API_BASE_URL` (default `http://localhost:5001`); `app/lib/core/api/api_client.dart` `buildUri` appends `/api/`
- `app/build/web` — existing 42 MB local build with `localhost:5001` baked in (unusable as-is)

### Established Patterns
- One Express assembly; mount-time guards; `/health` before auth
- Node `--test` suites under `functions/test/`; docs in `docs/` and `FIREBASE.md`
- `.altareignore` excludes `app/`, `docs/`, `scripts/`, `.planning/`, `node_modules/`, `**/build/`, `**/test/`

### Integration Points
- `functions/server.js` / `functions/app.js` gain static serving and SPA fallback
- `functions/src/config/firebase.js` gains loud startup validation
- Root `package.json` gains runtime deps + lockfile; new root `Procfile`
- `scripts/build-web.sh` wires Flutter build output into `public/`
- `FIREBASE.md §10` and `docs/BUILD.md` need corrected deploy steps (`API_BASE_URL` origin only; root `.`)

</code_context>

<specifics>
## Specific Ideas

- User instruction on bundle size: "ab clear hai isr git me hi dalo" — commit the full web bundle to git; no CDN flag, no Altare-side Flutter build for now.
- Altare app creation is still pending with the operator; the deployed URL is unknown until the app exists, and `API_BASE_URL` is compile-time so the final build must happen after the URL is known.
- Flutter toolchain: use `/home/oncehuman/flutter-350/bin/flutter` (3.50.1, Dart 3.14.0); `/home/oncehuman/flutter` is 3.47.2 and fails the pubspec SDK constraint.

</specifics>

<deferred>
## Deferred Ideas

- CDN-hosted CanvasKit (`--web-resources-cdn`) to shrink the committed bundle — considered during discussion, parked in favor of the full bundle for now
- GitHub Actions build/artifact pipeline to stop committing the bundle — deferred CI work
- Capacity validation (`CAPACITY-01`, `LOAD-01`) — deferred to v2 by the user

</deferred>
