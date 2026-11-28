---
phase: 04-feature-verticals-live-class-exams-admin
fixed_at: 2026-11-27T19:35:45Z
review_path: .planning/phases/04-feature-verticals-live-class-exams-admin/04-REVIEW.md
iteration: 1
findings_in_scope: 12
fixed: 12
skipped: 0
status: all_fixed
---

# Phase 04: Code Review Fix Report

**Fixed at:** 2026-11-27T19:35:45Z
**Source review:** .planning/phases/04-feature-verticals-live-class-exams-admin/04-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 12 (CR-01, CR-02, WR-01 … WR-10, including the explicitly requested necessity finding WR-10)
- Fixed: 12
- Skipped: 0
- Out of scope (unchanged): IN-01 … IN-05

## Fixed Issues

### CR-01: Client-writable `submissions` allow grade forgery that the server then replays

**Status:** fixed
**Files modified:** `firestore.rules`, `functions/src/services/examService.js`
**Commit:** `103c169`
**Applied fix:** `submissions` is now Admin-SDK-only in Firestore rules (`allow write: if false`), so no client can pre-create or overwrite a graded document. `submitExam` additionally verifies that any replayed submission's `student_id`/`exam_id` match the requested pair before trusting it. Server-side grading, server clock and idempotent deterministic IDs are unchanged.

### CR-02: Any signed-in user can read every meeting document, leaking the Jitsi room bearer secret

**Status:** fixed
**Files modified:** `firestore.rules`, `functions/src/services/meetingService.js`, `functions/src/routes/teacherRoutes.js`, `functions/src/routes/studentRoutes.js`, `app/lib/features/teacher/meetings_screen.dart`, `app/lib/features/student/home_screen.dart`
**Commit:** `2f7914e`
**Applied fix:** Raw `meetings` reads and writes are denied by rules. The room name stays a server-only bearer capability released solely by the authorization-checked `/api/meetings/:id/join` route. Added `GET /api/teacher/meetings` (ownership-scoped) and `GET /api/student/meetings` (enrollment-scoped) with a field-by-field, room-name-free projection; both Flutter list consumers now use those APIs. No client constructs or writes a room name.

### WR-01: Self-service user updates permit product/email/token tampering

**Status:** fixed
**Files modified:** `firestore.rules`
**Commit:** `530740f`
**Applied fix:** Owner updates may now affect only `fcm_tokens` (`affectedKeys().hasOnly(['fcm_tokens'])`) with `roleUnchanged()` retained; product assignment, email and timestamps remain server-owned.

### WR-02: Every teacher can read every student's submissions regardless of exam ownership

**Status:** fixed
**Files modified:** `firestore.rules`
**Commit:** `8c42f6e`
**Applied fix:** `allow read: if false` on `submissions`, mirroring `exams`; all reads go through the owner-scoped API route. The now-unused `ownsSubmission` helper was removed.

### WR-03: Raw `meetings` and `exams` client writes bypass server-generated room names and answer-key containment

**Status:** fixed
**Files modified:** `firestore.rules`
**Commit:** `2639618`
**Applied fix:** `exams` writes are denied alongside the already-denied `meetings` writes; all writes go through Admin SDK services that enforce class ownership and validate `correct_option_index`. Stale Phase 1/2 TODO comments were replaced with accurate security intent.

### WR-04: Every exam is created with a hardcoded far-future start time

**Status:** fixed (behaviour change — manual UAT recommended)
**Files modified:** `functions/src/services/examService.js`, `app/lib/features/teacher/exam_builder_screen.dart`
**Commit:** `77d525a`
**Applied fix:** Removed `kDefaultExamStartTime` (1800000000000). `createExam` now derives a near-future default (`server now + 60s`) from the server clock when `start_time` is omitted, and still validates any supplied value through `toFirestoreTimestamp`. The builder gained an optional epoch-millis start-time field; blank defers to the server default.

### WR-05: Offline save/submit retry is never called and the submit-error view has no Retry action

**Status:** fixed (behaviour change — manual UAT recommended)
**Files modified:** `app/lib/features/student/exam_attempt_screen.dart`
**Commit:** `dee4a38`
**Applied fix:** `_ExamAttemptScreenState` now implements `WidgetsBindingObserver` and calls `controller.reconnect()` on app resume (the periodic timer stays armed for auto-submit). The error view has an accessible Retry button that resubmits after a submit failure and reconnects after a load/window failure, tracked by a new `submitFailed` flag.

