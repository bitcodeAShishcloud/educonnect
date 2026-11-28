---
phase: 04-feature-verticals-live-class-exams-admin
plan: 09
subsystem: student-exam-ui
tags: [flutter, riverpod, material3, firestore, exam-countdown, server-time-offset, deterministic-shuffle, autosave, auto-submit, tdd]
requires:
  - phase: 04-feature-verticals-live-class-exams-admin/04-08
    provides: "GET /api/student/exams metadata projection, POST /api/exams/draft owner-only draft writer, POST /api/exams/submit with the autoSubmitted hint and the serverTime field"
provides:
  - "Student home with four independently recoverable sections from an injectable source seam"
  - "Server-offset countdown with reconnect resync and deterministic per-student question shuffle"
  - "Debounced draft autosave with owner-only restore and failed-write retry on reconnect"
  - "Zero-time Time's up overlay, hint-only auto-submit and immediate server-graded result"
affects:
  - "04-10 Student live-class join — owns the Meetings section placeholder that this plan intentionally leaves in place"
  - "Phase 5 human UAT — real-project clock tamper, crash/reconnect and late-submit rejection"
actuals:
  tokens: 17504
  tasks: 2
  commits: 7
  plan_head_before: 1494c5fe370e876c84bc5f4a99098ff0887fa782
  plan_head_after: 7aa57dc51c7fca73f64a1a8c304dec0c760301d1
tech-stack:
  added: []
  patterns:
    - "Injectable StudentHomeSource seam keeps Firestore and HTTP reads out of widget tests"
    - "Pure offset/shuffle/time helpers tested without a clock, Firebase or network"
    - "ChangeNotifier controller with an injected now() and HTTP client for the exam attempt"
    - "Field-by-field whitelist of the exam metadata projection so no answer key reaches client state"
key-files:
  created:
    - app/lib/features/student/home_screen.dart
    - app/lib/features/student/exam_attempt_screen.dart
    - app/lib/features/student/result_screen.dart
    - app/test/student_home_test.dart
    - app/test/exam_attempt_test.dart
  modified:
    - app/lib/features/dashboard/student_dashboard.dart
    - app/test/navigation_sections_test.dart
key-decisions:
  - "Only examId, answers and a strict non-authoritative autoSubmitted hint cross the submit boundary; marks, window and grading remain server-side (D-06)"
  - "The countdown is serverTime minus an injected device clock and is recomputed on every successful fetch/reconnect; a tampered clock cancels out against its offset (T-04-16)"
  - "Question order is a pure FNV-1a examId+uid seed so reconnect preserves order; answers stay keyed by question id (D-08)"
  - "Autosave is debounced to one server-written draft document and merges restored answers without dropping newer ones (D-01)"
  - "The result screen derives only from the submit response and the student's own answers; correct-option text is never reconstructed on the client (A-20)"
patterns-established:
  - "Per-section AsyncValue rendering with its own empty copy, skeleton and error/Retry recovery"
  - "Copy constants kept verbatim from 04-UI-SPEC.md and asserted by widget tests"
