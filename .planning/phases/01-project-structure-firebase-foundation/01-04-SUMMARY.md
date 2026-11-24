---
phase: 01-project-structure-firebase-foundation
plan: 04
subsystem: infra
tags: [firebase, blaze, billing, setup, npm, node, cloud-functions, emulator, rbac]

requires:
  - phase: 01-project-structure-firebase-foundation
    provides: "Functions scaffold (01-01), six-target Flutter scaffold (01-02), fail-closed rules draft and merge-safe claims bootstrap (01-03) that the hand-off docs document"
provides:
  - "docs/SETUP.md — reproducible, placeholder-only Firebase setup contract (PLAT-02)"
  - "docs/BILLING.md — six verified Blaze cost facts and mandatory real guardrails (PLAT-06)"
  - "01-04-DECISION.md — operator-facing smallest-positive-cap spend-cap decision"
  - "functions/package-lock.json — exact-pin lockfile proving the approved npm install"
affects:
  - 02-cloud-functions-backend-contract
  - 05-rules-final-build-docs-and-tests

actuals:
  tokens: 25851
  tasks: 3
  commits: 3

commits: 3
plan_head_before: cb482191d3f6344a8c1d8d83468cd7e24a7de0e2
plan_head_after: 6f7b5414e66296c1d643af5df7c2d1d8cf7533e2

tech-stack:
  added: [firebase-admin 14.5.1, firebase-functions 7.4.0, express 5.3.0, cors 2.8.6, firebase-tools 15.37.0 (documented install only)]
  patterns:
    - "Documentation written after scaffolding so every command references committed files"
    - "Placeholder-only credentials: VAPID public key via --dart-define, service account via GOOGLE_APPLICATION_CREDENTIALS outside the repo"
    - "Exact registry pins with a committed npm lockfile; no caret or latest_version"

key-files:
  created:
    - .planning/phases/01-project-structure-firebase-foundation/01-04-DECISION.md
    - docs/SETUP.md
    - docs/BILLING.md
    - functions/package-lock.json
  modified: []

key-decisions:
  - "Selected smallest-positive-cap for the documented Cloud Run functions spend cap: configure the smallest positive cap the console accepts with low-threshold alerts below it; exact console minimum unverified here (research A3)"
  - "Preserved all no-hard-cap caveats: alerts notify only, the cap is delayed Preview enforcement, overages are billed, and disabling billing is the only true stop"
  - "Kept the npm install gated by a blocking-human package-legitimacy checkpoint; no install before human approval"

patterns-established:
  - "Hand-off docs carry explicit placeholder-only warnings and never assert live resources were created"
  - "Guardrail values in prose (maxInstances: 5, 256 MiB, us-central1, emulator-first) match the committed onRequest config"

requirements-completed: [PLAT-02, PLAT-06]

coverage:
  - id: D1
    description: "Reproducible placeholder-only Firebase setup guide (docs/SETUP.md)"
    requirement: PLAT-02
    verification:
      - kind: other
        ref: "node -e assertion over 10 required setup-step strings in docs/SETUP.md"
        status: pass
    human_judgment: true
    rationale: "End-to-end execution requires a real Firebase project and credentials that are deliberately absent; the operator must confirm the console steps."
  - id: D2
    description: "Blunt Blaze billing note with six cost facts and mandatory guardrails (docs/BILLING.md)"
    requirement: PLAT-06
    verification:
      - kind: other
        ref: "node -e assertion over 9 required billing statements in docs/BILLING.md"
        status: pass
    human_judgment: true
    rationale: "Console acceptance of the smallest positive cap and the Preview enforcement window cannot be verified in this environment."
  - id: D3
    description: "Human-approved install of pinned Functions dependencies with a passing test suite"
    requirement: PLAT-06
    verification:
      - kind: unit
        ref: "npm --prefix functions test — 4 pass, 0 fail"
        status: pass
    human_judgment: false
  - id: D4
    description: "Recorded one-way-door spend-cap decision (01-04-DECISION.md)"
    requirement: PLAT-06
    verification:
      - kind: other
        ref: "decision file contains verbatim user selection smallest-positive-cap and preserved caveats"
        status: pass
    human_judgment: true
    rationale: "An operator-side billing decision cannot be validated by automation."

duration: 46min
completed: 2026-11-24
status: complete
---

# Phase 1 Plan 04: Setup & Billing Hand-off Summary

**Placeholder-only Firebase setup guide and blunt Blaze cost note, backed by the approved exact-pin npm install and a recorded smallest-positive-cap decision**

## Performance

- **Duration:** 46 min (includes the blocking-human approval wait)
- **Started:** 2026-11-24T09:48:33Z
- **Completed:** 2026-11-24T10:35:20Z
- **Tasks:** 3 of 3
- **Files modified/created:** 4
- **Measured commits:** 3 (`cb48219..6f7b541`)

## Accomplishments

