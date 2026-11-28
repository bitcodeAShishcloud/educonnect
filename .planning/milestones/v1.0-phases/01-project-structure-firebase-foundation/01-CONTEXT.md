# Phase 1: Project Structure & Firebase Foundation - Context

**Gathered:** 2026-11-24
**Status:** Ready for planning

<domain>
## Phase Boundary

Create the `/app` Flutter and `/functions` Node.js source scaffolds, Firebase CLI/emulator configuration with placeholder-only credentials, a fail-closed draft of the five-collection Firestore rules, a merge-safe custom-claims setup script, and reproducible setup/billing documentation. This phase delivers the ready scaffold and honest setup contract; it does not implement product features, real Firebase credentials, final security rules, or live deployments.

</domain>

<decisions>
## Implementation Decisions

### the agent's Discretion

All implementation choices are at the agent's discretion — this is a pure infrastructure phase. Existing plans already encode the concrete file paths, pinned manifests, rules posture, and documentation structure, and have passed plan verification.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets

- Greenfield repository; no application code or established app patterns exist yet.
- Project-level research in `.planning/research/` provides the verified stack and platform constraints.
- Four verified Phase 1 plans exist in the phase directory and are the executable source of truth.

### Established Patterns

- `/app` is the Flutter package root; `/functions` is the Node.js package root.
- Firebase configuration and security drafts use `demo-educonnect` and `PLACEHOLDER_*` values; no real credentials are committed.
- Verification uses runnable Node/npm/shell assertions because Flutter, Dart, and `firebase-tools` are not installed in this environment.

### Integration Points

- Phase 2 consumes the `functions/` scaffold and the draft rules/claims model.
- Phase 3 consumes the `app/` scaffold and placeholder `firebase_options.dart`.
- Phase 5 finalizes the draft rules and platform build/test matrix.

</code_context>

<specifics>
## Specific Ideas

No specific requirements beyond the Phase 1 roadmap, research, requirements, and existing verified plans. Keep placeholders and human verification gates explicit; do not imply a hard $0 spend cap.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within Phase 1 scope. Real Firebase project creation, credential injection, live deployment, final rules, and product features are intentionally deferred to their designated phases or operator actions.

</deferred>
