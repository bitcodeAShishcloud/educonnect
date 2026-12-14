---
phase: 09-class-overrides-safe-cascades
plan: 01
subsystem: api
tags: [firebase-functions, firestore, class-reassign, membership-deltas, audit, fcm]

requires:
  - phase: 08-class-lifecycle-and-teacher-controls
    provides: bounded revoke-cascade drain pattern, attempt-first exam gates, meeting-cancel primitive semantics
provides:
  - "functions/src/services/classService.js: reassignClass claim+drain (only teacher-change path), shared bounded drain helper, notifier seam"
  - "POST /api/admin/classes/:classId/reassign behind the admin mount with per-teacher secret-free notifications"
  - "Remove-capable patchClassInTransaction over batch_name/add_student_ids/remove_student_ids with live student validation"
  - "Audit codes class.reassign, class.cascade, class.students with SUMMARY_KEYS rows; teacher-reassigned notification kind"
affects: [09-02 archive cascade and guards, 09-03 Flutter override dialogs and mirrors, phase-11 adversarial review]

actuals:
  tokens: 18183
  tasks: 3
  commits: 6
plan_head_before: 9ed4aa9fe20c187357fa9b202e6ac8574d9711cb
plan_head_after: 6664560a8ec5fbcc2d0e1f4eca8d42193230e8ad
commits: 6

tech-stack:
  added: []
  patterns:
    - "Claim transaction + bounded drain passes (LIMIT+1 truncation probe, per-pass cascade audit summary, post-commit secret-free pushes)"
    - "Delta membership computed against the fresh transaction read with an audit factory receiving transaction-computed counts"

key-files:
  created:
    - functions/src/services/classService.js
    - functions/test/class-reassign.test.js
    - functions/test/class-membership.test.js
    - functions/test/integration/class-overrides.integration.test.js
  modified:
    - functions/src/services/firestoreService.js
    - functions/src/services/auditService.js
    - functions/src/constants/auditActions.js
    - functions/src/services/notificationService.js
    - functions/src/routes/adminRoutes.js
    - functions/test/adminRoutes.test.js

key-decisions:
  - "[Phase 9]: Reassignment lives in classService as a claim+drain and is the only teacher-change path: scheduled meetings cancelled, draft/published exams transfer, closed exams stay as history, ongoing meetings untouched, old teacher loses access through the existing class-keyed gates"
  - "[Phase 9]: The reassign exam drain is scoped to the old teacher as well as live status — transferred exams keep draft/published status, so a status-only filter would re-read them on every pass and never terminate"
  - "[Phase 9]: Membership edits are add/remove deltas computed in one transaction with live student validation; audit counts report only actual changes; recorded attempts remain finishable after removal because attempt-first gates are untouched"

patterns-established:
  - "Pattern: shared runBoundedDrain in classService (readPass/applyPass/onPassCommitted callbacks) reused by the 09-02 archive cascade"
  - "Pattern: patchClassInTransaction accepts a prebuilt audit entry or an audit factory called with transaction-computed counts"

requirements-completed: [CLAS-01, CLAS-02]

coverage:
  - id: D1
    description: "Admin reassigns a class teacher end-to-end: scheduled meetings cancelled, draft/published exams transferred, closed exams and ongoing meetings untouched, both teachers notified once, exactly one class.reassign audit row; old teacher denied on the next emulator request and new teacher publishes the transferred draft"
    requirement: CLAS-01
    verification:
      - kind: unit
        ref: "functions/test/class-reassign.test.js#reassignClass flips the class, cancels the scheduled meeting, transfers live exams and notifies both teachers"
        status: pass
      - kind: unit
        ref: "functions/test/class-reassign.test.js#120 scheduled meetings and 120 live exams drain fully across bounded passes"
        status: pass
      - kind: integration
        ref: "functions/test/integration/class-overrides.integration.test.js#reassign: old teacher refused on join/create/results, new teacher publishes the transferred draft, teacher token gets 403 on the route"
        status: pass
    human_judgment: false
  - id: D2
    description: "Admin adds/removes students via validated one-transaction deltas; unknown/wrong-role adds refused pre-write; a removed student with a recorded attempt still autosaves/submits with server marks while a removed non-holder is refused and creates no attempt"
    requirement: CLAS-02
    verification:
      - kind: unit
        ref: "functions/test/class-membership.test.js#removing a student actually shrinks student_ids and audits only actual counts"
        status: pass
      - kind: integration
        ref: "functions/test/integration/class-overrides.integration.test.js#removed attempt holder autosaves and submits with server marks; removed non-holder is refused and creates no attempt"
        status: pass
    human_judgment: false

