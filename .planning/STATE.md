---
gsd_state_version: "1.0"
milestone: v1.1
milestone_name: Admin Control Center (In Progress)
current_phase: 11
current_phase_name: Hardening & Adversarial Verification
status: verifying
stopped_at: Completed 11-03-PLAN.md
last_updated: "2026-12-14T12:29:57.896Z"
last_activity: 2026-12-14
last_activity_desc: Phase 11 execution started
state_head: 27f5fb752179246648f866fcb30e13875278c615
progress:
  total_phases: 6
  completed_phases: 5
  total_plans: 22
  completed_plans: 22
  percent: 83
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-12-11)

**Core value:** A teacher can run a live class and an exam for their students, and every student can join and be graded, on any device, without the platform costing a cent to operate.
**Current focus:** Phase 11 — Hardening & Adversarial Verification

## Current Position

Phase: 11 (Hardening & Adversarial Verification) — EXECUTING
Plan: 3 of 3
Status: Phase complete — ready for verification
Last activity: 2026-12-14 — Phase 11 execution started

Progress: [████████░░] 83%

## Performance Metrics

**Velocity:** v1.0 shipped 26 plans across 5 phases (archived). v1.1 has no completed plans yet.
**Per-Plan Metrics:**

| Plan | Duration | Tasks | Files |
|------|----------|-------|-------|
| Phase 06 P01 | 51min | 3 tasks | 26 files |
| Phase 6 P2 | 17min | 3 tasks | 11 files |
| Phase 6 P3 | 17min | 3 tasks | 10 files |
| Phase 6 P4 | 16min | 2 tasks | 6 files |
| Phase 07 P01 | 55min | 3 tasks | 11 files |
| Phase 07 P02 | 15min | 3 tasks | 13 files |
| Phase 07 P03 | 19min | 2 tasks | 10 files |
| Phase 7 P04 | 42min | 3 tasks | 9 files |
| Phase 08 P01 | 21min | 3 tasks | 11 files |
| Phase 08 P02 | 12min | 3 tasks | 9 files |
| Phase 08 P03 | 10min | 3 tasks | 8 files |
| Phase 8 P04 | 10min | 3 tasks | 10 files |
| Phase 09 P01 | 5min | 3 tasks | 10 files |
| Phase 09 P02 | 20min | 3 tasks | 14 files |
| Phase 09 P03 | 23min | 3 tasks | 10 files |
| Phase 10 P01 | 21min | 3 tasks | 8 files |
| Phase 10 P02 | 26min | 3 tasks | 8 files |
| Phase 10 P03 | 15min | 3 tasks | 15 files |
| Phase 10 P04 | 30min | 3 tasks | 5 files |
| Phase 11 P01 | 9min | 3 tasks | 8 files |
| Phase 11 P02 | 4min | 3 tasks | 4 files |
| Phase 11 P03 | 512min | 3 tasks | 2 files |

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table. Carry-forward context relevant to v1.1:

