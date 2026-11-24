---
phase: 01-project-structure-firebase-foundation
plan: 03
subsystem: security
tags: [firestore-rules, fail-closed, rbac, custom-claims, firebase-admin, adc, node-test, tdd]

# Dependency graph
requires:
  - phase: 01-project-structure-firebase-foundation
    provides: "01-01 committed firebase.json pointing at firestore.rules as the CLI source of truth, plus functions/ as the lazy firebase-admin resolution root"
provides:
  - "Fail-closed firestore.rules draft mirroring users/classes/meetings/exams/submissions, with role read only from request.auth.token.role"
  - "Node source guard proving the draft's negative properties without an emulator or credentials"
  - "Merge-safe, role-validated, ADC-only scripts/setClaims.js with pure testable helpers"
  - "RED/GREEN TDD evidence for the claims bootstrap, validated by the RED-evidence classifier"
affects:
  - "02-cloud-functions-backend-contract (consumes the claims model, sanitized-exam TODO and server-only-write TODOs)"
  - "05-rules-final-build-docs-tests (finalizes the draft rules against real access paths with adversarial emulator tests)"
  - "03-flutter-core (client must force getIdToken(true) after a claim change in Phase 3)"

# Actuals (#2632) — chars/4 over the four files actually changed
actuals:
  tokens: 2753
  tasks: 2
  commits: 4
  plan_head_before: 03b5e75cf16e256cdb4a08b0134b0fb232f1dfd8
  plan_head_after: a7fee18a44859d2cead600fcde6b1fead28f74f9

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Fail-closed rules draft: role from token claim only, role immutable to clients, exams read denied, submissions owner-scoped, explicit Phase 2/5 TODOs"
    - "Source-level negative-property guard with node:test — unsafe patterns are checked against effective rules (comments stripped)"
    - "Merge-before-write custom claims: setCustomUserClaims overwrites all claims, so existing claims are spread into the new object"
    - "Lazy firebase-admin require inside setClaim so pure helpers are unit-testable with zero installed packages"

key-files:
  created:
    - firestore.rules
    - scripts/test-firestore-rules.test.js
    - scripts/test-setClaims.test.js
    - scripts/setClaims.js
  modified: []

key-decisions:
  - "Kept the rules draft deliberately fail-closed with no exam_keys collection; the answer-key/schema split stays a Phase 2 decision"
  - "Read role exclusively from request.auth.token.role and made client updates require roleUnchanged() to block self-promotion"
  - "Used ADC (applicationDefault) plus a lazy firebase-admin require so no credential path, UID or project id can be committed"
  - "Verified RED evidence with the machine classifier (RED_EVIDENCE_OK) before authorizing GREEN; no refactor commit because GREEN was already minimal"
  - "Reworded a warning comment so the rules file contains no literal forbidden pattern text, satisfying the acceptance criterion verbatim"

patterns-established:
  - "Node-built-in source assertions prove security invariants before any Firebase toolchain or credentials exist"
  - "TDD RED stub keeps the module requireable so the target test fails on its own assertion rather than a load error"

requirements-completed: [PLAT-02]

# Coverage metadata (#1602) — one entry per shipped deliverable
coverage:
  - id: D1
    description: "Fail-closed firestore.rules draft covering all five collections with role-immutable users, denied exam reads and owner-scoped submissions"
    requirement: PLAT-02
    verification:
      - kind: unit
        ref: "node --test scripts/test-firestore-rules.test.js"
        status: pass
    human_judgment: false
  - id: D2
    description: "Node source guard asserting the draft's negative properties (no catch-all, no unconditional allow, no blanket signed-in write)"
    requirement: PLAT-02
    verification:
      - kind: unit
        ref: "node --test scripts/test-firestore-rules.test.js"
        status: pass
    human_judgment: false
  - id: D3
    description: "Merge-safe, role-validated, ADC-only custom-claims helper exported for unit testing without firebase-admin installed"
    requirement: PLAT-02
    verification:
      - kind: unit
        ref: "node --test scripts/test-setClaims.test.js"
        status: pass
      - kind: other
        ref: "node --check scripts/setClaims.js"
        status: pass
    human_judgment: false
  - id: D4
    description: "Real Firebase emulator validation that the draft rules compile and that claims propagation behaves as intended"
    requirement: PLAT-02
    verification: []
    human_judgment: true
    rationale: "firebase-tools, the emulator and real credentials are absent in this environment; plan explicitly defers emulator validation to Phase 2/5. Node source guards are the in-scope proof here."
  - id: D5
    description: "No real credentials, project id, service-account path or private key committed anywhere in the two scripts"
    requirement: PLAT-02
    verification:
      - kind: unit
        ref: "scripts/test-setClaims.test.js#setClaims source uses ADC and spread-merges claims with no embedded secret or UID"
        status: pass
    human_judgment: false

