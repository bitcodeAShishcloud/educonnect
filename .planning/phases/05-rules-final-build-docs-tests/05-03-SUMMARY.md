---
phase: 05-rules-final-build-docs-tests
plan: 3
subsystem: documentation
tags: [build-docs, six-target, flutter, pwa, lighthouse, desktop-min-window, no-hard-cap, honest-uat]

# Dependency graph
requires:
  - phase: 05-rules-final-build-docs-tests
    provides: docs/TEST-RESULTS.md command/result/exit-code evidence and the finalized fail-closed rules baseline (05-01, 05-02)
  - phase: 01-foundation
    provides: placeholder-only Firebase config, docs/SETUP.md regeneration steps and docs/BILLING.md cost truth
provides:
  - docs/BUILD.md — one six-target build/run guide with exact commands, output paths and honest verified-here flags
  - The 840x600 dp desktop minimum-window contract with GTK/AppKit/Win32 native hooks
  - Verbatim platform-limitation, no-hard-cap billing, PWA and placeholder copy surfaced in the final doc
affects: [phase-5-verification, gsd-verify-work, PLAT-01, PLAT-05]

# Actuals (#2632) — chars/4 over the realized diff, never a harness token count
actuals:
  tokens: 3969
  tasks: 3
  commits: 3
  plan_head_before: f08c2e0b419b43eb4fbc81e88ad70db924795c83
  plan_head_after: ddf96dd592c6fcf29c2a6c914891430da8ff4390

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Eight-section documentation contract: prerequisites, one command per fenced block, six-target matrix, desktop minimum window, PWA install/audit, limitation table, billing caveat, placeholder guarantee
    - Verified-here column cites docs/TEST-RESULTS.md; gated targets are labeled toolchain-gated UAT with an owner, never green
    - Honest-limitation copy is lifted verbatim from 05-UI-SPEC.md and docs/BILLING.md and asserted by grep gates
key-files:
  created:
    - docs/BUILD.md
  modified: []

key-decisions:
  - "Task 1 (tracer) proved the Web slice end-to-end: eight-section scaffold, Web build command, matrix row, limitation row and PWA audit copy, then re-ran the automated verify before expanding."
  - "Seven build commands are documented across six targets (Web, Android AAB, Android APK, iOS, Linux, Windows, macOS); only Web carries a green local result, Linux carries a recorded scaffold-gated failure, and the other four are toolchain-gated UAT with an owner."
  - "The 840x600 dp minimum-window statement is placed at the top of the desktop section, before every desktop build step; native runner hooks are documented with no new Flutter window-sizing package."
  - "macOS and Windows generated runner file names are explicitly flagged for verification after flutter create because the committed platform folders are marker-only here."
  - "The no-hard-cap caveat, blunt summary, zero-recording notice, moderator ceiling, toolchain-gated UAT line, roster security contract and placeholder guarantee are reproduced verbatim and cross-linked; no hard $0 cap or unrun Lighthouse pass is claimed."

patterns-established:
  - "A build doc is evidence, not a promise: a documented command is not a built target, and the verified-here column points only to recorded results."
  - "Documentation-only phases still enforce their contract with executable grep gates before each atomic commit."

requirements-completed: [PLAT-01, PLAT-05]