### WR-06: Jitsi control-bar buttons are inert in production

**Status:** fixed (behaviour change — manual UAT recommended)
**Files modified:** `app/lib/features/video/jitsi_meeting_room.dart`, `app/lib/features/video/jitsi_iframe_platform.dart`
**Commit:** `93cd6d1`
**Applied fix:** `JitsiMeetingRoom` is now stateful and owns command dispatch: it registers the active platform controller and forwards all six control-bar commands to `JitsiIframePlatform.execute()` without requiring an injected caller callback. The injected `onCommand` seam remains for tests/embedders. (The reviewer's separate observation that the teacher dashboard does not mount the room widget was not changed: adding that navigation surface is a product decision, not part of the Fix contract.)

### WR-07: Web iframe view factory is re-registered on every join

**Status:** fixed (behaviour change — manual UAT recommended)
**Files modified:** `app/lib/features/video/jitsi_iframe_bindings_web.dart`
**Commit:** `8bbefcb`
**Applied fix:** A module-level `Set<String>` guards `platformViewRegistry.registerViewFactory`, so repeated Retry/Rejoin mounts with the same room-derived `elementId` reuse the registered factory instead of triggering the duplicate-viewType error and a false "browser blocked" state. The factory is intentionally never unregistered (the Web registry has no safe unregister), so a re-registration cannot throw later.

### WR-08: Admin account "Name" field is collected but silently discarded

**Status:** fixed
**Files modified:** `app/lib/features/admin/users_screen.dart`, `functions/src/routes/adminRoutes.js`, `functions/src/services/firestoreService.js`
**Commit:** `6c7ff6c`
**Applied fix:** The create POST now sends `name`; the route validates/normalises it and passes it to `createAuthUser` (Auth `displayName`) and `createUserDocument` (additive `name` field). Blank remains absent, preserving the locked schema for existing docs.

### WR-09: Admin class teacher dropdown is hardcoded to fictional IDs

**Status:** fixed
**Files modified:** `app/lib/features/admin/classes_screen.dart`
**Commit:** `13231d4`
**Applied fix:** Replaced `['t1','t2','t3','t4']` with a provider that loads real teacher uid/email pairs from `GET /api/admin/users` (role-filtered). A class's stored `teacher_id` is preserved as a fallback item so a real UID missing from the list is never silently reassigned; empty selections use an explicit Unassigned item.

### WR-10: Impossible-state guard — `assertTeacherOwner` fails open when `actor` is absent

**Status:** fixed: requires human verification
**Files modified:** `functions/src/services/examService.js`
**Commit:** `a63b942`
**Applied fix:** Removed the unreachable `if (!actor) return;` and replaced it with a fail-closed invariant that throws `FORBIDDEN` when the verified actor, uid or role is missing. (Recorded as requiring human verification because this is a necessity finding that removes a branch rather than repairing a failing path.)

## Verification

Gates ran in the **main checkout** (`/home/oncehuman/Ashish/teaching_app`); `workflow.use_worktrees` is `false`, so no isolated worktree was created and no recovery sentinel was used. Commits were made with the normal hook-enabled path (`gsd-tools query commit`, no `--no-verify`), one atomic commit per finding.

After **every** fix, both suites were re-run:

- `npm --prefix functions test` — **56/56 passing** at each step (baseline 56).
- `flutter test` from `app/` using `/home/oncehuman/flutter-350/bin/flutter` — **116/116 passing** at each step (baseline 116).

Tier-1 re-reads confirmed each edit; Tier-2 syntax checks passed for modified Node files (`node -c`) and the Web-only Dart binding (`dart format --output=none` parse check). Firestore rules have no offline compiler in this environment, so they were verified by structural re-read only; the emulator-based integration tests remain the authoritative rules check in the verifier phase.

No tests were added, removed, disabled or weakened. No credentials or unrelated files were touched; the pre-existing `.planning/state.json` modification and untracked planning files were left untouched and uncommitted. `04-REVIEW-FIX.md` itself is intentionally not committed.

---

_Fixed: 2026-11-27T19:35:45Z_
_Fixer: the agent (gsd-code-fixer)_
_Iteration: 1_
