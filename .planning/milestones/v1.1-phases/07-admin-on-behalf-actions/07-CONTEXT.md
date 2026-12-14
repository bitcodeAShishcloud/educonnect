# Phase 7: Admin-on-Behalf Actions - Context

**Gathered:** 2026-12-12
**Status:** Ready for planning

<domain>
## Phase Boundary

Admin can perform any teacher's core actions with explicit attribution: schedule/end meetings, create/publish/close exams, view all submissions and results, and every on-behalf action is audited with both actor and target. Builds on Phase 6's permission middleware and audit service. Does not include cancel/unpublish cascades (Phase 8), class overrides (Phase 9), or broadcasts (Phase 10).

</domain>

<decisions>
## Implementation Decisions

### User-resolved (from milestone definition)
- [Ownership] Admin is the actor, the selected teacher is the target: created meetings/exams carry `teacher_id` = target teacher; audit records `actor_uid` = admin and `on_behalf_of` = teacher. **Reversibility:** costly — persisted ownership fields; user-approved.

### Decided autonomously
- [Permission bypass] Q: "Does the target teacher's permission flags gate admin actions?" → Selected: "No — admin bypasses; the action is audited as on-behalf" (reversible: one middleware condition).
- [UI selection] Q: "How does admin choose the teacher?" → Selected: "A teacher picker in the meeting/exam forms plus a persistent 'Acting as <teacher>' indicator" (reversible: UI only).
- [Results scope] Q: "What does BHLF-03 show?" → Selected: "Read-only results across all teachers, filterable by class/exam" (reversible: UI/route projection).
- [Exam close] Q: "What does 'close an exam' mean here?" → Selected: "Set the exam to closed status using the lifecycle introduced for continuity (draft → published → closed); detailed attempt handling lands in Phase 8" (reversible: status enum).
- [Audit action] Q: "Audit shape?" → Selected: "`meeting.create`, `meeting.status`, `exam.create`, `exam.publish`, `exam.close` entries with `on_behalf_of` and no extra PII" (reversible: constants).

### Research Open Questions (resolved autonomously)
- [Audit scope] Q: "Audit teacher self-actions too?" → Selected: "On-behalf actions only in Phase 7; teacher self-actions keep their current behavior" (reversible: additive audit calls).
- [Exam close safety] Q: "How to close an exam without breaking in-progress attempts?" → Selected: "Reject close with 409 while the exam's server window is open; Phase 8 replaces this with attempt-safe continuity" (reversible: one guard).
- [Close attribution] Q: "Store closed_by on the exam?" → Selected: "No new field — the audit entry carries actor and on-behalf attribution" (reversible: schema addition later).
- [Admin forms] Q: "Share teacher forms or build dedicated admin screens?" → Selected: "Reuse the teacher form widgets inside an admin wrapper that adds the teacher picker and acting-as indicator" (reversible: UI organization).
- [Audit filter] Q: "Add on_behalf_of filter/index now?" → Selected: "Display the field in audit rows now; filtering is deferred to a future requirement" (reversible: filter addition later).

### the agent's Discretion

Internal file layout, form widget decomposition, and test organization.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- Phase 6: `authorizePrivileged`, `requirePermission`, `permissionService`, `auditService` (`runAuditedTransaction`), admin permission screen patterns, `ApiClient`, `callerProvider`.
- Existing teacher routes/services for meetings and exams (create, status, publish, results).
- `firestore.rules`: meetings/exams Admin-SDK-only; audit_logs deny-all.
- UI tokens from approved 04/06 UI-SPECs.

### Established Patterns
- Server authority; Admin SDK writes; post-commit notifications.
- Flutter 3.50.1 available; emulator harness available.

### Integration Points
- Phase 8 consumes closed-status lifecycle; Phase 9 consumes ownership reassignment; Phase 11 re-verifies.

</code_context>

<specifics>
## Specific Ideas

Keep the acting-as indicator visible on every on-behalf screen. Never silently attribute an admin action to the teacher.

</specifics>

<deferred>
## Deferred Ideas

Exam attempt continuity, class overrides, announcements (later phases).

</deferred>