coverage:
  - id: D1
    description: "Four student home sections each render their own heading and empty copy while loading independently with a skeleton"
    requirement: STUD-01
    verification:
      - kind: unit
        ref: "app/test/student_home_test.dart#all four sections render their own heading and empty copy"
        status: pass
      - kind: unit
        ref: "app/test/student_home_test.dart#a pending section shows its skeleton until data arrives"
        status: pass
    human_judgment: false
  - id: D2
    description: "A failed section shows the canonical error copy with a working Retry that recovers only that section"
    requirement: STUD-01
    verification:
      - kind: unit
        ref: "app/test/student_home_test.dart#a failed section shows canonical error copy with Retry"
        status: pass
    human_judgment: false
  - id: D3
    description: "Exam metadata is sourced from GET /api/student/exams and whitelisted so questions and answer keys never enter client state"
    requirement: STUD-01
    verification:
      - kind: unit
        ref: "app/test/student_home_test.dart#exam metadata reads the student route and whitelists out answer keys"
        status: pass
    human_judgment: false
  - id: D4
    description: "Classes, Meetings and Products read client-visible stores and the Meetings section keeps its Plan 10 Join Class CTA"
    requirement: STUD-01
    verification:
      - kind: unit
        ref: "app/test/student_home_test.dart#classes, meetings and products read the client-visible stores"
        status: pass
    human_judgment: false
  - id: D5
    description: "The dashboard routes Classes and Exams sections to the home surface and leaves Meetings as its Plan 10 placeholder"
    requirement: STUD-01
    verification:
      - kind: unit
        ref: "app/test/student_home_test.dart#dashboard routes Classes and Exams home, leaves Meetings alone"
        status: pass
      - kind: unit
        ref: "app/test/navigation_sections_test.dart#teacher and student dashboards still render their content"
        status: pass
    human_judgment: false
  - id: D6
    description: "The countdown offset is derived from serverTime minus an injected device clock and resyncs on every fetch"
    requirement: EXAM-04
    verification:
      - kind: unit
        ref: "app/test/exam_attempt_test.dart#offset is serverTime minus device clock and resyncs on every fetch"
        status: pass
      - kind: unit
        ref: "app/test/exam_attempt_test.dart#remaining uses the offset-corrected clock, never the bare device clock"
        status: pass
    human_judgment: false
  - id: D7
    description: "A deterministic examId+uid shuffle preserves order across rebuilds while answers stay keyed by question id"
    requirement: STUD-03
    verification:
      - kind: unit
        ref: "app/test/exam_attempt_test.dart#shuffle is deterministic per student and answers keyed by question id"
        status: pass
    human_judgment: false
  - id: D8
    description: "Autosave moves from Saving to All answers saved and retries a failed draft write on reconnect"
    requirement: STUD-03
    verification:
      - kind: unit
        ref: "app/test/exam_attempt_test.dart#autosave runs Saving to All answers saved and retries offline"
        status: pass
    human_judgment: false
  - id: D9
    description: "Zero time shows the Time's up overlay then submits a hint-only body and renders the Auto-submitted chip immediately"
    requirement: EXAM-04
    verification:
      - kind: unit
        ref: "app/test/exam_attempt_test.dart#zero shows Times up, submits a hint-only body and grades now"
        status: pass
    human_judgment: false
  - id: D10
    description: "The exact outside-window, already-submitted and neutral Submit-anyway partial-state copy is rendered"
    requirement: EXAM-04
    verification:
      - kind: unit
        ref: "app/test/exam_attempt_test.dart#OUTSIDE_WINDOW renders the specific unavailable copy"
        status: pass
      - kind: unit
        ref: "app/test/exam_attempt_test.dart#already-submitted response renders the exact unavailable copy"
        status: pass
      - kind: unit
        ref: "app/test/exam_attempt_test.dart#unanswered submit uses a neutral Submit anyway confirmation"
        status: pass
    human_judgment: false
  - id: D11
    description: "The graded result shows server marks with Your answer / Correct answer labels, an accent check and a neutral outline without an answer key"
    requirement: STUD-04
    verification:
      - kind: unit
        ref: "app/test/exam_attempt_test.dart#result shows server marks with answer labels and no answer key"
        status: pass
    human_judgment: false
  - id: D12
    description: "On a real Firebase project, tamper with the device clock, crash mid-exam and confirm the countdown follows server time, answers reload from the draft and a late submit is rejected"
    requirement: EXAM-04
    verification: []
    human_judgment: true
    rationale: "No real Firebase project, ID tokens, enrolled devices or deployed rules exist in this environment; injected-clock and fake-HTTP tests prove the client contract but cannot exercise a real device crash or a deployed server window rejection."
requirements-completed: [STUD-01, STUD-03, STUD-04, EXAM-04]
duration: 1h 58min
completed: 2026-11-27
status: complete
---

# Phase 04: Feature Verticals — Live Class, Exams & Admin — Plan 09 Summary

**Student home with four independently recoverable sections and a server-offset timed exam attempt whose deterministic shuffle, draft autosave and hint-only auto-submit never trust client authority**

## Performance

- **Duration:** 1h 58min
- **Started:** 2026-11-27T16:11:31Z
- **Completed:** 2026-11-27T18:10:21Z
- **Tasks:** 2/2
- **Files modified:** 7 (5 created, 2 modified)
- **Production commits:** 7 (2 RED, 2 GREEN, 3 follow-up fixes; no REFACTOR needed)

