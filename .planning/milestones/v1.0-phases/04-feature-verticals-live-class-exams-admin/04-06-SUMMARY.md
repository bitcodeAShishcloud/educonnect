---
phase: 04-feature-verticals-live-class-exams-admin
plan: 06
subsystem: teacher-ui-and-api
tags: [flutter, riverpod, material3, firestore, express, firebase-functions, exam-projection, rbac]
requires:
  - phase: 04-feature-verticals-live-class-exams-admin/04-02
    provides: "roleSectionProvider section seam and the three Teacher destinations wired through AdaptiveShell"
provides:
  - "Ownership-filtered teacher roster read from client-readable classes"
  - "Meeting schedule form that never sends a room-name field; server room name echoed back"
  - "Start class status PATCH that fires the meeting-status push, with server-sourced status chip"
  - "GET /api/teacher/exams with a field-by-field metadata projection and token-based ownership"
affects:
  - "04-07 Teacher exam builder/results — consumes the metadata list route for reload; the Exams section placeholder is replaced there"
  - "04-08/04-09 Student exam surfaces — reuse the same no-answer-key projection discipline"
  - "Phase 5 final rules and adversarial ownership tests"
actuals:
  tokens: 18666
  tasks: 2
  commits: 4
tech-stack:
  added: []
  patterns:
    - "Field-by-field NEW-object projection (never spread a stored exam) for metadata lists"
    - "Injectable firestoreProvider + verified-token actor for ownership-scoped list services"
    - "authStateProvider-derived uid seam so teacher surfaces are testable with no Firebase initialisation"
key-files:
  created:
    - app/lib/features/teacher/roster_screen.dart
    - app/lib/features/teacher/meetings_screen.dart
    - app/test/teacher_screens_test.dart
    - functions/test/teacher-exams.test.js
  modified:
    - app/lib/features/dashboard/teacher_dashboard.dart
    - app/test/navigation_sections_test.dart
    - functions/src/routes/teacherRoutes.js
    - functions/src/services/examService.js
    - functions/test/examService.test.js
    - .planning/phases/04-feature-verticals-live-class-exams-admin/04-USER-SETUP.md
key-decisions:
  - "teacherUidProvider reads authStateProvider (overrideable, fail-closed) instead of FirebaseAuth.instance; RosterScreen applies a second ownership filter at the render boundary (T-04-11)"
  - "Schedule body forwards exactly class_id, title and scheduled_time; the room name is displayed only from the server response and no room-like key ever leaves the client (T-04-12)"
  - "Start class is the visible PATCH status=ongoing affordance that fires the second meeting push; the status chip label is derived from the server value, never local optimism (D-07, G5)"
  - "projectExamMetadata builds a new object field by field — questions, correct_option_index and answer keys cannot leak; firestore.rules exams stays deny-all (T-04-14)"
  - "listTeacherExams filters by req.user.uid unless the actor is an admin; the new route lives inside the role-guarded teacher router (D-06)"
  - "The Teacher Exams section stays an intentional shared-EmptyState placeholder until 04-07 builds the exam builder and results"
patterns-established:
  - "Surface-specific empty/error copy with Retry and draft retention, mirroring the Admin screens from 04-03"
  - "Section-driven role dashboard bodies: index selects a body, never a privilege; forged indices reveal no data"
