# Phase 11: Hardening & Adversarial Verification - Context

**Gathered:** 2026-12-14
**Status:** Ready for planning

<domain>
## Phase Boundary

Prove the shipped admin control plane safe under adversarial use and retries, and close the milestone release gate: cross-phase adversarial emulator scenarios (revoked teacher denied, demoted admin rejected, started-after-close submit, cancelled-meeting join denial, audit immutability, audience isolation, last-admin removal), forced transaction-retry idempotency proofs, a documented free-tier quota estimate, and a full-suite run. No new product features; any defect found is fixed minimally with regression tests.

</domain>

<decisions>
## Implementation Decisions

### Decided autonomously
- [Harness] Q: "How are adversarial scenarios executed?" → Selected: "Extend the tracked credential-free emulator harness in scripts/ with one scenario file per suite, one file per fresh emulator run" (reversible: test organization).
- [Retry proof] Q: "How is exactly-one push/audit proven?" → Selected: "Fake-Firestore forced-retry hooks at the transaction seam plus emulator repeat-call assertions" (reversible: test seam).
- [Quota estimate] Q: "What gets documented?" → Selected: "Per-operation Firestore reads/writes, FCM sends, and a worked example at 100 users / 10 teachers / 1 admin, mapped against the documented Spark/Blaze free quota" (reversible: documentation).
- [UI contract] Q: "What UI surface does this phase own?" → Selected: "None added; documentation surfaces only (quota estimate in BUILD/TEST docs)" (reversible: docs).

### Research Open Questions (resolved autonomously)
- [IN-01/IN-03 inclusion] Q: "Include the two known audit-cursor defects?" → Selected: "Yes — fix both minimally with regression tests (document-id cursor orderBy mirror; crafted-cursor → 422)" (reversible: one-line fixes).
- [Quota doc home] Q: "BUILD.md or BILLING.md?" → Selected: "A dedicated quota section in `docs/BUILD.md` with the per-operation table and 100/10/1 worked example; BILLING.md keeps the caveat" (reversible: docs).
- [Contention proof] Q: "Force true concurrent-transaction contention?" → Selected: "Keep fake-retry + emulator repeat-call proofs and record true contention as an operator UAT residual" (reversible: test seam).

### the agent's Discretion

Scenario decomposition, test file layout, and documentation structure.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- Tracking adversarial harness (`scripts/test-firestore-rules.adversarial.test.js`, 86 checks), per-suite emulator integration files, fake-retry hooks in unit seams.
- Phases 6–10 services: permission middleware + TOKEN_STALE, audit service, on-behalf context, exam attempts, cascade drains, announcement fan-out + rate limits.
- Suites: Functions 275/275, root Node 18/18, Flutter 309/309 (baselines as of Phase 10 close).

### Established Patterns
- One integration file per fresh emulator session; documented commands and exit codes in docs/TEST-RESULTS.md.
- No real credentials; demo-educonnect only.

### Integration Points
- Milestone lifecycle (audit → complete → cleanup) follows this phase.

</code_context>

<specifics>
## Specific Ideas

Every roadmap success criterion maps to a named, runnable proof. Failures found during hardening are fixed with regression tests, not documented away.

</specifics>

<deferred>
## Deferred Ideas

None — this is the release gate.

</deferred>
