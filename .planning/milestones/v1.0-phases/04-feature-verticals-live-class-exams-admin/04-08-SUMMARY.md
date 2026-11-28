---
phase: 04-feature-verticals-live-class-exams-admin
plan: 08
subsystem: student-exam-backend
tags: [firebase-functions, express, firestore-rules, exam-draft, autosave, rbac, answer-key-containment, server-time, tdd]
requires:
  - phase: 04-feature-verticals-live-class-exams-admin/04-06
    provides: "Field-by-field projectExamMetadata whitelist and the exam/section route discipline reused by the student list"
  - phase: 04-feature-verticals-live-class-exams-admin/04-07
    provides: "No-answer-key client discipline; the draft writer and countdown client are owned by Plan 09"
provides:
  - "GET /api/student/exams — published, enrollment-scoped metadata list with no questions or answer key"
  - "POST /api/exams/draft — server-written exam_drafts/examId_uid with only student_id, answers and a server timestamp"
  - "Owner-only exam_drafts read rule with no client write path"
  - "Non-authoritative autoSubmitted hint copied to auto_submitted only after the server window check"
  - "serverTime assertion locking the countdown offset contract for the Plan 09 client"
affects:
  - "04-09 Student exam surfaces — consumes this list, the draft route and the serverTime field; owns the client writer and offset countdown"
  - "Phase 5 final rules and adversarial ownership tests"
actuals:
  tokens: 5169
  tasks: 2
  commits: 4
tech-stack:
  added: []
  patterns:
    - "Two narrow Admin SDK queries (array-contains on classes + status on exams) instead of a composite index"
    - "Field-by-field NEW-object projection for every student-visible exam payload"
    - "Deterministic examId_uid document id with server-only writes and owner-pinned client reads"
    - "Strict-boolean client hint copied after validation, never an authority input"
key-files:
  created:
    - functions/test/exam-draft.test.js
  modified:
    - functions/src/routes/studentRoutes.js
    - functions/src/routes/examRoutes.js
    - functions/src/services/examService.js
    - firestore.rules
    - scripts/test-firestore-rules.test.js
    - .planning/phases/04-feature-verticals-live-class-exams-admin/04-USER-SETUP.md
key-decisions:
  - "The student list reuses projectExamMetadata field by field; both the status query and an in-memory published filter gate the list, and enrollment comes from classes.student_ids for the verified uid (D-06, T-04-18)"
  - "saveDraft re-checks published status and enrollment on every write and stores only student_id, whitelisted answers and FieldValue.serverTimestamp() at examId_uid; the Admin SDK is the sole writer (D-01, T-04-17)"
  - "The answers map is projected against server-held question ids and option counts, so marks, answer keys and arbitrary fields cannot be smuggled into a draft (Rule 2 hardening)"
  - "autoSubmitted must be exactly the boolean true; it is copied after the window check passes, never feeds marks or the deadline, and a replayed submission is never rewritten (T-04-19)"
  - "exam_drafts read is pinned to isOwner(resource.data.student_id) and every client write is denied; no catch-all and no unconditional allow were introduced"
  - "No composite index was added: the client reads a draft by document id examId_uid, not by array-contains plus orderBy"
patterns-established:
  - "Injectable Firestore/clock fakes with recorded writes prove deterministic ids and zero writes on 403 without an emulator or credentials"
  - "TAP RED evidence machine-validated with RED_EVIDENCE_OK before every GREEN commit"