requirements-completed: [TEACH-01, TEACH-02, TEACH-03, TEACH-05]
coverage:
  - id: D1
    description: "Teacher roster lists only classes whose teacher_id matches the signed-in uid; empty and load-failure states use teacher-specific copy"
    requirement: TEACH-01
    verification:
      - kind: automated_ui
        ref: "app/test/teacher_screens_test.dart#roster lists only classes owned by the signed-in teacher"
        status: pass
      - kind: automated_ui
        ref: "app/test/teacher_screens_test.dart#empty roster renders the teacher-specific empty copy"
        status: pass
    human_judgment: false
  - id: D2
    description: "Schedule Meeting is disabled with a reason on empty input, posts only class_id/title/scheduled_time, retains the draft on failure, and renders the server-returned room name"
    requirement: TEACH-02
    verification:
      - kind: automated_ui
        ref: "app/test/teacher_screens_test.dart#schedule posts only allowed fields and renders the server room name"
        status: pass
      - kind: automated_ui
        ref: "app/test/teacher_screens_test.dart#schedule failure keeps the draft and shows canonical error + Retry"
        status: pass
    human_judgment: false
  - id: D3
    description: "Start class PATCHes status=ongoing and the chip renders scheduled/live/ended from the server value"
    requirement: TEACH-03
    verification:
      - kind: automated_ui
        ref: "app/test/teacher_screens_test.dart#Start class PATCHes ongoing and renders the live chip"
        status: pass
    human_judgment: false
  - id: D4
    description: "GET /api/teacher/exams returns a strict metadata whitelist with no questions or answer key, is ownership-scoped from the verified token, returns [] when empty, and inherits the mount guard"
    requirement: TEACH-05
    verification:
      - kind: integration
        ref: "functions/test/teacher-exams.test.js#GET /teacher/exams returns metadata only — no questions and no answer key"
        status: pass
      - kind: integration
        ref: "functions/test/teacher-exams.test.js#GET /teacher/exams is ownership-scoped from the verified token; admin sees all"
        status: pass
      - kind: unit
        ref: "functions/test/examService.test.js#projectExamMetadata builds a new object and drops questions and answer key"
        status: pass
    human_judgment: false
  - id: D5
    description: "Teacher dashboard switches between Meetings, Exams placeholder and Classes through roleSectionProvider at both breakpoints"
    requirement: TEACH-01
    verification:
      - kind: automated_ui
        ref: "app/test/teacher_screens_test.dart#teacher dashboard switches between meetings, exams and roster"
        status: pass
    human_judgment: false
  - id: D6
    description: "On a real Firebase project, scheduling and starting a class push every enrolled student with the same join URL, and the Cloud Run spend cap is still in place before the publish"
    requirement: TEACH-03
    verification: []
    human_judgment: true
    rationale: "No real Firebase credentials, ID tokens or enrolled devices exist in this environment; FCM delivery and the billing console guardrail are end-of-phase UAT items (04-USER-SETUP.md)."
  - id: D7
    description: "Long exam/class text wraps or truncates without horizontal scrolling in teacher rows"
    requirement: TEACH-01
    verification: []
    human_judgment: true
    rationale: "04-UI-SPEC.md holds these as visual backstops; widget tests assert ellipsis wiring but cannot judge rendered typography."
duration: 15min
completed: 2026-11-27
status: complete
plan_head_before: 90bbfc65c735a2e3acd231a8e2f9332c967c0bdd
plan_head_after: 89ff0ba6171dff06583e050cc548a2c748ff6981
---

# Phase 04: Feature Verticals — Live Class, Exams & Admin — Plan 06 Summary

**Ownership-filtered teacher roster and meeting schedule/start flows plus a field-by-field metadata-only exam list route that keeps the answer key on the server**

## Performance

- **Duration:** 15 min
- **Started:** 2026-11-27T08:51:11Z
- **Completed:** 2026-11-27T09:06:16Z
- **Tasks:** 2/2
- **Files modified:** 9 (4 created, 5 modified) plus the phase USER-SETUP checklist
- **Production commits:** 4 (2 RED, 2 GREEN)

## Accomplishments

- Built `RosterScreen`: client-readable classes filtered by the auth-stream uid, with a second render-time ownership filter, batch name, student identifiers and the exact teacher-roster empty/error copy.
- Built `MeetingsScreen`: schedule form that forwards only `class_id`, `title` and `scheduled_time`; the room name and join URL are rendered only from the server response; empty input disables submit with a reason label; failures keep the draft and show canonical copy with Retry.
- Added the visible Start class action that PATCHes `teacher/meetings/:id/status` with `ongoing`, so the `meeting-status` push actually fires, and a server-valued scheduled/live/ended chip plus a neutral End class action.
- Wired both screens into `TeacherDashboard` through `roleSectionProvider` (Meetings 0, Exams placeholder 1, Classes 2); no notification-center surface was added.
- Added `GET /api/teacher/exams` inside the role-guarded teacher router and `projectExamMetadata` / `listTeacherExams` in the service: a NEW object per exam with only the seven whitelisted fields, ownership from the verified token, admin override, and `[]` when empty.
- Left `firestore.rules` untouched: `exams` remains `allow read: if false` on the client.

