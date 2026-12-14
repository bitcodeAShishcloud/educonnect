---
phase: 07-admin-on-behalf-actions
plan: 04
subsystem: ui
tags: [flutter, riverpod, admin, on-behalf, meetings, exams, tdd, composer-extraction]

requires:
  - phase: 07-admin-on-behalf-actions
    provides: on-behalf meeting/exam routes with target validation and teacher_id/teacherId projections from 07-01/07-02
  - phase: 07-admin-on-behalf-actions
    provides: AllResultsScreen(initialExamId) and the audit attribution surface from 07-03
  - phase: 06-permission-model-audit-foundation
    provides: callerProvider default-deny projection, ApiClient bearer seam, fixed-copy error contract

provides:
  - ActingAsNotifier/actingAsProvider - local-only teacher selection (never repoints the session)
  - OnBehalfDraftGuard and the switch-teacher confirmation
  - MeetingComposer/MeetingComposerKeys and ExamComposer/ExamComposerController/ExamComposerKeys shared by teacher and admin surfaces
  - onBehalfMeetingsProvider/onBehalfExamsProvider family lists filtered by the selected teacher
  - OnBehalfScreen (picker, pinned banner, on-behalf meeting/exam actions, close dialog, results deep link)
  - Two new Overview tiles (admin-tools-on-behalf, admin-tools-results)
  - app/test/on_behalf_screen_test.dart - 15 widget tests

affects: [phase-8 exam continuity UI, phase-11 verification, phase-9 class overrides]

actuals:
  tokens: 31494
  tasks: 3
  commits: 6
  plan_head_before: 239869890359d62cc7aed08b650338224916c93f
  plan_head_after: acbe4f8cf99a4bb04d931194d7927f2b469a692e

tech-stack:
  added: []
  patterns:
    - "Shared composer: one form widget with a caller-supplied key set and gate, so teacher and admin surfaces cannot drift"
    - "Selection is local UI state: the picker never touches the token, the session or teacherUidProvider"
    - "Admin controls gate on caller.role == admin, never on the target teacher's flags (A-06)"
    - "Every on-behalf body names teacher_id; responses apply only to the teacher they were issued for (A-09)"
    - "Fixed client copy keyed by status code: 409 refreshes the list, 404 clears the selection"

key-files:
  created:
    - app/lib/features/admin/acting_as_provider.dart
    - app/lib/features/admin/on_behalf_providers.dart
    - app/lib/features/admin/on_behalf_screen.dart
    - app/lib/features/teacher/meeting_composer.dart
    - app/lib/features/teacher/exam_composer.dart
    - app/test/on_behalf_screen_test.dart
  modified:
    - app/lib/features/admin/overview_screen.dart
    - app/lib/features/teacher/meetings_screen.dart
    - app/lib/features/teacher/exam_builder_screen.dart

key-decisions:
  - "The acting-as picker is selection state only; every request keeps the admin's bearer token and names the target in the body (T-07-15)"
  - "The switch-teacher confirmation is driven by an OnBehalfDraftGuard the composers report into; confirming clears the guard and the form state"
  - "MeetingComposerKeys/ExamComposerKeys keep the teacher key strings byte-identical so the existing teacher suites pass unchanged"
  - "Start/End on the on-behalf surface are gated only by caller.role == admin; an empty admin or target permission map still enables them (A-06)"
  - "A 409 renders the canonical action-failure copy and refreshes the list; a 404 clears the selection with the teacher-gone copy"
  - "The close-exam dialog confirm is the only destructive fill; row-level Close stays a neutral TextButton"

patterns-established:
  - "Composer extraction with regression suites: move the form, keep the keys, prove the old suite green"
  - "Target-carrying admin UI: the selection is a family key for lists and a body field for writes, never an identity change"

requirements-completed: [BHLF-01, BHLF-02, BHLF-04]

