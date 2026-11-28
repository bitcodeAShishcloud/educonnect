---
phase: 01-project-structure-firebase-foundation
plan: 01
subsystem: infra
tags: [firebase, cloud-functions, gen2, node22, express, firestore, emulators, placeholders, rbac]

# Dependency graph
requires: []
provides:
  - "Gen 2 onRequest(app) deployment boundary pinned to Node 22 with region/concurrency/memory guardrails, provable with Node alone"
  - "Root Firebase CLI descriptor binding functions, rules, indexes and emulator ports to placeholder-only config"
  - "Placeholder-only environment contract and credential-excluding .gitignore"
affects:
  - "01-project-structure-firebase-foundation (plans 02-04 consume the functions/ scaffold and CLI config)"
  - "02-cloud-functions (extends the route-free exports.api boundary)"

# Actuals (#2632) — chars/4 over the files actually changed
actuals:
  tokens: 1235
  tasks: 2
  commits: 2
plan_head_before: 90d7229d249b4e1b2d9505728462b44f2d08adb7
plan_head_after: 371306b98095744d51dfa7f45e48440c00f672ea

# Tech tracking
tech-stack:
  added:
    - "firebase-functions 7.4.0 (Gen 2, firebase-functions/https subpath)"
    - "firebase-admin 14.5.1"
    - "express 5.3.0"
    - "cors 2.8.6"
    - "Node.js 22 engine (deploy target)"
  patterns:
    - "Single onRequest(app) Express deployment boundary; no routes in Phase 1"
    - "Spend guardrails as inspectable source: region us-central1, maxInstances 5, memory 256MiB"
    - "Toolchain-free verification with node:test / node built-ins only"
    - "Placeholder-only config: demo alias + empty env keys; real values stay local and untracked"

key-files:
  created:
    - functions/package.json
    - functions/index.js
    - functions/test/scaffold.test.js
    - functions/.gitignore
    - firebase.json
    - .firebaserc
    - firestore.indexes.json
    - .env.example
    - .gitignore
  modified: []

key-decisions:
  - "Pinned exact registry-verified dependency versions (no caret, no latest_version) with Node 22 engine as the deploy contract"
  - "Exposed a route-free onRequest(app) boundary with region pin, maxInstances 5 and 256MiB as deliberate $0 guardrails; routes and RBAC middleware deferred to Phase 2"
  - "Used only Node built-ins for tests so the skeleton is provable before any toolchain install or credentials"
  - "Bound CLI config to a single demo-educonnect placeholder alias and excluded credentials via .gitignore while re-including .env.example"

patterns-established:
  - "Toolchain-free proof: node --check + node:test source assertions must pass before any install"
  - "Placeholder-only config: commit empty env keys and demo aliases; never commit service accounts, VAPIDs, or .env"

requirements-completed: [PLAT-02, PLAT-06]

# Coverage metadata — one entry per shipped deliverable
coverage:
  - id: D1
    description: "Gen 2 Functions skeleton with exact pins and spend guardrails, verified with Node alone"
    requirement: PLAT-06
    verification:
      - kind: unit
        ref: "functions/test/scaffold.test.js#4 cases (pins, manifest, guardrails, no routes)"
        status: pass
      - kind: other
        ref: "node --check functions/index.js"
        status: pass
    human_judgment: false
  - id: D2
    description: "Root firebase.json binds functions source, rules/indexes and emulator ports 9099/5001/8080/4000"
    requirement: PLAT-06
    verification:
      - kind: other
        ref: "node -e assertion on firebase.json shape"
        status: pass
    human_judgment: false
  - id: D3
    description: "Single demo-educonnect placeholder alias in .firebaserc — no real project ID"
    requirement: PLAT-02
    verification:
      - kind: other
        ref: "node -e JSON.parse assertion: default=demo-educonnect, alias count=1"
        status: pass
    human_judgment: false
  - id: D4
    description: "Placeholder env contract and credential-excluding .gitignore with .env.example re-included"
    requirement: PLAT-02
    verification:
      - kind: other
        ref: "shell assertion: placeholder keys present, serviceAccount pattern present, negation present, values empty"
        status: pass
    human_judgment: false
  - id: D5
    description: "No real credentials, service accounts, VAPID private keys or populated .env tracked"
    requirement: PLAT-02
    verification:
      - kind: other
        ref: "git ls-files credential-shape scan"
        status: pass
    human_judgment: false

# Metrics
duration: 2min
completed: 2026-11-24
status: complete
---

# Phase 01: Project Structure & Firebase Foundation — Plan 01 Summary

**Gen 2 `onRequest` deployment boundary pinned to Node 22 with `maxInstances: 5` / `256MiB` guardrails, proven by toolchain-free `node:test`, plus a placeholder-only Firebase CLI descriptor.**

## Performance

- **Duration:** 2 min
- **Started:** 2026-11-24T08:43:40Z
- **Completed:** 2026-11-24T08:46:04Z
- **Tasks:** 2 / 2 (1 tracer + 1 auto)
- **Files created:** 9 (+ 1 planning artifact: `01-USER-SETUP.md`)

## Accomplishments

- `exports.api` is a real Gen 2 `onRequest(app)` boundary with `cors({ origin: true })`, `express.json()`, region pin `us-central1`, `maxInstances: 5` and `memory: '256MiB'` — and deliberately zero routes.
- `functions/package.json` pins Node 22 and exact registry-verified versions (`firebase-functions 7.4.0`, `firebase-admin 14.5.1`, `express 5.3.0`, `cors 2.8.6`) with no caret ranges, no `latest_version` and no install scripts.
- `functions/test/scaffold.test.js` proves the manifest, guardrail values and empty route surface using only Node built-ins; `npm --prefix functions test` reports `# pass 4` / `# fail 0` with nothing installed.
- `firebase.json` binds the functions source, `firestore.rules`, `firestore.indexes.json` and emulator ports 9099/5001/8080/4000 (`singleProjectMode: true`, no predeploy lint hook).
- `.firebaserc` holds exactly one placeholder alias (`demo-educonnect`); `.env.example` holds only empty keys; `.gitignore` excludes credentials and re-includes `.env.example`.