## Accomplishments

- Built `StudentHomeScreen` with Classes, Meetings, Products and Exams sections behind an injectable `StudentHomeSource` seam. Each section owns its empty copy, skeleton and canonical error with Retry; exams are whitelisted from the Plan 08 metadata route so questions and answer keys never enter client state.
- Wired the Classes and Exams destinations in `StudentDashboard` to the home surface and kept the Meetings placeholder for Plan 10. Notification controls, permission note, foreground toast presenter and the desktop notice are unchanged; no notification-center surface was added.
- Implemented the attempt controller with pure `serverOffsetMillis`/`remainingMillis`/`shuffleQuestions` helpers. The offset is recomputed on every successful fetch, a tampered device clock is cancelled by its offset, and an FNV-1a examId+uid seed keeps question order stable across rebuilds.
- Added debounced draft autosave through the Plan 08 route with Saving / All answers saved / offline-copy states, failed-write retry on reconnect, and an owner-only Firestore restore of `exam_drafts/examId_uid` so answers survive a crash.
- At zero the screen shows the Time's up overlay briefly, then submits only examId, answers and the non-authoritative `autoSubmitted` hint. A server OUTSIDE_WINDOW or ALREADY_SUBMITTED response renders the exact unavailable copy; an unanswered submit uses a plain neutral Submit anyway dialog.
- The result screen derives from the submit response only: server marks, Your answer / Correct answer labels, an accent check on the marks summary and a neutral outline per question, with no green/red and no reconstructed answer key.

## Task Commits

Every commit ran with pre-commit hooks enabled; `--no-verify` was never used. Commits landed on the configured main working tree under the orchestrator's explicit `SEQUENTIAL=true` dispatch (`git.branching_strategy: none`), the same pattern as plans 04-01 through 04-08.

**Task 1: Student home surface and section wiring**

1. `ecf7a9c` — `test(04-09): add failing student home surface tests` (RED; compile failure on the planned source seam, models, screen and section override)
2. `ca076ca` — `feat(04-09): add student home surface with four recoverable sections` (GREEN; 7/7 focused, 98/98 full suite at that point)
   - `7aa57dc` — `fix(04-09): make home widget assertions match independent section states` (test fixture corrections kept out of the RED commit)

**Task 2: Offset countdown attempt, autosave, auto-submit and graded result**

3. `a71b8f3` — `test(04-09): add failing offset-countdown and graded-result tests` (RED; compile failure on the planned timing/shuffle/controller/result API)
4. `7c637c0` — `feat(04-09): add server-offset exam attempt with autosave and auto-submit` (GREEN; 9/9 focused at that point)
5. `7aaa888` — `fix(04-09): interpolate server window times into unavailable copy` (no literal `{startTime}`/`{endTime}` reaches the UI)
6. `eb51c0a` — `fix(04-09): restore owner-only draft answers on reconnect` (production draft reader wired)

**Plan metadata:** `docs(04-09): complete ...` closes this plan separately.

## TDD Gate Compliance

| Task | RED | GREEN | REFACTOR | Result |
|------|-----|-------|----------|--------|
| 1 | `ecf7a9c` (undefined planned symbols; 0 tests discovered) | `ca076ca` | — | Pass |
| 2 | `a71b8f3` (undefined planned symbols; 0 tests discovered) | `7c637c0` | — | Pass |

`workflow.tdd_mode` is false, so no machine RED gate was mandatory. Both RED runs were captured as real, unmodified Flutter output in the ignored `.gsd/tdd-evidence/04-09/` directory (`task1-red.txt`/`task2-red.txt` plus record JSONs with semantic assessments). `gsd_run check tdd-red-evidence` returned `INVALID_RED (invalid_record)` for both because Dart/Flutter has no RED-evidence parser adapter (`format: unknown`, "Unsupported report format"); this is recorded honestly rather than fabricating a TAP or JUnit report. Each RED failure is on the planned behavior surface, not a fixture, import-typo or environment fault, and both GREEN commits descend from their RED commits (verified with `git merge-base --is-ancestor`). GREEN was minimal in both cycles, so no REFACTOR commits were made.

