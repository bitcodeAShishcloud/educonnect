---
phase: 04-feature-verticals-live-class-exams-admin
reviewed: 2026-11-27T18:47:40Z
depth: standard
files_reviewed: 41
files_reviewed_list:
  - app/lib/core/api/api_client.dart
  - app/lib/core/api/api_providers.dart
  - app/lib/core/routing/adaptive_shell.dart
  - app/lib/core/routing/app_router.dart
  - app/lib/core/routing/section_provider.dart
  - app/lib/features/admin/overview_screen.dart
  - app/lib/features/admin/classes_screen.dart
  - app/lib/features/admin/users_screen.dart
  - app/lib/features/admin/products_screen.dart
  - app/lib/features/teacher/roster_screen.dart
  - app/lib/features/teacher/meetings_screen.dart
  - app/lib/features/teacher/exam_builder_screen.dart
  - app/lib/features/teacher/results_screen.dart
  - app/lib/features/student/home_screen.dart
  - app/lib/features/student/exam_attempt_screen.dart
  - app/lib/features/student/result_screen.dart
  - app/lib/features/student/meeting_screen.dart
  - app/lib/features/video/jitsi_meeting_room.dart
  - app/lib/features/video/jitsi_native_platform.dart
  - app/lib/features/video/jitsi_iframe_platform.dart
  - app/lib/features/video/jitsi_iframe_bindings_stub.dart
  - app/lib/features/video/jitsi_iframe_bindings_web.dart
  - app/lib/features/video/jitsi_webview_platform.dart
  - app/lib/features/video/jitsi_external_platform.dart
  - app/lib/core/notifications/local_platform.dart
  - app/lib/features/dashboard/admin_dashboard.dart
  - app/lib/features/dashboard/teacher_dashboard.dart
  - app/lib/features/dashboard/student_dashboard.dart
  - firestore.rules
  - functions/src/routes/adminRoutes.js
  - functions/src/routes/examRoutes.js
  - functions/src/routes/studentRoutes.js
  - functions/src/routes/teacherRoutes.js
  - functions/src/services/examService.js
  - functions/src/services/firestoreService.js
  - functions/src/services/notificationService.js
  - functions/test/adminRoutes.test.js
  - functions/test/exam-draft.test.js
  - functions/test/examService.test.js
  - functions/test/push-triggers.test.js
  - functions/test/teacher-exams.test.js
findings:
  critical: 2
  warning: 10
  info: 5
  total: 17
  necessity: 1
status: issues_found
---

# Phase 4: Code Review Report

**Reviewed:** 2026-11-27T18:47:40Z
**Depth:** standard
**Files Reviewed:** 41
**Status:** issues_found

## Summary

Reviewed all Phase 4 source files at standard depth, including the new admin/teacher/student verticals, the Jitsi platform facade, the desktop notification fallback, `firestore.rules`, and the Cloud Functions route/service/test layers. Cross-checked the call chain into `functions/app.js`, `middleware.js`, `meetingService.js`, `claimsService.js`, `utils/time.js`, `utils/roomName.js`, and the approved `04-UI-SPEC.md`. The server-side Express routes are consistently guarded (mount-time `requireRole` plus in-service ownership checks), answer-key projection is field-by-field, grading uses the server clock, room names use a 144-bit CSPRNG, and all four push kinds share one whitelist. All 56 Node tests pass, but they do not exercise the two critical Firestore-rules gaps below.

Major concerns: `firestore.rules` is still the Phase 1 draft with unfulfilled TODOs that (a) let a student forge a graded submission directly through the client SDK and have the server replay it, and (b) expose every server-generated Jitsi room secret to any signed-in user. The exam builder also hardcodes a far-future start time, making every published exam unreachable in the current window. Jitsi control commands are inert in production, and the promised offline-save retry is never invoked.

Necessity reference was available and applied; one necessity finding is recorded (WR-10).

## Critical Issues

### CR-01: Client-writable `submissions` allow grade forgery that the server then replays

