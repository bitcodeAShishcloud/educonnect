---
phase: 11-hardening-adversarial-verification
plan: 03
subsystem: testing
tags: [quota-estimate, billing-honesty, full-suite, adversarial-register, documentation]

requires:
  - phase: 11-hardening-adversarial-verification
    provides: 11-01 adversarial scenarios/rules harness 88 + IN-01/IN-03 fixes; 11-02 forced-retry and repeat-call proofs with scoped counts
provides:
  - Free-tier quota estimate section in docs/BUILD.md §10 (status line, caveat, per-operation table, 100/10/1 worked example, binding constraint, guardrails)
  - Phase 11 TEST-RESULTS.md record in place (result table, SC-1..SC-5 adversarial register, operator-UAT residuals incl. A-11-05 true contention)
affects: [phase-11 verification, milestone release gate]

actuals:
  tokens: 10413
  tasks: 3
  commits: 3
commits: 3
plan_head_before: 22b499228c88aacdb68da2574e96034fe070c904
plan_head_after: 27f5fb752179246648f866fcb30e13875278c615

tech-stack:
  added: []
  patterns:
    - "One integration file per fresh emulators:exec session, sequential loop exiting on first failure; counts always paired with exit codes"
    - "Quota totals shown as per-operation count × stated assumed volume; count() aggregations footnoted as one aggregation query (A-11-10), never a billed-reads claim"

key-files:
  created: []
  modified:
    - docs/BUILD.md
    - docs/TEST-RESULTS.md

key-decisions:
  - "Quota estimate canonical home is BUILD.md §10 with BILLING.md cross-linked and unmodified; worked-example sums verified arithmetically against the table lines (≈832 reads/day, 35 writes/day on stated busy-day inputs) before commit"
  - "TEST-RESULTS.md replaced in place with observed Phase 11 counts; stale Phase 5 baselines and the scratch NODE_PATH do not survive as current evidence, and gated targets remain operator UAT under the retained toolchain-gated honesty marker"

patterns-established:
  - "Full-suite recording: exact command, run-here flag, count and exit code per suite; adversarial register maps each SC-1..SC-5 criterion to its named runnable proof with expected and observed outcomes"

requirements-completed: [SC-5]

coverage:
  - id: D1
    description: "BUILD.md §10 quota skeleton (tracer): Estimate-not-a-measurement status line before any number, no-hard-cap caveat cross-linked to BILLING.md, counting rule, five-column table with privileged fresh-read row"
    requirement: "SC-5"
    verification:
      - kind: other
        ref: "grep -n 'Estimate, not a measurement' docs/BUILD.md (line 239, before table at line 247)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Complete per-operation table, 100/10/1 worked example with inputs beside every total, Firestore-reads binding constraint, aggregation footnote and guardrails recap in BUILD.md §10"
    requirement: "SC-5"
    verification:
      - kind: other
        ref: "grep -n '100 users' docs/BUILD.md; python3 re-sum of worked-example lines (832 reads, 35 writes)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Full suite run recorded in TEST-RESULTS.md: root rules-source 18/18, rules harness 88 checks, Functions unit 278/278, 19 integration files (88 tests) each in its own fresh session, Flutter analyze clean, Flutter 309/309, Web build emitted — all exit 0; adversarial register SC-1..SC-5; operator-UAT residuals never green"
    requirement: "SC-5"
    verification:
      - kind: integration
        ref: "docs/TEST-RESULTS.md#Result table (per-suite exact commands, counts, exit codes)"
        status: pass
      - kind: unit
        ref: "npm --prefix functions test"
        status: pass
    human_judgment: false

duration: 8h 32m
completed: 2026-12-14
status: complete
---

# Phase 11 Plan 03: Hardening & Adversarial Verification Summary

**Free-tier quota estimate documented in BUILD.md §10 with inputs beside every total and the no-hard-cap caveat verbatim, and the full Phase 11 suite re-run and recorded in place in TEST-RESULTS.md — every suite exit 0 with observed counts, SC-1..SC-5 mapped to named proofs, gated targets left as operator UAT**

