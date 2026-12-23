---
phase: 12-altare-deployment-foundation
plan: 03
subsystem: infra
tags: [build-script, flutter-web, deploy-docs, altare, vercel-rollback, doc-contract]

# Dependency graph
requires:
  - phase: 12-altare-deployment-foundation
    provides: repo-root deploy manifest (12-02) and single-origin static/SPA host (12-01)
provides:
  - Fail-loud scripts/build-web.sh that compiles the Flutter web bundle against an origin-only API_BASE_URL, rejects loopback/origin-missing bundles before syncing, replaces public/ wholesale and stamps public/build-info.json
  - Corrected FIREBASE.md §10–§13 (Altare root deploy, Vercel rollback, billing safety, checklist) with authorized-domain step and raw-or-base64 secret
  - docs/BUILD.md "Web deploy build (Altare)" block (script, FLUTTER_BIN, compile-time origin-only contract, root deploy, clean-clone checks)
  - functions/test/deploy-docs.test.js doc-contract assertions
affects: [12-04, phase-15]

# Actuals (#2632)
actuals:
  tokens: 7594
  tasks: 3
  commits: 3

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Fail-loud bash pre-flight for operator build inputs before toolchain invocation
    - Post-build bundle string guards before wholesale public/ replacement
    - Doc-contract node:test assertions for operator runbooks

key-files:
  created:
    - scripts/build-web.sh
    - functions/test/build-web.test.js
    - functions/test/deploy-docs.test.js
  modified:
    - FIREBASE.md
    - docs/BUILD.md

key-decisions:
  - "API_BASE_URL must be origin-only (http(s)://host[:port]); path, query, trailing slash, /api suffix and loopback hosts are rejected before Flutter runs, and the bundle is rejected if it still has a loopback default or lacks the configured origin"
  - "Docs keep Vercel as the documented rollback with API_BASE_URL = Altare origin only until Altare live UAT is verified; Altare deploys from repo root with Node 24, npm start and /health"
  - "FIREBASE_SERVICE_ACCOUNT_JSON accepts raw JSON or base64-encoded JSON and is validated loudly at startup; clean-clone boot checks must supply it or an emulator host variable"

patterns-established:
  - "Operator build gate: pre-flight env validation -> Flutter build -> post-build bundle guard -> wholesale public/ replace -> build-info.json stamp"
  - "Doc contract tests: node:test string/regex assertions pinning headings, root deploy and origin-only URL rules"

requirements-completed: [DEPLOY-03, DEPLOY-04]

# Coverage metadata (#1602)
coverage:
  - id: D1
    description: "scripts/build-web.sh rejects missing, malformed, /api-suffixed, path, query, trailing-slash or loopback API_BASE_URL before Flutter is invoked, naming API_BASE_URL on stderr"
    requirement: DEPLOY-03
    verification:
      - kind: unit
        ref: "functions/test/build-web.test.js#pre-flight rejects ..."
        status: pass
      - kind: syntax
        ref: "bash -n scripts/build-web.sh && test -x scripts/build-web.sh"
        status: pass
    human_judgment: false
  - id: D2
    description: "Happy path builds with --release --dart-define=API_BASE_URL=<origin> from app/ with no CDN flag, removes stale files in public/, stamps build-info.json, and rejects loopback-baked or origin-missing bundles before touching public/"
    requirement: DEPLOY-03
    verification:
      - kind: unit
        ref: "functions/test/build-web.test.js#happy path ... and post-build rejection ..."
        status: pass
    human_judgment: false
  - id: D3
    description: "FIREBASE.md has one sequential §10–§13 with Altare root ., Node 24, npm start, /health, authorized domain, raw-or-base64 secret, origin-only API_BASE_URL and Vercel rollback; docs/BUILD.md documents the script, FLUTTER_BIN, compile-time origin-only contract and clean-clone boot precondition; no key material in either doc"
    requirement: DEPLOY-04
    verification:
      - kind: unit
        ref: "functions/test/deploy-docs.test.js"
        status: pass
    human_judgment: false

# Metrics
duration: 6min
completed: 2026-12-22
status: complete
---

# Phase 12: Altare Deployment Foundation — Plan 03 Summary