requirements-completed: [STUD-01, STUD-03, EXAM-04]
coverage:
  - id: D1
    description: "GET /api/student/exams returns only published exams for classes the verified uid is enrolled in, with a seven-field metadata whitelist and no questions or answer key"
    requirement: STUD-01
    verification:
      - kind: integration
        ref: "functions/test/exam-draft.test.js#GET /student/exams returns only published exams for enrolled classes with no answer key"
        status: pass
    human_judgment: false
  - id: D2
    description: "POST /api/exams/draft writes one deterministic exam_drafts/examId_uid document with only student_id, answers and a server timestamp; repeated saves overwrite that document"
    requirement: STUD-03
    verification:
      - kind: integration
        ref: "functions/test/exam-draft.test.js#POST /exams/draft writes exam_drafts/examId_uid with owner, answers and a server timestamp; repeats overwrite the same doc"
        status: pass
    human_judgment: false
  - id: D3
    description: "A draft request for an exam the uid is not enrolled in returns 403 and writes nothing"
    requirement: STUD-03
    verification:
      - kind: integration
        ref: "functions/test/exam-draft.test.js#POST /exams/draft for an exam the uid is not enrolled in returns 403 and writes nothing"
        status: pass
    human_judgment: false
  - id: D4
    description: "A strict-boolean autoSubmitted hint is copied to auto_submitted only after the window check and never changes marks, the deadline or a replayed grade"
    requirement: STUD-03
    verification:
      - kind: integration
        ref: "functions/test/exam-draft.test.js#autoSubmitted is copied to auto_submitted only after the window check and never changes marks"
        status: pass
      - kind: integration
        ref: "functions/test/exam-draft.test.js#an autoSubmitted hint cannot open the exam window early"
        status: pass
      - kind: integration
        ref: "functions/test/exam-draft.test.js#a non-boolean autoSubmitted hint is treated as false"
        status: pass
    human_judgment: false
  - id: D5
    description: "exam_drafts allows a read only to the owning student and no client write path; the five existing collection guards and fail-closed default survive"
    requirement: STUD-03
    verification:
      - kind: unit
        ref: "scripts/test-firestore-rules.test.js#exam_drafts allows a read only to the owning student and grants no client write path"
        status: pass
      - kind: unit
        ref: "scripts/test-firestore-rules.test.js#the draft rule keeps every existing guard and the fail-closed default intact"
        status: pass
    human_judgment: false
  - id: D6
    description: "The single-exam projection still carries serverTime and start_time as epoch millis so the client can derive a countdown offset"
    requirement: EXAM-04
    verification:
      - kind: integration
        ref: "functions/test/exam-draft.test.js#GET /student/exams/:examId still carries serverTime for the countdown offset"
        status: pass
    human_judgment: false
  - id: D7
    description: "On a real project, crash mid-exam and confirm answers reload from the owner-only draft, and confirm a late submit is rejected with the unavailable copy"
    requirement: STUD-03
    verification: []
    human_judgment: true
    rationale: "No real Firebase credentials, ID tokens or enrolled devices exist here; emulator-free fakes and source-level rule tests prove the contract but cannot exercise a real crash/reconnect or deployed rules."
duration: 8min
completed: 2026-11-27
status: complete
plan_head_before: 0892306231eab164c79cc7edbb6d35fd442788a3
plan_head_after: 193a6955c7a255cc705191766dfad5f121e2cdab
---

# Phase 04: Feature Verticals — Live Class, Exams & Admin — Plan 08 Summary

**Student exam backend: metadata-only published-exam list, server-written owner-only draft autosave with no answer key, and a non-authoritative autoSubmitted hint copied only after server window validation**

## Performance

- **Duration:** 8 min
- **Started:** 2026-11-27T15:54:16Z
- **Completed:** 2026-11-27T16:03:00Z
- **Tasks:** 2/2
- **Files modified:** 6 code/rule files (1 created, 5 modified) plus the existing phase user-setup checklist
- **Production commits:** 4 (2 RED, 2 GREEN; no REFACTOR needed)

## Accomplishments

- Added `GET /api/student/exams` inside the role-guarded student router: two narrow Admin SDK queries (classes by `student_ids array-contains uid`, exams by `status == published`) with an in-memory published/enrollment filter, mapped through the same `projectExamMetadata` field-by-field whitelist. No questions, `correct_option_index` or unknown field can reach the client, and no composite index was added.
- Added `POST /api/exams/draft` inside the role-guarded exam router, forwarding only `examId` and `answers`; any client-supplied `student_id`, marks or answer field in the body is ignored.
- Implemented `saveDraft`: re-checks published status and enrollment on every write, projects the answers map against server-held question ids/option counts, and writes only `student_id`, `answers` and `FieldValue.serverTimestamp()` to the deterministic `exam_drafts/examId_uid` document. Repeated saves overwrite one document; an unenrolled uid gets 403 with zero writes.
- Extended `submitExam` with a strict-boolean `autoSubmitted` hint copied to `auto_submitted` only after the server window check. Marks still come solely from server-held correct indices, the deadline is unchanged, and an idempotent replay is never rewritten.
- Added the `exam_drafts` Firestore rule: read only when the signed-in uid matches `resource.data.student_id`, all client writes denied, no catch-all. Existing guards (including `exams` deny-all) and the fail-closed default are unchanged.
- Asserted the existing `serverTime`/`start_time` epoch-millis contract that the Plan 09 offset countdown depends on.