duration: 5min
completed: 2026-11-24
status: complete
---

# Phase 01 Plan 03: Firestore Rules Draft & Custom-Claims Bootstrap Summary

**Fail-closed five-collection Firestore rules plus a merge-safe, ADC-only claims bootstrap, both proven by Node source tests without any Firebase toolchain**

## Performance

- **Duration:** 5 min (334 s)
- **Started:** 2026-11-24T09:00:49Z
- **Completed:** 2026-11-24T09:06:23Z
- **Tasks:** 2 (Task 1 tracer, Task 2 auto/TDD)
- **Files modified:** 4 created, 0 pre-existing modified

## Accomplishments

- Committed `firestore.rules` declaring `rules_version = '2'` with exactly the five specified collections; role is read only from `request.auth.token.role`, user updates require `roleUnchanged()`, exams deny all reads, submissions are owner-scoped, and no catch-all or unconditional allow exists.
- Added a six-case `node:test` source guard that reads the rules file and asserts both positive structure and negative security properties; all six cases pass.
- Added `scripts/setClaims.js` exporting `validateRole`, `mergeClaims` and `setClaim`; it allowlists the three roles, preserves existing claims on write, requires firebase-admin lazily inside `setClaim`, uses ADC, and notes the Phase 3 token-refresh requirement.
- Proved the claims helpers RED → GREEN with five `node:test` cases; the RED record was machine-validated (`RED_EVIDENCE_OK`, target test failed with `ERR_ASSERTION` on `expected 'admin', actual undefined`) before GREEN was authored.
- Kept every artifact credential-free and toolchain-free: both suites pass on stock Node with no installed packages and no emulator.

## Task Commits

Each task was committed atomically:

1. **Task 1: End-to-end rules spine — fail-closed draft across five collections** - `494a60e` (feat, tracer)
2. **Task 1 follow-up: remove literal forbidden pattern text from comment** - `7dbe0bd` (style)
3. **Task 2 RED: failing tests for claims bootstrap helpers** - `e9f0c13` (test)
4. **Task 2 GREEN: implement merge-safe role-validated claims bootstrap** - `a7fee18` (feat)

_Plan metadata commit: `docs(01-03): complete ...` — see git log._

## Files Created/Modified

- `firestore.rules` - Fail-closed draft: five collections, token-derived role, immutable role, denied exam reads, owner-scoped submissions, Phase 2/5 TODOs.
- `scripts/test-firestore-rules.test.js` - Six `node:test` cases asserting structure, helpers, negative properties and owner scoping; comments stripped before negative-pattern checks.
- `scripts/test-setClaims.test.js` - Five `node:test` cases covering the role allowlist, rejection message, non-mutating merge, empty-merge and the ADC/spread/no-secret source contract.
- `scripts/setClaims.js` - Developer-local CLI: pure `validateRole`/`mergeClaims` helpers and async `setClaim` with lazy firebase-admin, ADC, claim merge and a Phase 3 refresh note.

## Decisions Made

