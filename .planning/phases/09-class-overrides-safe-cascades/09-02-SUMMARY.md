---
phase: 09-class-overrides-safe-cascades
plan: 02
subsystem: api
tags: [firebase-functions, firestore, class-archive, cascade, audit, fcm, composite-indexes]

requires:
  - phase: 09-class-overrides-safe-cascades
    provides: "09-01 claim+drain helper (runBoundedDrain), notifier seam, archived-class guard in reassign/membership"
  - phase: 08-class-lifecycle-and-teacher-controls
    provides: cancelMeeting/closeExam transition shapes, attempt-first exam authorization
provides:
  - "classService.archiveClass(actor, classId, notifierOverride): claim transaction + bounded drain, returns {class_id, archived, claimed, meetings_cancelled, exams_closed}"
  - "POST /api/admin/classes/:classId/archive and the DELETE alias (never deletes); class.delete emission retired"
  - "CLASS_ARCHIVED 409 guards inside createMeeting, createExam and publishExam transactions"
  - "class.archive audit code + SUMMARY_KEYS; class-archived notification kind in all three maps"
  - "firestore.indexes.json composites meetings(class_id,status) and exams(class_id,status)"
affects: [09-03 Flutter archive UI and Dart mirrors, phase-10 broadcasts, phase-11 adversarial review]

actuals:
  tokens: 17714
  tasks: 3
  commits: 5
plan_head_before: f71010f5564e06917dfa82132087b700bfb96ed7
plan_head_after: 902897f39356d0b54d19f9285126ebeddf6116dc

tech-stack:
  added: []
  patterns:
    - "Claim-once archive: one transaction flips an additive marker and co-writes the single audit entry; only the winner drains and notifies"
    - "Bounded drain re-checks each document's status inside the pass transaction, so a concurrently transitioned document contributes nothing"
    - "Publish re-reads the exam's class inside its claim transaction: a concurrent archive aborts the publish via conflict retry"

key-files:
  created:
    - functions/test/class-archive.test.js
  modified:
    - functions/src/services/classService.js
    - functions/src/services/firestoreService.js
    - functions/src/services/meetingService.js
    - functions/src/services/examService.js
    - functions/src/services/notificationService.js
    - functions/src/services/auditService.js
    - functions/src/constants/auditActions.js
    - functions/src/routes/adminRoutes.js
    - firestore.indexes.json
    - functions/test/adminRoutes.test.js
    - functions/test/admin-audit.test.js
    - functions/test/exam-close.test.js
    - functions/test/integration/class-overrides.integration.test.js

key-decisions:
  - "[Phase 9]: Archive is a claim-once soft transition: archived_at/archived_by are additive, teacher_id/student_ids are never cleared, and no class, exam, submission, draft, attempt or result is ever deleted"
  - "[Phase 9]: Only the claim winner drains; per-pass class.cascade entries carry {meetings_cancelled, exams_closed, exams_transferred:0} as summaries, never duplicate claims, and pushes run post-commit winner-only"
  - "[Phase 9]: DELETE /classes/:classId is a legacy alias for archiveClass with no deleted flag; class.delete stays in the audit enum for history but is no longer emitted"
  - "[Phase 9]: publishExam re-reads the exam's class inside the same transaction before its single write, while the already-published no-op returns before that read so post-publication archives do not change its 200 behavior"

patterns-established:
  - "Pattern: additive archive marker means every existing reader treats an absent marker as active"
  - "Pattern: a test fake serializes transactions to model Firestore's contention retry, making concurrent-claim proofs deterministic"

requirements-completed: [CLAS-03, CLAS-01, CLAS-02]