- The client is untrusted: every privileged write goes through the single Gen 2 Express app; Firestore rules gate only direct reads.
- No real Firebase credentials in this environment: develop against the emulator suite on demo-educonnect.
- Desktop has no native FCM; the documented only-while-open local-notification fallback stays honest.
- v1.1 research: teacher permissions live in Firestore (`users.permissions`) and are re-read per request, never cached in custom claims (claims lag; revocation must be instant).
- [Phase 06]: Permission summary safety is centralized in auditService with a per-action allow-list; actor_label is denormalized from the fresh caller profile email at write time
- [Phase 06]: Audit cursor is opaque base64url of created_at millis + document id over created_at desc, so pagination ties are unambiguous
- [Phase 6]: Delete commits document+audit before the credential (fail-closed orphan); role changes write users.role before the claim
- [Phase 6]: Audit equality filters are accepted only in AUDIT_FILTER_SHAPES combinations; the same constant drives the index-coverage test
- [Phase 6]: The Flutter caller is a default-deny server projection (callerProvider) invalidated on 403 and on resume; a missing/loading caller denies
- [Phase 6]: TOKEN_STALE forces exactly one refresh and one retry, then fixed copy; 403 copy is keyed by status code, never the server message
- [Phase 6]: A permission toggle layers an override over the server projection, locks only its row, and restores the exact pre-toggle map on failure
- [Phase 6]: Audit filters are staged until applied; from/to serialize to the start/end of the picked days and cursor pages de-duplicate by entry id
- [Phase 7]: On-behalf ownership is always written to the selected teacher; audit `on_behalf_of` is derived from the subject document, never the request body
- [Phase 7]: On-behalf status uses a transaction claim; a repeat transition returns 200 with no second audit row or push
- [Phase 7]: Admin mutations on /teacher without an on-behalf target are deliberately 422 INVALID_TEACHER_ID; admin reads there stay 200
- [Phase 7]: Exam close is a server-window-guarded lifecycle transition (draft → published → closed) storing closed_at only; a repeat close is a 200 no-op
- [Phase 7]: Exam metadata exposes teacherId (non-secret owner uid) so admin on-behalf lists can group by the selected teacher
- [Phase 7]: Exam publish audits only the admin on-behalf path and notifies only the transaction claim winner
- [Phase 7]: on_behalf_of is projected by the audit API, rendered once as a chip, excluded from the flattened summary and inserted into the semantics phrase after the actor
- [Phase 7]: All results reads the existing admin branches and reveals 25-row chunks client-side (the submissions route has no server cursor); filters are value-equal family keys applied only on Apply filters
- [Phase 7]: AuditActionCodes mirrors the Node constants and a Dart test parses the Node file so drift fails a test
- [Phase 7]: The acting-as picker is local selection state only; on-behalf requests keep the admin token and name teacher_id, with controls gated on caller.role == admin (A-06/A-07)
- [Phase 7]: Teacher and admin surfaces share MeetingComposer and ExamComposer with per-surface key sets; a draft guard drives the switch-teacher confirmation (A-09)
- [Phase 8]: exam_attempts/{examId_uid} is server-written once on the first in-window fetch; started_at and deadline (start + duration + 60s) are never re-stamped
- [Phase 8]: A live attempt is the mid-exam authorization fact for fetch/save/submit even after close; an expired attempt falls back to the legacy gates and persists nothing
- [Phase 8]: Close is always allowed and exactly-once; unpublish to draft is refused 409 EXAM_HAS_ATTEMPTS while any attempt exists
- [Phase 8]: cancelMeeting is a dedicated terminal transition; the teacher PATCH path (which notifies with the room secret) is never reused for cancellation
- [Phase 8]: A cancelled meeting is terminal: the join route returns 409 MEETING_CANCELLED with no room field after membership, and setStatus refuses every transition out of it
- [Phase 8]: MEETING_STATUSES is the persisted enum while LOCKED_STATUSES stays the teacher-settable list, so PATCH still rejects cancelled with 422
- [Phase 8]: The cancellation push and desktop event carry only kind/classId/meetingId; a repeat cancel is a no-op with exactly one push and one audit row
- [Phase 8]: Revoke cascade fires only on true->false inside the permission transaction: scheduled meetings cancelled, attempt-free published exams drafted, attempted exams closed; grants and repeated revokes write no cascade entry and send no push
- [Phase 8]: Cascade is bounded (50 per collection per pass, CASCADE_LIMIT+1 truncation probe, at most 10 follow-up passes) with one permission.cascade summary per productive pass and secret-free pushes only after each commit; setPermissions still returns the merged permissions map
- [Phase 8]: Composite indexes meetings(teacher_id,status) and exams(teacher_id,status) back the cascade equality queries
- [Phase 8]: Phase 8 client mirrors agree: cancelled chip, secret-free meeting-cancelled desktop copy (never reads joinUrl), student Join suppression with a distinct 409 MEETING_CANCELLED phase, and on-behalf Cancel/Unpublish controls that move chips only on confirmed responses
- [Phase 09]: [Phase 9]: Reassignment is a claim+drain in classService (only teacher-change path): scheduled meetings cancelled, draft/published exams transfer scoped to the old teacher, closed exams stay as history, ongoing meetings untouched; old teacher loses class access via existing gates
- [Phase 09]: [Phase 9]: Membership edits are add/remove deltas computed in one transaction with live student validation; class.students audits only actual counts; recorded attempts remain finishable after removal (attempt-first gates unchanged)
- [Phase 09]: [Phase 9]: Archive is a claim-once soft transition: additive archived_at/archived_by, teacher_id/student_ids never cleared, nothing deleted; only the claim winner drains (cancels scheduled meetings, closes published exams) and notifies students plus the teacher
- [Phase 09]: [Phase 9]: DELETE /classes/:classId is a legacy archive alias with no deleted flag; class.delete stays in the audit enum but is no longer emitted
- [Phase 09]: [Phase 9]: Archived classes refuse meeting/exam creation and publish inside their transactions with 409 CLASS_ARCHIVED; publish re-reads the class in-transaction while its already-published no-op returns before that read
- [Phase 09]: [Phase 9]: The Dart audit mirror follows the Node file order (reassign, cascade, students, archive); any non-null archived_at marks a class archived with defensive timestamp parsing
- [Phase 09]: [Phase 9]: Override dialogs render fixed status-keyed copy only (403 access, 404 target-gone in dialogs, generic action copy with Retry); cards re-render only from the reloaded server list under a screen-wide in-flight lock
- [Phase 10]: Phase 10-01: the request_id lookup is the first send-transaction read so a retry never resolves an audience, consumes a rate-limit slot or writes a row
- [Phase 10]: Phase 10-01: the fixed window resets at >= 60000 ms; the counter is read and written in the send transaction so the 5/min limit holds across instances
- [Phase 10]: Phase 10-01: send-path membership is read through the transaction; the estimate reuses the resolver untransacted because it is advisory, and everyone counts via one aggregation
- [Phase 10]: Phase 10-01: the everyone send stays NOT_IMPLEMENTED until 10-02; class/all delivery transports land with notifyUids/notifyTopic
- [Phase 10]: Phase 10-02: class/user delivery reuses the chunked notify path (one event document per at most 500 recipients); everyone is one topic send with a count() snapshot and recipient_uids []
- [Phase 10]: Phase 10-02: topic membership is server-managed for users/{caller.uid}.fcm_tokens only, chunked at 1000; an admin may unsubscribe but never subscribe, and failures degrade
- [Phase 10]: Phase 10-02: real FCM sends are bounded at 5s so a hanging credential lookup cannot defeat the post-commit delivery guard
- [Phase 10]: Phase 10-02: history cursor pages order explicitly by document id because startAfter carries two values
- [Phase 10]: Phase 10-03: announcements reads are recipient-scoped in rules with denied writes and rate_limits deny-all; the composite index backs the desktop global query
- [Phase 10]: Phase 10-03: the desktop announcements listener silent-seeds its first snapshot, keeps a seen set separate from event ids, and is enabled only for student/teacher roles so admins never receive the everyone surface
- [Phase 10]: Phase 10-03: topic sync is platform-branched (native, Web server route, desktop no-op) and failure-swallowing; signOut unsubscribes before FirebaseAuth sign-out
- [Phase 10]: Phase 10-04: the estimate family key is value-equal (audience, classId, uid); the client renders only the server integer and makes no request before a target exists
- [Phase 10]: Phase 10-04: the screen owns the request_id (first attempt, reused by Retry, cleared on success or any edit); an in-flight lock makes a double tap impossible
- [Phase 10]: Phase 10-04: send failures map in one status switch to fixed copy (TOKEN_STALE by code first), never the server message; 404 clears the target, 429 runs a UX-only countdown
- [Phase 10]: Phase 10-04: history pages merge by id and keep loaded entries on failure; an external picker clear bumps a KeyedSubtree epoch because DropdownButtonFormField keeps its own state
- [Phase 11]: 11-01: IN-01 audit cursor adds explicit descending document-id orderBy before pair startAfter (mirror of announcements); both cursor decoders cap millis at 253402300799999 -> typed 422
- [Phase 11]: 11-01: EXAM_HAS_ATTEMPTS fires only while published (unpublishExam status check precedes attempts); after close unpublish is 409 INVALID_STATUS
- [Phase 11]: 11-02: publish/archive/reassign forced-retry proofs pass with no production change — shipped claim-winner pattern already exactly-once; emulator repeat-calls assess sequential idempotency only, true contention remains operator UAT (A-11-05)
- [Phase 11]: 11-03: quota estimate lives in BUILD.md §10 (BILLING.md keeps the caveat, cross-linked unsoftened; BILLING.md unmodified); worked-example totals verified arithmetically (832 reads/day, 35 writes/day on stated busy-day inputs); TEST-RESULTS.md replaced in place with observed Phase 11 counts (Functions unit 278, rules harness 88 checks, 19 integration files/88 tests one fresh session each, Flutter 309) — gated targets incl. true contention (A-11-05) remain operator UAT

