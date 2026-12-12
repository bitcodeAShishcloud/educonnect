---
gsd_state_version: "1.0"
milestone: v1.1
milestone_name: Admin Control Center (In Progress)
current_phase: 6
current_phase_name: Permission Model & Audit Foundation
status: executing
stopped_at: Completed 06-04-PLAN.md
last_updated: "2026-12-12T03:36:37.000Z"
last_activity: 2026-12-12
last_activity_desc: Phase 6 execution started
state_head: 312c35d558a99aba8c54b97be74768fec293a8b2
progress:
  total_phases: 6
  completed_phases: 0
  total_plans: 4
  completed_plans: 4
  percent: 0
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-12-11)

**Core value:** A teacher can run a live class and an exam for their students, and every student can join and be graded, on any device, without the platform costing a cent to operate.
**Current focus:** Phase 6 — Permission Model & Audit Foundation

## Current Position

Phase: 6 (Permission Model & Audit Foundation) — EXECUTING
Plan: 4 of 4 (all plans complete)
Status: All plans complete — ready for verification
Last activity: 2026-12-12 — completed 06-04 (admin permission and audit screens)

Progress: [░░░░░░░░░░] 0%

## Performance Metrics

**Velocity:** v1.0 shipped 26 plans across 5 phases (archived). v1.1 has no completed plans yet.
**Per-Plan Metrics:**

| Plan | Duration | Tasks | Files |
|------|----------|-------|-------|
| Phase 06 P01 | 51min | 3 tasks | 26 files |
| Phase 6 P2 | 17min | 3 tasks | 11 files |
| Phase 6 P3 | 17min | 3 tasks | 10 files |
| Phase 6 P4 | 16min | 2 tasks | 6 files |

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

Last session: 2026-12-12T03:36:37.000Z
Stopped at: Completed 06-04-PLAN.md
Resume file: None

## Operator Next Steps

- Plan the first v1.1 phase with /gsd-plan-phase 6