duration: 5min
completed: 2026-12-13
status: complete
---

# Phase 9 Plan 01: Class Overrides Backend (Reassign + Membership) Summary

**Teacher reassignment as a claim+drain cascade and remove-capable membership deltas — both admin-only, validated against live user docs, audited exactly once, with attempt continuity proven in the emulator.**

## Performance

- **Duration:** 5 min
- **Started:** 2026-12-13T04:21:17Z
- **Completed:** 2026-12-13T04:26:13Z
- **Tasks:** 3
- **Files modified:** 10

## Accomplishments
- `reassignClass` claim transaction flips `classes.teacher_id` with the `class.reassign` audit row (before/after from transaction reads), then a bounded drain cancels scheduled meetings and transfers draft/published exams with per-pass `class.cascade` summaries; closed exams and ongoing meetings are provably untouched.
- Fail-closed validation: missing class 404, missing target 404 `TARGET_NOT_FOUND`, wrong-role target 422 `INVALID_TEACHER_ID`, archived 409 `CLASS_ARCHIVED`, same-teacher idempotent no-op (zero writes/audits/pushes) — each leaving stores unchanged.
- 120-meeting/120-exam drain completes across bounded passes with exact totals and exactly-once teacher pushes; emulator proves the old teacher is refused (403) on join, create-meeting, create-exam and results on the very next request while the new teacher publishes the transferred draft, and a teacher token gets 403 on the reassign route.
- `patchClassInTransaction` rewritten over `batch_name`/`add_student_ids`/`remove_student_ids`: fresh-read deltas, added-uid validation before any write, overlap 422, archived 409, actual-change counts in the `class.students` summary; generic PATCH rejects `teacher_id`/`student_ids` with 422 `INVALID_FIELD`.
- Emulator continuity proof: a student removed mid-attempt still autosaves and submits with server-computed marks (5), while a removed student without an attempt is refused 403 and no `exam_attempts` document is created.

## Task Commits

Each task was committed atomically (TDD RED → GREEN):

1. **Task 1 (tracer): End-to-end reassignment** - `019470d` (test) → `9db5e2a` (feat)
2. **Task 2: Validation, no-op, scale drain, old-teacher denial** - `50c38e9` (test) → `bde9b45` (fix)
3. **Task 3: Remove-capable membership transaction** - `67f2a36` (test) → `6664560` (feat)

**Plan metadata:** committed separately after SUMMARY/STATE updates (docs).

## Files Created/Modified
- `functions/src/services/classService.js` - `reassignClass`, shared `runBoundedDrain`, notifier seam, `CASCADE_LIMIT`/`MAX_CASCADE_PASSES`
- `functions/src/services/firestoreService.js` - remove-capable delta `patchClassInTransaction` (audit factory support)
- `functions/src/routes/adminRoutes.js` - `POST /classes/:classId/reassign`; delta PATCH contract (`CLASS_MUTABLE_FIELDS` without `teacher_id`/`student_ids`)
- `functions/src/constants/auditActions.js` - `CLASS_REASSIGN`, `CLASS_CASCADE`, `CLASS_STUDENTS`
- `functions/src/services/auditService.js` - SUMMARY_KEYS rows for the three class actions
- `functions/src/services/notificationService.js` - `teacher-reassigned` kind in whitelist + both per-kind field maps ([kind, classId])
- `functions/test/class-reassign.test.js` - tracer happy path, validation/no-op cases, 120/120 drain
- `functions/test/class-membership.test.js` - removal/delta-order/no-op-count/validation/archived/invalid-field cases
- `functions/test/integration/class-overrides.integration.test.js` - emulator reassign denial + publish, removal attempt continuity
- `functions/test/adminRoutes.test.js` - existing PATCH merge test moved to the `add_student_ids` contract (see Deviations)

## TDD Gate Compliance

