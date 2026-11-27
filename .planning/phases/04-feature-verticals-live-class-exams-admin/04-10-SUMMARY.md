---
phase: 04-feature-verticals-live-class-exams-admin
plan: 10
subsystem: student-live-class-join
tags: [flutter, riverpod, material3, jitsi, bearer-capability, fail-closed-403, tdd]
requires:
  - phase: 04-feature-verticals-live-class-exams-admin/04-05
    provides: "JitsiMeetingRoom platform-strategy facade for native/iOS, Web IFrame, macOS webview and Linux/Windows external launch"
  - phase: 04-feature-verticals-live-class-exams-admin/04-09
    provides: "StudentHomeSource seam, four-section student home and the Meetings placeholder that this plan replaces"
  - phase: 04-feature-verticals-live-class-exams-admin/04-01
    provides: "One ApiClient HTTP seam whose GET carries no request body and whose token comes from the signed-in user"
provides:
  - "Authorized in-app meeting join that reads the server room secret from GET /api/meetings/:id/join and hands it unchanged to JitsiMeetingRoom"
  - "Fail-closed 403 state that mounts no room widget, no room name and no join URL"
  - "Connecting-to-the-meeting overlay with Cancel and a rejoin action"
  - "Upcoming-meeting rows with per-meeting Join Class CTAs wired to the meeting screen"
affects:
  - "Phase 5 human UAT — real Jitsi joins on Android, iOS, Web, macOS, Windows and Linux and a non-enrolled 403 check"
  - "Phase 5 final rules hardening — the join route remains server-authorized; no client role or uid crosses the boundary"
actuals:
  tokens: 7827
  tasks: 2
  commits: 4
  plan_head_before: 0d604a39dad6e5b4a2ad8e2ebeb0c5fc0d7b99b0
  plan_head_after: 1e3b81366e7b57925615296f1e973330e03496c1
tech-stack:
  added: []
  patterns:
    - "Server-provided room name and join URL are projected field by field into an in-memory model and forwarded verbatim to the facade"
    - "GET-only join request through the single ApiClient guarantees no role/uid/marks/answer key in a body"
    - "Injectable MeetingJoinLoader, platform seams and MeetingScreenBuilder keep widget tests free of Firebase, SDK channels and browsers"
    - "Private three-phase state machine (connecting -> joined | denied | failed | cancelled) with a cancellation guard on late futures"
key-files:
  created:
    - app/lib/features/student/meeting_screen.dart
    - app/test/student_meeting_test.dart
  modified:
    - app/lib/features/dashboard/student_dashboard.dart
    - app/lib/features/student/home_screen.dart
    - app/test/student_home_test.dart
    - app/test/navigation_sections_test.dart
key-decisions:
  - "The join is a GET with no body; caller role and uid arrive only in the bearer token, so no authority field can be forged by this screen (D-06, T-04-29)"
  - "Room name and join URL are consumed as opaque server strings, never constructed, logged, cached or persisted; a 403 throws before any projection (D-03)"
  - "The screen is a thin consumer of the Plan 05 facade — all platform seams are forwarded so the same widget serves all four strategies"
  - "The Meetings section carries the CTA on each upcoming-meeting row and passes only the meeting id through navigation"
  - "Cancel leaves the in-flight join harmless: the future is ignored after cancellation, avoiding a late room mount after the user backed out"
patterns-established:
  - "Fail-closed UI states assert the absence of sensitive widgets, not just the presence of error copy"
  - "Pre-existing navigation tests are re-scoped to the replaced surface rather than weakened"
