---
phase: 02-cloud-functions-backend-contract
plan: 05
subsystem: api
tags: [firebase, cloud-functions, gen2, express, exams, grading, idempotency, rbac, firestore, node-test, emulators]

# Dependency graph
requires:
  - phase: 01-project-structure-firebase-foundation
    provides: "onRequest(api) boundary, modular firebase-admin accessors and fail-closed firestore.rules draft"
  - phase: 02-cloud-functions-backend-contract
    provides: "Shared authenticate/requireRole/error envelope from 02-01 and injectable notifyClass from 02-03; teacher router mount from 02-04"
provides:
  - "Field-by-field sanitized exam projection that never serializes correct_option_index"
  - "Server-clock exam window and enrollment gate for student reads"
  - "Idempotent server-graded submissions with deterministic examId_uid documents and HTTP 200 replay"
  - "Teacher draft/publish/results routes with ownership checks and an answer-free post-commit push"
  - "21 unit tests plus three credential-free emulator suites (15 integration tests) on demo-educonnect"
affects:
  - "03-flutter-core (client consumes /api/student/exams/:examId and POST /api/exams/submit; must use serverTime for countdown)"
  - "04-feature-verticals (Exam Portal codes against the locked submit route and result shape)"
  - "05-firestore-rules-final (final rules must mirror enrollment, ownership and server-only marks)"

# Actuals — chars/4 over the realized diff (52154 added chars), not a harness token count.
actuals:
  tokens: 13038
  tasks: 3
  commits: 4
  plan_head_before: b940e147d2a1992664075b432e8767a32e3c019f
  plan_head_after: aefd48577ff873567ff135a62a8e2813842af882

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Strict field-by-field projection: never spread a Firestore exam document into a student response (T-02-13)"
    - "Injectable clock + Firestore + notifier seams keep all authority on the host while tests stay credential-free"
    - "Deterministic submission ID inside runTransaction gives atomic idempotency; external side effects run only after commit"
    - "Publish payload is data-only (kind/classId/examId) and never carries answer data"

key-files:
  created:
    - functions/src/utils/time.js
    - functions/src/services/examService.js
    - functions/src/routes/studentRoutes.js
    - functions/src/routes/examRoutes.js
    - functions/test/examService.test.js
    - functions/test/integration/exam-read.integration.test.js
    - functions/test/integration/exam-submit.integration.test.js
    - functions/test/integration/exam-teacher.integration.test.js
  modified:
    - functions/app.js
    - functions/src/routes/teacherRoutes.js

key-decisions:
  - "projectExam assigns every response field explicitly; start_time is epoch millis and serverTime is Timestamp.now() millis (D-08), so correct_option_index cannot leak even if the exam document gains new fields (T-02-13)"
  - "getExamForStudent requires published status, class.student_ids membership and server time >= start_time; draft exams answer 404 rather than disclosing existence"
  - "submitExam uses the inclusive window [start, start + duration*60000 + 60000] from the injected server clock; client timestamps and marks are never read (T-02-14)"
  - "Grading awards full question marks only when answers[q.id] === question.correct_option_index; no partial credit (A8)"
  - "Duplicate submit returns HTTP 200 with the saved grade (D-09); deterministic ${examId}_${uid} inside runTransaction guarantees one document"
  - "Teacher publish checks exams.teacher_id ownership (admin exempt), commits status before calling the injected notifier, and treats a repeat publish as a no-op to avoid duplicate pushes"

patterns-established:
  - "Student-facing projections are separate from persisted documents; answer-key fields stay server-only"
  - "Emulator raw-body assertions complement structural key checks so a leaked field name or value fails the test"
  - "Notifier injection is scoped to the test process for payload/post-commit assertions; HTTP cases use empty-token classes so no FCM is reached"

requirements-completed: [EXAM-01, EXAM-02, EXAM-03, PLAT-03]

