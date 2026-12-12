# Phase 8: Exam Continuity & Cancel/Unpublish - Context

**Gathered:** 2026-12-12
**Status:** Ready for planning

<domain>
## Phase Boundary

Make cancellation safe: admin can cancel any meeting (new `cancelled` status, join gate) and close/unpublish any exam while students who already started can finish and be graded, via server-written exam attempt records. Revoking a teacher's permission also cancels their scheduled meetings, unpublishes not-started exams, and leaves in-progress attempts finishable. Soft transitions only; nothing is deleted. Class overrides and broadcasts are later phases.

</domain>

<decisions>
## Implementation Decisions

### User-resolved
- [Meeting status] Q: "How is a canceled meeting represented?" → Selected: "Add `cancelled` to the meeting status enum; join route refuses it with clear copy." **Reversibility:** costly — persisted status consumed by client and server; user-approved.
- [Attempt authority] Q: "How is an in-progress attempt proven?" → Selected: "Server-written `exam_attempts/{examId_uid}` with `started_at` and a deadline snapshot; a closed exam still accepts submission from a recorded attempt." **Reversibility:** costly — new collection and rules; user-approved.
- [Revoke cascade] Q: "What happens to scheduled meetings on revoke?" → Selected: "Cancel scheduled meetings; a class already ongoing is not force-ended." **Reversibility:** costly — mutates many documents; user-approved.

### Decided autonomously
- [Attempt creation] Q: "When is an attempt recorded?" → Selected: "On the first successful student exam fetch inside the window (transactional upsert, idempotent by examId_uid)" (reversible: one write path).
- [Closed acceptance] Q: "How does a closed exam accept submissions?" → Selected: "A submission is accepted when an attempt exists and now <= attempt deadline (start+duration+60s server time), even if the exam is closed; marks are still computed server-side" (reversible: one predicate).
- [Cancel push] Q: "Do students get notified of a cancellation?" → Selected: "Yes, one `meeting-cancelled` notification kind to the class via the existing service" (reversible: one trigger).
- [Revoke implementation] Q: "Where does the cascade run?" → Selected: "Inside the permission PATCH transaction plus bounded follow-up batches for meetings/exams, with one audit entry summarizing counts" (reversible: service internals).
- [Join gate] Q: "What does the join route return for a cancelled meeting?" Q → Selected: "409 MEETING_CANCELLED with no room name or join URL" (reversible: one response).
- [Rules] Q: "Client access to attempt records?" → Selected: "Admin-SDK only; students reach their attempt through the exam API, never direct reads" (reversible: rules block).

### Research Open Questions (resolved)
- [A1 Deadline] Q: "What is the attempt deadline?" → Selected: "attempt.started_at + exam.duration_minutes + 60s server time" (user-confirmed). **Reversibility:** costly — affects acceptance of submitted answers; user-approved.
- [Resume after close] Q: "Can an attempt holder re-open a closed exam?" → Selected: "Yes to read their sanitized questions and autosave until the attempt deadline; no new attempts can start after close" (reversible: one predicate).
- [Ongoing meeting cancel] Q: "Does cancel affect an ongoing meeting?" → Selected: "No force-end; admin cancel applies to scheduled meetings, consistent with the locked revoke decision" (reversible: scope check).
- [Close surface] Q: "Unpublish vs close?" → Selected: "One admin 'close' action sets `closed`; the revoke cascade sends no-attempt exams back to `draft` and closes exams with attempts" (reversible: status mapping).
- [Cascade audit] Q: "Where is the cascade audit entry?" → Selected: "`permission.update` entry in the transaction, plus one `permission.cascade` summary entry with counts after the cascade" (reversible: constants).

### the agent's Discretion

Internal file layout, batching size, test organization, and exact copy strings (within approved UI-SPEC tokens for the small banners).

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- Phase 6/7: `authorizePrivileged`, `requirePermission`, `permissionService`, `auditService.runAuditedTransaction`, on-behalf context, claim-pattern transactions.
- `examService.js`: `getExamForStudent`, `saveDraft`, `submitExam` with server-time window and idempotent `${examId}_${uid}` submissions.
- `meetingService.js`: `getJoinInfo`, `setStatus`, `projectMeetingMetadata`, notification service.
- `exam_drafts` collection + owner-only rule; `notification_events`; audit log.
- UI: student attempt screen with server offset; admin on-behalf/audit screens.

### Established Patterns
- Server authority; soft state transitions; claim transactions; audit co-writes; post-commit notifications.
- Flutter 3.50.1 and emulator harness available.

### Integration Points
- Phase 9 (class delete cascade) reuses the cancel/close primitives; Phase 11 re-verifies.

</code_context>

<specifics>
## Specific Ideas

Keep the no-recording and best-effort moderator notices. A cancelled meeting must never leak its room secret.

</specifics>

<deferred>
## Deferred Ideas

Re-publish a closed exam and rich exam types remain future requirements.

</deferred>