requirements-completed: [STUD-02, VID-01, VID-02, VID-03]
coverage:
  - id: D1
    description: "Join info is fetched with GET /api/meetings/:id/join carrying no body, and the response is whitelisted to room name, join URL and title"
    requirement: STUD-02
    verification:
      - kind: unit
        ref: "app/test/student_meeting_test.dart#join GET carries only the meeting id and whitelists the room secret"
        status: pass
    human_judgment: false
  - id: D2
    description: "A 403 join response raises before any room projection and renders the exact fail-closed copy with no room widget, room name or join URL"
    requirement: STUD-02
    verification:
      - kind: unit
        ref: "app/test/student_meeting_test.dart#a 403 join response raises before any room projection"
        status: pass
      - kind: unit
        ref: "app/test/student_meeting_test.dart#a 403 renders fail-closed copy and no room data"
        status: pass
    human_judgment: false
  - id: D3
    description: "A connecting overlay with a 48dp Cancel control is visible while join info loads, and a cancelled future cannot mount a room later"
    requirement: STUD-02
    verification:
      - kind: unit
        ref: "app/test/student_meeting_test.dart#a connecting overlay with Cancel shows while join info loads"
        status: pass
    human_judgment: false
  - id: D4
    description: "The exact server room name and join URL reach JitsiMeetingRoom unchanged and the persistent no-recording notice stays visible"
    requirement: VID-01
    verification:
      - kind: unit
        ref: "app/test/student_meeting_test.dart#authorized join hands the exact server room and URL to the facade"
        status: pass
    human_judgment: false
  - id: D5
    description: "Meetings rows show upcoming meetings from client-readable docs with a per-meeting Join Class CTA and no placeholder"
    requirement: STUD-02
    verification:
      - kind: unit
        ref: "app/test/student_meeting_test.dart#Meetings section shows upcoming meetings with a Join Class CTA"
        status: pass
    human_judgment: false
  - id: D6
    description: "Tapping Join Class opens the meeting screen for that meeting id; the default factory builds the authorized MeetingScreen"
    requirement: STUD-02
    verification:
      - kind: unit
        ref: "app/test/student_meeting_test.dart#tapping Join Class opens the meeting screen for that meeting id"
        status: pass
      - kind: unit
        ref: "app/test/student_meeting_test.dart#the default meeting screen factory builds the authorized join surface"
        status: pass
    human_judgment: false
  - id: D7
    description: "Classes and Exams still render on every student section and the notification permission note remains in the dashboard"
    verification:
      - kind: unit
        ref: "app/test/student_meeting_test.dart#Classes and Exams still render and notification note stays"
        status: pass
      - kind: unit
        ref: "app/test/student_home_test.dart#dashboard routes every student section to the home surface"
        status: pass
    human_judgment: false
  - id: D8
    description: "Join one real Jitsi room on Android, iOS, Chrome Web, macOS, Windows and Linux and confirm a non-enrolled account gets the access-denied copy with no room data"
    requirement: VID-03
    verification: []
    human_judgment: true
    rationale: "No real Firebase project, enrolled accounts, ID tokens or six platform SDK builds exist in this environment. The facade resolver, platform fallbacks and the fail-closed 403 state are proven by injected tests, but a real public meet.jit.si join and a deployed server authorization failure require human target checks."
duration: 16min
completed: 2026-11-27
status: complete
---

# Phase 04: Feature Verticals — Live Class, Exams & Admin — Plan 10 Summary

**Student in-app Jitsi join fetches the server room secret through the authorized GET join route, fails closed on 403, and is reachable from per-meeting Join Class CTAs on the student home**

## Performance

- **Duration:** 16 min
- **Started:** 2026-11-27T18:17:23Z
- **Completed:** 2026-11-27T18:33:38Z
- **Tasks:** 2/2
- **Files modified:** 6 (2 created, 4 modified)
- **Production commits:** 4 (2 RED, 2 GREEN; no REFACTOR needed)

## Accomplishments