**Fail-loud web build script, corrected Altare/Vercel runbook and deploy build guide locked by doc-contract tests**

## Performance

- **Duration:** 6 min
- **Completed:** 2026-12-22T02:39:00Z
- **Tasks:** 3
- **Files modified:** 5 (3 created, 2 modified docs)

## Accomplishments
- Added executable `scripts/build-web.sh`: validates `API_BASE_URL` as an origin-only `http(s)://host[:port]` (rejects `/api`, paths, queries, trailing slash and loopback before Flutter runs), builds `flutter build web --release --dart-define=API_BASE_URL=<origin>` from `app/` with `FLUTTER_BIN` override, rejects bundles with a loopback base URL or missing origin string before touching `public/`, replaces `public/` wholesale, and stamps `public/build-info.json`.
- `functions/test/build-web.test.js` proves every pre-flight rejection with a stub Flutter that never runs on rejection, the happy path with a temp app/public dir (stale file removed, stamp fields), and both post-build rejections — no Flutter toolchain required.
- Corrected `FIREBASE.md` into one sequential §10–§13: Altare deploy from repo root `.` with Node 24, `npm start`, `/health`, `FIREBASE_SERVICE_ACCOUNT_JSON` raw-or-base64 loudly validated, Firebase Auth Authorized domains step, `scripts/build-web.sh` origin-only `API_BASE_URL`; §11 Vercel rollback with origin-only env; §12 billing safety; §13 updated checklist and footer date.
- Updated `docs/BUILD.md` with the "Web deploy build (Altare)" block (script commands, `FLUTTER_BIN`, compile-time `--dart-define` origin-only contract, `ApiClient.buildUri` appends `/api/`, wholesale `public/` sync, `build-info.json`, root deploy and clean-clone `npm ci` + credential/emulator-prefixed `npm start`) cross-linking `FIREBASE.md` §10 without claiming the build ran here.
- `functions/test/deploy-docs.test.js` locks the doc contract (single `## 10.`, section order, root-directory/authorized-domain/rollback/origin-only/clean-clone assertions, no private-key material).

## Task Commits

Each task was committed atomically:

1. **Task 1: Fail-loud web build script + stub tests** — `347a8a6` (feat)
2. **Task 2: Correct FIREBASE.md §10–§13 and docs/BUILD.md web deploy block** — `10cb6f2` (docs)
3. **Task 3: Doc-contract test** — `b31c82b` (test)

## Files Created/Modified
- `scripts/build-web.sh` — executable origin-only build/sync/stamp script
- `functions/test/build-web.test.js` — 5 guard tests (source contract, pre-flight rejections, happy path, two post-build rejections)
- `FIREBASE.md` — §10–§13 renumbered/rewritten, §8 line fixed, footer bumped to 2026-12-22
- `docs/BUILD.md` — "Web deploy build (Altare)" subsection added under §2 Web
- `functions/test/deploy-docs.test.js` — 6 doc-contract tests

## Decisions Made
- Pre-flight validation happens before Flutter is invoked; post-build bundle guards run before `public/` is replaced, so a bad build never corrupts the committed bundle.
- Vercel stays as the documented rollback path using the Altare origin only (no `/api` suffix) until live Altare UAT is verified.
- Clean-clone boot check must pass `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9` or set `FIREBASE_SERVICE_ACCOUNT_JSON` because bare `npm start` refuses to boot without a credential source.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
- Initial `scripts/build-web.sh` quoted `--dart-define="API_BASE_URL=$API_BASE_URL"`, which did not match the source-contract test requiring `--dart-define=API_BASE_URL`; changed to `--dart-define=API_BASE_URL="$API_BASE_URL"` (functionally identical, shell-safe).

## Next Phase Readiness
- Plan 12-04 (operator checkpoint: live Flutter web build into `public/`, Altare deploy, authorized domain, live UAT, Vercel rollback verification) is the only remaining plan in Phase 12 and requires the Altare app + origin from the operator.
- Full unit suite: 311 tests pass (`npm --prefix functions test`).

---
*Phase: 12-altare-deployment-foundation*
*Completed: 2026-12-22*