## Task Commits

Each task followed RED -> GREEN with hooks enabled; `--no-verify` was never used.

**Task 1: Teacher roster, meeting scheduling and Start class**

1. `bc73b71` — `test(04-06): add failing teacher roster and meeting tests` (RED; Dart compile failure on missing production symbols)
2. `12978e9` — `feat(04-06): add teacher roster, meeting scheduling and Start class` (GREEN; 7/7 focused tests, 73/73 full Flutter suite)

**Task 2: Metadata-only teacher exam list route**

3. `2cc9c5b` — `test(04-06): add failing teacher exam metadata route tests` (RED; 6 new Node tests failed on missing projection/service/route)
4. `89ff0ba` — `feat(04-06): add metadata-only teacher exam list route` (GREEN; 41/41 Node tests)

**Plan metadata:** `docs(04-06): complete ...` closes this plan separately.

## TDD Gate Compliance

| Task | RED | GREEN | REFACTOR | Result |
|------|-----|-------|----------|--------|
| 1 | `bc73b71` (missing screens/providers, compile failure) | `12978e9` | — | Pass |
| 2 | `2cc9c5b` (missing projection/service/route) | `89ff0ba` | — | Pass |

`workflow.tdd_mode` is false, so no machine RED gate was required; both tasks still kept the RED -> GREEN ancestry contract. Real RED output is in the ignored `.gsd/tdd-evidence/04-06/` directory (`task1-red.txt`, `task2-red.txt`, plus record JSONs with semantic assessments). GREEN was minimal in both cycles, so no REFACTOR commits were made.

## Files Created/Modified

- `app/lib/features/teacher/roster_screen.dart` — uid seam, class projection provider, ownership-filtered roster with surface-specific states.
- `app/lib/features/teacher/meetings_screen.dart` — schedule form, server-only room name, Start/End status PATCHes and status chip.
- `app/lib/features/dashboard/teacher_dashboard.dart` — section-driven teacher bodies (Meetings / Exams placeholder / Classes).
- `app/test/teacher_screens_test.dart` — 7 widget tests for ownership, disabled/success/failure schedule, Start class and section switching.
- `app/test/navigation_sections_test.dart` — legacy teacher placeholder assertion updated for the wired Meetings surface.
- `functions/src/routes/teacherRoutes.js` — additive `GET /exams` inside the role-guarded router.
- `functions/src/services/examService.js` — `projectExamMetadata`, `listTeacherExams` and their exports.
- `functions/test/teacher-exams.test.js` — 4 route-level tests (whitelist, ownership/admin, empty, mount guard).
- `functions/test/examService.test.js` — 3 unit tests for the new projection and service.
- `04-USER-SETUP.md` — added the Cloud Run spend-cap confirmation item for a live publish.

## Decisions Made

- Ownership is derived from `authStateProvider` rather than a cached form/response value; the roster's second filter makes the render boundary testable and fail-closed.
- The room secret is server-generated and only echoed; no client room-name key exists anywhere in the schedule path.
- The metadata projection constructs a new object instead of spreading the exam document — the structural guarantee against answer-key leakage.
- The Exams section remains a documented placeholder (deferred to 04-07) rather than inventing a client-side exam list that would require exposing the answer key.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Flutter verify command lacked the project directory**
- **Found during:** Task 1 verification
- **Issue:** The plan's `<automated>` command `flutter test app/test/teacher_screens_test.dart` fails from the repo root with "No pubspec.yaml file found".
- **Fix:** Ran `/home/oncehuman/flutter-350/bin/flutter test test/teacher_screens_test.dart` from `app/`; all commands in this plan were executed from the correct directory.
- **Files modified:** none (command invocation only)