# Coverage — one entry per shipped deliverable, from commands actually run.
coverage:
  - id: D1
    description: "projectExam returns only examId, title, start_time (epoch millis), duration_minutes, total_marks, whitelisted questions and serverTime"
    requirement: EXAM-01
    verification:
      - kind: integration
        ref: "functions/test/integration/exam-read.integration.test.js#in-window enrolled student receives a sanitized exam with no answer key"
        status: pass
    human_judgment: false
  - id: D2
    description: "GET /api/student/exams/:examId is student-only and returns 200 in-window, 422 early, 403 for non-enrolled students and wrong roles, 401 anonymous"
    requirement: EXAM-01
    verification:
      - kind: integration
        ref: "functions/test/integration/exam-read.integration.test.js (5 tests, emulator exit 0)"
        status: pass
    human_judgment: false
  - id: D3
    description: "The raw serialized student response contains neither the answer-key field names nor the distinctive correct-option value seeded in the exam"
    requirement: EXAM-01
    verification:
      - kind: integration
        ref: "functions/test/integration/exam-read.integration.test.js#in-window enrolled student receives a sanitized exam with no answer key (raw text + recursive key scan)"
        status: pass
    human_judgment: false
  - id: D4
    description: "isWithinWindow uses inclusive bounds with a server-only 60s grace; submitExam rejects early and late submissions with 422 and writes nothing"
    requirement: EXAM-02
    verification:
      - kind: unit
        ref: "functions/test/examService.test.js#isWithinWindow uses inclusive bounds with a server-only 60s grace"
        status: pass
      - kind: integration
        ref: "functions/test/integration/exam-submit.integration.test.js#an early submission is rejected with 422 and writes nothing"
        status: pass
    human_judgment: false
  - id: D5
    description: "Grades are computed from server-held correct_option_index only; a client score, timestamp, role and student_id in the body are ignored"
    requirement: EXAM-03
    verification:
      - kind: unit
        ref: "functions/test/examService.test.js#submitExam grades from server-held answers and ignores a client score"
        status: pass
      - kind: integration
        ref: "functions/test/integration/exam-submit.integration.test.js#duplicate submit replays the saved grade and leaves exactly one document"
        status: pass
    human_judgment: false
  - id: D6
    description: "A duplicate submit replays the saved grade with HTTP 200 and leaves exactly one submissions document per exam/student pair"
    requirement: EXAM-03
    verification:
      - kind: integration
        ref: "functions/test/integration/exam-submit.integration.test.js#duplicate submit replays the saved grade and leaves exactly one document"
        status: pass
    human_judgment: false
  - id: D7
    description: "Teacher draft create, publish and results routes work with ownership checks; publish notifies the class after commit with an answer-free payload"
    requirement: PLAT-03
    verification:
      - kind: integration
        ref: "functions/test/integration/exam-teacher.integration.test.js (5 tests, emulator exit 0)"
        status: pass
    human_judgment: false
  - id: D8
    description: "firestore.rules exam-deny rule is unchanged and no student-facing source returns a raw exam document"
    requirement: EXAM-01
    verification:
      - kind: other
        ref: "grep -v '^#' firestore.rules | grep -c 'allow read: if false' -> 1; git diff firestore.rules -> empty; grep for res.json(exam) -> no match"
        status: pass
    human_judgment: false

# Metrics
duration: 6h 14m
completed: 2026-11-25
status: complete
---

# Phase 2 Plan 05: Exam Vertical Summary

**Sanitized exam projection with a server-clock access window, idempotent auto-graded submissions and teacher publish push — proven by 21 unit tests and three credential-free emulator suites with no answer key, client time or client score reaching the server's trust boundary.**

## Performance

- **Duration:** 6h 14m
- **Started:** 2026-11-24T19:32:47Z
- **Completed:** 2026-11-25T01:47:16Z
- **Tasks:** 3/3 (tracer + TDD auto + auto)
- **Files modified:** 10 (8 created, 2 modified)

## Accomplishments

- Built `utils/time.js` with `toMillis`, `nowMillis` and inclusive `isWithinWindow` ([start, start + duration + 60s]), all sourced from the function host (D-08, T-02-14).
- Built `examService.projectExam` as a strict field-by-field whitelist, so neither `correct_option_index` nor any unknown field can reach a student; `firestore.rules` stayed unchanged (D-02, T-02-13).
- Gated student exam reads by published status, `classes.student_ids` enrollment and server time; proved 200/422/403/401 over emulator HTTP.
- Implemented `submitExam` with a deterministic `${examId}_${uid}` ID inside `runTransaction`, server-only grading and HTTP 200 replay for duplicates (D-09, T-02-15).
- Added teacher draft-create, publish and results routes with `exams.teacher_id` ownership checks and an injected, answer-free publish notification after commit.
- Proved everything with `node:test` and three `emulators:exec` suites on `demo-educonnect` — no new packages, no FCM emulator call, no credentials.