**File:** `firestore.rules:52-60`, `functions/src/services/examService.js:265-271`
**Issue:** The rules still allow a signed-in student to `create` any `submissions/{submissionId}` document if `request.auth.uid == request.resource.data.student_id` (line 54), with **no** check that `marks_obtained` is server-written, no exam-existence/enrollment/window check, and no immutability pin. `allow update` (lines 58-59) pins only `student_id`, so a student can also rewrite `marks_obtained` after the server's grade lands. This is not merely a rules-only concern: `submitExam` short-circuits on any existing submission (`if (existing.exists) return existing.data();`) using the deterministic id `${examId}_${uid}`. A student can therefore pre-create/read `submissions/ex1_<uid>` with a forged `marks_obtained`, then call `POST /api/exams/submit` and receive the forged grade as an "idempotent replay"; `listSubmissions` (`examService.js:478-483`) returns that same forged document to the teacher. The Phase 1 rule comment even flags the unfulfilled requirement: `// TODO Phase 2: marks_obtained server-only`. Every server-side grading control in this phase is bypassable through the client SDK.
**Fix:**
```javascript
// firestore.rules — submissions are Admin SDK (Cloud Function) writes only
match /submissions/{submissionId} {
  allow read: if ownsSubmission(resource) || roleIs('admin') || roleIs('teacher');
  allow write: if false; // grading is server-time/server-key only; remove TODO
}
```
Additionally, harden the replay path so a pre-existing document is trusted only if it was server-written (e.g. require a server-only `graded_at`/marker field or use a rules-inaccessible subcollection), rather than returning any client-created document verbatim.

### CR-02: Any signed-in user can read every meeting document, leaking the Jitsi room bearer secret

**File:** `firestore.rules:40-43`, `functions/src/services/meetingService.js:99-107,131-162`
**Issue:** `match /meetings/{meetingId} { allow read: if signedIn(); }` grants every authenticated user direct client-SDK read access to all meeting documents, including `jitsi_room_name`. The phase explicitly treats the server-generated room name as the *only* access control for a public `meet.jit.si` room (see `utils/roomName.js:4-8` and the UI-SPEC no-recording/best-effort notices), and the authorized join route (`getJoinInfo`, lines 131-152) carefully enforces teacher ownership or student enrollment. A malicious student or any account can bypass that route entirely with a direct collection read (`FirebaseFirestore.instance.collection('meetings').get()`), obtain all room secrets, and join any class. The `// TODO Phase 2: class membership` comment shows this was never implemented.
**Fix:** Deny all client reads of raw meeting documents and serve join information only through the authorized route (the same pattern already used for `exams`):
```javascript
match /meetings/{meetingId} {
  allow read: if false; // join_url/room secret only via /api/meetings/:id/join
  allow write: if false; // server-generated room name; Admin SDK only
}
```
If the teacher/student clients need meeting metadata for their lists, serve a metadata-only, room-name-free projection through the API instead of the raw collection.

## Warnings

### WR-01: Self-service user updates permit product/email/token tampering

**File:** `firestore.rules:31`, `functions/src/routes/adminRoutes.js:254-281`
**Issue:** `allow update: if isOwner(uid) && roleUnchanged()` checks only that `role` is unchanged. A student can directly patch their own `users/{uid}` document with `assigned_products`, `email`, `fcm_tokens`, `created_at`, or a mismatched `uid`. The admin-only product-assignment route resolves the recipient on the server and writes the product (lines 266-277), but the client can self-assign the same product with one Firestore `update()`, defeating that authority boundary; `student/home_screen.dart:185-193` renders `assigned_products` straight from the user doc. The rule's own `// TODO Phase 2: restrict to fcm_tokens only` was never completed.
**Fix:** Restrict client updates to the one field the client legitimately owns, and pin the rest:
```javascript
allow update: if isOwner(uid)
  && request.resource.data.diff(resource.data).affectedKeys()
       .hasOnly(['fcm_tokens'])
  && roleUnchanged();
```

### WR-02: Every teacher can read every student's submissions regardless of exam ownership