coverage:
  - id: D1
    description: "Admin archives a class end-to-end: scheduled meetings cancelled, published exams closed, drafts/history/ongoing meetings and all submissions, drafts and attempts preserved, class document survives with the marker, exactly one class.archive entry and one notification set; repeat is a claimed-false no-op"
    requirement: CLAS-03
    verification:
      - kind: unit
        ref: "functions/test/class-archive.test.js#archiveClass claims the class, cancels scheduled meetings, closes published exams and preserves drafts, history and results"
        status: pass
      - kind: unit
        ref: "functions/test/class-archive.test.js#a repeat archive is a claimed-false no-op with no audit row and no push"
        status: pass
      - kind: integration
        ref: "functions/test/integration/class-overrides.integration.test.js#archive: POST archive claims the class, cancels its scheduled meeting, closes its published exam and keeps the class document"
        status: pass
    human_judgment: false
  - id: D2
    description: "Every mutation path on an archived class refuses 409 CLASS_ARCHIVED inside its service transaction (create meeting for teacher and admin on-behalf, create exam, publish a draft, membership edit, reassign) with zero writes, while repeat archive stays 200, member reads keep working and a live attempt still submits after the cascade closed its exam"
    requirement: CLAS-01
    verification:
      - kind: unit
        ref: "functions/test/class-archive.test.js#createMeeting refuses an archived class with 409 CLASS_ARCHIVED for the owning teacher and an admin on-behalf, writing nothing"
        status: pass
      - kind: unit
        ref: "functions/test/class-archive.test.js#createExam refuses an archived class with 409 CLASS_ARCHIVED and writes nothing"
        status: pass
      - kind: unit
        ref: "functions/test/class-archive.test.js#publishExam refuses a draft in an archived class but keeps the already-published no-op"
        status: pass
      - kind: integration
        ref: "functions/test/integration/class-overrides.integration.test.js#archived class: mutations refused 409 CLASS_ARCHIVED, repeat archive 200, member reads and attempt finishes keep working"
        status: pass
    human_judgment: false
    rationale: "CLAS-02's membership guard is the same integration scenario (PATCH refused on an archived class); it was shipped in 09-01 and is re-verified here through the API."
  - id: D3
    description: "Archive at 120/120 scale and repeated concurrently is exactly-once: zero orphan scheduled meetings or published exams, one class.archive entry, one class-archived notification set, preserved siblings; the legacy DELETE returns the archive shape and the class stays listed"
    requirement: CLAS-03
    verification:
      - kind: unit
        ref: "functions/test/class-archive.test.js#120 scheduled meetings and 120 published exams drain fully with zero orphans and preserved siblings"
        status: pass
      - kind: unit
        ref: "functions/test/class-archive.test.js#two concurrent archives produce exactly one claim, one audit row and one notification set; a third is a no-op"
        status: pass
      - kind: integration
        ref: "functions/test/integration/class-overrides.integration.test.js#archive at 120/120 scale with concurrent repeats: zero orphans, one claim, one notification set, legacy DELETE archives"
        status: pass
    human_judgment: false

duration: 20min
completed: 2026-12-13
status: complete
---

# Phase 9 Plan 02: Class Archive & Safe Cascades Summary

**Archive-instead-of-delete: a claim-once marker transaction plus a bounded drain that cancels scheduled meetings and closes published exams while every submission, draft, attempt and result is preserved byte-for-byte, and every later write path refuses archived classes with 409 CLASS_ARCHIVED.**

## Performance

- **Duration:** 20 min
- **Started:** 2026-12-13T04:32:00Z (approx.)
- **Completed:** 2026-12-13T04:51:55Z
- **Tasks:** 3
- **Files modified:** 14 (1 created, 13 modified)

## Accomplishments
- `archiveClass` in `classService.js` reuses the 09-01 bounded drain: the claim transaction flips `archived_at`/`archived_by` and co-writes the single `class.archive` entry; the winner's drain cancels only `scheduled` meetings and closes only `published` exams with server timestamps, one `class.cascade` summary per productive pass, and post-commit secret-free pushes (`meeting-cancelled` per meeting, `class-archived` to students and to the teacher).
- The hard delete is retired: `DELETE /api/admin/classes/:classId` is now an archive alias with no `deleted` flag, `deleteClass` is removed from `firestoreService`, `class.delete` is no longer emitted (the enum constant stays for history), and the class document always survives with its members and ownership intact.
- Archived classes are read-only at the service layer: `createMeeting`, `createExam` and `publishExam` refuse 409 `CLASS_ARCHIVED` inside their transactions (publish re-reads the class in the same transaction so a concurrent archive aborts it), while reads, repeat archive and recorded-attempt finishes keep working.
- Composite indexes `meetings(class_id,status)` and `exams(class_id,status)` land with the queries that need them, plus a parsing unit assertion on `firestore.indexes.json`.
- Exactly-once proven at scale: 120 scheduled meetings and 120 published exams drain across bounded passes with zero orphans and one notification set; two concurrent POSTs plus a legacy DELETE produce exactly one claim and one `class.archive` row.