## Performance

- **Duration:** 8h 32m wall-clock (includes a server-restart interruption mid-run; active suite/doc work was substantially shorter)
- **Started:** 2026-12-14T03:57:29Z
- **Completed:** 2026-12-14T12:29:05Z
- **Tasks:** 3
- **Files modified:** 2

## Accomplishments
- SC-5 documentation half (tracer + expansion): BUILD.md §10 opens with the verbatim "Estimate, not a measurement" status line before any number, the no-hard-cap caveat cross-linked to BILLING.md (BILLING.md unmodified), the steady-state counting rule, a five-column per-operation table covering permission reads/grant-revoke, on-behalf actions, exam lifecycle, class cascades, all three announcement audiences, estimate, audit browsing, dashboard aggregations and the N+1 fan-out row — then the 100 users / 10 teachers / 1 admin worked example (everyone count 99, zero per-user reads, zero event writes, one topic send; class announcement ~22 reads / 4 writes), the Firestore-daily-reads binding constraint, the A-11-10 aggregation footnote, and the guardrails recap quoting maxInstances 5 / 256 MiB / us-central1 / 60s.
- Full-suite run in this environment, recorded in TEST-RESULTS.md in place: root rules-source 18/18 exit 0; rules harness ALL 88 checks exit 0; Functions unit 278/278 exit 0; all 19 integration files (88 tests total, incl. adversarial-hardening 7/7 and hardening-repeat-call 4/4) exit 0 each in its own fresh emulators:exec session; Flutter analyze clean exit 0; Flutter tests 309/309 exit 0; Web build emitted build/web exit 0.
- Adversarial register in TEST-RESULTS.md maps SC-1..SC-5 to named proofs with expected/observed outcomes — SC-2 records the A-11-02 holder-vs-non-starter interpretation, SC-4 records the `setRetryHook` seam, one forced retry per transition (11-02 tasks 1–2) and the observed exactly-one push/audit counts plus emulator repeat-call counts, SC-5 points at BUILD.md §10. Stale Phase 5 counts and the scratch NODE_PATH are gone from the file (verified by filtered grep = 0); native builds, Lighthouse, clean Node 24, live-device smoke, the Linux marker-scaffold disposition and true transaction contention (A-11-05) are recorded as operator UAT with exact commands, never green.

## Task Commits

Each task was committed atomically:

1. **Task 1: Quota section skeleton with status line, caveat and first row (tracer)** - `afe3f8b` (docs)
2. **Task 2: Complete per-operation table, worked example, binding constraint and guardrails** - `f726249` (docs)
3. **Task 3: Full-suite run and TEST-RESULTS.md in-place replacement** - `27f5fb7` (docs)

**Plan metadata:** recorded at completion (docs commit).

## Files Created/Modified
- `docs/BUILD.md` - new §10 free-tier quota estimate (status line, caveat, counting rule, 16-row per-operation table, worked example, binding constraint, guardrails, aggregation footnote); sole source-of-truth pointer to TEST-RESULTS.md retained
- `docs/TEST-RESULTS.md` - Phase 11 record replacing the stale Phase 5 baseline in place: result table (25 rows, exact commands/counts/exit codes), one-file-per-session evidence note with a sample output block from this run, updated baseline sections, SC-1..SC-5 adversarial register, extended operator-UAT section