**2. [Rule 2 - Missing Critical] Added a fail-closed, injectable uid seam**
- **Found during:** Task 1 GREEN
- **Issue:** Reading `FirebaseAuth.instance.currentUser?.uid` directly would throw in any widget test and would not fail closed when the auth stream has no user.
- **Fix:** `teacherUidProvider` watches `authStateProvider`; when the uid is null, both list providers return `[]` without touching Firestore.
- **Files modified:** `app/lib/features/teacher/roster_screen.dart`, `app/lib/features/teacher/meetings_screen.dart`

**3. [Rule 1 - Bug] Schedule enablement did not rebuild on text entry**
- **Found during:** Task 1 GREEN test run
- **Issue:** The Schedule button stayed disabled after `enterText` because text changes did not trigger a rebuild.
- **Fix:** Added controller listeners that call `setState` on any text change.
- **Files modified:** `app/lib/features/teacher/meetings_screen.dart`

**4. [Rule 1 - Bug] Riverpod reused the first ProviderScope's overrides across re-pumps**
- **Found during:** Task 1 GREEN test run
- **Issue:** The dashboard section-switch test kept reading section 0 because a new `ProviderScope` at the same tree position preserved the old container.
- **Fix:** Gave each test scope a `UniqueKey`, forcing a fresh container with the requested overrides.
- **Files modified:** `app/test/teacher_screens_test.dart`

**5. [Rule 3 - Blocking] Legacy navigation test asserted the removed teacher placeholder**
- **Found during:** Task 1 overall verification
- **Issue:** `navigation_sections_test.dart` expected a shared `EmptyState` in the teacher dashboard; after wiring, the Meetings surface is correct.
- **Fix:** Updated that one assertion to expect the Meetings heading and Schedule Meeting button; the student placeholder assertion is unchanged. Full suite is 73/73.
- **Files modified:** `app/test/navigation_sections_test.dart`

**6. [Rule 3 - Blocking] Plan's spend-cap setup item was not in the phase checklist**
- **Found during:** Plan-level user_setup handling
- **Issue:** The plan's `user_setup.dashboard_config` item (confirm Cloud Run spend cap before a live publish) was absent from the existing phase user-setup file.
- **Fix:** Added it to `04-USER-SETUP.md` instead of creating a duplicate file.
- **Files modified:** `04-USER-SETUP.md`

---

**Total deviations:** 6 auto-fixed (2 blocking command/config gaps, 1 missing critical seam, 2 bugs, 1 stale test). **Impact:** No scope creep; all fixes were needed to make the new surfaces testable and to keep the full suites green. No plan functionality was dropped.

## Issues Encountered

None blocking. The two RED phases failed for the intended reasons; every GREEN iteration converged within the 3-attempt auto-fix budget.

## Known Stubs

| File | Line | Reason |
|------|------|--------|
| `app/lib/features/dashboard/teacher_dashboard.dart` | 44 | Teacher Exams section intentionally renders the shared `EmptyState` until 04-07 adds the exam builder and results UI. Recorded as an open stub in `.planning/WINDOWS.md`. |

## User Setup Required

External verification remains. See [04-USER-SETUP.md](./04-USER-SETUP.md) for the Firebase spend-cap confirmation, the Jitsi/copy checks and the six-target build/join matrix.

## Next Phase Readiness

- **04-07** can consume `GET /api/teacher/exams` for the answer-free reload and replace the Exams placeholder with the builder and results UI.
- No answer key crosses into client state in this plan; `firestore.rules` is unchanged and remains deny-all on `exams`.
- End-of-phase UAT still owes: a real-project schedule/start push check with the same join URL, the Cloud Run spend-cap confirmation, and the two held-out visual backstops.

## Self-Check: PASSED

- All 5 key created files exist on disk.
- All 4 production commits (`bc73b71`, `12978e9`, `2cc9c5b`, `89ff0ba`) are ancestors of HEAD.
- `npm --prefix functions test`: 41/41 pass. Full Flutter suite from `app/`: 73/73 pass.
- Recording-path gate: `grep -rv '^#' functions/src | grep -ci 'record'` = 2 (unchanged at HEAD=2/EXPECT=2).
- `firestore.rules` untouched; `exams` remains `allow read: if false`.

---
*Phase: 04-feature-verticals-live-class-exams-admin*
*Completed: 2026-11-27*
