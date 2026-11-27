# Phase 4: Feature Verticals — Live Class, Exams & Admin - Research

**Researched:** 2026-11-27
**Domain:** Flutter feature verticals over an existing Firebase Gen 2 backend — Jitsi platform facade, server-authoritative timed exams, admin/teacher/student management, end-to-end push
**Confidence:** MEDIUM (in-repo contract facts HIGH — every route/service read this session; Jitsi platform APIs MEDIUM from official handbook + pub.dev; cross-target runtime behavior LOW where no target SDK is installed)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- [Exam autosave] Q: "How should answers survive crash/reconnect?" → Selected: "Server-written owner-only draft doc with incremental writes." **Reversibility:** costly — new collection and rule; user-approved. Exam submission grading remains server-authoritative.
- [Web Jitsi fallback] Q: "If the IFrame is blocked?" → Selected: "External-link fallback with clear copy and an 'Open in browser' action." **Reversibility:** cheap — one UI branch.

### Locked from earlier decisions
- Platform-strategy facade: `jitsi_meet_flutter_sdk` on Android/iOS; Jitsi IFrame API on Web; webview on macOS; external launch on Linux/Windows.
- Moderator controls are best-effort on public `meet.jit.si`; copy must state this honestly.
- Zero server-side video recording/storage; P2P only.
- Public route contract `/api/<role>/<resource>`; never trust client role/time/marks/answer keys.
- All three push triggers (product assigned, meeting created/started, exam published) use the Phase 2 notification service.
- Question shuffle is per-student deterrence only; server enforces window and grades.
- Exam countdown uses a server-time offset and resyncs on reconnect.

### Decided autonomously
- [Shuffle seed] Q: "How are questions shuffled?" → Selected: "Deterministic per-student seed derived from examId + uid so reconnect preserves order" — cheap to change: one helper.
- [Jitsi room widget] Q: "How are platform strategies organized?" → Selected: "One `JitsiMeetingRoom` widget delegating to platform facade classes" — cheap to change: internal structure only.
- [Results view] Q: "Where does the teacher see submissions?" → Selected: "Read-only results list from `/api/teacher/exams/:id/submissions`" — cheap to change: one screen.

### the agent's Discretion

Internal widget decomposition and test structure are at the agent's discretion within the approved UI-SPEC (to be generated for this phase) and the locked server contract.

### Deferred Ideas (OUT OF SCOPE)

Self-hosted Jitsi, real moderator guarantees, rich exam types, native desktop push, payments and AI proctoring stay out of scope.

</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| ADMIN-01 | Admin can create, read, update, and delete teacher and student accounts | Full CRUD at `/api/admin/users` already implemented `[VERIFIED: functions/src/routes/adminRoutes.js:44-153]`; role changes must go through `/api/auth/claims`, not the PATCH route `[VERIFIED: functions/src/routes/authRoutes.js:21-36]` |
| ADMIN-02 | Admin can create classes/batches and assign teachers and students to them | `POST /api/admin/classes` exists `[VERIFIED: functions/src/routes/adminRoutes.js:156-177]`; no GET/PATCH/DELETE class route — see Gap G2 |
| ADMIN-03 | Admin can assign a digital product/course to a student by email, which triggers a push notification (no email sent) | `assigned_products` is a mutable user field `[VERIFIED: functions/src/routes/adminRoutes.js:32-37]`; no email→uid lookup and no product-assigned notification — see Gap G3 |
| ADMIN-04 | Admin can view a monitoring dashboard with total users, active meetings, and scheduled exams | `GET /api/admin/dashboard` returns `{ users, meetings, exams }` via bounded `count()` `[VERIFIED: functions/src/routes/adminRoutes.js:179-192]`; counts are totals, not filtered — see Gap G4 |
| TEACH-01 | Teacher can view assigned classes and their students | No list route; `classes` is client-readable under current rules `[VERIFIED: firestore.rules:38-41]`; filter by `teacher_id` `[VERIFIED: functions/src/services/firestoreService.js:101-109]` |
| TEACH-02 | Teacher can create and schedule a Jitsi meeting; backend generates a unique hard-to-guess `jitsi_room_name` | `POST /api/teacher/meetings` implemented `[VERIFIED: functions/src/routes/teacherRoutes.js:19-26]`; room name `ec-` + 18 random bytes `[VERIFIED: functions/src/utils/roomName.js:13-17]` |
| TEACH-03 | A scheduled or started meeting triggers a push with a direct join link to every student of that class | `meeting-created` and `meeting-status` notifications implemented `[VERIFIED: functions/src/services/meetingService.js:115-122,197-204]`; no UI trigger for `ongoing` — see Gap G5 |
| TEACH-04 | Teacher acts as meeting moderator on a best-effort basis, with public-instance limitations documented | Locked best-effort decision `[VERIFIED: 04-CONTEXT.md:22]`; Jitsi mobile API has no `isModerator` option in 13.3.4 docs `[CITED: https://pub.dev/packages/jitsi_meet_flutter_sdk]` — see Gap G6 |
| TEACH-05 | Teacher can create MCQ exams, set start time and duration, and publish (triggers push) | `POST /api/teacher/exams` + `POST /api/teacher/exams/:examId/publish` implemented `[VERIFIED: functions/src/routes/teacherRoutes.js:44-62]`; no teacher exam-list route — see Gap G7 |
| TEACH-06 | Teacher can view submissions and results for exams they created | `GET /api/teacher/exams/:examId/submissions` implemented, ownership-scoped `[VERIFIED: functions/src/routes/teacherRoutes.js:66-73; functions/src/services/examService.js:345-359]` |
| STUD-01 | Student can view enrolled classes, assigned products, upcoming meetings, and scheduled exams | Classes/meetings client-readable; `exams` deny-all `[VERIFIED: firestore.rules:45-49]`; no student listing route — see Gap G8 |
| STUD-02 | Student can join a live class INSIDE the app via platform-appropriate Jitsi integration | `GET /api/meetings/:meetingId/join` returns room name + `join_url` after role/membership check `[VERIFIED: functions/src/services/meetingService.js:131-163]` |
| STUD-03 | Student can attempt a published exam only within its server-enforced window, with live countdown, per-student shuffle, auto-submit at zero | Sanitized projection includes `serverTime` `[VERIFIED: functions/src/services/examService.js:80-95]`; submit window + grading implemented `[VERIFIED: functions/src/services/examService.js:133-193]`; **draft autosave endpoint absent** — see Gap G9 |
| STUD-04 | Student can view their graded result immediately after submission | Submit response carries `marks_obtained`, `answers`, `auto_submitted` `[VERIFIED: functions/src/services/examService.js:179-191]` |
| VID-01 | A reusable `JitsiMeetingRoom` widget provides screen share, chat, hand-raise, and audio/video controls | SDK methods documented `[CITED: https://pub.dev/packages/jitsi_meet_flutter_sdk]`; IFrame `executeCommand` names documented `[CITED: https://jitsi.github.io/handbook/docs/dev-guide/dev-guide-iframe-commands]` |
| VID-02 | Live classes are P2P with ZERO server-side video recording or storage | Public `meet.jit.si` + no recording path in backend; locked no-recording decision `[VERIFIED: 04-CONTEXT.md:23]` |
| VID-03 | Web uses the Jitsi IFrame API; macOS uses a webview; Linux/Windows use an external-launch fallback | `webview_flutter 4.14.1` pinned `[VERIFIED: app/pubspec.yaml:28]`; `url_launcher` explicitly deferred to Phase 4 `[VERIFIED: app/pubspec.yaml:29-32]`; Web ❌ for SDK `[CITED: https://pub.dev/packages/jitsi_meet_flutter_sdk]` |
| NOTIF-04 | Push triggers fire for (1) product assigned, (2) meeting created/started, (3) exam published | Two of three implemented; product-assigned missing — see Gap G3 |
| EXAM-04 | The countdown uses a server-time offset (never device clock) and resyncs on reconnect | `projectExam()` returns `start_time` (epoch millis) + `serverTime` `[VERIFIED: functions/src/services/examService.js:80-95]`; client offset+resync still to build |

</phase_requirements>

## Summary

Phase 4 is a **client-and-integration phase over a complete backend**, not a greenfield build. Phase 2 already ships every authoritative operation the three verticals need: role-gated admin/user/meeting/exam routes, server-generated Jitsi room secrets, sanitized exam reads with a server-time field, server-window grading with idempotent per-student submissions, and an FCM fan-out service that also persists client-readable desktop events. [VERIFIED: functions/app.js:29-57 — all six router groups mounted with role guards]. Phase 3 already ships the auth gate, role router, adaptive Material 3 shell, notification facade, and a real desktop Firestore listener. [VERIFIED: app/lib/main.dart:14-31; app/lib/core/routing/app_router.dart:105-152; app/lib/core/notifications/local_platform.dart:84-112]. The three role dashboards are still `EmptyState` placeholders, and **no feature screen calls the backend at all** — there is no HTTP client in `app/lib` and no `http` direct dependency in `app/pubspec.yaml`. [VERIFIED: app/lib/features/dashboard/admin_dashboard.dart:17-31; teacher_dashboard.dart:17-30; grep of app/lib found no `package:http`/`Authorization` usage; app/pubspec.yaml:19-32]