coverage:
  - id: D1
    description: "Six-target build matrix with seven exact commands, output paths and honest verified-here flags"
    requirement: PLAT-01
    verification:
      - kind: other
        ref: "grep -c 'flutter build ' docs/BUILD.md == 15 (>=7); 7 matrix rows; docs/TEST-RESULTS.md cross-linked"
        status: pass
    human_judgment: false
  - id: D2
    description: "840x600 dp desktop minimum-window statement placed before all desktop build steps, with GTK/AppKit/Win32 hooks and no window-sizing package"
    requirement: PLAT-05
    verification:
      - kind: other
        ref: "grep -c '840×600' docs/BUILD.md == 1; statement line 83 < first fenced desktop build command line 90; 'no such package is added here' present"
        status: pass
    human_judgment: false
  - id: D3
    description: "PWA install/audit contract copy present verbatim: four icon binaries, SDK pin substitution, npx lighthouse, UAT framing, deprecation and DevTools alternative"
    requirement: PLAT-05
    verification:
      - kind: other
        ref: "grep -c 'npx lighthouse' docs/BUILD.md == 2; 'No Lighthouse audit was run in this environment' and 'deprecated the Lighthouse PWA category' present"
        status: pass
    human_judgment: false
  - id: D4
    description: "Operator UAT surfaces: Lighthouse audit, four human-supplied icon binaries, service-worker pin substitution, and non-Web platform builds"
    requirement: PLAT-01
    verification: []
    human_judgment: true
    rationale: "No Chrome binary, icon assets, verified SDK pin, Android/iOS/Windows/macOS SDKs or regenerated native runner sources exist here. The exact commands and prerequisites are documented; an operator must execute and sign off. Recorded in WINDOWS.md entries 34 and 35."
  - id: D5
    description: "Verbatim no-hard-cap billing caveat and blunt summary cross-linked to docs/BILLING.md with no hard-cap claim"
    requirement: PLAT-05
    verification:
      - kind: other
        ref: "grep -c 'budget alert is NOT a spend cap' docs/BUILD.md == 2; BILLING.md facts 1/2/4 and blunt summary line matched verbatim; 'No claim of a hard $0 cap' present"
        status: pass
    human_judgment: false
  - id: D6
    description: "Six-row platform limitation table with three universal footnotes, roster security contract and honest test-reporting line"
    requirement: PLAT-05
    verification:
      - kind: other
        ref: "6 limitation data rows, 3 numbered footnotes, and verbatim zero-recording/moderator/roster sentences present in docs/BUILD.md"
        status: pass
    human_judgment: false
  - id: D7
    description: "Placeholder/no-credentials guarantee naming demo-educonnect and PLACEHOLDER_*"
    requirement: PLAT-05
    verification:
      - kind: other
        ref: "grep -c 'PLACEHOLDER' docs/BUILD.md == 4; 'demo-educonnect' and PLACEHOLDER_WEB_API_KEY / PLACEHOLDER_PINNED_SDK_VERSION named; no credential value present"
        status: pass
    human_judgment: false

duration: 17min
completed: 2026-11-28
status: complete
---

# Phase 05 Plan 03: Rules Final, Build Docs & Tests Summary

**Six-target Flutter build guide with exact commands, honest verified-here flags, the 840×600 dp desktop window contract, and verbatim no-hard-cap and PWA limitation copy**

## Performance

- **Duration:** 17 min (1078 s)
- **Started:** 2026-11-28T06:07:36Z
- **Completed:** 2026-11-28T06:25:34Z
- **Tasks:** 3/3
- **Files modified:** 1

## Accomplishments

- Created `docs/BUILD.md` in the fixed eight-section order and proved the Web slice end-to-end as a tracer before expanding to the remaining targets.
- Documented seven build commands across all six targets with output paths: Web (release plus the locally verified `--no-wasm-dry-run` command), Android AAB and split APK, iOS IPA, Linux, Windows and macOS releases.
- Filled the build matrix from `docs/TEST-RESULTS.md`: Web is the only green local build; Linux carries the exact scaffold-gated `exit 1` result with no bundle; Android, iOS, Windows and macOS are labeled toolchain-gated UAT with an owner.
- Placed the verbatim **840×600 dp** desktop minimum-window statement before every desktop build step and documented the GTK geometry-hint API, with macOS/Windows generated file names flagged for post-`flutter create` verification and no new window-sizing package.
- Completed the limitation surface: six target rows, three universal footnotes, zero-recording notice, best-effort moderator ceiling, toolchain-gated UAT statement, teacher roster security contract and honest test-reporting line — all verbatim from the approved contract.
- Reproduced the no-hard-cap caveat and blunt summary verbatim from `docs/BILLING.md` with a cross-link, and stated explicitly that no hard $0 cap is claimed.
- Kept PWA installability gated on the four operator icon binaries and a verified service-worker SDK pin; `npx lighthouse` is framed as operator UAT with the deprecation note and DevTools alternative, with no audit pass claimed here.

## Task Commits

Each task was committed atomically with hooks enabled (no `--no-verify`):

1. **Task 1 (tracer): Prove the build-doc slice with the Web target end-to-end** - `53f7e4b` (docs)
2. **Task 2: Document all six targets and the desktop minimum window** - `e0508bd` (docs)
3. **Task 3: Add the honest limitation, cost, and PWA contract copy** - `ddf96dd` (docs)

**Plan metadata:** see final `docs(05-03)` commit.

_Tracer feedback gate: no `gate="blocking-human"` and auto mode was off; interactive `end-of-phase` applies. The automated `<verify>` was re-run after the Task 1 commit (`grep -c "flutter build web" == 3`, exit 0) before expansion. The embedded `<human-check>` was recorded as end-of-phase operator UAT rather than a mid-flight halt, consistent with the 05-01/05-02 precedent under the orchestrator's autonomous full-execution dispatch (WINDOWS.md entry 35)._

## Files Created/Modified

- `docs/BUILD.md` — created and extended across the three task commits: eight-section contract, prerequisite table, seven build commands, six-target matrix, desktop minimum window and native hooks, PWA install/audit prerequisites, six-row limitation table with footnotes, verbatim billing caveat and placeholder guarantee.

## Decisions Made

