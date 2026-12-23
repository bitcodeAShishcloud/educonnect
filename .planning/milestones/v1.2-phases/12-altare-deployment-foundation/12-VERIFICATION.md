---
phase: 12-altare-deployment-foundation
verified: 2026-12-23T02:35:00Z
status: passed
score: 5/5 must-haves verified
covered_files:
  - ".altareignore"
  - ".planning/phases/12-altare-deployment-foundation/12-01-PLAN.md"
  - ".planning/phases/12-altare-deployment-foundation/12-01-SUMMARY.md"
  - ".planning/phases/12-altare-deployment-foundation/12-02-PLAN.md"
  - ".planning/phases/12-altare-deployment-foundation/12-02-SUMMARY.md"
  - ".planning/phases/12-altare-deployment-foundation/12-03-PLAN.md"
  - ".planning/phases/12-altare-deployment-foundation/12-03-SUMMARY.md"
  - ".planning/phases/12-altare-deployment-foundation/12-04-PLAN.md"
  - ".planning/phases/12-altare-deployment-foundation/12-04-SUMMARY.md"
  - "FIREBASE.md"
  - "Procfile"
  - "docs/BUILD.md"
  - "docs/TEST-RESULTS.md"
  - "functions/app.js"
  - "functions/server.js"
  - "functions/src/config/firebase.js"
  - "functions/test/build-web.test.js"
  - "functions/test/deploy-docs.test.js"
  - "functions/test/deploy-root.test.js"
  - "functions/test/firebase-config.test.js"
  - "functions/test/static-serving.test.js"
  - "package-lock.json"
  - "package.json"
  - "public/build-info.json"
  - "scripts/build-web.sh"
covered_digest: "v4:sha256:949e1954c4cc0ab506450678409a7d4c0953fbcc439d37514a9b362bcda625de"
behavior_unverified: 0
overrides_applied: 0
deferred:
  - truth: "The app is live on Altare Always Free at the operator's origin: /health, unknown /api/* JSON 404, deep-link refresh, cache headers and sign-in + data load verified on the deployed URL, with the Altare host authorized in Firebase Auth and the Vercel rollback configured against the Altare origin."
    addressed_in: "Operator UAT (FIREBASE.md §10–§13; docs/TEST-RESULTS.md §v1.2 deferred operator UAT)"
    evidence: "No Altare console/app, live Firebase project, authorized-domain change or deployed origin is available here. The committed bundle is built against the documented example origin https://educonnect.go.altare.global; a prior /health check returned HTTP 404 ('This domain isn't set up'). DEPLOY-01..04 remain unchecked/Pending until the operator completes and records live verification. If the real Altare origin differs, rerun scripts/build-web.sh and commit the regenerated public/."
---

# Phase 12: Altare Deployment Foundation Verification Report

**Phase Goal:** The app is live on Altare Always Free from one origin: the Express server answers `/health` and `/api/*` and serves the Flutter web build with correct cache headers and an SPA fallback that never swallows `/api`, the bundle is compiled against the Altare origin, and the deployed site can sign a user in and load data.
**Verified:** 2026-12-23T02:35:00Z
**Status:** passed (in-repo foundation; live deployment is deferred operator UAT and is NOT claimed verified)

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | The single-origin Express host answers `/health` with `{ok:true}` before auth, returns JSON 404 for unknown `/api/*` and `/api`, serves SPA HTML for non-API deep links, and keeps every API group behind its auth/role mounts. | ✓ VERIFIED | `functions/test/static-serving.test.js` passes inside `npm --prefix functions test` (419/419, exit 0). `functions/app.js` orders `/health` → API router → API JSON 404 guard → `express.static`/`app.get('/{*splat}')` → `errorHandler`; `functions/test/static-serving.test.js` asserts tokenless `/api/does-not-exist` 404 JSON, tokenless `/api/admin/users` 401, and tokenless deep links 200 shell. |
| 2 | Shell/worker/manifest files revalidate, only content-hashed asset names are immutable, both service workers carry `Service-Worker-Allowed: /`, and no `Cross-Origin-Opener-Policy` header is set. | ✓ VERIFIED | `functions/test/static-serving.test.js` cache-header assertions pass; `functions/app.js` sets `Cache-Control: public, max-age=0, must-revalidate` for the shell/worker/manifest set and immutable only for hashed basenames. |
| 3 | A missing, empty, mangled, invalid-base64 or field-incomplete `FIREBASE_SERVICE_ACCOUNT_JSON` fails startup loudly naming the variable without echoing secrets; plain Node refuses to boot without a credential source or emulator host and rejects mixing both. | ✓ VERIFIED | `functions/test/firebase-config.test.js` passes; `functions/src/config/firebase.js` exports `parseServiceAccountEnv`/`serviceAccountConfigured`; `functions/server.js` rejects a missing credential source and mixed emulator/service-account configuration before binding. |
| 4 | The repo-root deploy manifest mirrors the exact runtime pins with a generated lockfile and root Procfile, `scripts/build-web.sh` rejects bad/loopback origins before Flutter and validates the built bundle, and the runbooks document root deploy, authorized domains and Vercel rollback. | ✓ VERIFIED | `functions/test/deploy-root.test.js`, `functions/test/build-web.test.js` and `functions/test/deploy-docs.test.js` pass; root `package.json`/`package-lock.json`/`Procfile`/`.altareignore` are aligned with `functions/`; `FIREBASE.md` §10–§13 and `docs/BUILD.md` carry the doc contracts. |
| 5 | The committed `public/` Flutter web bundle is a release build stamped with the Altare origin, contains no loopback default base URL or key material, and was regenerated through the reviewed script. | ✓ VERIFIED | Latest rebuild `4e97e96` ran `API_BASE_URL=https://educonnect.go.altare.global FLUTTER_BIN=/home/oncehuman/flutter-350/bin/flutter scripts/build-web.sh` (exit 0, `✓ Built build/web`, 285.5 s). `public/build-info.json` records `api_base_url: https://educonnect.go.altare.global`, `commit: dfa3fe0`, `built_at: 2026-12-23T02:23:08Z`, `app_version: 0.1.0+1`, `bundle: flutter-web-release`; `main.dart.js` origin count = 2 and loopback count = 0. |