### Pending Todos

None yet.

### Blockers/Concerns

- Blaze budget alerts are not a hard cap; keep `maxInstances`, 256 MiB and emulator-first development.
- No Flutter/Dart toolchain in this environment: widget and UI verification is end-of-phase UAT.
- Research flags for v1.1: Phase 8's attempt-record schema must be validated against the real `examService.js` gates; Phase 10's broadcast transport (FCM topic vs chunked tokens) must be settled before implementation.
- Node 24 pinned for Functions (firebase-admin 14.5.1); verify on a Node 24 host.

## Deferred Items

Items acknowledged and deferred at milestone close, most recent first:

| Category | Item | Status | Deferred At | Milestone |
|----------|------|--------|-------------|-----------|
| uat_gaps | 01/01-UAT.md | testing (2 operator scenarios) | 2026-11-28 | v1.0 |
| uat_gaps | 03/03-UAT.md | testing (10 operator scenarios) | 2026-11-28 | v1.0 |

## Deferred Verification

| Phase | State | Resume |
|-------|-------|--------|
| *(none)* | | |

## Session Continuity

Last session: 2026-12-14T12:29:57.226Z
Stopped at: Completed 11-03-PLAN.md
Resume file: None

## Operator Next Steps

- Phase 10 plans are all executed; verify the phase (/gsd-verify-work 10) before starting Phase 11