- The Web slice was proven first as a tracer, then the five remaining targets were expanded only after the automated verify passed.
- Linux is not represented as built: the matrix cites the recorded `exit 1` and missing bundle from `docs/TEST-RESULTS.md` while still labeling the target toolchain-gated UAT.
- Desktop minimum size uses native runner hooks only; no `window_manager`/`window_size` dependency was added, avoiding the package-legitimacy gate.
- macOS and Windows runner file names are presented as expected names to verify after `flutter create`, because the committed folders are marker-only here.
- The no-hard-cap copy is preserved verbatim rather than paraphrased; a blunt "no hard $0 cap" claim is explicitly denied.

## Deviations from Plan

None - plan executed exactly as written. No Rule 1-4 deviation was required. No new package was installed and no app source file was modified.

## Issues Encountered

- The plan's Task 2 `fails_when` phrase about desktop-section placement is ambiguous; the `<action>` and `<acceptance_criteria>` both require the 840×600 statement **before** the desktop build steps, so the statement was placed at the top of §4 (line 83) ahead of all fenced desktop build commands (lines 90/107/115) and the matrix rows remain in §3. This is a wording clarification, not a scope change.
- Execution ran as a sequential executor on the configured main working tree (`branching_strategy: none`, `SEQUENTIAL=true` per orchestrator dispatch). The protected-default-branch self-guard targets worktree drift and does not apply to this deliberate `master` commit flow; commits were made on `master` with hooks enabled, consistent with the 05-01 and 05-02 precedent.
- An untracked Phase 4 artifact (`.planning/phases/04-feature-verticals-live-class-exams-admin/04-10-PLAN.md`) was present before this plan and left untouched as out of scope.
- TDD was not applicable: the plan is `type: execute`, `workflow.tdd_mode` is false, and no task carries `tdd="true"`; no RED/GREEN cycle was fabricated.

## Known Stubs

- `docs/BUILD.md:135` — `PLACEHOLDER_PINNED_SDK_VERSION` and `PLACEHOLDER_*` Firebase values are the deliberate, documented no-credentials contract, not an implementation stub. The SW pin is substituted only from a verified FlutterFire value by an operator (pre-existing WINDOWS.md entry 22).
- `docs/BUILD.md:126-131` — the four PWA icon binaries remain operator-supplied and absent from the checkout (pre-existing WINDOWS.md entry 23); installability is gated on them and recorded as UAT.
- `docs/BUILD.md:149` — `npx lighthouse` was not run here (no Chrome binary); recorded as operator UAT and added to WINDOWS.md entry 34.
- The Task 1 and Task 3 `<human-check>` items are consolidated as end-of-phase operator UAT (WINDOWS.md entry 35); they do not block this documentation-only plan.

## Threat Flags

None. No new network endpoint, auth path, file access pattern or schema change was introduced — the only modified file is documentation, and every threat in the plan's register (T-05-07, T-05-08, T-05-09, T-05-SC) is mitigated in the doc text and asserted by grep gates.

## User Setup Required

None - no external service configuration was required. No credentials were used or generated.

## Next Phase Readiness

- Phase 5 now has 3/3 summaries; the build doc is ready for `/gsd-verify-work` operator UAT covering the end-of-phase human-checks, PWA installability and toolchain-gated builds.
- PLAT-01 and PLAT-05 are documented with honest verification status; Web is proven here, Linux is recorded as a scaffold gate, and the remaining four targets plus PWA audit stay operator UAT.
- No new package was installed; any future install still requires the package-legitimacy gate.

---
*Phase: 05-rules-final-build-docs-tests*
*Completed: 2026-11-28*

## Self-Check: PASSED

- `docs/BUILD.md` and `05-03-SUMMARY.md` verified present on disk.
- All three task commits verified as ancestors of HEAD (`53f7e4b`, `e0508bd`, `ddf96dd`).
- Measured commit count from `gsd-plan-head-before-05-03` is 3, matching `actuals.commits: 3`; `plan_head_before` / `plan_head_after` recorded above.
- Plan-level gates re-run: `840×600` = 1, `toolchain-gated UAT` = 6, `PLACEHOLDER` = 4, `npx lighthouse` = 2, `flutter build ` = 15, `budget alert is NOT a spend cap` = 2 — all above the required thresholds.
- Acceptance criteria re-checked: eight sections in fixed order; seven matrix rows with exact commands; six limitation rows; three universal footnotes; 840×600 statement at line 83 before all fenced desktop build steps (90/107/115); no app, functions, scripts or rules file modified; no deletions in any task commit.
- Stub scan: only intentional documented placeholders/UAT items (recorded in Known Stubs and WINDOWS.md entries 22/23/34/35); no unrun `<automated>` verify.