The most important research finding is a **contract gap list**: nine things the locked decisions require that the current backend does not provide (G1–G9 below). Three are load-bearing and must be resolved at planning time rather than discovered mid-execution: **(G9) the locked server-written owner-only exam-draft autosave has no route, no collection, and no rule**; **(G3) product assignment by email has no lookup endpoint and no push trigger**; **(G7/G8) neither teacher nor student has a way to *list* exams**, because `exams` denies all client reads and only single-ID routes exist. These are additive backend/rules changes inside a phase otherwise scoped to the client, so the planner must decide whether Phase 4 owns them or defers them with an explicit user checkpoint. [VERIFIED: firestore.rules:45-49; functions/src/routes/studentRoutes.js:14-28; functions/src/routes/teacherRoutes.js:15-75; functions/src/services/notificationService.js:184-193]

The Jitsi platform question is settled enough to plan: 13.3.4 supports Android (min API 26) and iOS (15.1+) only, Web is explicitly ❌, and the official IFrame API provides `new JitsiMeetExternalAPI(...)` plus `executeCommand('toggleAudio'|'toggleVideo'|'toggleChat'|'toggleRaiseHand'|'toggleShareScreen'|'hangup')`. [CITED: https://pub.dev/packages/jitsi_meet_flutter_sdk; https://jitsi.github.io/handbook/docs/dev-guide/dev-guide-iframe-commands] Moderator commands (`muteEveryone`, `kickParticipant`, `endConference`) exist in the API but are moderator-gated and deployment-dependent; the locked decision is best-effort copy, not a promise. [VERIFIED: 04-CONTEXT.md:21-23]

**Primary recommendation:** Build Phase 4 as a thin `ApiClient` + Riverpod feature providers + three vertical widget trees, add the minimal additive backend/rules changes for G3/G7/G8/G9 in the same phase behind a human checkpoint, and treat every six-target build, Jitsi join, and push smoke test as `checkpoint:human-verify` — this host proves Web build and source-level tests only.

### Verbatim In-Repo Values (source of truth — quoted, not paraphrased)

Every discrete in-repo value used below or in code skeletons is quoted here from a file opened this session. Code examples use only values in this block; anything else is tagged `[ASSUMED]` inline.

**Roles, HTTP envelope, mounts** — [VERIFIED: functions/src/middleware.js:10,61; functions/app.js:35,41,47,52,57]
```js
const ALLOWED_ROLES = ['admin', 'teacher', 'student'];
res.status(status).json({ error: { code, message } });
app.use('/admin', requireRole(['admin']), createAdminRouter());
app.use('/teacher', requireRole(['teacher', 'admin']), createTeacherRouter());
app.use('/student', requireRole(['student']), createStudentRouter());
app.use('/exams', requireRole(['student']), createExamRouter());
app.use('/meetings', createMeetingRouter());
```

**Admin mutability + dashboard** — [VERIFIED: functions/src/routes/adminRoutes.js:31-37,179-192]
```js
const IMMUTABLE_USER_FIELDS = new Set(['uid', 'role', 'created_at']);
const MUTABLE_USER_FIELDS = new Set([
  'name',
  'email',
  'fcm_tokens',
  'assigned_products',
]);
res.status(200).json({ users, meetings, exams });
```

**Claims response** — [VERIFIED: functions/src/services/claimsService.js:40]
```js
return { uid, role, tokenRefreshRequired: true };
```

**Meeting doc + notification + join info** — [VERIFIED: functions/src/services/meetingService.js:19,21,100-108,115-122,154-162]
```js
const JITSI_BASE_URL = 'https://meet.jit.si';
const LOCKED_STATUSES = Object.freeze(['scheduled', 'ongoing', 'ended']);
const meeting = {
  meeting_id: meetingId,
  class_id: classId,
  teacher_id: teacherUid,
  title,
  scheduled_time: scheduledTimestamp,
  jitsi_room_name: jitsiRoomName,
  status: 'scheduled',
};
  kind: 'meeting-created',
  classId,
  meetingId,
  title,
  roomName: jitsiRoomName,
  joinUrl: buildJoinUrl(jitsiRoomName),
  return {
    meeting_id: meeting.meeting_id,
    class_id: meeting.class_id,
    title: meeting.title,
    status: meeting.status,
    scheduled_time: meeting.scheduled_time,
    jitsi_room_name: meeting.jitsi_room_name,
    join_url: buildJoinUrl(meeting.jitsi_room_name),
  };
```

**Room secret** — [VERIFIED: functions/src/utils/roomName.js:13-17]
```js
const ROOM_PREFIX = 'ec-';
const RANDOM_BYTES = 18;
function generateJitsiRoomName() {
  return `${ROOM_PREFIX}${randomBytes(RANDOM_BYTES).toString('base64url')}`;
}
```

**Exam projection (the only student-visible shape)** — [VERIFIED: functions/src/services/examService.js:80-95]
```js
return {
  examId: exam.exam_id,
  title: exam.title,
  start_time: toMillis(exam.start_time),
  duration_minutes: exam.duration_minutes,
  total_marks: exam.total_marks,
  questions: (exam.questions ?? []).map((question) => ({
    id: question.id,
    question_text: question.question_text,
    options: Array.isArray(question.options) ? [...question.options] : [],
    marks: question.marks,
  })),
  serverTime: nowMillis(),
};
```

**Exam create shape + submit result + publish notification** — [VERIFIED: functions/src/services/examService.js:136,179-190,289-299,334-338]
```js
const submissionId = `${examId}_${uid}`;
const result = {
  submission_id: submissionId,
  exam_id: examId,
  student_id: uid,
  answers: selected,
  marks_obtained: marks,
  auto_submitted: false,
};
transaction.set(submissionRef, {
  ...result,
  submitted_at: FieldValue.serverTimestamp(),
});
const exam = {
  exam_id: randomUUID(),
  class_id: classId,
  teacher_id: teacherUid,
  title,
  start_time: startTime,
  duration_minutes: durationMinutes,
  total_marks: totalMarks,
  questions,
  status: 'draft',
};
  kind: 'exam-published',
  classId: claim.classId,
  examId,
```

**Server window grace** — [VERIFIED: functions/src/utils/time.js:34-36]
```js
function isWithinWindow(now, startMillis, durationMinutes, graceMillis = 60000) {
  const deadline = startMillis + durationMinutes * 60000 + graceMillis;
  return now >= startMillis && now <= deadline;
}
```

**Notification event whitelist + persisted shape** — [VERIFIED: functions/src/services/notificationService.js:73-79,99-108]
```js
const EVENT_FIELD_WHITELIST = Object.freeze([
  'kind',
  'classId',
  'meetingId',
  'examId',
  'joinUrl',
]);
const event = {
  recipient_uids: [...recipientUids],
  created_at: FieldValue.serverTimestamp(),
};
```

**Desktop-known event kinds** — [VERIFIED: app/lib/core/notifications/local_platform.dart:32-36]
```dart
const Set<String> knownDesktopEventKinds = <String>{
  'meeting-created',
  'meeting-status',
  'exam-published',
};
```

**Firestore rules (exam/submission/event paths)** — [VERIFIED: firestore.rules:45-49,53-65,71-78]
```
    match /exams/{examId} {
      allow read: if false;
      allow write: if roleIs('admin') || roleIs('teacher');
    }
    match /notification_events/{eventId} {
      allow read: if signedIn() && request.auth.uid in resource.data.recipient_uids;
      allow write: if false;
    }
```

**User + class docs** — [VERIFIED: functions/src/services/firestoreService.js:85-94,101-109]
```js
  return {
    uid,
    email,
    role,
    fcm_tokens: [],
    assigned_products: [],
    created_at: FieldValue.serverTimestamp(),
  };
  return {
    class_id: classId,
    batch_name: batchName,
    teacher_id: teacherId,
    student_ids: studentIds,
    created_at: FieldValue.serverTimestamp(),
  };
```

**Client pins** — [VERIFIED: app/pubspec.yaml:15-32]
```yaml
  sdk: '>=3.14.0 <4.0.0'
  flutter_riverpod: 3.5.0
  firebase_core: 5.2.0
  firebase_auth: 7.1.0
  cloud_firestore: 7.2.0
  firebase_messaging: 17.1.0
  flutter_local_notifications: 23.0.3
  jitsi_meet_flutter_sdk: 13.3.4
  webview_flutter: 4.14.1
```

**Navigation destinations + breakpoints** — [VERIFIED: app/lib/core/routing/app_router.dart:18-75; app/lib/core/routing/adaptive_shell.dart:39,42]
```dart
// student: Classes, Meetings, Exams
// teacher: Meetings, Exams, Classes
// admin:   Users, Classes, Products, Overview
const double kCompactBreakpoint = 600;
const double kMultiPaneBreakpoint = 840;
```

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Admin user/class/product CRUD + monitoring counts | API / Backend | Browser / Client | All writes change another user's data or a role → must go through `verifyIdToken` + `requireRole`; client only renders forms. [VERIFIED: functions/app.js:35 — mount-time admin guard] |
| Teacher rosters, meeting list, exam builder draft state | Browser / Client | Database / Storage | Non-sensitive reads come from Firestore under rules; exam drafts containing the answer key must stay server-written (Gap G7). [VERIFIED: firestore.rules:45-49 — `allow read: if false;`] |
| Jitsi live class (screen share, chat, hand-raise, A/V) | Browser / Client | — | Platform-strategy widget owns media UX; no backend involvement beyond the room secret. [CITED: https://pub.dev/packages/jitsi_meet_flutter_sdk] |
| Exam attempt (shuffle, countdown, autosave, auto-submit) | Browser / Client | API / Backend | Client computes display order and offset countdown; server owns window, grading, and the authoritative draft/submission. [VERIFIED: functions/src/services/examService.js:80-95] |
| Push fan-out (all three triggers) | API / Backend | Database / Storage | Existing `notificationService.notifyClass()` resolves recipients from Firestore, sends FCM, and persists desktop events. [VERIFIED: functions/src/services/notificationService.js:160-182] |
| Desktop notification presentation | Browser / Client | Database / Storage | `LocalPlatform` listens to `notification_events` and shows local notifications only while the app runs. [VERIFIED: app/lib/core/notifications/local_platform.dart:84-112] |
| Exam answer key / grade | API / Backend | Database / Storage | Never client-visible; grading compares server-held `correct_option_index`. [VERIFIED: functions/src/services/examService.js:169-177] |

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Flutter SDK / Dart | 3.50.1 / 3.14.0 | Six-target client | Locally installed at `/home/oncehuman/flutter-350/bin/flutter`; `pub get`, `analyze`, `test`, `build web` already proven green. [VERIFIED: shell probe 2026-11-27; docs/TOOLCHAIN-VALIDATION.md:7-14] |
| flutter_riverpod | 3.5.0 | Feature providers, async state | Locked; existing `authStateProvider`/`roleProvider` are the entry points. [VERIFIED: app/pubspec.yaml:21; app/lib/core/auth/auth_providers.dart:13,63] |
| cloud_firestore | 7.2.0 | Roster/list reads + draft writes + desktop events | Real-time listeners already power the fallback. [VERIFIED: app/pubspec.yaml:24] |
| firebase_auth | 7.1.0 | ID token for `Authorization: Bearer` | Every API call needs `currentUser.getIdToken()`. [VERIFIED: app/pubspec.yaml:23; functions/src/middleware.js:22-30] |
| jitsi_meet_flutter_sdk | 13.3.4 | Android/iOS in-app meeting | Official Jitsi-maintained SDK, verified publisher `jitsi.org`, published 2026-11-19. [VERIFIED: app/pubspec.yaml:27; CITED: https://pub.dev/packages/jitsi_meet_flutter_sdk] |
| webview_flutter | 4.14.1 | macOS Jitsi embed | No Web/Linux/Windows support; those go iframe/external. [VERIFIED: app/pubspec.yaml:28] |
| `http` (NEW direct dep) | 1.6.0 | REST calls to the Gen 2 Express app | Currently only a **transitive** dependency; Dart forbids importing transitive deps, so a direct pin is required. [VERIFIED: app/pubspec.lock:272-279; CITED: https://pub.dev/api/packages/http] |
| `url_launcher` (NEW) | 6.3.3 | Web/Linux/Windows external Jitsi fallback | Explicitly deferred by the Phase 1 manifest comment; verified publisher `flutter.dev`, all six platforms supported. [VERIFIED: app/pubspec.yaml:29-32; CITED: https://pub.dev/packages/url_launcher] |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `dart:js_interop` / `package:web` | bundled with Flutter 3.50 | Web IFrame bridge (`JitsiMeetExternalAPI`) | Web only; `dart:html`/`dart:js_util` are deprecated. [CITED: .planning/research/STACK.md:56] |
| `firebase_messaging` | 17.1.0 | Foreground toast for push triggers | Mobile/Web only; unchanged from Phase 3. [VERIFIED: app/pubspec.yaml:25] |
| flutter_local_notifications | 23.0.3 | Desktop event presentation + web foreground toast | Desktop fallback and iOS/web foreground. [VERIFIED: app/pubspec.yaml:26] |
| Firebase Emulator Suite | firebase-tools 15.37.0 via `npx -y` | Rules/route verification at $0 | Firestore-only harness proven 8/8; use for any new draft/event rules. [VERIFIED: docs/EMULATOR-VALIDATION.md:7-34] |
| Material 3 (`package:flutter/material.dart`) | bundled | All screens, tokens from UI-SPEC | No new UI kit. [VERIFIED: app/lib/core/theme/app_theme.dart (theme in use); 04-UI-SPEC.md:22-26] |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `http` 1.6.0 direct pin (recommended) | `dio`, generated OpenAPI client | `http` is already resolved transitively at 1.6.0, so adding it is a zero-resolution change; `dio` is a new package with a legitimacy gate. [ASSUMED — judgment; no authoritative comparison fetched] |
| Plain `ApiClient` wrapper + Riverpod providers (recommended) | `go_router` deep links + `riverpod_generator` | Existing router is a plain role branch with no navigation stack by design [VERIFIED: app/lib/core/routing/app_router.dart:148-152]; adding a router reintroduces the stale-role caching problem. |
| IFrame `executeCommand` for Web controls (recommended) | Reimplementing controls outside the iframe | Official API already exposes `toggleAudio`, `toggleVideo`, `toggleChat`, `toggleRaiseHand`, `toggleShareScreen`, `hangup`. [CITED: https://jitsi.github.io/handbook/docs/dev-guide/dev-guide-iframe-commands] |
| `url_launcher` external fallback (locked) | Self-hosted iframe proxy | Self-hosting is explicitly out of scope and breaks free-tier-only. [VERIFIED: 04-CONTEXT.md:69] |

**Installation (human/toolchain gate — do not claim it ran here):**
```bash
cd app
flutter pub add http:1.6.0 url_launcher:6.3.3   # exact pins; never `latest_version`
flutter pub get && flutter analyze && flutter test
```

**Version verification performed this session:** `http 1.6.0` [VERIFIED: app/pubspec.lock:272-279] and pub.dev API `latest 1.6.0` (published 2025-11-10); `url_launcher 6.3.3` pub.dev API `latest` and package page [CITED: https://pub.dev/packages/url_launcher] (published 2026-10-02, verified publisher `flutter.dev`, support matrix Android SDK 24+ / iOS 13+ / Linux any / macOS 10.15+ / Web any / Windows 10+). Jitsi SDK 13.3.4 [VERIFIED: app/pubspec.yaml:27] matches pub.dev latest [CITED: https://pub.dev/packages/jitsi_meet_flutter_sdk].

## Package Legitimacy Audit

The `gsd-tools query package-legitimacy check` gate accepts only `--ecosystem <npm|pypi|crates>`; it **rejects `pub`** (observed error this session: `Error: Usage: gsd-tools package-legitimacy check --ecosystem <npm|pypi|crates> <pkg1> ...`). [VERIFIED: shell probe 2026-11-27] Pub packages were therefore vetted from their official pub.dev pages (publisher badge, platform table, downloads) instead, and the two new names are already grounded in the repo (lockfile / deferred-dependency comment).

| Package | Registry | Age / Publisher | Source | Verdict | Disposition |
|---------|----------|-----------------|--------|---------|-------------|
| `http` 1.6.0 | pub.dev | published 2025-11-10; no verified-publisher badge on API record | Lockfile transitive `[VERIFIED: app/pubspec.lock:272-279]` + pub.dev API | OK — promote to direct pin | Approved; exact `1.6.0` |
| `url_launcher` 6.3.3 | pub.dev | published 2026-10-02; verified publisher `flutter.dev`; 10.3M downloads | Deferred comment `[VERIFIED: app/pubspec.yaml:29-32]` + official page `[CITED: https://pub.dev/packages/url_launcher]` | OK | Approved; exact `6.3.3` |
| `jitsi_meet_flutter_sdk` 13.3.4 | pub.dev | published 2026-11-19; verified publisher `jitsi.org` | Existing pin `[VERIFIED: app/pubspec.yaml:27]` | OK | Approved; no change |
| `webview_flutter` 4.14.1 | pub.dev | existing pin | `[VERIFIED: app/pubspec.yaml:28]` | OK | Approved; no change |

**Packages removed due to SLOP verdict:** none.
**Packages flagged suspicious:** none.
**Gate note for planner:** because the pub ecosystem is unsupported by the legitimacy seam, both new dependencies still get one `checkpoint:human-verify` task confirming the exact pin before `flutter pub add`.

## Architecture Patterns

### System Architecture Diagram

```
   Admin UI ──┐
   Teacher UI ┼──► ApiClient (Bearer ID token) ──► /api/* Express app (Gen 2)
   Student UI ┘         │                              │
        │               │                              ├─► Admin SDK: users/classes/exams/meetings/submissions
        │               │                              ├─► claimsService (role writes, merge-safe)
        │               │                              └─► notificationService
        │               │                                     ├─► FCM sendEachForMulticast (mobile/Web)
        │               │                                     └─► notification_events (desktop fallback)
        │               │
        │               ├─► GET /api/student/exams/:id ──► sanitized questions + serverTime
        │               └─► POST /api/exams/submit ──► server window + auto-grade + idempotent result
        │
        ├─► Firestore direct reads under rules ──► classes / meetings / users / notification_events
        │                                          (exams = deny-all; no answer key on client)
        │
        └─► JitsiMeetingRoom (platform facade)
              ├─ Android/iOS ─► jitsi_meet_flutter_sdk (native)
              ├─ Web         ─► IFrame API + "Open in browser" fallback
              ├─ macOS       ─► webview_flutter
              └─ Linux/Win   ─► url_launcher external
```

Flow: role dashboard → feature provider → either direct read (non-sensitive) or `ApiClient` (authoritative write/read) → result → UI; every privileged path re-checks the verified token server-side. [VERIFIED: functions/src/middleware.js:21-54]

### Recommended Project Structure

```
app/lib/
├── core/
│   ├── api/
│   │   ├── api_client.dart          # Bearer token, /api prefix, {error:{code,message}} envelope
│   │   └── api_providers.dart       # base URL from --dart-define, auth token injection
│   ├── auth/                        # unchanged (auth_gate, auth_providers, refresh hooks)
│   ├── notifications/               # unchanged facade; local_platform gains product-assigned kind
│   └── routing/                     # unchanged shell; feature screens replace EmptyState bodies
├── features/
│   ├── admin/
│   │   ├── users_screen.dart        # CRUD + role change via /api/auth/claims
│   │   ├── classes_screen.dart      # create/assign; list from Firestore or new route
│   │   ├── products_screen.dart     # assign by email → push
│   │   └── dashboard_screen.dart    # 3 metric cards from GET /api/admin/dashboard
│   ├── teacher/
│   │   ├── roster_screen.dart
│   │   ├── meetings_screen.dart     # schedule + start (status → ongoing) + results navigation
│   │   ├── exam_builder_screen.dart # draft/publish; question completeness state
│   │   └── results_screen.dart      # read-only submissions list
│   ├── student/
│   │   ├── home_screen.dart         # Classes / Meetings / Exams / Products sections
│   │   ├── meeting_screen.dart      # joins via JitsiMeetingRoom
│   │   ├── exam_attempt_screen.dart # shuffle + countdown + autosave + auto-submit
│   │   └── result_screen.dart
│   └── video/
│       ├── jitsi_meeting_room.dart  # one widget, platform delegation
│       ├── jitsi_native_platform.dart
│       ├── jitsi_iframe_platform.dart
│       ├── jitsi_webview_platform.dart
│       └── jitsi_external_platform.dart
└── shared/widgets/                  # extend empty_state/error_banner/permission_note
```

### Pattern 1: Thin `ApiClient` with a single error envelope

**What:** One class builds `Uri.parse('$baseUrl/api/<path>')`, attaches `Authorization: Bearer <idToken>` from `FirebaseAuth.instance.currentUser.getIdToken()`, and throws a typed error parsed from `{ error: { code, message } }`. Never send role, uid, marks, timestamps, or answer keys in a body. [VERIFIED: functions/src/middleware.js:22-30,61]
**When to use:** Every route in the gap table except pure Firestore reads.
**Example:** see Code Examples.

### Pattern 2: Feature providers over `authStateProvider`

**What:** `final meetingsProvider = FutureProvider.family<...>((ref, classId) => ref.watch(apiClientProvider).get(...))`; invalidate after a successful write. UID comes from `authStateProvider`, not a widget field. [VERIFIED: app/lib/core/auth/auth_providers.dart:13-15]
**When to use:** All three verticals; keeps screens declarative and makes error/loading states native to Riverpod 3.

### Pattern 3: `JitsiMeetingRoom` platform facade

**What:** One widget takes `roomName`, `joinUrl`, `title`, `isTeacher`; a platform resolver picks native SDK (Android/iOS), IFrame (Web with external-link fallback), webview (macOS), or external launch (Linux/Windows). Persistent notices: "This class is peer-to-peer. Nothing is recorded or stored." and teacher-only best-effort moderation note. [VERIFIED: 04-CONTEXT.md:20-23; 04-UI-SPEC.md:131]
**When to use:** Any meeting join; never import `jitsi_meet_flutter_sdk` from a non-mobile path.

### Pattern 4: Offset countdown + reconnect resync

**What:** On exam fetch, read `start_time` and `serverTime` (both epoch millis) from the sanitized projection; store `offset = serverTime - DateTime.now().millisecondsSinceEpoch`; compute `remaining = start_time + duration_minutes*60000 - (DateTime.now().millisecondsSinceEpoch + offset)`; recompute the offset on every successful fetch/reconnect. Auto-submit at `remaining <= 0` is a **client display/trigger only** — the server still enforces the window. [VERIFIED: functions/src/services/examService.js:80-95,164-167; ASSUMED — offset arithmetic is a standard pattern, no authoritative doc fetched]

### Pattern 5: Deterministic per-student shuffle

**What:** Seed from `examId + uid` (locked) so reconnect preserves order; shuffle only the `questions` list from the sanitized projection. Never shuffle server-held answer keys or change `question.id` — submission keys are `answers[question.id]` and grading compares by that id. [VERIFIED: functions/src/services/examService.js:172-177]

### Pattern 6: Owner-only incremental draft writes

**What:** A server-written draft document keyed by `examId_uid`, written through a new route that re-checks enrollment/window, with client writes denied by rules. This satisfies the locked autosave decision without exposing the answer key. [VERIFIED: 04-CONTEXT.md:17; firestore.rules:71-78 — existing server-written/no-client-write precedent]

### Anti-Patterns to Avoid

- **Client-side timing/grading authority:** `DateTime.now()` without the server offset, client-computed marks, or a client grace window. Server already rejects out-of-window submits. [VERIFIED: functions/src/utils/time.js:31-36]
- **Hiding the answer key with UI-only filtering:** rules cannot hide fields; `exams` must stay deny-all and only `projectExam` may be returned. [VERIFIED: firestore.rules:45-49]
- **Importing the Jitsi SDK on Web/desktop:** it is Android/iOS-only; a platform guard is mandatory. [CITED: https://pub.dev/packages/jitsi_meet_flutter_sdk]
- **Caching the teacher's full exam (with `correct_option_index`) on a student device:** the create response legitimately contains the key [VERIFIED: functions/src/services/examService.js:289-301]; persist only the projected shape.
- **FCM calls from desktop code:** `LocalPlatform` deliberately imports no FCM API; keep it that way. [VERIFIED: app/lib/core/notifications/local_platform.dart:5-7]
- **Assuming a Jitsi command works on `meet.jit.si`:** `muteEveryone`/`kickParticipant`/`endConference` are moderator-gated and deployment-dependent; best-effort copy only. [CITED: https://jitsi.github.io/handbook/docs/dev-guide/dev-guide-iframe-commands]

## Backend Contract Gap Analysis (highest-value planning input)

The Phase 2 API is complete for *authority* but incomplete for *discovery and the locked draft decision*. Nine items need a planner decision. Each row states what exists, what is missing, and the recommended resolution.

| ID | Requirement affected | What exists | What is missing | Recommended resolution |
|----|----------------------|-------------|-----------------|------------------------|
| **G1** | all API calls | Six mounted router groups with global auth `[VERIFIED: functions/app.js:29-57]` | No HTTP client in `app/lib`; `http` is only transitive `[VERIFIED: app/pubspec.lock:272-279]`; no API base URL `--dart-define` for emulator (`10.0.2.2` vs `localhost`) | Add `http: 1.6.0` direct pin + one `ApiClient` + `API_BASE_URL` dart-define; planner gate: human approves pin |
| **G2** | ADMIN-02, ADMIN-03 | `POST /api/admin/classes`; `PATCH /api/admin/users/:uid` accepts `assigned_products` `[VERIFIED: functions/src/routes/adminRoutes.js:156-177,94-136]` | No class list/update/delete route; no email→uid lookup for "assign by email" | Client can list `classes` via Firestore `[VERIFIED: firestore.rules:38-41]`; add a minimal `GET /api/admin/users?email=` (or client-side match from `GET /api/admin/users`) — decide in plan; writes need server routes |
| **G3** | ADMIN-03, NOTIF-04 | `notificationService.notifyClass()` + `persistDesktopEvent()` `[VERIFIED: functions/src/services/notificationService.js:93-110,160-182]` | **No product-assigned notification call anywhere**; only `meeting-created`, `meeting-status`, `exam-published` payload kinds exist `[VERIFIED: functions/src/services/meetingService.js:116; examService.js:335]` | Add a `product-assigned` kind to the notify path (new `kind` string is `[ASSUMED]` — not an in-repo value), add it to `knownDesktopEventKinds`, and add title/body in `local_platform.dart`; planner checkpoint because it changes backend + rules-facing event kinds |
| **G4** | ADMIN-04, UI-SPEC metric cards | `GET /api/admin/dashboard` → `{ users, meetings, exams }` `[VERIFIED: functions/src/routes/adminRoutes.js:179-192]` | Counts are **totals**; UI copy says "active meetings" and "scheduled exams" `[VERIFIED: 04-UI-SPEC.md:150]` | Label the three cards "Total users / Total meetings / Total exams" (still satisfies ROADMAP "user/meeting/exam counts"); do not invent filtered counts |
| **G5** | TEACH-03 | `PATCH /api/teacher/meetings/:meetingId/status` with `scheduled|ongoing|ended` `[VERIFIED: functions/src/routes/teacherRoutes.js:31-39; meetingService.js:21]` | No UI trigger for the "started" (`ongoing`) transition, so the started push never fires from the app | Add a "Start class" action on the teacher meeting row that calls the PATCH with `status: 'ongoing'`; this is the only way TEACH-03's second trigger happens |
| **G6** | TEACH-04, VID-01 | SDK controls: `setAudioMuted`, `setVideoMuted`, `toggleScreenShare`, `openChat`, `sendChatMessage` `[CITED: https://pub.dev/packages/jitsi_meet_flutter_sdk]` | STACK.md claims `isModerator: true` in `JitsiMeetConferenceOptions`, but the 13.3.4 README does **not** list that option `[CITED: https://pub.dev/packages/jitsi_meet_flutter_sdk]`; public-instance moderation is capped `[CITED: .planning/research/PITFALLS.md:83-86]` | Do not plan an `isModerator` flag as a guaranteed behavior. Use local pre-join/mute/screen-share plus persistent best-effort copy; any Web moderator commands are opportunistic and must degrade silently |
| **G7** | TEACH-05, TEACH-01 | `POST /api/teacher/exams`, `POST /:id/publish`, `GET /:id/submissions` `[VERIFIED: functions/src/routes/teacherRoutes.js:44-73]` | No teacher exam-list route; `exams` denies every client read `[VERIFIED: firestore.rules:45-49]`, so a teacher cannot reload their own drafts/exams after a restart | Add `GET /api/teacher/exams` returning a teacher-scoped **metadata** projection (no `questions`/`correct_option_index`), or persist the create response locally for the session and accept no reload. Recommend the route; checkpoint because it is a new endpoint |
| **G8** | STUD-01, STUD-03 | `GET /api/student/exams/:examId` (by id only); `classes`/`meetings` readable `[VERIFIED: functions/src/routes/studentRoutes.js:19-26; firestore.rules:38-43]` | No student listing of available exams; exam-published push carries only `examId` `[VERIFIED: functions/src/services/examService.js:334-338]` | Add `GET /api/student/exams` returning only published, in-window/exam metadata with no answer key; reuse the same whitelist discipline as `projectExam`. Without it STUD-01's "scheduled exams" section cannot populate |
| **G9** | STUD-03, EXAM-04, locked autosave | Window/grading/submit implemented `[VERIFIED: functions/src/services/examService.js:133-193]` | **No draft route, no draft collection, no draft rule**; `auto_submitted` is hardcoded `false` `[VERIFIED: examService.js:185]`; `getExamForStudent` gates only before-start, not the deadline `[VERIFIED: examService.js:118-120]` | Add a server-written `exam_drafts` doc keyed `examId_uid` + owner-only read rule + incremental-write route; treat `auto_submitted` as a client display hint (or add a non-authoritative body flag the server copies) — planner must choose; compute the close time client-side as `start_time + duration_minutes*60000 + 60000` for the "outside window" copy |

**Wiring note (not a gap):** ADMIN-01 role changes must call `POST /api/auth/claims` with `{ uid, role }`, not `PATCH /api/admin/users/:uid` — `role` is in `IMMUTABLE_USER_FIELDS` and the PATCH rejects it with 422. [VERIFIED: functions/src/routes/adminRoutes.js:31,101-107; functions/src/routes/authRoutes.js:21-32]

**Wiring note:** the dashboard count label mismatch (G4) is the only place where UI-SPEC copy and the backend response disagree; all other copy contracts can be satisfied with existing fields.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| HTTP auth + error parsing | Custom `HttpClient` per screen, string-matched errors | One `ApiClient` reading `{ error: { code, message } }` | Single envelope already emitted by the shared error handler. [VERIFIED: functions/src/middleware.js:56-61] |
| Jitsi meeting UX | Custom WebRTC, own signaling, own chat | `jitsi_meet_flutter_sdk` (mobile) / IFrame API (Web) / webview / external | Official SDK + official iframe API; self-hosting and CPaaS are out of scope. [CITED: https://jitsi.github.io/handbook/docs/dev-guide/dev-guide-iframe] |
| Room secret generation | Any client-side or sequential ID | Server-generated `ec-<base64url(18 random bytes)>` | Already implemented and unguessable. [VERIFIED: functions/src/utils/roomName.js:13-17] |
| Exam window/grading | Client marks, client grace, client `submitted_at` | `POST /api/exams/submit` with only `examId`+`answers` | Server rejects outside `[start, start+duration+1min]` and grades from its own copy. [VERIFIED: functions/src/routes/examRoutes.js:18-24; functions/src/utils/time.js:34-36] |
| Answer-key protection | Hiding a field in a widget, or an `if true` rule | Deny client `exams` reads; use `projectExam` only | Rules cannot project fields. [VERIFIED: firestore.rules:45-49; examService.js:76-95] |
| Countdown | Device `DateTime.now()` alone | Server offset from `serverTime`, resync on reconnect | Clock tampering is the classic exam-integrity hole. [VERIFIED: examService.js:93] |
| Autosave durability | In-memory answer map only | Server-written owner-only draft with deterministic id | Locked decision; protects crash/reconnect without leaking the key. [VERIFIED: 04-CONTEXT.md:17] |
| Desktop push | Polling loop or fake notification | Existing `LocalPlatform` listener on `notification_events` | Real fallback already built and rule-gated. [VERIFIED: app/lib/core/notifications/local_platform.dart:84-112] |
| Push token lifecycle | Re-register every screen entry | Existing `notificationService` facade | Phase 3 owns registration; feature screens only consume. [VERIFIED: app/lib/core/notifications/notification_service.dart:45-71] |
| Adaptive navigation | New responsive package | Existing `AdaptiveShell` (600/840dp) | Already implemented and role-branch safe. [VERIFIED: app/lib/core/routing/adaptive_shell.dart:39-42] |

**Key insight:** almost every risky primitive in this phase already exists on the server or in the Phase 3 client. The planner's job is to wire screens to it and to make a small number of explicit additive decisions (G2/G3/G7/G8/G9), not to reimplement authority.

## Common Pitfalls

### Pitfall 1: Treating the missing listing routes as "just a Firestore read"
**What goes wrong:** A planner writes "student sees available exams by listening to `exams`" or "teacher reloads drafts from Firestore". Both fail because `exams` is `allow read: if false`. [VERIFIED: firestore.rules:45-49]
**Why it happens:** The Phase 3 pattern (client reads non-sensitive data directly) is sound for `classes`/`meetings` but not for `exams`, where the answer key lives in the same document.
**How to avoid:** Add metadata-only listing routes (G7/G8) built with the same field-by-field whitelist as `projectExam`. [VERIFIED: functions/src/services/examService.js:76-95]
**Warning signs:** A provider calls `.collection('exams').snapshots()`; a plan says "filter exams client-side by status".

### Pitfall 2: Assuming exam-draft autosave already exists
**What goes wrong:** The plan includes "wire autosave to the draft service" but no service, collection, or rule exists; the executor invents a client-only draft and the locked decision is silently violated. [VERIFIED: 04-CONTEXT.md:17; grep of functions/src found no draft route]
**Why it happens:** The autosave decision was made in discuss, after Phase 2 shipped.
**How to avoid:** Make G9 an explicit plan task with four parts: collection + rule + route + client writer; deterministic doc id `examId_uid` matches the submission id convention. [VERIFIED: functions/src/services/examService.js:136]
**Warning signs:** "draftProvider" backed by `SharedPreferences`; a `submissions` doc written before submit.

### Pitfall 3: Losing the "started" push because nobody calls the status route
**What goes wrong:** Teachers join Jitsi directly, so `status` stays `scheduled`; `meeting-status` never fires and TEACH-03 is only half met. [VERIFIED: functions/src/services/meetingService.js:170-207]
**Why it happens:** The status transition is a backend capability with no UI affordance.
**How to avoid:** Add a visible "Start class" action that PATCHes `status: 'ongoing'`; keep `ended` available on leave. [VERIFIED: functions/src/services/meetingService.js:21]
**Warning signs:** Plan has "meeting created push" but no start/end action.

### Pitfall 4: Promising moderator controls the public instance cannot deliver
**What goes wrong:** UI shows "Admit students" / "Mute everyone" as guaranteed. On `meet.jit.si` there is no JWT/lobby control and the first joiner becomes moderator; Jitsi's own command docs gate `muteEveryone`/`kickParticipant`/`endConference` on moderator role and deployment support. [CITED: https://github.com/jitsi/jitsi-meet-flutter-sdk/issues/42 (as recorded in .planning/research/PITFALLS.md:83-86); https://jitsi.github.io/handbook/docs/dev-guide/dev-guide-iframe-commands]
**Why it happens:** The brief's original moderator wording outran the platform.
**How to avoid:** Ship local controls + persistent best-effort copy; treat remote moderation as opportunistic. [VERIFIED: 04-CONTEXT.md:21-23]
**Warning signs:** A test asserts the teacher can always mute students.

### Pitfall 5: Jitsi web/desktop paths that compile but were never exercised
**What goes wrong:** Mobile SDK works; Web import fails, macOS webview has no camera/mic entitlement, Linux/Windows external launch is a stub. [CITED: https://pub.dev/packages/jitsi_meet_flutter_sdk; .planning/research/PITFALLS.md:174]
**Why it happens:** Only Web build is proven on this host; no Android/iOS/macOS/Windows/Linux SDKs. [VERIFIED: docs/TOOLCHAIN-VALIDATION.md:37]
**How to avoid:** Platform facade with guarded calls, external-link fallback, and explicit human smoke tests per target. [VERIFIED: 04-CONTEXT.md:18]
**Warning signs:** `flutter build web` errors on a Jitsi import; a desktop button calls a mobile-only method.

### Pitfall 6: Exam clock and grace handled on the client
**What goes wrong:** Device clock changed → early access or frozen timer; late submit accepted by a client-side grace. [VERIFIED: functions/src/utils/time.js:25-36 — server time is authoritative]
**How to avoid:** Drive the display from `serverTime` offset, resync on reconnect; let the server reject `OUTSIDE_WINDOW` (422) and render that copy. [VERIFIED: functions/src/services/examService.js:118-120,164-167]
**Warning signs:** Countdown code with no offset variable; a `grace` constant in Dart.

### Pitfall 7: New notification kind not recognised on desktop
**What goes wrong:** A new `product-assigned` event is persisted but `LocalPlatform` ignores it because `knownDesktopEventKinds` only has three values, so NOTIF-04 silently fails on desktop. [VERIFIED: app/lib/core/notifications/local_platform.dart:32-36,136-138]
**How to avoid:** Update the kind set and `_titleFor`/`_bodyFor` in the same task that adds the server payload. [VERIFIED: functions/src/services/notificationService.js:73-79]
**Warning signs:** Event doc exists in Firestore but no desktop notification appears.

### Pitfall 8: Missing composite index for any new event/draft query
**What goes wrong:** A listener returns `FAILED_PRECONDITION` on a deployed project because the composite index wasn't declared; this already happened for `notification_events` and is documented. [VERIFIED: app/lib/core/notifications/local_platform.dart:100-109; firestore.indexes.json]
**How to avoid:** Add any new `arrayContains + orderBy` query to `firestore.indexes.json` in the same plan task.
**Warning signs:** "Works in emulator, nothing on deployed project".

### Pitfall 9: PWA icons declared but absent
**What goes wrong:** `manifest.json` lists 192/512/maskable icons but only `README.md` exists in `app/web/icons/`, so installability fails Lighthouse and iOS Home-Screen push cannot be tested. [VERIFIED: shell listing of app/web/icons/ 2026-11-27; app/web/manifest.json icons array]
**How to avoid:** Treat icon binaries as a human asset gate; keep it out of the code plan but in the phase UAT.
**Warning signs:** Lighthouse "installable" audited before the icons land.

## Code Examples

Grounded patterns, not copy-paste-ready code. Every project-specific value here appears verbatim in the "Verbatim In-Repo Values" block. API spellings not confirmed by a fetched authoritative source are tagged `[ASSUMED]`.

### 1. `ApiClient` — bearer token + shared error envelope (G1)

```dart
// [ASSUMED: Dart http 1.6.0 API shape; not compiled this session]
// Error envelope and auth header contract: [VERIFIED: functions/src/middleware.js:22-30,61]
Future<Map<String, dynamic>> post(String path, Map<String, dynamic> body) async {
  final user = FirebaseAuth.instance.currentUser;
  if (user == null) throw const ApiException('UNAUTHENTICATED', 401, 'Not signed in');
  final token = await user.getIdToken();
  final uri = Uri.parse('$_baseUrl/api/$path'); // public prefix is /api (function name `api`)
  final response = await http.post(
    uri,
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer $token',
    },
    body: jsonEncode(body),
  );
  final decoded = jsonDecode(response.body) as Map<String, dynamic>;
  if (response.statusCode >= 400) {
    final error = decoded['error'] as Map<String, dynamic>;
    throw ApiException(error['code'] as String, response.statusCode, error['message'] as String);
  }
  return decoded;
}
```

`_baseUrl` comes from `String.fromEnvironment('API_BASE_URL')` — emulator `http://10.0.2.2:5001` on Android, `http://localhost:5001` on desktop/Web. [ASSUMED — the dart-define name and host values follow the established emulator pattern in STACK.md:235; no in-repo constant exists]

### 2. Exam attempt — offset countdown, deterministic shuffle, autosave call (EXAM-04)

```dart
// [ASSUMED: offset arithmetic is a standard pattern; no authoritative doc fetched]
// start_time + serverTime are epoch millis from the sanitized projection:
// [VERIFIED: functions/src/services/examService.js:80-95]
int _offsetMs = 0;
void resync(int serverTimeMs) =>
    _offsetMs = serverTimeMs - DateTime.now().millisecondsSinceEpoch;

int remainingMs(Map<String, dynamic> exam) {
  final start = exam['start_time'] as int;
  final duration = exam['duration_minutes'] as num;
  final now = DateTime.now().millisecondsSinceEpoch + _offsetMs;
  return start + duration.toInt() * 60000 - now;
  // Server grace is 60000 ms [VERIFIED: functions/src/utils/time.js:34-36];
  // surface the same end time in the "outside window" copy.
}

// Shuffle seed is locked as examId + uid [VERIFIED: 04-CONTEXT.md:30].
// Key by `id` — grading compares answers[question.id] to correct_option_index
// [VERIFIED: functions/src/services/examService.js:172-177].
List<Map<String, dynamic>> shuffled(List<Map<String, dynamic>> questions, String examId, String uid) {
  final ordered = List<Map<String, dynamic>>.from(questions);
  // deterministic sort key derived from examId + uid, stable across reconnect
  ordered.sort((a, b) => _seed(examId, uid, a['id'] as String)
      .compareTo(_seed(examId, uid, b['id'] as String)));
  return ordered;
}
```

Autosave writes go to the new server route (G9) with `examId` + the answer map — never to `submissions` and never to a client-written draft doc. Submit sends **only** `examId` and `answers`. [VERIFIED: functions/src/routes/examRoutes.js:18-24]

### 3. `JitsiMeetingRoom` facade (VID-01/03)

```dart
// [ASSUMED: widget/facade class names are planner-invented; project values are verified]
// Platform support: [CITED: https://pub.dev/packages/jitsi_meet_flutter_sdk]
//   Android min API 26 / iOS 15.1+ / Web NOT supported; Flutter >= 3.38
// Join URL comes from the server [VERIFIED: functions/src/services/meetingService.js:19,154-162]
Widget build(BuildContext context) {
  if (kIsWeb) return JitsiIframePlatform(roomName: widget.roomName); // + "Open in browser" fallback
  if (defaultTargetPlatform == TargetPlatform.macOS) {
    return JitsiWebviewPlatform(joinUrl: widget.joinUrl);
  }
  if (defaultTargetPlatform == TargetPlatform.linux ||
      defaultTargetPlatform == TargetPlatform.windows) {
    return JitsiExternalPlatform(joinUrl: widget.joinUrl); // url_launcher
  }
  return JitsiNativePlatform(roomName: widget.roomName); // SDK, mobile only
}
```

Web interop shape (official JS API; Dart interop names `[ASSUMED]`):
```js
// [CITED: https://jitsi.github.io/handbook/docs/dev-guide/dev-guide-iframe]
const api = new JitsiMeetExternalAPI('meet.jit.si', { roomName, parentNode, width, height });
// [CITED: https://jitsi.github.io/handbook/docs/dev-guide/dev-guide-iframe-commands]
api.executeCommand('toggleAudio');      // also toggleVideo, toggleChat,
api.executeCommand('toggleRaiseHand');  // toggleShareScreen, hangup
api.dispose();                          // [CITED: .../dev-guide-iframe-functions]
```
For the native SDK, keep `FeatureFlags.welcomePageEnabled` false or `readyToClose` never fires. [CITED: https://pub.dev/packages/jitsi_meet_flutter_sdk]

### 4. Teacher "Start class" action (G5)

```dart
// [ASSUMED: Flutter button wiring; the status literal is verified]
await apiClient.patch(
  'teacher/meetings/$meetingId/status',
  {'status': 'ongoing'}, // allowed values: scheduled|ongoing|ended
);                        // [VERIFIED: functions/src/services/meetingService.js:21]
```
The server then calls `notifyClass` with `kind: 'meeting-status'` and a `joinUrl`. [VERIFIED: functions/src/services/meetingService.js:196-204]

### 5. Desktop event kind extension (G3)

```dart
// [ASSUMED: new kind string 'product-assigned'; not present in the repo today]
const Set<String> knownDesktopEventKinds = <String>{
  'meeting-created',
  'meeting-status',
  'exam-published',
  // + 'product-assigned' when G3 lands
};
```
Existing three values are verbatim `[VERIFIED: app/lib/core/notifications/local_platform.dart:32-36]`; the whitelist that must carry any new string is `[VERIFIED: functions/src/services/notificationService.js:73-79]`.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Jitsi SDK assumed cross-platform | Platform facade: native mobile / iframe Web / webview macOS / external Linux-Windows | pub.dev 13.3.4 platform table [CITED: https://pub.dev/packages/jitsi_meet_flutter_sdk] | Web/desktop need separate strategies; external-link fallback |
| Public-instance moderator promised | Best-effort local controls + honest copy | Maintainer position on `meet.jit.si` [CITED: .planning/research/PITFALLS.md:83-86] | No admit/mute guarantees in v1 |
| `DateTime.now()` exam timer | Return `serverTime`, offset in client, resync on reconnect | Exam projection already ships `serverTime` [VERIFIED: examService.js:93] | Clock tampering only affects display; server still grades |
| In-memory answers | Server-written owner-only incremental draft | Locked Phase 4 decision [VERIFIED: 04-CONTEXT.md:17] | Crash/reconnect survivability |
| Single FCM path | FCM + server-written `notification_events` + local notifications | D-07 implemented [VERIFIED: notificationService.js:93-110] | Real desktop fallback, honest limitation |
| `getToken()` as primary | Still token-based; FID migration deferred | FlutterFire docs [CITED: .planning/research/STACK.md:220] | Do not silently migrate in Phase 4 |
| `dart:html` / `dart:js_util` web interop | `dart:js_interop` / `package:web` | Flutter 3.50 [CITED: STACK.md:56] | IFrame bridge must use the modern APIs |

**Deprecated/outdated:** `jitsi_meet_wrapper` (unmaintained), Gen 1 Functions, Node 18/20, old `gstatic` firebasejs v7/v8 service-worker URLs — all already excluded by prior phases. [CITED: .planning/research/STACK.md:207-225]

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `http` 1.6.0 should be promoted from transitive to direct; `url_launcher` 6.3.3 added as exact pin | Standard Stack, G1 | `flutter pub add` resolves differently on a future registry; human pin gate required |
| A2 | Server-offset countdown arithmetic (`serverTime - deviceNow`, resync on reconnect) is the right client pattern | Pattern 4, Code Example 2 | Timer drift or early/late display; server still enforces window so grade stays correct |
| A3 | `'product-assigned'` is an acceptable new notification `kind` string | G3, Code Example 5 | Desktop listener ignores it until updated; must land together |
| A4 | Teacher/student exam-list routes can return a metadata-only projection without the answer key | G7, G8, Open Q3 | A leak if implemented by spreading the exam doc; must use field-by-field whitelist |
| A5 | `auto_submitted` will be handled as a display hint (client flag copied by server) rather than redefined server-side | G9, Open Q2 | Result chip may be inaccurate; grading unaffected |
| A6 | Deterministic shuffle via a seeded sort over `question.id` preserves order across reconnect | Pattern 5 | Order changes on reconnect; answers remain keyed by id so grades still correct |
| A7 | Web IFrame interop can be written with `dart:js_interop`/`package:web` and compiled on Flutter 3.50 | Code Example 3 | Web build fails; external-link fallback is the safe degradation |
| A8 | Mobile hand-raise is available through the native meeting UI (the 13.3.4 API list exposes chat and screen share but **no** raise-hand method) | VID-01, Open Q4 | VID-01's hand-raise control cannot be a plugin button on mobile; document as native-UI only |
| A9 | `API_BASE_URL` dart-define with `10.0.2.2` / `localhost` is the emulator addressing scheme | Code Example 1 | Emulator calls fail; use explicit human smoke test |
| A10 | PWA icon binaries will be supplied by a human | Pitfall 9, Environment | Installability and iOS Home-Screen push cannot be verified here |
| A11 | Widget/facade class names and provider layout are planner-invented | Recommended Structure | Purely internal; no external contract affected |

## Open Questions (RESOLVED)

All six questions were resolved in `04-CONTEXT.md` before planning; none remains open at execution time. Each item keeps its original reasoning and records the resolving decision inline.

1. **Who owns G2/G3/G7/G8/G9 (additive backend + rules work)?** Phase 4's ROADMAP boundary says "feature verticals" while Phase 5 owns "finalized rules".
   - What we know: all five gaps are required by locked Phase 4 requirements; none exists in the backend.
   - What's unclear: whether the user wants Phase 2's contract frozen and these deferred, or accepts additive changes now.
   - Recommendation: Phase 4 owns them behind a `checkpoint:human-verify` before each new route/rule; otherwise descope the affected UI and state it in UAT.
   - **RESOLVED:** `04-CONTEXT.md` "Research Open Questions (resolved autonomously — technical/scope choices)" item 1 — Phase 4 owns all five additively; no new checkpoint. Landed in PLAN 03 (class routes), 04 (product-assigned push), 06 (teacher metadata route), 08 (student list + draft rules).
2. **How should `auto_submitted` be represented?** Backend hardcodes `false` `[VERIFIED: examService.js:185]`; UI-SPEC expects an "Auto-submitted" chip `[VERIFIED: 04-UI-SPEC.md:176]`.
   - What we know: the server cannot observe the client timer reaching zero; submissions after the deadline are rejected outright.
   - Recommendation: accept a non-authoritative `autoSubmitted` boolean in the submit body, copy it into the result, and label it "client-reported"; never let it affect marks or window checks.
   - **RESOLVED:** `04-CONTEXT.md` "Research Open Questions" item 2 — client sends a non-authoritative `autoSubmitted` hint; the server copies it to `auto_submitted` only after validating the time window. Landed in PLAN 08 (server) and PLAN 09 (client).
3. **Exact fields for the new exam-list projections (G7/G8).** Recommend `examId`, `title`, `classId`, `start_time`, `duration_minutes`, `total_marks`, `status` — no `questions`, no `correct_option_index`. Confirm with the user before writing a route.
   - **RESOLVED:** `04-CONTEXT.md` "Research Open Questions" item 3 — metadata only (`exam_id`, `class_id`, `title`, `start_time`, `duration`, `total_marks`, `status`), no questions or answer key. Landed in PLAN 06 (teacher) and PLAN 08 (student) as field-by-field projections.
4. **Hand-raise on mobile.** The 13.3.4 API exposes `openChat`/`sendChatMessage`/`toggleScreenShare` but no raise-hand method `[CITED: https://pub.dev/packages/jitsi_meet_flutter_sdk]`. Recommend VID-01 hand-raise be satisfied by the native meeting UI on mobile and by `toggleRaiseHand` on Web, with the limitation documented.
   - **RESOLVED:** `04-CONTEXT.md` "Research Open Questions" item 4 — use the Jitsi SDK's native meeting UI where available; otherwise document as best-effort, with no custom native control invented. Landed in PLAN 05.
5. **Dashboard label mismatch (G4).** Confirm relabeling to "Total …" rather than adding filtered count routes.
   - **RESOLVED:** `04-CONTEXT.md` "Research Open Questions" item 5 — relabel to "Total users / Total meetings / Total exams" using the existing bounded count endpoint; no new routes. Landed in PLAN 01.
6. **UI-SPEC checker status.** At research time `04-UI-SPEC.md` was `status: draft` with six pending sign-offs and one unresolved row (no notification center) `[VERIFIED: 04-UI-SPEC.md:1-8,203-213]`; a checker was running in parallel. Planner should re-read it before locking copy.
   - **RESOLVED:** `04-CONTEXT.md` "Research Open Questions" item 6 — `04-UI-SPEC.md` is verified APPROVED with all 7 dimensions PASS. The remaining unresolved row is surfaced as plan assumption `A-UI-NOTIF-CENTER` in every PLAN (toast-only delivery; NOTF-01 notification center deferred to v2).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|-------------|-----------|---------|----------|
| Flutter SDK + Dart | all client code, `flutter test`, Web build | ✓ | 3.50.1 / 3.14.0 at `/home/oncehuman/flutter-350/bin/flutter` | — |
| Node.js | functions install / emulator exec | ✗ incompatible | v26.10.0 (`engine-strict`, package pins `"node": "24"`) | Use `npx -y firebase-tools` for emulator; human Node 24 host for functions install |
| firebase-tools | emulator + deploy | ✓ via `npx -y` | 15.37.0 (probed this session) | — |
| Java | Firestore emulator | ✓ | OpenJDK 27 | — |
| pub.dev | `flutter pub add` / version checks | ✓ | current | — |
| Firebase project + real credentials | end-to-end auth/FCM/rules smoke tests | ✗ | — | `demo-educonnect` placeholders; human gate |
| PWA icon binaries | installability, iOS Home-Screen push | ✗ | `app/web/icons/` has only `README.md` | Human asset gate |
| Android/iOS/macOS/Windows/Linux SDKs | five non-Web builds + Jitsi target smoke tests | ✗ | — | Web build + source-level verification only; `checkpoint:human-verify` |
| `meet.jit.si` | live class smoke test | external, no key needed | — | External-link fallback; not exercised this session |

**Missing dependencies with no fallback:** real Firebase credentials + Blaze billing (blocks end-to-end push/rules verification); platform SDKs (blocks five target builds); PWA icon binaries (blocks installability audit).
**Missing dependencies with fallback:** Node 26 vs functions engine 24 — emulator still runs via `npx -y firebase-tools@15.37.0` with `--only firestore`; do not claim functions-emulator verification on this host.
**Environment rule for the planner:** never emit a `flutter build` or push smoke test as if it could be run here. The Web build and `flutter analyze`/`flutter test` are runnable; everything else is a human checkpoint. [VERIFIED: docs/TOOLCHAIN-VALIDATION.md:7-14,37]

## Security Domain

`security_enforcement` is enabled, ASVS level 1, `security_block_on: high`. [VERIFIED: .planning/config.json:50-52]

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|------------------|
| V2 Authentication | yes | Firebase Auth; `ApiClient` attaches ID token; no credentials in feature code [VERIFIED: functions/src/middleware.js:22-30] |
| V3 Session Management | yes | Reuse `authStateProvider`/`refreshRole`; never cache role or token to disk [VERIFIED: app/lib/core/auth/auth_providers.dart:63-88] |
| V4 Access Control | yes | Mount-time `requireRole` + per-class ownership in services; client role branch is UX only [VERIFIED: functions/app.js:35-52; meetingService.js:139-152] |
| V5 Input Validation | yes | Backend whitelists every field (`validateQuestions`, immutable user fields, status allow-list); client renders `{error:{code,message}}` as plain text [VERIFIED: examService.js:198-233; adminRoutes.js:31-37] |
| V6 Cryptography | no (custom) | No hand-rolled crypto; room secret is server CSPRNG; VAPID injected via `--dart-define` [VERIFIED: roomName.js:11-17] |

### Known Threat Patterns for Flutter + Firebase + Jitsi

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Client-supplied role/uid/marks/timestamp | Elevation of privilege | Server reads only `verifyIdToken`; submit forwards only `examId`+`answers` [VERIFIED: examRoutes.js:18-24] |
| Answer-key leak via exam list or cached create response | Information disclosure | Deny client `exams` reads; metadata-only projections; never persist teacher create response [VERIFIED: firestore.rules:45-49] |
| Jitsi room link as bearer capability | Information disclosure | Server-generated `ec-<18 random bytes>`; best-effort moderation copy; no recording [VERIFIED: roomName.js:13-17] |
| IFrame `postMessage` from an unexpected origin | Tampering | Accept messages only from `meet.jit.si`; ignore unknown commands; `executeCommand` failures degrade silently [ASSUMED — no originating-origin helper exists in repo] |
| Autosave draft takeover | Elevation of privilege | Deterministic `examId_uid` id + owner-only rule + server-enrolled route; no client write path [VERIFIED: examService.js:136; firestore.rules:71-78] |
| Late submission / clock tampering | Tampering | Server `[start, start+duration+60000]` check; client offset is display only [VERIFIED: time.js:34-36] |
| Push payload rendered as rich text | Tampering | Plain-text toast, clamped lines; event field whitelist on server [VERIFIED: notificationService.js:73-79] |
| New notification kind ignored on desktop | Denial of service (silent) | Update server whitelist + client kind set in one task [VERIFIED: local_platform.dart:32-36] |

## Sources

### Primary (HIGH confidence — in-repo source of truth, opened this session)
- `functions/app.js`, `functions/src/middleware.js`, all six `functions/src/routes/*.js`, `functions/src/services/*.js`, `functions/src/utils/{roomName,time}.js`, `functions/index.js` — exact route paths, field names, statuses, payload shapes. Quoted verbatim above with file:line citations.
- `firestore.rules`, `firestore.indexes.json` — fail-closed rules, owner checks, event queries.
- `app/pubspec.yaml`, `app/pubspec.lock`, `app/lib/**` (main, auth providers, router, adaptive shell, dashboards, notification facade/local platform), `app/web/manifest.json`, `app/web/icons/` listing — existing client contract and gaps.
- `.planning/phases/04-feature-verticals-live-class-exams-admin/04-CONTEXT.md`, `04-UI-SPEC.md`, `.planning/ROADMAP.md`, `.planning/REQUIREMENTS.md`, `.planning/config.json`, `.planning/research/{STACK,PITFALLS,SUMMARY}.md`, `.planning/phases/03-.../03-RESEARCH.md`.
- `docs/TOOLCHAIN-VALIDATION.md`, `docs/EMULATOR-VALIDATION.md` — real toolchain and emulator evidence.

### Secondary (MEDIUM confidence — authoritative external docs / seam tier)
- https://jitsi.github.io/handbook/docs/dev-guide/dev-guide-iframe — `JitsiMeetExternalAPI`, options, `external_api.js`, mobile support (page updated 2026-11-25).
- https://jitsi.github.io/handbook/docs/dev-guide/dev-guide-iframe-commands — `executeCommand` names and moderator gating (updated 2026-11-25).
- https://jitsi.github.io/handbook/docs/dev-guide/dev-guide-iframe-functions — `dispose()`, `getRoomsInfo()`, `isP2pActive()` (updated 2026-11-25).
- https://pub.dev/packages/jitsi_meet_flutter_sdk — 13.3.4 platform table, API surface, native setup requirements.
- https://pub.dev/packages/url_launcher — 6.3.3 publisher, six-platform support matrix.
- https://pub.dev/api/packages/http — 1.6.0 latest (published 2025-11-10).
- `.planning/research/PITFALLS.md:83-86` — recorded Jitsi maintainer quote on public-instance moderation (GitHub issue #42); not re-fetched this session.
- `.planning/research/STACK.md:51-59,228-256` — platform strategy and compatibility matrix.

### Tertiary (LOW confidence — community/inference, flagged in Assumptions Log)
- Server-offset countdown / seeded shuffle / debounced autosave arithmetic — standard practice, not confirmed by an authoritative doc fetch this session.
- New route shapes (G3/G7/G8/G9), `'product-assigned'` kind string, `autoSubmitted` hint — planner decisions, not existing values.
- Web `dart:js_interop` class names and mobile hand-raise availability — tagged `[ASSUMED]`.

## Metadata

**Confidence breakdown:**
- Standard stack: MEDIUM–HIGH — in-repo pins verified directly; two new pub packages verified against official pub.dev pages; pub legitimacy seam unsupported for `pub`.
- Architecture: MEDIUM — backend contract read directly from source; five additive gaps unresolved pending user decision.
- Pitfalls: MEDIUM — grounded in prior official-doc research plus this session's source reads; cross-target runtime behavior unverified.
- Jitsi platform APIs: MEDIUM — official handbook and pub.dev fetched this session; no target device exercised.

**Research date:** 2026-11-27
**Valid until:** 2026-12-11 (14 days; Jitsi SDK and FlutterFire move quickly — re-check at execution start)
**Graph context:** skipped — `gsd_run graphify status` returned `disabled: true`.
**Runtime State Inventory:** omitted — Phase 4 is feature greenfield over existing code, not a rename/refactor/migration.
**Validation Architecture:** omitted — `workflow.nyquist_validation` is explicitly `false` in `.planning/config.json:25`. [VERIFIED: .planning/config.json:25]