## Files Created/Modified

- `app/lib/features/student/home_screen.dart` — whitelisted student models, `StudentHomeSource` seam, four section providers and `StudentHomeScreen`.
- `app/lib/features/student/exam_attempt_screen.dart` — pure timing/shuffle helpers, injectable attempt controller, owner-only draft restore, countdown/autosave/auto-submit UI.
- `app/lib/features/student/result_screen.dart` — server-derived graded result with the approved icon/label treatment.
- `app/lib/features/dashboard/student_dashboard.dart` — Classes/Exams section routing, Meetings placeholder and Start Exam navigation.
- `app/test/student_home_test.dart` — 7 tests for sourcing, empty/skeleton/error states, metadata whitelist and section wiring.
- `app/test/exam_attempt_test.dart` — 9 tests for offset, shuffle, autosave, auto-submit, error copy and result rendering.
- `app/test/navigation_sections_test.dart` — updated the student placeholder assertion for the new home surface.
- `.gsd/tdd-evidence/04-09/` — ignored real RED captures and record JSONs (not committed).

## Decisions Made

- The offset is always recomputed from `serverTime` on a successful fetch/reconnect; the client never computes a late-accept window or leans on the device clock (D-09, T-04-16).
- Shuffle uses a stable FNV-1a seed over examId+uid. It is per-student deterrence only; the server still enforces the window and grades (D-08).
- Draft answers are restored by reading the deterministic owner-pinned document id and merged with fresh answers; the client has no draft write path (D-01, T-04-17).
- The outside-window copy is interpolated from server-provided epoch millis, with a brace-free generic message when a fetch is rejected before a projection exists (T-04-21).
- Correct-option text is intentionally not reconstructed or displayed: the submit response carries only marks and the student's own answers, so the grade screen uses the approved accent check and neutral outline plus the required labels (A-20, D-06).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Plan verification command assumed the Flutter package root**
- **Found during:** Plan-level verification
- **Issue:** The plan's command `flutter test app/test/...` cannot run from the repository root because `pubspec.yaml` lives in `app/` (`Error: No pubspec.yaml file found`).
- **Fix:** Ran the same two test files from `app/` with package-relative paths; 16/16 pass.
- **Files modified:** none (verification invocation only)

**2. [Rule 3 - Blocking] Answer-key gate baseline did not match the plan text**
- **Found during:** Plan-level verification
- **Issue:** The plan states `grep -rv '^#' app/lib | grep -c 'correct_option_index'` is `[HEAD=0 EXPECT=0]`, but the real baseline is 1 (`app/lib/core/api/api_client.dart:39` lists the field in its authority-key deny-list; same mismatch as 04-07/04-08).
- **Fix:** No new verbatim occurrence was added to `app/lib`; the count is 1 before and after. The only new occurrences are malicious-payload fixtures in tests.
- **Files modified:** none (verification premise only)

**3. [Rule 1 - Bug] Pre-existing navigation regression test expected the replaced student placeholder**
- **Found during:** Task 1 GREEN verification
- **Issue:** `navigation_sections_test.dart` asserted a single `EmptyState` in the student dashboard, which the new home surface legitimately replaces.
- **Fix:** Updated the assertion to require `StudentHomeScreen` and the Classes/Exams headings.
- **Files modified:** `app/test/navigation_sections_test.dart`
- **Verification:** 107/107 full Flutter suite passes.

**4. [Rule 1 - Bug] Outside-window copy rendered literal template placeholders**
- **Found during:** Task 2 post-GREEN stub scan
- **Issue:** `kOutsideWindowCopy`'s `{startTime}`/`{endTime}` tokens were displayed verbatim.
- **Fix:** Added `outsideWindowText`, interpolating server-provided epoch millis and failing closed to a brace-free generic copy when no projection exists.
- **Files modified:** `app/lib/features/student/exam_attempt_screen.dart`
- **Commit:** `7aaa888`