## Task Commits

Each task was committed atomically with hooks enabled (no `--no-verify`):

1. **Task 1 — End-to-end Functions spine (tracer)** — `fb4b8f9` (`feat`)
2. **Task 2 — Root Firebase CLI config and placeholder env contract** — `371306b` (`feat`)

**Plan metadata:** see the final `docs(01-01): complete ... plan` commit (hash in completion output).

_Tracer feedback gate: re-ran Task 1's end-to-end verify after its commit; both checks passed, so expansion to Task 2 proceeded with no checkpoint (auto mode off, `end-of-phase`, automated-only verify)._

## Files Created/Modified

- `functions/package.json` — pinned Node 22 engine, exact deps, `test`/`serve` scripts
- `functions/index.js` — route-free Gen 2 Express skeleton with $0 guardrails
- `functions/test/scaffold.test.js` — four toolchain-free `node:test` source assertions
- `functions/.gitignore` — excludes `node_modules/`, logs and `.env`
- `firebase.json` — CLI descriptor: functions source, rules/indexes, emulator ports
- `.firebaserc` — single `demo-educonnect` placeholder alias
- `firestore.indexes.json` — empty `indexes` / `fieldOverrides` scaffold
- `.env.example` — empty `VAPID_PUBLIC_KEY`, `GOOGLE_APPLICATION_CREDENTIALS`, `API_BASE_URL`
- `.gitignore` — credential exclusions with `.env.example` negation
- `.planning/phases/01-project-structure-firebase-foundation/01-USER-SETUP.md` — human-required Firebase/Blaze/VAPID setup (Status: Incomplete)

## Decisions Made

- Exact pins over caret ranges for the deploy contract; `latest_version` and install scripts explicitly avoided.
- Route-free `exports.api` — Phase 2 owns all routes, RBAC middleware and the sanitized exam projection.
- Guardrails expressed as inspectable source (`maxInstances`, memory, region) rather than prose, so they are testable without the Firebase CLI.
- Placeholder-only config committed; real credentials are supplied locally by the developer and never tracked.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Corrected the `.firebaserc` verification command**
- **Found during:** Task 2 verification
- **Issue:** The plan's `<verify>` used `require('./.firebaserc')`. Node parses the unknown `.firebaserc` extension as JavaScript and threw `SyntaxError: Unexpected token ':'`, even though the file is valid JSON. The artifact itself was correct.
- **Fix:** Verified the identical acceptance criterion with `JSON.parse(fs.readFileSync('./.firebaserc','utf8'))` and additionally asserted exactly one project alias. No committed artifact was changed by this correction.
- **Files modified:** none (verification method only; Task 2 commit `371306b` unaffected)
- **Verification:** corrected `node -e` exits 0; `default = demo-educonnect`, alias count = 1.
- **Committed in:** no code commit required — verification-method correction only.

---

**Total deviations:** 1 auto-fixed (1 broken plan verification command). **Impact:** none on shipped artifacts; the same acceptance criterion was proven with a valid JSON parser.

## Issues Encountered

- Flutter, Dart and `firebase-tools` are not installed in this environment (per the plan's constraints). No toolchain commands were invented or attempted; verification stayed within the plan's runnable Node/npm/shell assertions.
- The `.firebaserc` verify-command flaw above was resolved without changing the artifact.

## User Setup Required

**External services require manual configuration.** See [01-USER-SETUP.md](./01-USER-SETUP.md) for the environment variables to add, the Firebase/Blaze/VAPID dashboard steps, and verification commands. Status: Incomplete — no real credentials exist in this environment.

## Known Stubs

| Location | Intentional stub | Owner / reason |
|----------|------------------|----------------|
| `functions/index.js` | `exports.api` registers no HTTP routes or auth middleware | Deliberate Phase 1 boundary; Phase 2 owns routes, RBAC middleware, room-name generation and the sanitized exam projection |
| `firestore.indexes.json` | Empty `indexes` and `fieldOverrides` arrays | Empty index scaffold; composite indexes are added when real query paths exist in later phases |
| `.env.example` | Empty `VAPID_PUBLIC_KEY`, `GOOGLE_APPLICATION_CREDENTIALS`, `API_BASE_URL` | Placeholder-only contract by design; real values stay local and untracked |

These are intentional, plan-documented boundaries and do not prevent this plan's goal (a toolchain-free, verifiable skeleton). No unrun verifies or skipped tests.

## Next Phase Readiness

- Ready for plan 02 (Flutter `/app` scaffold): it consumes the pinned `functions/` contract and the root CLI config.
- Phase 2 can extend `exports.api` with routes and `requireRole` middleware without reworking the deployment boundary.
- Blocker carried forward: no real Firebase credentials here — `01-USER-SETUP.md` must be completed by the developer before any live deploy; plan 04 owns `docs/SETUP.md` and the honest `docs/BILLING.md` contract.

## Self-Check: PASSED

- All 9 created artifacts exist on disk; both task commits (`fb4b8f9`, `371306b`) are ancestors of HEAD.
- 10/10 plan-level verification checks pass, including `node --check`, `npm --prefix functions test` (`# pass 4` / `# fail 0`), CLI descriptor assertions, placeholder/gitignore assertions, and a `git ls-files` credential scan.

---
*Phase: 01-project-structure-firebase-foundation*
*Completed: 2026-11-24*
