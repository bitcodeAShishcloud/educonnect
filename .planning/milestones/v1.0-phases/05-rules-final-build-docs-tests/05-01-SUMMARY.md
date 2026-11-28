---
phase: 05-rules-final-build-docs-tests
plan: 1
subsystem: testing
tags: [firestore-rules, rules-unit-testing, emulator, security, adversarial, demo-educonnect]

requires:
  - phase: 01-foundation
    provides: fail-closed Firestore rules draft and custom-claims bootstrap
  - phase: 04-feature-verticals-live-class-exams-admin
    provides: shipped classes query shapes and exam/meeting/submission access paths
provides:
  - Finalized membership-scoped classes read in firestore.rules
  - Tracked credential-free adversarial emulator harness (16 checks)
  - Extended source-level structural guard for the final rule shape
  - scripts/rules-harness/package.json declaring the harness dev dependency
affects: [05-02-test-build-matrix, 05-03-build-docs, PLAT-04]

actuals:
  tokens: 2625
  tasks: 3
  commits: 3
  plan_head_before: bdb01ce7a141b13b7e6b3f37fde6813d24b50e56
  plan_head_after: 98b86dcd8a0c8713dffaa6b6fd77a567708db5e7

tech-stack:
  added: []
  patterns:
    - Rules correctness proven in two layers: source-level structural guard plus emulator assertFails/assertSucceeds
    - Emulator scenarios isolated with rules-disabled fixture writes and a clearFirestore reset between checks
    - No package installs; dev dependency declared for fresh checkouts only (T-05-SC)

key-files:
  created:
    - scripts/test-firestore-rules.adversarial.test.js
    - scripts/rules-harness/package.json
  modified:
    - firestore.rules
    - scripts/test-firestore-rules.test.js

key-decisions:
  - "Teacher roster means classes.student_ids; individual users/{uid} documents stay owner/admin-only (D-01, D-06, user-approved)."
  - "The classes read condition uses uid == teacher_id OR uid in student_ids with no signedIn() prefix; UID comparison fails closed for unauthenticated requests and keeps the file-wide signedIn()-read count at exactly 1 (notification_events)."
  - "The credential-free harness is tracked in scripts/ with a declared dev dependency in scripts/rules-harness/package.json; nothing was installed here (D-03, D-08)."
  - "Use testEnv.clearFirestore() (the v6 API) rather than a top-level clearFirestore export."

patterns-established:
  - "Pattern 1: query-shaped rules must mirror both shipped client query filters; unfiltered list queries are denied because rules are not filters."
  - "Pattern 2: adversarial harness setup writes go through withSecurityRulesDisabled so assertions evaluate the real read contract, not fixture writes."

requirements-completed: [PLAT-04]

coverage:
  - id: D1
    description: "Finalized firestore.rules with membership-scoped classes reads and no unresolved marker comments"
    requirement: PLAT-04
    verification:
      - kind: integration
        ref: "npx --yes firebase-tools@15.37.0 emulators:exec --only firestore --project demo-educonnect -- \"node scripts/test-firestore-rules.adversarial.test.js\""
        status: pass
      - kind: unit
        ref: "scripts/test-firestore-rules.test.js#classes reads are scoped by teacher_id and student_ids, never sign-in alone"
        status: pass
      - kind: other
        ref: "grep -c TODO firestore.rules == 0; grep -c 'allow read: if signedIn()' == 1"
        status: pass
    human_judgment: false
  - id: D2
    description: "Tracked credential-free adversarial emulator harness proving all 16 malicious-student and roster scenarios"
    requirement: PLAT-04
    verification:
      - kind: integration
        ref: "scripts/test-firestore-rules.adversarial.test.js#ALL 16 EMULATOR RULE CHECKS PASSED"
        status: pass
    human_judgment: false
  - id: D3
    description: "rules-harness/package.json declaring @firebase/rules-unit-testing 6.0.0 as a dev dependency for fresh checkouts"
    requirement: PLAT-04
    verification:
      - kind: other
        ref: "node -e require('./scripts/rules-harness/package.json') -> 6.0.0"
        status: pass
    human_judgment: false
  - id: D4
    description: "Extended structural guard and green root Node suite"
    requirement: PLAT-04
    verification:
      - kind: unit
        ref: "node --test scripts/test-firestore-rules.test.js scripts/test-setClaims.test.js#15/15 pass"
        status: pass
    human_judgment: false

duration: 4min
completed: 2026-11-28
status: complete
---

# Phase 05 Plan 01: Rules Final, Build Docs & Tests Summary

**Membership-scoped Firestore classes reads finalized and proven by a tracked 16-check credential-free emulator harness plus an extended structural guard**

## Performance

