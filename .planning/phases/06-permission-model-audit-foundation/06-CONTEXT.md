# Phase 6: Permission Model & Audit Foundation - Context

**Gathered:** 2026-12-12
**Status:** Ready for planning

<domain>
## Phase Boundary

Per-teacher permission flags enforced server-side plus the append-only audit log foundation: permission read/write middleware, admin permission management UI, teacher disabled-action UX, audit writes on privileged actions, audit browse API and screen, and fail-closed rules for both new collections. Later phases consume this foundation for on-behalf actions, cancel/unpublish, class overrides, broadcasts and hardening.

</domain>

<decisions>
## Implementation Decisions

### User-resolved
- [Permission storage] Q: "Where do teacher permissions live?" → Selected: "Firestore `users/{uid}.permissions` read fresh on every privileged request; keep `role` as the only custom claim." **Reversibility:** costly — persisted data model and every privileged route depends on it; user-approved.
- [Migration] Existing teachers are blocked at rollout (decided during milestone definition) — implement as default-deny (`permission === true` required), so no data migration write is needed.
- [Retention] Audit entries expire after 180 days (Firestore TTL).
- [Class delete] Archive, preserve results (later phase, recorded here for consistency).

### Decided autonomously
- [Audit read path] Q: "How do admins read the audit log?" → Selected: "Admin-only API projection with pagination and filters; rules deny all client access" (reversible: client and one route).
- [Audit write path] Q: "When is an audit entry written?" → Selected: "In the same Firestore transaction/batch as the mutation where possible; notification sends stay post-commit" (reversible: service internals).
- [Middleware] Q: "Where is permission enforced?" → Selected: "`authorizePrivileged` re-reads `users/{uid}` per request and attaches `{uid, role, permissions}`; `requirePermission(name)` gates teacher routes with `=== true`; admins bypass" (reversible: middleware only).
- [Last-admin guard] Q: "Protect admin role management?" → Selected: "Reject demoting/deleting the last remaining admin" (reversible: one check).
- [Teacher UX] Q: "How does a blocked teacher learn why?" → Selected: "Affected actions disabled with tooltip/semantics label; no banner" (matches milestone decision).
- [Permission UI] Q: "Admin control shape?" → Selected: "Material switches per teacher row in one admin permission screen" (reversible: UI only).

### Research Open Questions (resolved autonomously)
- [Gate set] Q: "What does `scheduleClasses` gate?" → Selected: "Creating a meeting and starting it; ending a live class is never gated (a revoked teacher can always end class); joining stays open so blocked teachers can still attend admin-scheduled classes" (reversible: middleware wiring).
- [Audit breadth] Q: "Which actions are audited in this phase?" → Selected: "All new permission and claims actions plus every existing admin route mutation (users, classes, product assignment); later phases add their own actions through the same service" (reversible: additive calls).
- [Audit filters] Q: "Filter/index strategy?" → Selected: "Filters on actor, action, target and date range; cursor pagination via `startAfter`; composite indexes declared in `firestore.indexes.json` and unit-tested because the emulator ignores missing indexes" (reversible: indexes list).
- [TOKEN_STALE] Q: "How does the client react to a stale token?" → Selected: "Force one `getIdToken(true)` refresh and retry; if still stale show the fixed client message" (reversible: client handler).
- [Actor label] Q: "How is the actor displayed?" → Selected: "Store `actor_uid` plus a denormalized `actor_label` (email) at write time; no joins, immutable history" (reversible: one field).

### the agent's Discretion

Internal file layout, audit schema field names beyond the required actor/action/target/summary/outcome/timestamp, filter set details, and test organization.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `functions/src/middleware.js` (`authenticate`, `requireRole`), `claimsService.js`, error envelope.
- Admin router with users/classes routes; Firestore services with injectable seams.
- Flutter `ApiClient` (bearer), `RoleRouter`, `AdaptiveShell`, admin screens pattern, `AdminDashboard` sections.
- `firestore.rules` fail-closed posture; users self-update limited to `fcm_tokens`.
- v1.1 research: `.planning/research/v1.1-SUMMARY.md`, `v1.1-STACK.md`, `v1.1-ARCHITECTURE.md`, `v1.1-PITFALLS.md`.

### Established Patterns
- Server authority; client untrusted; Admin SDK bypasses rules.
- Exact pins, placeholder config, emulator-first tests.
- Flutter 3.50.1 at `/home/oncehuman/flutter-350/bin/flutter`; emulator harness available.

### Integration Points
- Later phases call `requirePermission` and the audit service; Phase 11 re-verifies adversarial properties.

</code_context>

<specifics>
## Specific Ideas

No extras beyond the roadmap success criteria. Keep blocked default and no stale-claim window.

</specifics>

<deferred>
## Deferred Ideas

- Reason field per permission change, audit export, claims mirror, per-class permissions (Future Requirements in REQUIREMENTS.md).

</deferred>