## Decisions Made
- Canonical quota home is BUILD.md §10; BILLING.md is cross-linked, not duplicated or edited, and its caveat wording (budget alert not a cap, Preview cap delay, only true stop is disabling billing, blunt summary line) is retained unsoftened.
- Worked-example volumes are labeled busy-day assumptions (A-11-09) with the fresh caller read counted once; the two arithmetic slips found by re-summing the lines (fan-out event count, hand totals) were corrected to the lines' own sums (832 reads/day, 35 writes/day) before commit.
- Root Node suite recorded is the plan-named `node --test scripts/test-firestore-rules.test.js` (18 observed); the harness section cites the tracked `scripts/rules-harness` NODE_PATH basis from its package.json, with no scratch path retained.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Worked-example fan-out count contradicted the publish volume**
- **Found during:** Task 2 (self-verification of the worked example before commit)
- **Issue:** The assumed-volumes sentence listed 5 fan-out events including 2 exam-publish fan-outs, while the publish line used a volume of 1 — the example contradicted itself.
- **Fix:** Fan-out events set to 4 (2 meeting-create + 1 meeting-cancel + 1 exam-publish) everywhere (volumes sentence, table line, sums paragraph, binding-constraint parenthetical).
- **Files modified:** docs/BUILD.md
- **Verification:** `python3` re-sum of the table lines matches the stated totals (832 reads/day, 35 writes/day); percentages re-checked (832/50K ≈ 1.7%, 35/20K ≈ 0.2%, 6,000/2M = 0.3%).
- **Committed in:** f726249

**2. [Rule 1 - Bug] Hand-summed example-day totals did not match the lines**
- **Found during:** Task 2 (python3 re-sum: lines total 832 reads / 35 writes, doc said 835 / 39)
- **Issue:** Manual addition errors in the sums paragraph propagated to the quota-mapping percentages and the binding-constraint parenthetical.
- **Fix:** Replaced all three occurrences with the computed sums; percentages recomputed from the corrected totals.
- **Files modified:** docs/BUILD.md
- **Verification:** Independent python3 sum printed `832 35`; grep confirms no stale 835/857/39 totals remain in §10.
- **Committed in:** f726249

---

**Total deviations:** 2 auto-fixed (2 Rule 1 documentation arithmetic corrections in task-owned files)
**Impact on plan:** None on scope — both fixes make the worked example internally consistent; no code, rules, or app files changed (documentation-only plan as locked).

## Issues Encountered
- The environment server restarted mid-task-3 (between integration batches). Completed suite results stand as recorded in this session's output; the /tmp log directory was recreated and only the not-yet-run integration files were (re)run — total 19 files, each exit 0, no file shared a session. A post-docs spot re-check (`node --test scripts/test-firestore-rules.test.js` + `npm --prefix functions test`) exited 0 with 18/18 and 278/278 after the docs landed.
- Expected environment noise throughout, recorded as such in TEST-RESULTS.md: host Node 26 vs the node:24 emulator pin warning, and the credential-free MetadataLookupWarning. No engines pin was changed and no credentials were chased.

## User Setup Required
None - no external service configuration required. No new packages installed.

## Next Phase Readiness
- Phase 11 is complete: 11-01 (SC-1..SC-3), 11-02 (SC-4) and 11-03 (SC-5) all executed with SUMMARYs; the release gate record (TEST-RESULTS.md) and quota estimate (BUILD.md §10) are in place for phase verification.
- Operator-UAT residuals carried forward honestly: native builds, Lighthouse, clean Node 24, live-device Jitsi/push smoke, Linux scaffold regeneration, and true concurrent-transaction contention (A-11-05).
- No blockers.

## Self-Check: PASSED

- Modified files exist: docs/BUILD.md, docs/TEST-RESULTS.md (FOUND)
- Commits exist and are ancestors of HEAD: afe3f8b, f726249, 27f5fb7 (FOUND)
- Acceptance greps: "Estimate, not a measurement" ≥1 before the table ✓; "100 users" in worked-example heading ✓; "Adversarial register" ≥1 with SC-1..SC-5 rows ✓; filtered "56 tests" = 0 and no scratch NODE_PATH ✓; BILLING.md unmodified by this plan ✓
- Stub scan over modified files: no TODO/FIXME/placeholder stubs introduced (existing PLACEHOLDER_* config tokens in BUILD.md predate this plan and are the documented no-credentials contract)

---
*Phase: 11-hardening-adversarial-verification*
*Completed: 2026-12-14*