coverage:
  - id: D1
    description: "The admin reaches Act on behalf from the fourth Overview tile order, picks a teacher, and keeps a pinned live-region attribution banner; the picker never repoints the session and switching with unsaved content confirms first"
    requirement: BHLF-04
    verification:
      - kind: automated_ui
        ref: "app/test/on_behalf_screen_test.dart#acting-as shell: Overview lists the four admin tools in order and Back keeps the shell section"
        status: pass
      - kind: automated_ui
        ref: "app/test/on_behalf_screen_test.dart#acting-as shell: selecting a teacher pins the acting-as banner and never repoints the session uid"
        status: pass
      - kind: automated_ui
        ref: "app/test/on_behalf_screen_test.dart#acting-as shell: switching teacher with unsaved content confirms; Cancel keeps the selection and Switch replaces it"
        status: pass
    human_judgment: false
  - id: D2
    description: "On-behalf meetings: the selected teacher's rows only, every schedule/start/end body carries teacher_id (never the admin uid), empty permission maps still enable the controls, a 409 refreshes and a 404 clears the selection"
    requirement: BHLF-01
    verification:
      - kind: automated_ui
        ref: "app/test/on_behalf_screen_test.dart#meetings: only the selected teacher rows render and every request carries the target"
        status: pass
      - kind: automated_ui
        ref: "app/test/on_behalf_screen_test.dart#meetings: an admin with an empty permission map can start and end a teacher meeting"
        status: pass
      - kind: automated_ui
        ref: "app/test/on_behalf_screen_test.dart#meetings: a 409 mismatch renders the fixed copy and refreshes the list"
        status: pass
      - kind: automated_ui
        ref: "app/test/on_behalf_screen_test.dart#meetings: a 404 clears the selection with the teacher-gone copy"
        status: pass
      - kind: automated_ui
        ref: "app/test/on_behalf_screen_test.dart#meetings: switching teachers never shows the previous rows while loading"
        status: pass
    human_judgment: false
  - id: D3
    description: "On-behalf exams: teacher-filtered rows, target-carrying create/publish, draft-only Publish and published-only Close, one destructive close dialog, an in-window 409 that keeps the chip, and a filtered results deep link"
    requirement: BHLF-02
    verification:
      - kind: automated_ui
        ref: "app/test/on_behalf_screen_test.dart#exams: only the selected teacher exams render and create/publish send the target"
        status: pass
      - kind: automated_ui
        ref: "app/test/on_behalf_screen_test.dart#exams: a draft row offers Publish only and a published row offers Close only"
        status: pass
      - kind: automated_ui
        ref: "app/test/on_behalf_screen_test.dart#exams: Close opens the only destructive confirmation and Cancel sends no request"
        status: pass
      - kind: automated_ui
        ref: "app/test/on_behalf_screen_test.dart#exams: a 409 in-window close keeps the published chip and shows the fixed copy"
        status: pass
      - kind: automated_ui
        ref: "app/test/on_behalf_screen_test.dart#exams: View results opens All results pre-filtered to that exam"
        status: pass
    human_judgment: false
  - id: D4
    description: "Backstop: long teacher names/emails in banner lines render one-line ellipsis with the full identity in the composed Semantics label"
    verification:
      - kind: automated_ui
        ref: "app/test/on_behalf_screen_test.dart#acting-as shell: a long teacher name and email ellipsize to one line with the full value in the banner semantics"
        status: pass
    human_judgment: true
    rationale: "The mechanical ellipsis and semantics properties are test-proven, but whether the truncated banner reads well visually is a held-out visual UI-state check reserved for UAT, never a silent pass."

duration: 42min
completed: 2026-12-12
status: complete
---

# Phase 7 Plan 4: Admin-on-Behalf UI Summary

**An acting-as surface with a pinned attribution banner, the teacher meeting and exam forms extracted into shared composers, target-carrying on-behalf actions, one destructive close dialog and a filtered results deep link**

## Performance

- **Duration:** 42 min
- **Started:** 2026-12-12T07:47:34Z
- **Completed:** 2026-12-12T08:29:26Z
- **Tasks:** 3
- **Files modified:** 9

## Accomplishments