- Built `MeetingScreen`, a thin consumer of `GET /api/meetings/:meetingId/join` through the one `ApiClient`. The room name and join URL are projected field by field, passed to the Plan 05 `JitsiMeetingRoom` facade unchanged, and never constructed, logged or persisted by the client.
- A 403 renders the exact "You don't have access to this." copy and mounts no room widget, room-name text or join URL; a malformed response fails closed with a bounded 502 before any projection.
- Added a "Connecting to the meeting…" overlay with a 48dp Cancel action while the join is in flight. Cancelling ignores any late response so a room can never mount after the user backed out, and offers a rejoin action.
- Replaced the Plan 09 Meetings placeholder: upcoming meetings now render one row each with a "Join Class" CTA that pushes the meeting screen with only the meeting id. Classes, Exams, Products, the notification permission control and the desktop note are unchanged.
- Added injectable `MeetingJoinLoader`, Jitsi platform seams and `MeetingScreenBuilder` so all nine focused widget/unit tests run without Firebase, network, native channels or a browser.

## Task Commits

Every commit ran with pre-commit hooks enabled; `--no-verify` was never used. Commits landed on the configured main working tree under the orchestrator's explicit `SEQUENTIAL=true` dispatch (`git.branching_strategy: none`), the same pattern as 04-01 through 04-09.

**Task 1: Authorized meeting join screen with fail-closed 403**

1. `9101360` — `test(04-10): add failing authorized meeting join tests` (RED; compile failure on the planned join loader, screen, models and fail-closed copy)
2. `8f21fde` — `feat(04-10): add server-authorized in-app meeting join with fail-closed 403` (GREEN; 5/5 focused, 112/112 full suite at that point)

**Task 2: Replace the Meetings placeholder with the Join Class CTA**

3. `9a15460` — `test(04-10): add failing Meetings section wiring tests` (RED; compile failure on the `meetingScreenBuilder` seam and default factory)
4. `1e3b813` — `feat(04-10): replace Meetings placeholder with authorized Join Class CTA` (GREEN; 9/9 focused, 116/116 full suite)

**Plan metadata:** `docs(04-10): complete ...` closes this plan separately.

## TDD Gate Compliance

| Task | RED | GREEN | REFACTOR | Result |
|------|-----|-------|----------|--------|
| 1 | `9101360` (planned symbols missing; 0 tests discovered) | `8f21fde` | — | Pass |
| 2 | `9a15460` (planned dashboard seam missing; 0 tests discovered) | `1e3b813` | — | Pass |

`workflow.tdd_mode` is false, so no machine RED gate was mandatory. Both RED runs were captured as real, unmodified Flutter output in the ignored `.gsd/tdd-evidence/04-10/` directory (`task1-red.txt`, `task2-red.txt` plus record JSONs with semantic assessments). `gsd_run check tdd-red-evidence` returned `INVALID_RED (invalid_record)` for both because Dart/Flutter has no RED-evidence parser adapter (`format: unknown`, "Unsupported report format"); this is recorded honestly rather than fabricating a TAP or JUnit report. Each RED failure was on the planned behavior surface, not an unrelated suite regression, and both GREEN commits descend from their RED commits (verified with `git merge-base --is-ancestor`). GREEN was minimal in both cycles, so no REFACTOR commits were made.

## Files Created/Modified

- `app/lib/features/student/meeting_screen.dart` — `MeetingJoinInfo`, the GET-only `loadMeetingJoinInfo`, and `MeetingScreen` with connecting/joined/denied/failed/cancelled states.
- `app/test/student_meeting_test.dart` — nine tests for the join route, fail-closed 403, overlay/Cancel, facade values, Meetings CTA, navigation factory and preserved sections.
- `app/lib/features/student/home_screen.dart` — `onJoinMeeting` callback and per-meeting Join Class buttons; placeholder CTA removed.
- `app/lib/features/dashboard/student_dashboard.dart` — `MeetingScreenBuilder` seam, `buildMeetingScreen` factory and navigation for all three student destinations.
- `app/test/student_home_test.dart` — section-routing test updated from the replaced Meetings placeholder.
- `app/test/navigation_sections_test.dart` — Exams heading assertion scoped to the home surface now that the Meetings destination also reaches it.
- `.gsd/tdd-evidence/04-10/` — ignored real RED captures and record JSONs (not committed).