All three tasks ran RED → GREEN with machine-validated RED evidence (`gsd_run check tdd-red-evidence` → `RED_EVIDENCE_OK` for each task's record in `.gsd/tdd-evidence/09-01/`):

- **Task 1 RED:** `reassignClass flips the class...` failed on the planned assertion (service absent, guarded require) → GREEN `9db5e2a`. Tracer feedback gate: unit verify re-run passed (automated-only verify, `human_verify_mode: end-of-phase`) — expanded without a checkpoint; the integration half of the tracer verify landed with Task 2 as sequenced by the plan.
- **Task 2 RED:** `120 scheduled meetings and 120 live exams drain fully...` failed semantically — `meetings_cancelled` hit 50000 (the `MAX_CASCADE_PASSES` bound) because transferred exams stayed in the drain filter — → GREEN `bde9b45` (committed as `fix` because it corrects Task 1 code; plan-level `feat(09-01)` commits descend from RED commits).
- **Task 3 RED:** `removing a student actually shrinks student_ids...` failed against the union-only implementation (9 of 10 membership tests red) → GREEN `6664560`.

## Decisions Made
- Exam drain scoped by `teacher_id == oldTeacherId` in both the read filter and the per-document guard (see Deviations) — the only reading under which the plan's drain terminates while matching the locked transfer scope.
- `patchClassInTransaction` keeps its `(classId, patch, auditEntry)` signature but also accepts an audit factory receiving transaction-computed counts; the route uses the factory so `class.students` summaries report actual changes. Prebuilt-entry callers remain compatible.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Reassign exam drain never terminated at scale**
- **Found during:** Task 2 (120/120 bounded-drain test, RED)
- **Issue:** Transferred exams keep `draft`/`published` status, so the plan-literal status-only drain filter re-read the same exams on every follow-up pass: totals ran to the 50,000 safety bound instead of draining. The plan's transfer semantics (live exams of the old teacher) require the old-teacher scope.
- **Fix:** Added `teacher_id == oldTeacherId` to the exams read filter and the per-document apply guard in `classService.js`.
- **Files modified:** functions/src/services/classService.js
- **Verification:** `node --test functions/test/class-reassign.test.js` (7/7) and full `npm --prefix functions test` (226/226)
- **Committed in:** `bde9b45`

**2. [Rule 1 - Bug] Existing PATCH merge test used the retired union contract**
- **Found during:** Task 3 (membership rewrite planning)
- **Issue:** `functions/test/adminRoutes.test.js` drove `PATCH /classes/:id` with `{student_ids: [...]}` (now correctly 422). The plan listed `firestoreService.test.js` patch cases to update, but that file has no patch cases — the contract lived in `adminRoutes.test.js`.
- **Fix:** Moved the concurrent-merge test to `{add_student_ids: ['s3']}` and seeded the student user doc the new validation requires.
- **Files modified:** functions/test/adminRoutes.test.js
- **Verification:** `node --test functions/test/adminRoutes.test.js` passes within the 226-test suite
- **Committed in:** `67f2a36` (RED) with the contract implemented in `6664560`

---

**Total deviations:** 2 auto-fixed (2 Rule 1)
**Impact on plan:** Both fixes were necessary for correctness (drain termination; test contract). No scope creep — archive, indexes, and Flutter mirrors remain with 09-02/09-03 as planned.

## Issues Encountered
- None beyond the deviations above. Emulator runs passed on first execution for both integration scenarios. No packages were installed (existing `firebase-tools@15.37.0` via npx for the emulator harness only, per the plan's verify commands).

## Verification

- Unit (plan targets): `node --test functions/test/class-reassign.test.js functions/test/class-membership.test.js functions/test/firestoreService.test.js` — 21/21 pass.
- Full unit suite: `npm --prefix functions test` — 226/226 pass.
- Integration: `emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/class-overrides.integration.test.js"` — 2/2 pass.
- Acceptance greps: `class.reassign` in auditActions (1), `teacher-reassigned` in notificationService (3), `add_student_ids` in adminRoutes (6) — all at/above plan thresholds.
- Stub scan over created/modified files: no TODO/FIXME/placeholder stubs (the only hit is the standard emulator `fake-api-key` harness comment shared by all integration files).

## User Setup Required

None - no external service configuration required.

## Threat Flags

None. All new surface (reassign route, delta PATCH) lives inside the existing admin mount and was covered by the plan threat register (T-09-01..T-09-06 mitigations implemented and emulator-asserted).

## Next Phase Readiness
- 09-02 can build `archiveClass` on the shared `runBoundedDrain` in classService and add the `CLASS_ARCHIVED` creation guards + composite indexes.
- 09-03 mirrors `class.reassign`/`class.students`/`class.cascade` audit codes and the `teacher-reassigned` desktop event in Dart (the existing Dart mirror test asserts containment, so it stays green until then).
- CLAS-01/CLAS-02 remain shared with 09-02/09-03 in REQUIREMENTS.md until those plans complete (shared-ID gate).

---
*Phase: 09-class-overrides-safe-cascades*
*Completed: 2026-12-13*

## Self-Check: PASSED

- All created files exist on disk; all 6 task commits are ancestors of HEAD.
- Unit: 21/21 plan-target tests, 226/226 full functions suite. Emulator: 2/2 integration scenarios.