**5. [Rule 2 - Missing Critical] Production screen had no draft reader**
- **Found during:** Task 2 post-GREEN review against the crash/reconnect success criterion
- **Issue:** `ExamAttemptController` supported an injected `draftReader`, but the production screen did not supply one, so answers would not reload after a crash.
- **Fix:** Added `readOwnDraft`, an owner-pinned Firestore read of `exam_drafts/examId_uid`, and wired it as the default reader. Tests continue to inject a fake.
- **Files modified:** `app/lib/features/student/exam_attempt_screen.dart`
- **Commit:** `eb51c0a`

**6. [Scope addition] Task 2 required one extra file from Task 1**
- **Found during:** Task 2 integration
- **Issue:** The home screen's Start Exam callback needed a concrete navigation target, but `exam_attempt_screen.dart` did not exist when Task 1 was committed.
- **Fix:** Added the `Navigator.push(MaterialPageRoute(builder: ... ExamAttemptScreen))` wiring to `student_dashboard.dart` in Task 2, with tests still injecting the callback directly.
- **Files modified:** `app/lib/features/dashboard/student_dashboard.dart`
- **Commit:** `7c637c0`

**7. [Rule 1 - Bug] RED test helper did not match Riverpod 3 and independent section loading**
- **Found during:** Task 1 GREEN verification
- **Issue:** The RED fixture annotated `overrides` with an `Override` type Riverpod 3 does not export, assumed every section shared one empty text instance, and used `pumpAndSettle` against an indeterminate skeleton that never settles.
- **Fix:** Removed the type annotation, keyed empty-copy assertions by section, and pumped a single frame for the pending case.
- **Files modified:** `app/test/student_home_test.dart`
- **Commit:** `7aa57dc`

---

**Total deviations:** 7 auto-fixed (2 verification-premise mismatches, 3 bugs, 1 missing critical functionality, 1 integration scope addition). **Impact:** No scope creep or dropped functionality; every change was required for an honest verification result, correctness or plan completion. No answer key crossed into client state.

## Issues Encountered

None blocking. Both RED phases failed for the intended reason and were captured with real output; both GREEN iterations converged within the 3-attempt auto-fix budget. The Dart RED-evidence classifier limitation is documented above and is not a gate violation because `workflow.tdd_mode` is false.

## Known Stubs

- `app/lib/features/dashboard/student_dashboard.dart:57` — the Meetings section intentionally keeps the Join Class placeholder until Plan 10 delivers the authorized in-app Jitsi join (required by this plan; recorded in `WINDOWS.md`).
- `app/lib/features/student/result_screen.dart:80` — correct-option text is deliberately withheld because the submit response carries no answer key; the screen uses the approved accent check and neutral outline with the required labels (D-06/A-20; recorded in `WINDOWS.md`).

Both are intentional and documented; neither prevents the plan's goal of an immediately graded, server-authoritative exam attempt.

## User Setup Required

None new. See [04-USER-SETUP.md](./04-USER-SETUP.md) for the existing Firebase spend-cap, Jitsi/copy and six-target build checks.

## Next Phase Readiness

- **04-10** can replace the Meetings placeholder with the authorized in-app Jitsi join; the section key and CTA are isolated in `StudentDashboard`/`StudentHomeScreen`.
- End-of-phase UAT still owes the real-project device-clock tamper, crash/reconnect draft reload and late-submit rejection checks; all are recorded as `human_judgment: true` in coverage above.
- The answer key never reaches the client: `grep -rv '^#' app/lib | grep -c 'correct_option_index'` is 1 (unchanged deny-list entry) and `grep -v '^#' firestore.rules | grep -ci 'if true'` is 0.

## Self-Check: PASSED

- All 5 created/2 modified code files exist on disk.
- All 7 production commits (`ecf7a9c`, `ca076ca`, `7aa57dc`, `a71b8f3`, `7c637c0`, `7aaa888`, `eb51c0a`) are ancestors of HEAD.
- Full Flutter suite: 107/107 pass. Focused suite: 16/16 pass.
- TDD RED→GREEN ancestry verified for both tasks; no file deletions in any commit.
- Answer-key and `if true` baselines unchanged; no new untracked generated files (the pre-existing untracked `04-10-PLAN.md` belongs to the orchestrator).

---
*Phase: 04-feature-verticals-live-class-exams-admin*
*Completed: 2026-11-27*