## Task Commits

Each task was committed atomically with hooks enabled (no `--no-verify`); the TDD task has separate RED and GREEN commits.

1. **Task 1 (tracer): sanitized exam fetch with server-time gate** — `922b79b666e152519f705908ae8d2e983aaf4f4a` (`feat(02-05)`)
2. **Task 2 RED: failing grading/idempotency tests** — `39d41379500b841874d1d6539645b3986446f99a` (`test(02-05)`)
3. **Task 2 GREEN: server-time grading + idempotent submit** — `f7f40a104c60f96bb59874123bbbca81ee78ca7e` (`feat(02-05)`)
4. **Task 3: teacher draft/publish/results with publish push** — `aefd48577ff873567ff135a62a8e2813842af882` (`feat(02-05)`)

Plan metadata follows this summary in separate `docs(02-05)` commits.

### TDD Gate Compliance

| Gate | Commit | Result |
|------|--------|--------|
| RED | `39d4137` test(02-05) | 5 tests run, 1 pass (`isWithinWindow`), 4 fail with `TypeError: examService.submitExam is not a function` inside the test body (module loads; not `MODULE_NOT_FOUND`). Raw TAP: `.gsd/tdd-evidence/02-05/red-raw.tap` (gitignored). |
| GREEN | `f7f40a1` feat(02-05) | 21/21 unit tests pass and 5/5 exam-submit emulator tests pass; GREEN descends from RED. |
| REFACTOR | — | Skipped: GREEN was already minimal (no commit). |

`workflow.tdd_mode` is false in this project, so the strict RED-evidence classifier was not enforced; the real failing output was preserved verbatim.

## Files Created/Modified

- `functions/src/utils/time.js` — `toMillis`, `nowMillis`, `isWithinWindow` with server-only 60s grace
- `functions/src/services/examService.js` — `projectExam`, `getExamForStudent`, `submitExam`, `createExam`, `publishExam`, `listSubmissions` with injectable clock/Firestore/notifier seams
- `functions/src/routes/studentRoutes.js` — `GET /student/exams/:examId`
- `functions/src/routes/examRoutes.js` — `POST /exams/submit`
- `functions/src/routes/teacherRoutes.js` — draft create, publish and results handlers
- `functions/app.js` — mounts student and exam routers behind `requireRole(['student'])`
- `functions/test/examService.test.js` — window bounds, grading, 422 window rejection and 200 replay with injected fakes
- `functions/test/integration/exam-read.integration.test.js` — raw-body answer-key leak proof plus 422/403/401
- `functions/test/integration/exam-submit.integration.test.js` — hostile body, single-document idempotency and window rejection
- `functions/test/integration/exam-teacher.integration.test.js` — draft/publish/results, post-commit notifier payload and ownership proof

## Decisions Made

- Public URLs follow the locked `/api/<role>/<resource>` contract (D-01); internal Express mounts stay role-relative so the function name `api` supplies `/api` exactly once.
- `start_time` is stored as a Firestore Timestamp and returned as epoch millis; `serverTime` gives the Phase 4 client its countdown offset without trusting the device clock (D-08).
- Duplicate submissions replay the saved grade with 200 rather than 409, since auto-submit and manual submit can race (D-09).
- Publish notifications carry only `kind`, `classId` and `examId`; question text and answer indices never enter an FCM payload.
- The notifier and clock are injectable, so unit tests pin time and emulator tests avoid FCM while production resolves the real services lazily.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing Critical] Draft exams were not explicitly hidden from students**
- **Found during:** Task 1 (implementing `getExamForStudent`)
- **Issue:** The plan's read path listed enrollment and timing checks but not a status check; without one, a draft exam whose `start_time` had passed would be served to enrolled students before publication.
- **Fix:** Added a `status === 'published'` check that returns 404 (not 403) so a draft's existence is not disclosed. All seeded test exams are published, so the locked 200/422/403 cases are unchanged.
- **Files modified:** `functions/src/services/examService.js`
- **Verification:** Task 1 emulator suite 5/5 passes, including in-window 200 and early/non-enrolled 422/403.
- **Committed in:** `922b79b`