## Task Commits

Every commit ran with pre-commit hooks enabled; `--no-verify` was never used. Commits landed on the configured main working tree under the orchestrator's explicit `SEQUENTIAL=true` dispatch (`git.branching_strategy: none`).

**Task 1: Student exam list and server draft routes**

1. `65d6ca7` — `test(04-08): add failing student draft and exam list tests` (RED; 4 planned tests fail on assertions: 404 for the two missing routes, `false !== true` for the hint)
2. `abbe881` — `feat(04-08): add student exam list, owner-scoped draft and autoSubmitted hint` (GREEN; 8/8 focused, 56/56 full Node suite)

**Task 2: Owner-only draft rule and fail-closed guard**

3. `3fd0460` — `test(04-08): add failing owner-only exam_drafts rule tests` (RED; 2 tests fail on `missing match block for /exam_drafts/`)
4. `193a695` — `feat(04-08): add owner-only exam_drafts read with no client write` (GREEN; 8/8 rules tests)

**Plan metadata:** `docs(04-08): complete ...` closes this plan separately.

## TDD Gate Compliance

| Task | RED | GREEN | REFACTOR | Result |
|------|-----|-------|----------|--------|
| 1 | `65d6ca7` (missing routes/hint, assertion failures) | `abbe881` | — | Pass |
| 2 | `3fd0460` (missing draft rule block, assertion failure) | `193a695` | — | Pass |

`workflow.tdd_mode` is false, so no machine gate was mandatory, but both RED runs were machine-validated: `gsd_run check tdd-red-evidence` returned `RED_EVIDENCE_OK` for `.gsd/tdd-evidence/04-08/task1-red.json` and `task2-red.json` (TAP reports `task1-red-tap.txt` / `task2-red-tap.txt`), followed by semantic inspection. Both GREEN commits descend from their RED commits (verified with `git merge-base --is-ancestor`). GREEN was minimal in both cycles, so no REFACTOR commits were made.

## Files Created/Modified

- `functions/test/exam-draft.test.js` — 8 route/service tests with a write-recording in-memory Firestore; proves whitelist, enrollment, deterministic id, hint non-authority and mount guards.
- `functions/src/routes/studentRoutes.js` — additive metadata-only `GET /exams` beside the existing single-exam route.
- `functions/src/routes/examRoutes.js` — additive `POST /draft`; submit now forwards only the strict boolean hint.
- `functions/src/services/examService.js` — `listStudentExams`, `projectDraftAnswers`, `saveDraft` and the hint-aware `submitExam`.
- `firestore.rules` — owner-pinned `exam_drafts` read, no client write.
- `scripts/test-firestore-rules.test.js` — 2 new effective-rules assertions for the draft block and surviving guards.
- `04-USER-SETUP.md` — the existing Firebase item now also asks the operator to confirm the `notification_events` composite index; no duplicate setup file was created.

## Decisions Made

- Enrollment filtering is derived only from `classes.student_ids` for the verified uid; no body or query field can supply enrollment, role or timing (D-06).
- The draft writer is the Admin SDK exclusively; the client never writes `exam_drafts` directly, so a forged client cannot change another student's answers (T-04-17).
- Sanitizing the answers map against server-held question ids is deliberate defense in depth: a draft cannot become an answer-key or marks side channel even if the client sends extra fields (T-04-18).
- The hint is strict-boolean and non-authoritative by construction; a non-boolean value fails closed to `false`, and a rejected or replayed submission is never affected (T-04-19).
- No `firestore.indexes.json` change: a document-id read needs no `arrayContains + orderBy` composite index.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Plan answer-key gate baseline did not match HEAD**
- **Found during:** Task 1 verification
- **Issue:** The plan states `grep -rv '^#' app/lib | grep -c 'correct_option_index'` is `[HEAD=0 EXPECT=0]`, but the real baseline is 1 — `app/lib/core/api/api_client.dart:39` already lists the field in its client authority-key deny-list (same mismatch recorded in 04-07).
- **Fix:** No new verbatim occurrence was added; the count is 1 before and after this plan. No client file was touched.
- **Files modified:** none (verification premise only)