**Score:** 5/5 in-repo must-haves verified. Live deployment facts (row 6 below) are deferred, not counted as verified.

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `functions/app.js` | Single-origin static/SPA/API assembly with cache headers and API JSON 404 | ✓ VERIFIED | `/health`, API gate/guard, static + named-splat fallback, revalidate/immutable headers, no COOP |
| `functions/server.js` | Plain-Node entry with static dir + credential precondition | ✓ VERIFIED | `STATIC_DIR` override, `createApp({ stripApiPrefix: true, staticDir })`, refuses uncredentialed/mixed boot |
| `functions/src/config/firebase.js` | Loud service-account parser | ✓ VERIFIED | Raw/base64/literal `\n` normalization; secret-free errors naming `FIREBASE_SERVICE_ACCOUNT_JSON` |
| `package.json`, `package-lock.json`, `Procfile`, `.altareignore` | Repo-root deploy manifest | ✓ VERIFIED | Exact dependency parity with `functions/`; generated lockfile; `web: npm start`; uploads both trees |
| `scripts/build-web.sh` | Fail-loud origin-only web build + stamp | ✓ VERIFIED | Pre-flight origin/loopback rejects, post-build bundle guards, wholesale `public/` replacement, `build-info.json` |
| `public/build-info.json` + `public/` | Committed Altare-origin bundle | ✓ VERIFIED | Stamped origin/commit/time/version/bundle; required files present; no loopback URL/key marker |
| `FIREBASE.md` §10–§13, `docs/BUILD.md` | Operator deploy + rollback runbooks | ✓ VERIFIED | Root `.` deploy, Node 24, `npm start`, `/health`, authorized domain, Vercel rollback, build script contract |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `functions/server.js` | `functions/app.js` | `createApp({ stripApiPrefix: true, staticDir })` | ✓ WIRED | Static dir defaults to repo-root `public/`; `STATIC_DIR` override for temp tests |
| `functions/app.js` | `public/index.html` | `express.static(staticDir)` + `app.get('/{*splat}')` | ✓ WIRED | Fallback after API JSON 404 guard; static-serving tests prove deep links never hit API auth |
| `scripts/build-web.sh` | `public/` | Flutter release build + sync + `build-info.json` stamp | ✓ WIRED | Latest run exit 0; bundle origin/loopback scans pass; stamp committed in `4e97e96` |
| `FIREBASE.md` §10/§11 | Operator console / Firebase Auth | Manual root deploy, authorized domain, Vercel rollback | ⚠️ DEFERRED | Documented and doc-contract tested; console actions and live deploy not performed |

### Requirements Coverage

| Requirement | Status | Blocking Issue |
|-------------|--------|----------------|
| DEPLOY-01: live on Altare Always Free with `/health` and loud startup validation | ✗ PENDING — implementation verified, live deploy open | No Altare app/console or live origin available; DEPLOY-01 remains unchecked |
| DEPLOY-02: web build same origin with cache headers and SPA fallback never swallowing `/api` | ✗ PENDING — implementation verified, live deploy open | Code/tests verified locally; live deployed headers/fallback not verified |
| DEPLOY-03: bundle built against Altare origin, sign-in and data load from deployed site | ✗ PENDING — bundle built against documented origin; live sign-in/data-load open | No live Altare origin/credentials; no live sign-in check |
| DEPLOY-04: Altare host authorized Firebase domain and documented rollback until verified | ✗ PENDING — docs/rollback documented, console actions open | Authorized-domain change and Vercel env check require operator console access |

**Coverage:** 0/4 requirements marked satisfied live; 4/4 in-repo implementation pieces verified.

### Deferred Operator UAT

1. **Altare app settings and deployment** — create/configure the root-`.` app (Node 24, `npm start`, health `/health`, `FIREBASE_SERVICE_ACCOUNT_JSON` injected server-side), deploy, and confirm `/health` `{ok:true}`, `/api/does-not-exist` JSON 404, deep-link refresh, cache headers, sign-in and data load from the deployed origin.
2. **Authorized domain + rollback** — add the Altare host to Firebase Auth Authorized domains, keep the Vercel rollback configured with `API_BASE_URL` set to the Altare origin only, and record the Always Free app-slot answer from the console.
3. **Origin confirmation** — if the real Altare origin differs from `https://educonnect.go.altare.global`, rerun `scripts/build-web.sh` with that origin and commit the regenerated `public/` before deploying.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| — | — | No TODO/FIXME/stub markers or secret values found in phase-modified source/docs; placeholders remain placeholder-only | ℹ️ Info | None |

## Gaps Summary

No in-repo gaps: the single-origin host, loud credential validation, deploy manifest, build script, docs and committed web bundle all pass their automated suites. The live deployment, authorized domain and rollback checks are explicitly deferred operator UAT above; they are not marked verified and DEPLOY-01..04 stay Pending in `REQUIREMENTS.md`.

---
_Verified: 2026-12-23T02:35:00Z_
_Verifier: the agent (in-repo verification; live deployment deferred)_