## Task Commits

Each task was committed atomically (TDD RED → GREEN):

1. **Task 1 (tracer): End-to-end archive claim + cascade** - `57235d6` (test) → `8f54e54` (feat)
2. **Task 2: Archived-class 409 guards** - `81bc830` (test) → `d73e2a4` (feat)
3. **Task 3: Scale + concurrent proof** - `902897f` (test only; unexpected GREEN, see TDD Gate Compliance)

**Plan metadata:** committed separately after SUMMARY/STATE updates (docs).

## Files Created/Modified
- `functions/src/services/classService.js` - `archiveClass`, `pushClassArchived`; exported alongside `reassignClass`
- `functions/src/services/firestoreService.js` - bare `deleteClass` removed (classes are archived, never deleted)
- `functions/src/routes/adminRoutes.js` - `POST /classes/:classId/archive`; DELETE body replaced by the archive alias
- `functions/src/services/meetingService.js` - archived guard after the class-exists read in `createMeeting`
- `functions/src/services/examService.js` - archived guards in `createExam` and in `publishExam`'s transaction before its single write
- `functions/src/services/notificationService.js` - `class-archived` kind in the whitelist and both per-kind field maps ([kind, classId])
- `functions/src/services/auditService.js` - `class.archive` SUMMARY_KEYS row ([class_id])
- `functions/src/constants/auditActions.js` - `CLASS_ARCHIVE: 'class.archive'` (CLASS_DELETE kept)
- `firestore.indexes.json` - meetings and exams `class_id ASC, status ASC` composites
- `functions/test/class-archive.test.js` - 9 tests: claim/cascade/preservation, repeat, 404, index declaration, three guards, 120/120 drain, concurrent claim
- `functions/test/integration/class-overrides.integration.test.js` - 3 new emulator scenarios (happy path, guards, scale/concurrency/legacy DELETE)
- `functions/test/adminRoutes.test.js` - DELETE alias contract + query-capable fake
- `functions/test/admin-audit.test.js` - DELETE mutation asserts the `class.archive` claim entry
- `functions/test/exam-close.test.js` - fixture seeds the owning class now that publish reads it

## TDD Gate Compliance

- **Task 1 RED:** `archiveClass` undefined and both composites absent; the DELETE route test failed on the archive shape (TAP recorded in `.gsd/tdd-evidence/09-02/red-task1.json`), and the emulator run failed only the new archive scenario (2 pre-existing scenarios passed). GREEN `8f54e54`; all 4 unit tests and all 3 integration scenarios pass.
- **Task 2 RED:** the three guard tests failed with "Missing expected rejection." against pre-guard source (guards set aside and re-applied; TAP in `red-task2.json`). GREEN `d73e2a4`; 7/7 unit, 4/4 emulator scenarios.
- **Task 3 (proof task): unexpected GREEN.** The scale, concurrent-claim and legacy-DELETE proofs passed on first execution because task 1's claim/drain already satisfies them; the plan says "fix classService only if the claim reads are not fully inside the transaction", and they are. No production change was made or fabricated; the tests were committed as `902897f`. Recorded in `.gsd/tdd-evidence/09-02/task3-unexpected-green.json`.
- `tdd_mode` is false in this project's config, so the strict RED classifier (`gsd_run check tdd-red-evidence`) was unavailable in this environment; RED reports are recorded verbatim with a semantic assessment rather than a machine verdict.