**File:** `firestore.rules:53`, `functions/src/services/examService.js:468-484`
**Issue:** `allow read: ... || roleIs('teacher')` grants any teacher direct access to all submission documents across all exams, while the server route deliberately scopes `listSubmissions` to exams the caller owns via `assertTeacherOwner`. The server-side ownership control is meaningless as an access boundary while the raw collection stays teacher-readable. (This is separate from the write vulnerability in CR-01.)
**Fix:** Deny direct client reads of `submissions` and rely on the owner-scoped API route, mirroring the `exams` collection. If direct reads are required, add an ownership predicate against the exam document (a `get()` lookup) rather than a bare `roleIs('teacher')`.

### WR-03: Raw `meetings` and `exams` client writes bypass server-generated room names and answer-key containment

**File:** `firestore.rules:42,49`, `functions/src/services/meetingService.js:98-108`, `functions/src/services/examService.js:414-425`
**Issue:** `meetings` allows `write` for any teacher and `exams` for any teacher/admin, with no ownership check and no server-only-field enforcement. A teacher can directly create/overwrite a meeting with a guessable `jitsi_room_name` (bypassing `generateJitsiRoomName()`'s 144-bit CSPRNG) or edit another teacher's exam questions/status, bypassing the create/publish services that validate class ownership and `correct_option_index`. The `// TODO Phase 2: server-only create w/ jitsi_room_name` and `// TODO Phase 2: server-only publish` comments remain unimplemented.
**Fix:** Set `allow write: if false;` for both collections; all writes already go through the Admin SDK services in `meetingService.js` and `examService.js`.

### WR-04: Every exam is created with a hardcoded far-future start time, so no student can take one

**File:** `app/lib/features/teacher/exam_builder_screen.dart:25,113-119,330-332`, `functions/src/services/examService.js:239-241`
**Issue:** `kDefaultExamStartTime = 1800000000000` (≈ 2027-01-15T08:00:00Z) is the only `startTime` ever passed to `createBody`. The builder form (lines 481-504) has title, class id and duration fields but no start-time control. Since `getExamForStudent` rejects any request where `nowMillis() < start_time`, every exam published in the current window returns `OUTSIDE_WINDOW` to students; `submitExam` applies the same gate through `isWithinWindow`. The core teacher→student exam vertical is unusable until that hardcoded date.
**Fix:** Add a start-time field to the builder and send the teacher-selected value (validated server-side by `toFirestoreTimestamp`), or default to a server-derived "now"/near-future value on the server rather than a client constant:
```dart
final start = DateTime.now().add(const Duration(minutes: 1)).millisecondsSinceEpoch;
final body = _draft.createBody(startTime: start);
```
Prefer having `createExam` compute the default from server time when `start_time` is omitted.

### WR-05: Offline save/submit retry is never called and the submit-error view has no Retry action

**File:** `app/lib/features/student/exam_attempt_screen.dart:325-327,367-386,501-525`
**Issue:** `reconnect()` (line 325) is the only retry mechanism, and a repository-wide search shows it is never invoked — `initState` (lines 417-434) starts a 1-second `tick()` timer but installs no connectivity or app-lifecycle listener. When `saveNow()` or `submit()` fails, `errorCopy` is set to `kOfflineSaveCopy` ("We'll retry when you're back online — don't close this screen"), but nothing ever retries. Worse, a failed `submit()` sets `phase = error` (lines 378-384), and the error branch of `build()` (lines 501-525) renders only a `Text` with no Retry button, so the student cannot resubmit from that screen at all. The UI-SPEC error contract requires a Retry action for load/submit failures.
**Fix:** Wire a connectivity/lifecycle listener in `_ExamAttemptScreenState` that calls `_controller.reconnect()` on return online, and add a Retry button to the error view:
```dart
TextButton(
  onPressed: () => controller.phase == ExamAttemptPhase.error
      ? controller.submit()
      : controller.reconnect(),
  child: const Text('Retry'),
)
```
Also re-arm the timer after a successful reconnect so auto-submit still fires.

### WR-06: Jitsi control-bar buttons are inert in production

**File:** `app/lib/features/video/jitsi_meeting_room.dart:190-224`, `app/lib/features/video/jitsi_iframe_platform.dart:99-105`, `app/lib/features/dashboard/student_dashboard.dart:58-60`
**Issue:** `_JitsiControlBar` only calls the injected `onCommand?.call(command)`. `JitsiMeetingRoom.build()` (lines 96-104) renders the bar but never forwards commands to the active platform — `JitsiIframePlatform.execute()` exists but is never wired. In the only production mount, `StudentDashboard.buildMeetingScreen` constructs `MeetingScreen` without `onCommand`, and `MeetingScreen` forwards that null to `JitsiMeetingRoom` (`meeting_screen.dart:213`), so all six controls (screen share, chat, raise hand, mic, camera, leave) are no-ops. The UI-SPEC/TEACH-04 expects best-effort moderation controls; the teacher UI does not even mount the room widget.
**Fix:** Own command dispatch in `JitsiMeetingRoom`: keep a controller reference from the active platform and pass a default `onCommand` that calls `JitsiIframePlatform.execute` for Web (and the native SDK equivalent for mobile), e.g.
```dart
Widget _buildBody(...) {
  ...
  case JitsiPlatformStrategy.iframe:
    return JitsiIframePlatform(..., onCommand: onCommand);
}
```
and have `JitsiIframePlatform` call its `execute()` from a passed callback; do not rely on callers to inject a production callback.

### WR-07: Web iframe view factory is re-registered on every join, producing a false "browser blocked" state

**File:** `app/lib/features/video/jitsi_iframe_bindings_web.dart:37`, `app/lib/features/video/jitsi_iframe_platform.dart:74-89`
**Issue:** `createJitsiIframeController` calls `ui_web.platformViewRegistry.registerViewFactory(elementId, ...)` on every construction, where `elementId` is derived only from the room name (`jitsi_iframe_platform.dart:66`). `MeetingScreen` can call `_startJoin()` repeatedly (Retry at line 241 and Rejoin at line 252), each mounting a fresh `JitsiIframePlatform` with the same id. Flutter Web's registry asserts on a duplicate `viewType`, throwing `UnsupportedError`/`FlutterError` in debug builds; `_construct()`'s broad `catch (_)` (line 85) then sets `_blocked = true` and shows "This browser blocked the video meeting" even though Jitsi is healthy.
**Fix:** Register each `elementId` once (guard with a `Set<String>` of registered ids) or generate a unique viewType per controller instance and pass that id to `HtmlElementView`; also dispose/unregister on controller disposal.

### WR-08: Admin account "Name" field is collected but silently discarded

**File:** `app/lib/features/admin/users_screen.dart:146-152`, `functions/src/services/firestoreService.js:86-100`
**Issue:** The create form renders a Name field (`_name`, lines 257-262) and clears it on success (line 152), but `_create()` posts only `{'email': email, 'role': _newRole}`. `createAuthUser(email)` does not set `displayName` and `buildUserDoc` has no `name` field, so `AdminUser.fromJson` always falls back to `''` and `displayName` always shows the email. The operator-entered name is lost with no error.
**Fix:** Include `'name': _name.text.trim()` in the POST body, add `name` to the server-side schema/`MUTABLE_USER_FIELDS`, and set `displayName` on the Auth user record — or remove the field if names are intentionally out of scope.

### WR-09: Admin class teacher dropdown is hardcoded to fictional IDs instead of real teacher UIDs

**File:** `app/lib/features/admin/classes_screen.dart:22,308-315`
**Issue:** `kClassTeacherChoices = ['t1','t2','t3','t4']` is the sole source for the per-class teacher dropdown. Real teacher accounts are created with Firebase Auth UIDs (`adminRoutes.js:69-73`), so a class genuinely owned by a teacher UID displays `t1` (line 313-315) and an admin cannot select any real teacher from the dropdown. The create form accepts a free-text teacher id, so the two paths disagree about what a teacher id is.
**Fix:** Populate the dropdown from `GET /api/admin/users` filtered to `role == 'teacher'` (uid/email pairs), and fall back to the stored `teacher_id` rather than silently substituting `t1`.

### WR-10: Impossible-state guard — `assertTeacherOwner` fails open when `actor` is absent

**File:** `functions/src/services/examService.js:363-369`
**Category:** necessity
**Issue:** `if (!actor) { return; }` is an unreachable branch: `functions/app.js:23` applies `authenticate()` to every request, `middleware.js:29-30` always assigns `req.user = { uid, role }`, and both call sites pass it explicitly (`teacherRoutes.js:73` and `:84`). The guarded "missing actor" state cannot occur in this deployment, so the branch defends against nothing; worse than dead code, it is a fail-open path that would grant any future caller that omits `actor` ownership of every exam.
**Fix:** Delete the `!actor` early return so the function requires a verified actor (optionally assert `if (!actor || !actor.uid) throw new ApiError('FORBIDDEN', 403, ...)` as a fail-closed invariant).

## Info

### IN-01: Unused outside-window copy constant

**File:** `app/lib/features/student/exam_attempt_screen.dart:29-32`
**Issue:** `kOutsideWindowCopy` with `{startTime}`/`{endTime}` placeholders is assigned to `errorCopy` in `load()` and `submit()`, but the outside-window view builds its own string via `outsideWindowText()` (lines 71-80, used at line 514). The constant is never displayed; a future edit to it would have no effect.
**Fix:** Remove the constant and its assignments, or make `outsideWindowText` the single source of that copy.

### IN-02: Assert-based Jitsi URL validation is stripped in release builds

**File:** `app/lib/features/video/jitsi_native_platform.dart:31-34`
**Issue:** `assert(joinUrl.startsWith('$_jitsiBaseUrl/'))` is the only "locked base URL" check, and Dart removes asserts in production. No current security impact (the SDK joins by server-generated `roomName`, not by `joinUrl`), but the comment overstates the guarantee.
**Fix:** Either remove the misleading assert and document that `joinUrl` is display-only, or replace it with a runtime check that fails closed (mirroring `isLockedJitsiJoinUrl` in `jitsi_external_platform.dart`).

### IN-03: Repeated status changes emit duplicate push notifications

**File:** `functions/src/services/meetingService.js:170-207`, `app/lib/features/teacher/meetings_screen.dart:277-290`
**Issue:** `setStatus` writes and notifies unconditionally even when the meeting already has the requested status, and the UI keeps both "Start class" and "End class" enabled. Tapping "Start class" twice sends two `meeting-status` FCM payloads/desktop events, unlike `publishExam` which claims the transition in a transaction to notify exactly once.
**Fix:** Read the current status and return early (or use a `status != current` conditional update) before calling the notifier.

### IN-04: Student home labels a teacher UID as a name

**File:** `app/lib/features/student/home_screen.dart:148,285-289`
**Issue:** `StudentClassInfo.teacherName` is populated from `data['teacher_id']` (a Firebase Auth UID) and rendered as `Teacher: <uid>`. The projection is deliberately whitelisted to avoid extra reads, but the label misrepresents the value against the UI-SPEC's teacher-name semantics.
**Fix:** Rename the field/label to `teacherId`/`Teacher id`, or resolve the teacher's display name through an authorized API projection.

### IN-05: Canonical error copy duplicated across four admin screens

**File:** `app/lib/features/admin/users_screen.dart:20-22`, `app/lib/features/admin/classes_screen.dart:17-18`, `app/lib/features/admin/products_screen.dart:17-18`, `app/lib/features/admin/overview_screen.dart:12-14`
**Issue:** Four identical literal copies of the UI-SPEC generic error string (`kAdminUsersErrorCopy`, `kAdminClassesErrorCopy`, `kAdminProductsErrorCopy`, `kAdminDashboardErrorCopy`) invite drift from the approved copywriting contract.
**Fix:** Define one shared constant (e.g. in `shared/widgets/error_banner.dart`) and reuse it in all four screens.

---

_Reviewed: 2026-11-27T18:47:40Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