- Recorded the operator-facing spend-cap decision (`smallest-positive-cap`) before authoring billing prose, preserving every no-hard-cap caveat.
- Authored `docs/SETUP.md`: ten numbered, placeholder-only sections covering toolchain, project creation, Email/Password Auth, VAPID, service-account/ADC handling, the exact `setClaims.js` invocation, scaffold regeneration, npm install/test, emulator-first workflow, and draft-rules status.
- Authored `docs/BILLING.md`: six labelled, verified statements — Blaze requirement, alerts are not caps, Cloud Run cap governs Functions, the cap is not hard, mandatory guardrails, and differing quota cycles — ending with the blunt $0-alert summary.
- Resolved the `gate="blocking-human"` package-legitimacy checkpoint with an explicit human `approved`, then installed the exact pins and committed the resulting lockfile.

## Task Commits

1. **Task 1: Decide the documented Cloud Run functions spend-cap amount** — `ec1b56d` (docs) — checkpoint:decision, auto-selected option confirmed by user
2. **Task 2: End-to-end hand-off docs — reproducible setup plus blunt billing reality** — `e89d04e` (docs) — tracer task, automated verifications passed
3. **Task 3: Verify suspicious npm packages before install** — `6f7b541` (chore) — blocking-human gate approved; install + tests passed

**Plan metadata commit:** recorded in the final metadata commit after state updates.

## Files Created/Modified

- `.planning/phases/01-project-structure-firebase-foundation/01-04-DECISION.md` — one-way-door spend-cap selection with preserved caveats
- `docs/SETUP.md` — reproducible placeholder-only Firebase setup contract (PLAT-02)
- `docs/BILLING.md` — Blaze cost reality and mandatory guardrails (PLAT-06)
- `functions/package-lock.json` — lockfile generated by the approved install, pinning firebase-admin 14.5.1

## Decisions Made

- **Smallest accepted positive cap** for Cloud Run functions, with low-threshold alerts below it; exact console minimum flagged as operator-verifiable (research A3).
- Kept the documentation honest: a budget alert is notification-only, the Cloud Run cap is delayed Preview enforcement, and disabling billing is the sole true stop.
- Kept `firebase-tools` documented as a CLI install only — it is not promoted to a Functions runtime dependency.

## Deviations from Plan

None - plan executed exactly as written. The npm environment blocked transitive postinstall scripts during install (see Issues Encountered); that is consistent with, not a departure from, the plan's no-postinstall requirement.

## Issues Encountered

- **Blocking-human package gate:** Task 3 stopped for explicit human legitimacy verification of `firebase-admin@14.5.1` and `firebase-tools@15.37.0`. Both were confirmed as official Google/Firebase packages (github.com/firebase/firebase-admin-node and github.com/firebase/firebase-tools) with no postinstall script; the human replied `approved`. Install and verification then proceeded. This is normal gate flow, not a deviation.
- **Environment toolchain mismatch:** local Node is v26.10.0 while `functions/package.json` pins Node 22, so npm emitted `EBADENGINE` warnings. The pin is intentional for deployment; no code change made.
- **Transitive install scripts blocked:** npm's `allowScripts` policy blocked postinstall scripts for `@firebase/util@1.15.3` and `protobufjs@7.6.6`. Tests still passed with 4/4 cases; this strengthens the supply-chain posture required by threat T-01-11.
- **`.planning/` working-tree noise:** pre-existing modified `config.json` and untracked research cache / `state.json` were left untouched as out-of-scope for this plan.

## User Setup Required

**External services require manual configuration.** See [01-USER-SETUP.md](./01-USER-SETUP.md) for Firebase project creation, Email/Password Auth, VAPID generation, service-account handling, and billing configuration. `docs/SETUP.md` and `docs/BILLING.md` are the operator-facing detail. No real credentials exist in this repository.

## Next Phase Readiness

- Phase 1 is complete: scaffold, rules draft, claims bootstrap, setup/billing docs, and verified exact-pin dependencies are all committed.
- Ready for `/gsd-verify-work 1`; Phase 2 (Cloud Functions backend contract) consumes the `functions/` scaffold and draft rules/claims model.
- Outstanding operator actions remain external by design: create a real Firebase project, configure billing guardrails in the console, and finalize rules in Phase 5.

## Verification Evidence

- `node -e` SETUP.md assertion: all 10 required strings present — PASS
- `node -e` BILLING.md assertion: all 9 required strings present — PASS
- Credential-pattern scan of both docs: no API keys, private keys, or real Firebase app IDs — PASS
- `npm --prefix functions test`: 4 pass / 0 fail — PASS
- No skipped tests and no unrun `<verify>` steps in this plan.

## Self-Check: PASSED

- All 5 created files present on disk; all 3 task commits (`ec1b56d`, `e89d04e`, `6f7b541`) are ancestors of HEAD.

---
*Phase: 01-project-structure-firebase-foundation*
*Completed: 2026-11-24*