**2. [Rule 2 - Missing Critical] Repeated publish could send duplicate class pushes**
- **Found during:** Task 3 (implementing `publishExam`)
- **Issue:** The plan committed the status change then notified; a second publish call would notify again even though the exam was already published.
- **Fix:** Made an already-published exam a no-op that returns `{ exam_id, status: 'published' }` without calling the notifier.
- **Files modified:** `functions/src/services/examService.js`, `functions/test/integration/exam-teacher.integration.test.js`
- **Verification:** The fake-notifier test publishes twice and asserts `calls.length === 1`.
- **Committed in:** `aefd485`

**3. [Rule 2 - Missing Critical] Unvalidated exam input could persist an ungradeable exam**
- **Found during:** Task 3 (implementing `createExam`)
- **Issue:** Without question validation, a client could store a `correct_option_index` outside the options range or non-numeric marks, producing an exam that grades incorrectly.
- **Fix:** Added field-by-field validation of exam metadata and every question (id, text, at least two string options, integer answer within bounds, non-negative marks), copying only known fields into the persisted doc.
- **Files modified:** `functions/src/services/examService.js`
- **Verification:** Teacher emulator suite confirms the drafted exam keeps the exact locked schema and full answer set; 21/21 unit tests still pass.
- **Committed in:** `aefd485`

---

**Total deviations:** 3 auto-fixed (3 × Rule 2 missing critical). **Impact on plan:** Additive correctness/security hardening only — no route URL, wire format, schema field or locked behavior changed; no scope creep and no new package.

## Issues Encountered

- The first `exam-teacher` emulator run returned 401 for three HTTP assertions while an immediately following re-run and two further full-suite runs passed 5/5 each. No code changed between runs; attributed to a transient Auth/Functions emulator startup overlap when suites were launched back to back. Final plan verification ran all three suites sequentially with a 3s gap: 5/5, 5/5, 5/5, exit 0.
- The Functions emulator warned that the requested Node 24 engine differs from the host Node 26 and ran on Node 26. Expected here (`engine-strict=true` blocks a clean install); the existing `functions/node_modules` was used.
- The Firestore emulator emitted a benign `MetadataLookupWarning: ... ETIMEDOUT, ENOTFOUND` while resolving ADC; the Admin SDK fell back to emulator configuration and every suite passed. No credentials were read.
- No authentication gates and no blocking-human checkpoints were encountered.

## User Setup Required

None — no new external service configuration. The existing `01-USER-SETUP.md` still governs real Firebase credentials, VAPID and the Blaze billing setup.

## Known Stubs

None. The `notifierProvider = null` initial value is an injectable seam with a lazy production default; the fake Firestore, fake notifier, `calls = []` array and `fake-api-key` constants are deliberate test doubles / Auth-emulator placeholders, not unimplemented runtime paths.

## Threat Flags

None. All new surfaces (student/exam/teacher exam routes, sanitized projection, transaction write, publish push) are in the plan's threat register (T-02-13 through T-02-16, T-02-SC). No new network endpoint, auth path, file access pattern or schema field was introduced.

## Next Phase Readiness

- Ready for `03-flutter-core`: the client can code against `GET /api/student/exams/:examId` and `POST /api/exams/submit`, using the returned `serverTime` and `start_time` epoch millis for its countdown and treating `marks_obtained`/`auto_submitted` as server-owned.
- Ready for `05-firestore-rules-final`: final rules must mirror published-exam reads through the function, class enrollment, teacher ownership and server-only submission marks.
- Carried forward: no real Firebase credentials here; live FCM delivery and Blaze spend-cap verification remain human-owned. The rules file is intentionally still the Phase 1 draft.

## Self-Check: PASSED

- All 10 created/modified files exist on disk.
- All four task commits (`922b79b`, `39d4137`, `f7f40a1`, `aefd485`) are ancestors of HEAD.
- Plan verification re-run after all commits: `npm --prefix functions test` 21/21 pass; all three `emulators:exec` suites 5/5 pass with `--project demo-educonnect` (exit 0); exam-deny rule count still 1 with no `firestore.rules` diff; no raw-exam response, credential reference or legacy admin root call under `functions/`.
- Tracer feedback gate re-ran Task 1's `<verify>` end-to-end after commit: 5/5 pass — expanded to Task 2.

---
*Phase: 02-cloud-functions-backend-contract*
*Completed: 2026-11-25*