- **Duration:** 4 min
- **Started:** 2026-11-28T05:46:23Z
- **Completed:** 2026-11-28T05:50:26Z
- **Tasks:** 3/3
- **Files modified:** 4

## Accomplishments

- Replaced the signed-in-only `classes` read with a query-shaped membership condition (`request.auth.uid == teacher_id || request.auth.uid in student_ids`) that accepts both shipped query shapes and denies an unfiltered list; kept writes Admin-SDK-only.
- Removed both rule marker comments and documented the roster projection (`classes.student_ids`); `users/{uid}` stays owner/admin-only.
- Added a tracked, credential-free adversarial harness against `demo-educonnect` on `127.0.0.1:8080` proving 16 scenarios, including both roster query shapes, answer-key/submission/meeting denial, role self-promotion denial, cross-teacher class denial, draft and notification recipient scoping, and unauthenticated denial.
- Extended the source-level structural guard with assertions for the membership read and for marker absence; the root Node suite is 15/15 green.

## Task Commits

Each task was committed atomically with hooks (no `--no-verify`):

1. **Task 1 (tracer): Prove the finalized classes read end-to-end** - `062b21b` (feat)
2. **Task 2: Expand the adversarial harness to the full malicious-student matrix** - `3e31b4d` (test)
3. **Task 3: Extend the structural guard and run the root Node suite** - `98b86dc` (test)

**Plan metadata:** see final `docs(05-01)` commit.

_Tracer feedback gate: interactive `end-of-phase` with automated-only `<verify>` — re-ran the tracer verification after commit (3 checks at that point, exit 0) and expanded only on success._

## Files Created/Modified

- `firestore.rules` — final membership-scoped classes read; marker comments removed; all other deny/owner shapes untouched.
- `scripts/test-firestore-rules.adversarial.test.js` — tracked credential-free emulator harness (16 checks).
- `scripts/rules-harness/package.json` — declared `@firebase/rules-unit-testing` 6.0.0 dev dependency for fresh checkouts; not installed here.
- `scripts/test-firestore-rules.test.js` — two new structural assertions locking the final rule shape.

## Decisions Made

- Teacher roster is the `classes.student_ids` projection; individual student user documents are never directly read by teachers (locked D-01/D-06 contract).
- Dropped the `signedIn()` prefix from the classes read rather than copying research Pattern 1 verbatim; the UID comparisons are null-safe and the unauthenticated access assertFails proves denial. This keeps the file-wide `allow read: if signedIn()` count at 1.
- The harness reads `firestore.rules` by a repo-relative path and uses only `demo-educonnect`; no credential path or live project is touched.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] `clearFirestore` is not a top-level export in `@firebase/rules-unit-testing` 6.0.0**
- **Found during:** Task 1 (first emulator verification run)
- **Issue:** `require('@firebase/rules-unit-testing')` exports only `initializeTestEnvironment`, `assertFails`, `assertSucceeds`, `withFunctionTriggersDisabled` — the harness crashed with `TypeError: clearFirestore is not a function`.
- **Fix:** Removed the named import and called `testEnv.clearFirestore()` (the v6 instance method) inside the scenario reset.
- **Files modified:** `scripts/test-firestore-rules.adversarial.test.js`
- **Verification:** Emulator harness re-run returned 3/3 PASS, then 16/16 PASS, exit 0.
- **Committed in:** `062b21b` (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 Rule 1 bug). **Impact:** API-shape correction only; no security or scope change. No package was installed (T-05-SC honoured).

## Issues Encountered

- Execution context: this plan ran as a sequential executor on the configured main working tree (`branching_strategy: none`, `SEQUENTIAL=true`). The executor definition's protected-default-branch self-guard targets worktree drift and does not apply to this deliberate master commit flow; commits were made on `master` with hooks enabled. No code change resulted.

## User Setup Required

None - no external service configuration required. No credentials were used or generated.

## Next Phase Readiness

- Ready for 05-02 (runnable test/build matrix) and 05-03 (six-target build docs).
- PLAT-04 is complete; the finalized rules and harness are the security baseline the build docs will reference.
- No new packages installed; any future install still requires the package-legitimacy gate.

---
*Phase: 05-rules-final-build-docs-tests*
*Completed: 2026-11-28*

## Self-Check: PASSED

- All 5 created/modified files verified present on disk.
- All 3 task commits verified as ancestors of HEAD (`062b21b`, `3e31b4d`, `98b86dc`).
- Measured commit count from `gsd-plan-head-before-05-01` matches `actuals.commits: 3`.
- Plan-level verification re-run: emulator harness 16/16 PASS exit 0; root Node suite 15/15 PASS exit 0; `TODO=0`; `signedIn()`-guarded reads `=1`.