## Decisions Made

- The join request is a GET with no body; the caller's role and uid arrive only in the Firebase ID-token bearer header, so no client authority field can cross this boundary (D-06, T-04-29).
- Room name and join URL are opaque server capabilities: the client never builds, parses, logs or stores them, and a 403 throws before any field is projected (D-03).
- `MeetingScreen` takes an explicit `ApiClient` plus platform seams; the dashboard reads `apiClientProvider` once and closes over it, keeping widget tests free of Firebase initialisation and native SDK channels.
- Navigation passes only the meeting id. The room secret is fetched by the destination screen from the authorized server route, never from a list document or a route argument.
- Cancel is a local, non-destructive action: a `_cancelled` guard drops the late future and a Join Class rejoin button is offered; no new notification-center surface is introduced (A-UI-NOTIF-CENTER).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Plan verification command assumed the Flutter package root**
- **Found during:** Plan-level verification
- **Issue:** The plan's `flutter test app/test/student_meeting_test.dart` cannot run from the repository root because `pubspec.yaml` lives in `app/` (`Error: No pubspec.yaml file found`).
- **Fix:** Ran the same test paths from `app/` with `/home/oncehuman/flutter-350/bin/flutter test test/student_meeting_test.dart`; 9/9 focused, 116/116 full suite.
- **Files modified:** none (verification invocation only)

**2. [Rule 1 - Bug] RED fixture used a getter that `http.BaseRequest` does not define**
- **Found during:** Task 1 RED capture
- **Issue:** The recording HTTP client read `request.body`, which exists on `http.Request` but not on `http.BaseRequest`; the RED compile therefore also contained a fixture error alongside the intended missing-symbol failures.
- **Fix:** Changed to `(request as http.Request).body`; the ApiClient GET path always creates an `http.Request`.
- **Files modified:** `app/test/student_meeting_test.dart`
- **Commit:** `8f21fde`

**3. [Rule 1 - Bug] AbsorbPointer swallowed the Cancel tap**
- **Found during:** Task 1 GREEN verification
- **Issue:** The connecting overlay wrapped its own Cancel button in `AbsorbPointer`, so the tap missed and `pumpAndSettle` timed out on the still-animating spinner.
- **Fix:** Absorb only the content below the overlay; the overlay stays hit-testable so Cancel works.
- **Files modified:** `app/lib/features/student/meeting_screen.dart`
- **Commit:** `8f21fde`

**4. [Scope addition] Task 2 needed `home_screen.dart`, which its `<files>` list omitted**
- **Found during:** Task 2 implementation
- **Issue:** The Meetings section, its placeholder CTA and the meeting title live in `StudentHomeScreen`, not in `StudentDashboard`; the CTA cannot be wired from the dashboard alone.
- **Fix:** Added the `onJoinMeeting` callback and per-row Join Class buttons in `home_screen.dart`, then wired the navigation in `student_dashboard.dart`.
- **Files modified:** `app/lib/features/student/home_screen.dart`, `app/lib/features/dashboard/student_dashboard.dart`
- **Commit:** `1e3b813`

**5. [Rule 1 - Bug] Pre-existing tests asserted the replaced Plan 09 placeholder**
- **Found during:** Task 2 GREEN verification
- **Issue:** `student_home_test.dart` expected the Meetings placeholder at section 1, and `navigation_sections_test.dart` matched an unscoped "Exams" text that is now also present when the Meetings destination reaches the home surface.
- **Fix:** Updated the routing test to expect the home surface on all three sections and scoped the Exams heading assertion to `StudentHomeScreen`.
- **Files modified:** `app/test/student_home_test.dart`, `app/test/navigation_sections_test.dart`
- **Commit:** `1e3b813`