## Decisions Made
- Reused `runBoundedDrain` and the `pushMeetingCancelled` helper unchanged; archive adds only its own claim/read/apply/push callbacks, so reassign and archive cannot drift.
- The archive drain's exam filter is `class_id + status == published` (not scoped by teacher): unlike a transfer, a close changes the status, so the filter drains naturally.
- Guard placement: creation guards run before ownership branches (an admin on-behalf gets the same 409 as the owner); the publish guard runs after the status checks and before the single write, while the already-published no-op returns before the class read.
- The unit fake serializes transactions to model Firestore's contention retry, which is what makes the concurrent-claim proof assert a single winner deterministically.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Existing DELETE class tests asserted the retired hard delete**
- **Found during:** Task 1 (GREEN verification, full unit suite)
- **Issue:** `adminRoutes.test.js` expected `{class_id, deleted: true}` and a removed document; `admin-audit.test.js` expected a `class.delete` audit row. Both contradict the locked archive semantics.
- **Fix:** adminRoutes now expects the archive shape with the surviving marked document and the 200 claimed-false repeat; admin-audit's DELETE mutation asserts the `class.archive` claim entry.
- **Files modified:** functions/test/adminRoutes.test.js, functions/test/admin-audit.test.js
- **Verification:** `npm --prefix functions test` (233/233)
- **Committed in:** `8f54e54`

**2. [Rule 1 - Bug] exam-close fixture lacked the class document publish now reads**
- **Found during:** Task 2 (full unit suite after adding the publish guard)
- **Issue:** `publishExam` now re-reads the exam's class in-transaction, and the exam-close fake seeded `classes: {}`, so two publish tests failed with 404 NOT_FOUND.
- **Fix:** seeded the owning class document in the shared fixture.
- **Files modified:** functions/test/exam-close.test.js
- **Verification:** `npm --prefix functions test` (233/233)
- **Committed in:** `d73e2a4`

---

**Total deviations:** 2 auto-fixed (2 Rule 1)
**Impact on plan:** Both updates were forced by the plan's own contract changes; no scope creep.

## Issues Encountered
- The first Task 2 RED commit omitted the local `expectApiError` helper, so its RED run failed on a ReferenceError (invalid RED). The helper was added, the guard edits were temporarily set aside and re-applied, and RED was re-captured with the valid "Missing expected rejection." evidence; the RED commit was amended to include the helper.
- Task 3 produced no legitimate RED (proof task, see TDD Gate Compliance). No implementation change was needed.

## Verification
- Unit (plan targets): `node --test functions/test/class-archive.test.js functions/test/class-reassign.test.js functions/test/class-membership.test.js functions/test/adminRoutes.test.js` - 26/26 pass.
- Full unit suite: `npm --prefix functions test` - 233/233 pass.
- Integration: `emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/class-overrides.integration.test.js"` - 5/5 pass (3 new scenarios).
- Acceptance greps: `CLASS_ARCHIVED` in meetingService (1) and examService (2); `class_id` composites in firestore.indexes.json (2+).
- Stub scan over created/modified files: no TODO/FIXME/placeholder stubs (only the standard emulator `fake-api-key` harness comment).

## User Setup Required

Operator handoff (cannot run here - no credentials):
- Deploy the two new composites with `firebase deploy --only firestore:indexes`. The emulator cannot prove index existence, so the unit test only asserts the declarations in `firestore.indexes.json`.

## Next Phase Readiness
- 09-03 can build the Flutter archive/reassign dialogs against the shipped response shapes and mirror `class.archive`/`class-archived` in Dart.
- The archive marker is additive, so existing Dart readers treat an absent marker as active until 09-03 renders it.
- CLAS-01/CLAS-02/CLAS-03 stay open in REQUIREMENTS.md until all plans sharing them complete (09-03 is the last).

---

*Phase: 09-class-overrides-safe-cascades*
*Completed: 2026-12-13*

## Self-Check: PASSED

- All created files exist on disk; all 5 task commits are ancestors of HEAD (`f71010f..902897f` = 5).
- Unit: 233/233 full functions suite. Emulator: 5/5 integration scenarios.