- `actingAsProvider` holds the selected teacher as local Riverpod state only. The widget tests assert `teacherUidProvider` is untouched after every picker interaction, so no selection can repoint the session, the token or a Firestore read (T-07-15).
- The Overview admin tools section now shows four ordered tiles (`admin-tools-permissions`, `admin-tools-on-behalf`, `admin-tools-results`, `admin-tools-audit`); both new tiles push root-navigator routes and Back keeps the shell section.
- `OnBehalfScreen` pins the live-region `ActingAsBanner` above the scroll body, sorts the picker by display name then email, handles loading/empty/error picker states, and confirms a teacher switch only when the `OnBehalfDraftGuard` reports unsaved content.
- `MeetingComposer` and `ExamComposer`/`ExamComposerController` were extracted from the teacher screens with per-surface key sets. The teacher suites (`teacher_screens_test.dart`, `teacher_exams_test.dart`, `teacher_permission_gating_test.dart`) pass unchanged.
- Every on-behalf request carries `teacher_id` from the selection; the recorded bodies are asserted to never contain the admin uid. Start/End, Create/Publish/Close gate on `caller.role == 'admin'` only, so empty permission maps still act (A-06).
- A 409 renders the fixed action copy and refreshes the list; a 404 clears the selection with "That teacher no longer exists. Pick another teacher."; switching teachers drops the previous rows, form text and status overrides (A-09).

## Task Commits

Each task was committed atomically (TDD: RED then GREEN):

1. **Task 1 RED: failing acting-as shell tests** - `7077fac` (test)
2. **Task 1 GREEN: acting-as shell with pinned banner and four tiles** - `d4069c3` (feat)
3. **Task 2 RED: failing on-behalf meetings tests** - `8ba0c9d` (test)
4. **Task 2 GREEN: shared meeting composer + on-behalf meetings** - `0b6e21f` (feat)
5. **Task 3 RED: failing on-behalf exams tests** - `185a228` (test)
6. **Task 3 GREEN: shared exam composer + on-behalf exams** - `acbe4f8` (feat)

**Plan metadata:** this docs commit

## Files Created/Modified

- `app/lib/features/admin/acting_as_provider.dart` - `ActingAsNotifier`/`actingAsProvider` (select/clear, local-only)
- `app/lib/features/admin/on_behalf_providers.dart` - `onBehalfMeetingsProvider`/`onBehalfExamsProvider` families (empty uid issues no request; filter by owner projection)
- `app/lib/features/admin/on_behalf_screen.dart` - picker, banner, draft guard, switch confirmation, meeting/exam composers and cards, close dialog, results link, fixed-copy error handling
- `app/lib/features/admin/overview_screen.dart` - two new tiles in the UI-SPEC order
- `app/lib/features/teacher/meeting_composer.dart` - `MeetingComposerKeys`/`MeetingComposer` shared by teacher and admin
- `app/lib/features/teacher/exam_composer.dart` - `ExamComposerKeys`/`ExamComposerController`/`ExamComposer` plus the moved draft models
- `app/lib/features/teacher/meetings_screen.dart` - delegates its form; parses `teacher_id`
- `app/lib/features/teacher/exam_builder_screen.dart` - delegates its form to the controller/composer
- `app/test/on_behalf_screen_test.dart` - 15 widget tests over a recording http stub

## Decisions Made

- The switch confirmation is driven by a guard object rather than by reaching into composer internals; the composers report content changes into it, and confirming clears it.
- `kScheduleDisabledReason` and the exam draft models moved into the composer files and are re-exported from the teacher screens so existing imports and tests stay valid without duplication.
- The on-behalf composer's own Publish publishes the exam id returned by its last Create; row-level Publish/Close are the primary per-exam actions.
- After a successful create the client discards the answer-key-bearing response and clears every local answer index, exactly like the teacher builder.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Test finders were ambiguous against the dropdown's rendered items**
- **Found during:** Task 1 GREEN
- **Issue:** `find.text(name)` matched both the banner line and the dropdown's IndexedStack item; `find.text(longName)` never matched because the banner renders "Acting as {name}".
- **Fix:** Scoped the banner assertions with `find.descendant` and matched the composed name line.
- **Files modified:** app/test/on_behalf_screen_test.dart
- **Verification:** the acting-as shell tests pass.
- **Committed in:** `d4069c3`

