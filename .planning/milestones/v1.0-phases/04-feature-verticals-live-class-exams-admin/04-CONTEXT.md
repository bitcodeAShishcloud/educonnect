# Phase 4: Feature Verticals — Live Class, Exams & Admin - Context

**Gathered:** 2026-11-27
**Status:** Ready for planning

<domain>
## Phase Boundary

Complete the three role-facing product verticals: Admin user/class/product management and monitoring; Teacher meeting scheduling, exam create/publish and results; Student class/product/meeting/exam home, in-app Jitsi joining, timed exam attempt with shuffle/countdown/auto-submit and immediate graded result. Includes the reusable `JitsiMeetingRoom` platform-strategy widget and end-to-end push triggers. Final rules hardening and six-target build docs remain Phase 5.

</domain>

<decisions>
## Implementation Decisions

### User-resolved
- [Exam autosave] Q: "How should answers survive crash/reconnect?" → Selected: "Server-written owner-only draft doc with incremental writes." **Reversibility:** costly — new collection and rule; user-approved. Exam submission grading remains server-authoritative.
- [Web Jitsi fallback] Q: "If the IFrame is blocked?" → Selected: "External-link fallback with clear copy and an 'Open in browser' action." **Reversibility:** cheap — one UI branch.

### Locked from earlier decisions
- Platform-strategy facade: `jitsi_meet_flutter_sdk` on Android/iOS; Jitsi IFrame API on Web; webview on macOS; external launch on Linux/Windows.
- Moderator controls are best-effort on public `meet.jit.si`; copy must state this honestly.
- Zero server-side video recording/storage; P2P only.
- Public route contract `/api/<role>/<resource>`; never trust client role/time/marks/answer keys.
- All three push triggers (product assigned, meeting created/started, exam published) use the Phase 2 notification service.
- Question shuffle is per-student deterrence only; server enforces window and grades.
- Exam countdown uses a server-time offset and resyncs on reconnect.

### Decided autonomously
- [Shuffle seed] Q: "How are questions shuffled?" → Selected: "Deterministic per-student seed derived from examId + uid so reconnect preserves order" — cheap to change: one helper.
- [Jitsi room widget] Q: "How are platform strategies organized?" → Selected: "One `JitsiMeetingRoom` widget delegating to platform facade classes" — cheap to change: internal structure only.
- [Results view] Q: "Where does the teacher see submissions?" → Selected: "Read-only results list from `/api/teacher/exams/:id/submissions`" — cheap to change: one screen.

### Research Open Questions (resolved autonomously — technical/scope choices)
- [Backend gaps G2/G3/G7/G8/G9] Q: "Who owns the missing routes/collections?" → Selected: "Phase 4 owns them additively: product-assigned push, exam list projections, server-written draft autosave, meeting-start PATCH and status push." **Reversibility:** costly — additive public routes and one collection; already implied by the locked brief and user-approved autosave decision. No new checkpoint.
- [auto_submitted] Q: "How is auto-submit represented?" → Selected: "Client sends a non-authoritative `autoSubmitted` hint; server copies it to `auto_submitted` only after validating the time window" — cheap to change: one field.
- [Exam list projection] Q: "What fields does the exam list return?" → Selected: "Metadata only (exam_id, class_id, title, start_time, duration, total_marks, status) — no questions or answer key" — cheap to change: one projection.
- [Mobile hand-raise] Q: "How is hand-raise done on mobile?" → Selected: "Use the Jitsi SDK's native meeting UI where available; otherwise document as best-effort, no custom native control invented" — cheap to change: UI copy only.
- [Dashboard labels] Q: "How to represent the three counters?" → Selected: "Relabel to 'Total users / Total meetings / Total exams' using existing bounded count endpoint; no new routes" — cheap to change: copy only.
- [UI-SPEC status] Q: "Is the design contract final?" → Selected: "Yes — 04-UI-SPEC.md verified APPROVED with all 7 dimensions PASS" — resolved.

### the agent's Discretion

Internal widget decomposition and test structure are at the agent's discretion within the approved UI-SPEC (to be generated for this phase) and the locked server contract.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- Phase 2 backend routes: `/api/admin/*`, `/api/teacher/*`, `/api/student/*`, `/api/meetings/*`, `/api/exams/*`; sanitized `getExamForStudent`; server grading; notification events.
- Phase 3 client: auth gate, role router, adaptive shell, three dashboards with content-only bodies, FCM lifecycle, desktop fallback.
- Approved concepts from `03-UI-SPEC.md`: Material 3, 8-point spacing, #0D47A1 accent, explicit copy/state coverage — reuse tokens.

### Established Patterns
- Client reads non-sensitive data under rules; all authority server-side.
- Source-level verification with Node/shell; Flutter 3.50.1 available at `/home/oncehuman/flutter-350/bin/flutter`.
- No real credentials; `demo-educonnect` placeholders only.

### Integration Points
- Phase 5 finalizes rules, build docs and adversarial tests.
- Push events already persisted to `notification_events` by Phase 3 backend change.

</code_context>

<specifics>
## Specific Ideas

No extra specifics beyond the locked brief. Keep best-effort moderator and no-recording copy visible in the Jitsi UI.

</specifics>

<deferred>
## Deferred Ideas

Self-hosted Jitsi, real moderator guarantees, rich exam types, native desktop push, payments and AI proctoring stay out of scope.

</deferred>