**6. [Rule 1 - Bug] Analyzer warnings in the new test helper**
- **Found during:** Task 2 post-GREEN `flutter analyze`
- **Issue:** An unnecessary cast on a statically typed `MeetingScreen` and a never-supplied optional `products` parameter on the fake source.
- **Fix:** Removed the cast and made `readProducts` return the empty list directly.
- **Files modified:** `app/test/student_meeting_test.dart`
- **Commit:** `1e3b813`

**7. [Rule 3 - Blocking] No RED-evidence parser adapter for Dart**
- **Found during:** Both RED phases
- **Issue:** `gsd_run check tdd-red-evidence` classifies the real Flutter output as `INVALID_RED (invalid_record)` because only TAP, JUnit, swift-testing, unittest and go-test formats are supported.
- **Fix:** Kept the unmodified output and record JSONs under the ignored `.gsd/tdd-evidence/04-10/` directory and reported the limitation in this summary instead of fabricating a supported-format report. `workflow.tdd_mode` is false, so no machine gate was mandatory.
- **Files modified:** none (evidence captured only)

---

**Total deviations:** 7 auto-fixed (2 verification/tooling limitations, 3 bugs, 1 scope addition, 1 test-hygiene fix). **Impact:** No scope creep or dropped functionality; every change was needed to make the tests executable, correct the behavior under test, or wire the CTA from the surface that actually owns it. No answer key, role or uid was added to any client request or model.

## Issues Encountered

None blocking. Both RED phases failed on their planned behavior surface and were captured with real output; each GREEN converged within the 3-attempt auto-fix budget. The Dart RED-classifier limitation is a harness constraint, documented above and not a gate violation.

## Verification

- `/home/oncehuman/flutter-350/bin/flutter test test/student_meeting_test.dart` — 9/9 pass (run from `app/`).
- `/home/oncehuman/flutter-350/bin/flutter test` — 116/116 pass (run from `app/`).
- `/home/oncehuman/flutter-350/bin/flutter analyze` — no issues in any file changed by this plan (five pre-existing warnings in unrelated files left untouched as out of scope).
- Recording-path gate: `grep -rv '^#' functions/src | grep -ci 'record'` = 2 (unchanged, EXPECT 2).
- Second-SDK gate: `grep -rv '^#' app/lib/features/video | grep -c 'jitsi_meet_flutter_sdk'` = 1 (unchanged, EXPECT 1); the new screen adds no SDK import.
- Placeholder scan: no `join-placeholder` or `meetings-placeholder` key remains in `app/lib`.
- TDD ancestry: both GREEN commits descend from their RED commits.

## User Setup Required

No new setup. [04-USER-SETUP.md](./04-USER-SETUP.md) already carries the `jitsi` item this plan's `user_setup` describes (room secret comes from the join route, no moderator guarantee promised in copy), plus the six-target build and join matrix. Those remain human-visible checks; no real credentials or SDK builds were attempted here.

## Next Phase Readiness

- Phase 4's in-app live-class path is complete: a student reaches the room from the Meetings section and the server authorizes every join.
- Phase 5 owes the six-target real-join UAT and the non-enrolled 403 check; these are `human_judgment: true` in coverage and recorded as an `unrun-verify` entry in `.planning/WINDOWS.md`.
- The broken-windows entry for the Plan 09 Meetings placeholder (id 31) was marked fixed; no new stub was introduced by this plan.
- End-of-phase UAT still carries the earlier exam clock-tamper, crash/reconnect and late-submit items from 04-09.

## Self-Check: PASSED

- Both created files exist on disk; all four modified files exist.
- All four production commits (`9101360`, `8f21fde`, `9a15460`, `1e3b813`) are ancestors of HEAD.
- Full suite 116/116; focused suite 9/9; no analyzer issues in changed files.
- Plan verification gates match their expected values; RED→GREEN ancestry verified; no file deletions in any commit.
- No untracked generated files from this plan (the pre-existing untracked `04-10-PLAN.md` belongs to the orchestrator).

---
*Phase: 04-feature-verticals-live-class-exams-admin*
*Completed: 2026-11-27*