**2. [Rule 1 - Bug] Row actions below the fold were not tappable without scrolling**
- **Found during:** Task 2 GREEN
- **Issue:** `tester.tap` on `on-behalf-start-m1` silently missed when the card sat below the 800x600 viewport (the PATCH never left the test).
- **Fix:** `tester.ensureVisible` before the row-action taps, matching the existing teacher tests.
- **Files modified:** app/test/on_behalf_screen_test.dart
- **Verification:** the recorded PATCH bodies are now asserted.
- **Committed in:** `0b6e21f`

**3. [Rule 1 - Bug] The teacher-gone copy vanished when the 404 cleared the selection**
- **Found during:** Task 2 GREEN
- **Issue:** the action error was rendered inside the selected-teacher branch, so clearing the selection on 404 removed the explanation with it.
- **Fix:** moved the action error above both sections so it survives the selection being cleared.
- **Files modified:** app/lib/features/admin/on_behalf_screen.dart
- **Verification:** the 404 widget test finds the copy and the disabled reason lines.
- **Committed in:** `acbe4f8`

---

**Total deviations:** 3 auto-fixed (2 test-harness bugs, 1 UI-state bug)
**Impact on plan:** No scope creep; every fix protected an acceptance criterion that would otherwise have failed silently.

## TDD Gate Compliance

| Task | RED | GREEN | Notes |
|------|-----|-------|-------|
| Task 1 | `7077fac` | `d4069c3` | RED: 5 failing on assertions after the shell/skeleton compiled |
| Task 2 | `8ba0c9d` | `0b6e21f` | RED: 5 failing on assertions, no compile failure |
| Task 3 | `185a228` | `acbe4f8` | RED: 5 failing on assertions, no compile failure |

The strict `gsd_run check tdd-red-evidence` classifier is unavailable in this subagent environment; the real command output and semantic assessment are preserved in `.gsd/tdd-evidence/07-04/task{1,2,3}-red.{txt,json}` and summarized here.

## Issues Encountered

- `gsd_run` is not available inside this subagent environment, so the SDK-driven STATE.md/ROADMAP.md/REQUIREMENTS.md handlers could not be invoked; they were updated directly in the final docs commit (same as 07-01/07-02/07-03).
- Sequential dispatch on the main working tree (`branching_strategy: none`): commits landed on `master` as instructed.

## Threat Model Notes

- T-07-15: the picker only writes `actingAsProvider`; tests assert `teacherUidProvider` and the bearer session are unchanged.
- T-07-16: 409 renders fixed copy and refreshes; 404 clears the selection; no raw server message is rendered.
- T-07-17: the screens are only reachable from the admin Overview; a 403 maps to the fail-closed admin copy.
- T-07-18: the banner is pinned on every on-behalf state and every body names the target.
- T-07-SC: no package was added.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Phase 7 is complete on the UI side: BHLF-01/02/03/04 all have their server and client surfaces.
- Phase 8 can consume the `closed` lifecycle and replace the in-window close guard with attempt continuity; the client already renders the 409 copy.
- The held-out visual backstop (banner/results overflow) stays a UAT item.

## Self-Check: PASSED

- Created files exist: `acting_as_provider.dart`, `on_behalf_providers.dart`, `on_behalf_screen.dart`, `meeting_composer.dart`, `exam_composer.dart`, `on_behalf_screen_test.dart`.
- Task commits exist on HEAD: `7077fac`, `d4069c3`, `8ba0c9d`, `0b6e21f`, `185a228`, `acbe4f8`.
- Full suite: 197 tests pass; `flutter analyze` reports no issues.

---
*Phase: 07-admin-on-behalf-actions*
*Completed: 2026-12-12*
