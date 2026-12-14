# Phase 9: Class Overrides & Safe Cascades - Context

**Gathered:** 2026-12-13
**Status:** Ready for planning

<domain>
## Phase Boundary

Admin class management powers on the shipped foundation: reassign a class's teacher, add or remove students, and delete/archive a class with an idempotent cascade that cancels its meetings, closes its exams, and preserves all submissions and results. Builds on Phase 8's cancel/close primitives; broadcasts (Phase 10) and hardening (Phase 11) are later.

</domain>

<decisions>
## Implementation Decisions

### User-resolved
- [Reassign effect] Q: "What happens to the old teacher's items on reassignment?" → Selected: "Old teacher's scheduled meetings cancel and unpublished exams transfer to the new teacher; in-progress attempts stay finishable; old teacher loses all access to the class." **Reversibility:** costly — mutates many documents; user-approved.
- [Student removal] Q: "What happens to a removed student's in-progress attempt?" → Selected: "A recorded attempt may still finish and be graded until its deadline; no new access is granted." **Reversibility:** costly — enrollment semantics; user-approved.
- [Class delete] (from milestone definition) Archive, never hard-delete results: meetings cancelled, exams closed, submissions/results preserved.

### Decided autonomously
- [Reassign policy] Q: "Who can be the new teacher?" → Selected: "Any user with role teacher (validated server-side); audited with before/after" (reversible: one validation).
- [Membership edits] Q: "How are students added/removed?" → Selected: "Single transaction rewrites `student_ids`; in-progress attempts are never corrupted because authorization uses the recorded attempt" (reversible: one service).
- [Cascade idempotency] Q: "How is repeat delete safe?" → Selected: "Claim-style transaction: first caller claims the class archive, follow-up passes drain bounded batches; exactly one audit entry and one notification set" (reversible: service internals).
- [Closed class] Q: "What happens when an archived class is touched?" → Selected: "Archived classes are read-only for members; meeting/exam creation is refused server-side" (reversible: guards).

### Research Open Questions (resolved)
- [Transfer scope] Q: "Which exams transfer on reassign?" → Selected: "Draft and published exams transfer to the new teacher; `closed` exams stay with the old teacher as history." **Reversibility:** costly — ownership fields on many docs; user-approved.
- [Archived drafts] Q: "Archived class ke draft exams ka kya?" → Selected: "Leave them `draft` (they never become visible); only published exams close on archive" (reversible: one status rule).
- [Route shapes] Q: "Archive vs delete routes?" → Selected: "Replace the DELETE route with archive/idempotent claim semantics; existing clients tolerate the idempotent repeat" (reversible: route layer).
- [Student validation] Q: "Validate added students?" → Selected: "Added UIDs must exist with role student; unknown or wrong-role UIDs are refused before any write" (reversible: one check).
- [class.delete audit] Q: "Keep emitting class.delete?" → Selected: "Retire its emission in favor of the archive action; keep the enum constant for history" (reversible: one code path).

### the agent's Discretion

Internal file layout, batching, and test organization within the above constraints.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- Phase 8: `cancelMeeting` primitive, `closeExam`/`unpublishExam`, attempt records, join gate, revoke cascade pattern (draining batches), four mirrors.
- Phase 6: `authorizePrivileged`, `requirePermission`, audit service.
- Existing `patchClassInTransaction` (union-only) in `firestoreService.js` — needs a remove-capable rewrite.
- Admin screens (classes, users, permissions, audit) and shared widgets.

### Established Patterns
- Server authority; soft transitions; claim transactions; post-commit notifications; emulator-first tests.
- Rules: meetings/exams/submissions/exam_attempts deny-all; classes membership-scoped after Phase 5.

### Integration Points
- Phase 10 broadcasts reuse notification service; Phase 11 re-verifies adversarially.

</code_context>

<specifics>
## Specific Ideas

No extras beyond success criteria. Removed students keep their recorded results visible to teachers/admins.

</specifics>

<deferred>
## Deferred Ideas

Hard delete of results (explicitly out of scope), per-class permissions (future).

</deferred>