**2. [Rule 1 - Bug] In-memory Firestore fake did not persist writes**
- **Found during:** Task 1 GREEN
- **Issue:** The replay assertion saw two submission writes because the fake recorded `set` calls without updating its store, so the second submit could not see the saved grade.
- **Fix:** Added a write-through `put` helper used by both document `set` and transaction `set`, so replay behaves as a real Firestore transaction does.
- **Files modified:** `functions/test/exam-draft.test.js`
- **Verification:** 8/8 focused tests pass; the idempotency assertion now holds.

**3. [Rule 2 - Missing Critical] Answers map could carry arbitrary fields into a draft**
- **Found during:** Task 1 GREEN
- **Issue:** Persisting `body.answers` verbatim would let a client add marks/answer-key-shaped keys to a server-written draft document.
- **Fix:** Added `projectDraftAnswers`, which keeps only integer option indices for real server-held question ids and option counts.
- **Files modified:** `functions/src/services/examService.js`
- **Verification:** Draft-write assertion checks the saved object has exactly `answers`, `student_id`, `updated_at` and contains no marks or answer-key field.

**4. [Rule 3 - Blocking] Plan user_setup index item was not in the phase checklist**
- **Found during:** Plan-level user_setup handling
- **Issue:** The plan asks the operator to confirm the `notification_events` composite index, but the existing `04-USER-SETUP.md` only listed the spend cap.
- **Fix:** Amended that existing Firebase item with the index confirmation instead of creating a duplicate setup file.
- **Files modified:** `.planning/phases/04-feature-verticals-live-class-exams-admin/04-USER-SETUP.md`

---

**Total deviations:** 4 auto-fixed (1 verification-premise mismatch, 1 test-fixture bug, 1 missing-critical validation, 1 setup-checklist gap). **Impact:** No scope creep or dropped functionality; every change was required for correctness, security or an honest verification result. No answer key crossed into client state.

## Issues Encountered

None blocking. Both RED phases failed for the intended reason and received `RED_EVIDENCE_OK`; both GREEN iterations converged within the 3-attempt auto-fix budget. The three pre-existing `// TODO Phase 2/5` comments in `firestore.rules` (lines 29, 31, 36) are Phase 1 draft notes outside this plan's scope and were left untouched.

## Known Stubs

None introduced. No `TODO`, `FIXME`, placeholder-only value or unrun `<verify>` was left in the changed files, so no new broken-window entries were required.

## User Setup Required

External verification remains. See [04-USER-SETUP.md](./04-USER-SETUP.md) for the Firebase spend-cap and `notification_events` index confirmations, the Jitsi/copy checks and the six-target build/join matrix.

## Next Phase Readiness

- **04-09** can add the client draft writer and the server-offset countdown: `GET /api/student/exams`, `POST /api/exams/draft`, `POST /api/exams/submit` with `autoSubmitted`, and the `serverTime` field are all in place.
- The answer key never reaches the client; `firestore.rules` keeps `exams` deny-all and adds only an owner-pinned, client-write-denied draft block.
- End-of-phase UAT still owes the real-project crash/reconnect draft reload and late-submit rejection, plus the existing push/build backstops.

## Self-Check: PASSED

- All 6 changed files exist on disk; all 4 production commits (`65d6ca7`, `abbe881`, `3fd0460`, `193a695`) are ancestors of HEAD.
- `npm --prefix functions test`: 56/56 pass. `node --test scripts/test-firestore-rules.test.js`: 8/8 pass.
- `grep -v '^#' firestore.rules | grep -ci 'if true'` = 0 (unchanged baseline).
- `grep -rv '^#' app/lib | grep -c 'correct_option_index'` = 1 (unchanged baseline; no new occurrence).
- No new composite index, no skipped test, no new stub and no unrun `<verify>`.

---
*Phase: 04-feature-verticals-live-class-exams-admin*
*Completed: 2026-11-27*
