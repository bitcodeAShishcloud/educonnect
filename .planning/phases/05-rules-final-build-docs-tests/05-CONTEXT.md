# Phase 5: Rules Final, Build Docs & Tests - Context

**Gathered:** 2026-11-28
**Status:** Ready for planning

<domain>
## Phase Boundary

Finalize the Firestore security contract (including teacher roster reads), prove it with adversarial emulator tests, write per-platform build/run documentation with desktop minimum window size, and run the available test/build matrix (Web/Linux here; Android/iOS/Windows/macOS toolchain-gated UAT). No new product features.

</domain>

<decisions>
## Implementation Decisions

### User-resolved
- [Teacher roster rules] Q: "Finalize the teacher roster-read TODO?" → Selected: "Teachers read only their assigned classes and their students under rules; all other sensitive collections stay Admin-SDK-only." **Reversibility:** costly — security contract; user-approved. Must be covered by adversarial emulator tests.
- [Build matrix] Q: "How to handle six targets with only Web/Linux tooling?" → Selected: "Document exact commands for all six; actually build Web and Linux here where possible; record Android/iOS/Windows/macOS as toolchain-gated UAT." **Reversibility:** cheap — docs and CI steps.

### Decided autonomously
- [Adversarial harness] Q: "Which harness for malicious-student tests?" → Selected: "Extend the existing `@firebase/rules-unit-testing` scratch harness used in Phase 1/4, with demo project and no credentials" — cheap to change: test-only.
- [PWA audit] Q: "How to audit the PWA?" → Selected: "Use `npx lighthouse` if a Chrome binary is available; otherwise document the audit as operator UAT with the exact command" — cheap to change: one command.
- [Test matrix] Q: "What counts as green here?" → Selected: "Node unit suite, Flutter analyze/test/web build, rules structural + adversarial emulator suites, and Linux desktop build if dependencies permit" — cheap to change: CI config.

### Research Open Questions (resolved)
- [Roster reads] Q: "What does teacher roster read mean?" → Selected: "Teacher reads only classes where `teacher_id == uid`; student UIDs come from `student_ids`; individual `users/{uid}` docs stay owner/admin-only." **Reversibility:** costly — security contract; user-approved. No schema change.
- [Linux toolchain] Q: "Install CMake + ninja to unblock Linux build?" → Selected: "Yes — install build tools via pacman so the Linux target is actually verified here; no new app dependencies." — cheap to change: environment only.
- [Adversarial harness] Q: "Where does the rewritten harness live?" → Selected: "Track a credential-free copy in `scripts/` so fresh checkouts can run the adversarial suite; the `/tmp` scratch harness remains disposable" — cheap to change: test file only.

### the agent's Discretion

Internal doc layout and test-file organization are at the agent's discretion within the locked security contract and build matrix.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `firestore.rules` already fail-closed: exams/meetings/submissions Admin-SDK-only, exam_drafts owner-read/no write, notification_events recipient-read/no write, users self-update limited to fcm_tokens + roleUnchanged.
- `scripts/test-firestore-rules.test.js` structural guard (8/8) and emulator harness in `/tmp/opencode/gsd-rules-test` with `@firebase/rules-unit-testing`.
- Verification evidence docs for Phases 1–4; `docs/SETUP.md`, `docs/BILLING.md`, `04-USER-SETUP.md` hold operator steps.
- Flutter 3.50.1 at `/home/oncehuman/flutter-350/bin/flutter` builds Web successfully.

### Established Patterns
- No real credentials; `demo-educonnect` placeholders only.
- Server authority for roles/grades/room secrets; rules never expose answer keys.
- Verification before claims; honest deferred UAT.

### Integration Points
- Phase 5 closes the milestone; lifecycle audit → complete → cleanup follows.

</code_context>

<specifics>
## Specific Ideas

Keep the no-hard-cap billing caveat visible in final docs. Desktop min window size must be explicit in build docs.

</specifics>

<deferred>
## Deferred Ideas

Android/iOS/Windows/macOS builds and device-level Jitsi/push smoke tests remain operator UAT; native desktop push and notification center remain out of scope.

</deferred>
