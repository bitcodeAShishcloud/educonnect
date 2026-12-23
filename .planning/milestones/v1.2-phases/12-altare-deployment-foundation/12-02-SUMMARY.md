---
phase: 12-altare-deployment-foundation
plan: 02
subsystem: infra
tags: [deploy-root, npm-lockfile, procfile, altare, manifest]

# Dependency graph
requires:
  - phase: 12-altare-deployment-foundation
    provides: functions/package.json exact pins and plain-Node functions/server.js entry
provides:
  - Repo-root package.json with the same four exact runtime dependency pins as functions/
  - npm-generated root package-lock.json (lockfileVersion 3, engines.node 24)
  - Repo-root Procfile (`web: npm start`) and repo-root deploy note in .altareignore
  - functions/test/deploy-root.test.js parity assertions
affects: [12-04, phase-15]

# Actuals (#2632)
actuals:
  tokens: 24842
  tasks: 1
  commits: 1

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Repo-root deploy manifest mirrored from functions/ pins with lockfile parity test

key-files:
  created:
    - package-lock.json
    - Procfile
    - functions/test/deploy-root.test.js
  modified:
    - package.json
    - .altareignore

key-decisions:
  - "Copied the four pins verbatim from functions/package.json into the repo-root package.json and generated the root lockfile with npm (no hand-written lockfile, no caret, no latest_version)"
  - "Kept functions/package.json, functions/package-lock.json and functions/Procfile untouched for the legacy Firebase tooling path"

patterns-established:
  - "Deploy-root parity test: static node:test assertions comparing root/functions deps, lockfile shape, Procfile and ignore rules"

requirements-completed: [DEPLOY-01]

# Coverage metadata (#1602)
coverage:
  - id: D1
    description: "Repo-root deploy manifest installs and boots the same four exact runtime pins as functions/: root package.json dependencies, generated lockfileVersion 3 package-lock.json, Procfile web: npm start, .altareignore keeps public/ and functions/, .gitignore keeps public/"
    requirement: DEPLOY-01
    verification:
      - kind: unit
        ref: "functions/test/deploy-root.test.js"
        status: pass
      - kind: integration
        ref: "rm -rf node_modules && npm ci && FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9 npm start (listening line observed)"
        status: pass
    human_judgment: false

# Metrics
duration: 2min
completed: 2026-12-22
status: complete
---

# Phase 12: Altare Deployment Foundation — Plan 02 Summary

**Repo-root deploy manifest pinned to the four exact runtime dependencies with generated lockfile, Procfile and parity test**

## Performance

- **Duration:** 2 min
- **Completed:** 2026-12-22T02:31:30Z
- **Tasks:** 1
- **Files modified:** 5

## Accomplishments
- Repo-root `package.json` now declares `cors 2.8.6`, `express 5.3.0`, `firebase-admin 14.5.1`, `firebase-functions 7.4.0`, matching `functions/package.json` exactly; `start`, `test`, `engines.node: 24` unchanged.
- Generated root `package-lock.json` (lockfileVersion 3) with the same pins and `engines.node: "24"`; fresh root `npm ci` resolves Express from repo-root `node_modules`.
- Added root `Procfile` (`web: npm start`) and updated the `.altareignore` header comment to record the repo-root deploy while keeping `public/` and `functions/` in the uploaded tree.
- `functions/test/deploy-root.test.js` asserts dependency parity, lockfile shape, Procfile, legacy functions files and ignore rules.

## Task Commits

Each task was committed atomically:

1. **Task 1: Deploy-root manifest** — `14fcec8` (feat)

## Files Created/Modified
- `package.json` — added four exact runtime dependency pins
- `package-lock.json` — npm-generated lockfileVersion 3
- `Procfile` — `web: npm start`
- `.altareignore` — header comment documents repo-root deploy; exclusions unchanged
- `functions/test/deploy-root.test.js` — 5 parity tests

## Decisions Made
- Root dependency block mirrors `functions/package.json` verbatim; npm generated the root lockfile so `npm ci` is reproducible.
- Root `scripts.start` stays `node functions/server.js` so `Procfile`'s `npm start` and the root manifest agree.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
- Local Node is v26 while the manifest pins Node 24; `npm install` emits an EBADENGINE warning but succeeds. No root `.npmrc` engine-strict was added (as planned) so local checks run while Altare's Node 24 runtime matches the pin.

## Next Phase Readiness
- Root deploy root is clean-clone ready for the Altare host; plan 12-03 (build script + docs) and 12-04 (operator checkpoint/UAT) remain.
- Full unit suite: 300 tests pass (`npm --prefix functions test`).

---
*Phase: 12-altare-deployment-foundation*
*Completed: 2026-12-22*