- Draft stays fail-closed and disposable; no `exam_keys` collection is invented, keeping the answer-key split a Phase 2 schema decision.
- Role is sourced only from the verified token claim; `roleUnchanged()` blocks a student promoting their own `users/{uid}.role`.
- `setCustomUserClaims` overwrites all claims, so existing claims are spread into the new object; credentials come only from ADC via the operator's environment.
- firebase-admin is required inside `setClaim` so the pure helpers remain unit-testable with zero installed packages; CLI execution is guarded by `require.main === module`.
- No REFACTOR commit: GREEN was already minimal (three small exports, no duplication), and all tests passed.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Source guard tripped by its own warning comment**
- **Found during:** Task 1 (rules spine verification)
- **Issue:** The explanatory comment in `firestore.rules` literally contained the catch-all pattern the guard forbids, making a valid file fail the negative assertion.
- **Fix:** Stripped `//` comment lines before negative-pattern checks in `scripts/test-firestore-rules.test.js`, then reworded the comment so the forbidden literal appears nowhere in the file.
- **Files modified:** `scripts/test-firestore-rules.test.js`, `firestore.rules`
- **Verification:** `node --test scripts/test-firestore-rules.test.js` 6/6 pass; raw grep finds no forbidden pattern.
- **Committed in:** `494a60e` (guard fix), `7dbe0bd` (comment reword)

---

**Total deviations:** 1 auto-fixed (Rule 1 bug). **Impact:** No scope creep; both changes make the guard test effective rules rather than prose.

## TDD Gate Compliance

| Gate | Commit | Evidence | Result |
|------|--------|----------|--------|
| RED | `e9f0c13` test(01-03) | `RED_EVIDENCE_OK` (TAP, 5 tests / 5 fail, target `validateRole accepts admin/teacher/student and returns the role unchanged` failed with `ERR_ASSERTION`, expected `admin` / actual `undefined`) | PASS |
| GREEN | `a7fee18` feat(01-03) | `node --test scripts/test-setClaims.test.js` 5/5 pass; `node --check scripts/setClaims.js` succeeds | PASS |
| REFACTOR | — | Not needed; GREEN already minimal, all tests still pass | N/A |

RED evidence record: `.gsd/tdd-evidence/01-03/red.json` (self-ignoring, not committed). The commit ancestry is RED → GREEN; no gate violation.

## Known Stubs

All listed markers are **intentional, plan-mandated draft annotations**, not unresolved functionality; they are tracked in `.planning/WINDOWS.md` (entries 11 and 12) for visibility at ship time.

| File | Lines | Reason | Resolved by |
|------|-------|--------|-------------|
| `firestore.rules` | 29, 31, 36, 41, 42, 47, 49, 54 | Eight `TODO Phase 2` / `TODO Phase 5` markers for teacher roster reads, fcm_tokens-only updates, class membership, server-only create/publish/marks and the sanitized exam projection | Phase 2 (server paths) and Phase 5 (rules finalization) |
| `firestore.rules` | 1-61 | Deliberately a draft, not final rules; safe for the emulator only | Phase 5 adversarial emulator tests |
| `scripts/setClaims.js` | 36 | Logs that the client must call `getIdToken(true)` after a claim change; client refresh is out of scope here | Phase 3 |

## Issues Encountered

- No auth gates or blocking-human gates were reached. No package installs were attempted.
- The executor ran as a SEQUENTIAL agent on the main working tree (`branching_strategy: none`); commits landed on `master`, matching the pattern established by plans 01-01 and 01-02.
- Flutter, Dart and firebase-tools are absent, so no emulator compilation or credential-backed verification was attempted; Node source guards are the in-scope proof and this deferral is recorded in WINDOWS.md.

## User Setup Required

None — no external service configuration is required by this plan. No USER-SETUP.md was generated for it.

## Next Phase Readiness

- Phase 1 plan 04 can consume both security artifacts: `docs/SETUP.md` can document the claims script invocation and `docs/BILLING.md` remains independent.
- Phase 2 must implement the sanitized exam projection, server-only writes and class-membership rules that the draft's TODO markers call out; Phase 5 finalizes the rules with malicious-student emulator tests.
- Blocker carried forward: real Firebase credentials and the emulator toolchain are still unavailable in this environment.

## Self-Check: PASSED

- All 4 created artifacts and the SUMMARY.md exist on disk.
- All 4 production commits (`494a60e`, `7dbe0bd`, `e9f0c13`, `a7fee18`) are ancestors of HEAD.
- Measured `commits: 4` matches `git rev-list --count 03b5e75..HEAD`; all plan `<verify>` commands re-run green.

---
*Phase: 01-project-structure-firebase-foundation*
*Completed: 2026-11-24*
