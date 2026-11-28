# Roadmap: EduConnect

## Overview

EduConnect is delivered backend-first in five phase-gated steps (Phase 2 → 5): a Flutter + Firebase scaffold with an honest setup contract, then a server-authoritative Cloud Functions API, then the Flutter core (auth, routing, push), then the feature verticals (live class, exams, admin), and finally hardened Firestore rules, six-target build docs, and tests. Every phase is a complete delivery boundary, and the user is asked before starting the next phase.

**Platform reality (research-confirmed, carried through every phase):** The `jitsi_meet_flutter_sdk` is Android/iOS-only. Web uses the Jitsi IFrame API; macOS embeds via webview; Linux/Windows launch the Jitsi web room externally. Public `meet.jit.si` offers no server-side lobby/admit/mute-others — the first joiner becomes moderator — so teacher moderator controls are best-effort and documented as such. All video is P2P with zero server-side recording or storage.

**Execution rule:** Phase-gated — ask the user before starting the next phase; keep each response focused on the current phase only.

## Phases

**Phase Numbering:**
- Integer phases (0, 1, 2, 3, 4): Planned milestone work
- Decimal phases (e.g., 2.1): Urgent insertions (marked with INSERTED)

- [x] **Phase 1: Project Structure & Firebase Foundation** - `/app` Flutter + `/functions` Node.js scaffold, Firebase setup steps, rules draft, VAPID/service-account handling, custom-claims script, Blaze guardrails (completed 2026-11-24)
- [x] **Phase 2: Cloud Functions Backend Contract** - Auth/claims, RBAC middleware, FCM service, and all API routes with server-authoritative exam and room-name logic (completed 2026-11-25)
- [x] **Phase 3: Flutter Core — Auth, Routing & Push Client** - Sign-in, Riverpod auth state, role dashboards, adaptive nav, FCM token lifecycle + web service worker/manifest (completed 2026-11-25)
- [x] **Phase 4: Feature Verticals — Live Class, Exams & Admin** - JitsiMeetingRoom, meeting scheduling, Exam Portal (timer/shuffle/auto-submit), admin user/class management, all push triggers (completed 2026-11-28)
- [x] **Phase 5: Rules Final, Build Docs & Tests** - Finalized Firestore rules + adversarial tests, per-platform build/run docs, basic tests across six targets (completed 2026-11-28)

## Phase Details

### Phase 1: Project Structure & Firebase Foundation
**Goal**: A developer has a ready scaffold and an honest, reproducible setup contract before any feature code is written.
**Depends on**: Nothing (first phase)
**Requirements**: PLAT-02, PLAT-06
**Success Criteria** (what must be TRUE):
  1. A developer can check out the repo and find a working `/app` Flutter project and a `/functions` Node.js (Gen 2, Express-style) project with pinned dependency manifests and a six-target build matrix scaffold.
  2. A developer can follow the setup guide to create a Firebase project, enable Email/Password Auth, generate a VAPID key, prepare a service-account JSON, and run `scripts/setClaims.js` — using committed placeholder config, with no real credentials required.
  3. A developer can inspect a Firestore rules draft that already mirrors the five specified collections (`users`, `classes`, `meetings`, `exams`, `submissions`).
  4. An operator can read a blunt Blaze note: a budget alert is NOT a spend cap, and a Cloud Run functions spend cap plus `maxInstances`, a 256 MiB memory cap, and emulator-first development are mandatory to honor the $0 constraint.
**Research flags**: Verify Gen 2 billing/quota specifics and that the Cloud Run spend cap actually governs Functions; confirm the Jitsi dependency decision (mobile SDK only — see Overview).
**Plans**: 4/4 plans complete
**Wave 1**
- [x] 01-01-PLAN.md — Functions + root Firebase config spine (pinned Gen 2 skeleton, guardrails, placeholder CLI config)
- [x] 01-02-PLAN.md — Flutter `/app` six-target scaffold with pinned manifest and placeholder Firebase options
- [x] 01-03-PLAN.md — Fail-closed Firestore rules draft and merge-safe custom-claims bootstrap

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 01-04-PLAN.md — Setup + blunt billing guide, spend-cap decision gate, SUS package legitimacy gate

### Phase 2: Cloud Functions Backend Contract
**Goal**: Every authoritative server operation is available as one tested HTTPS contract that the client can safely consume.
**Depends on**: Phase 1
**Requirements**: PLAT-03, VID-04, NOTIF-03, EXAM-01, EXAM-02, EXAM-03
**Success Criteria** (what must be TRUE):
  1. A developer can call every route group (auth/claims, Admin, Teacher, Student, Meetings, Exams) in the emulator and get the expected response, while `verifyIdToken` + `requireRole` reject unauthenticated and wrong-role calls.
  2. A teacher who creates a meeting gets back a stored, cryptographically random `jitsi_room_name` that cannot be derived from the meeting ID or title.
  3. A student cannot read raw `exams` documents; `getExamForStudent` returns only sanitized questions with no `correct_option_index`, and an emulator test proves the answer key never reaches a student token.
  4. A submission posted before `start_time` or after `start_time + duration + 1 minute` is rejected using server time; a valid one is auto-graded and saved idempotently (one doc per exam/student) with `marks_obtained` and `auto_submitted`.
  5. The notification service sends via `sendEachForMulticast()` and automatically deletes invalid/expired tokens from `fcm_tokens` after a failed send.
**Research flags**: Design the sanitized-exam projection against the fixed schema (deny student reads; never ship `if true` / blanket `auth != null`); use server time for all grading; research Gen 2 cold-start controls and emulator setup.
**Plans**: 5/5 plans complete
- [x] 02-01-PLAN.md
- [x] 02-02-PLAN.md
- [x] 02-03-PLAN.md
- [x] 02-04-PLAN.md
- [x] 02-05-PLAN.md

### Phase 3: Flutter Core — Auth, Routing & Push Client
**Goal**: A user can sign in, land in the right role dashboard, and have their device registered for push on every platform.
**Depends on**: Phase 2
**Requirements**: AUTH-01, AUTH-02, AUTH-03, AUTH-04, NOTIF-01, NOTIF-02, NOTIF-05, NOTIF-06
**Success Criteria** (what must be TRUE):
  1. A user can sign in with email/password and, once the backend issues the role claim, is routed to a dashboard showing only that role's data — a student cannot open teacher or admin views.
  2. After an admin changes a user's role, that user's dashboard reflects the new role on next foreground without a manual sign-out (client forces `getIdToken(true)` and rebuilds the Riverpod role provider).
  3. The interface renders in Material 3 with adaptive navigation — bottom bar on phone, navigation rail on desktop/web — across phone, tablet, and desktop breakpoints.
  4. On login the app requests permission, registers an FCM token (VAPID on Web), and appends it to `fcm_tokens`; on logout only the current device's token is removed.
  5. On Web, an installable PWA (`manifest.json` + root-served `firebase-messaging-sw.js`) shows a foreground `onMessage` toast and supports iOS 16.4+ Home-Screen push; desktop uses Firestore listeners + local notifications with the native-push limitation stated in-app.
**Research flags**: Claims-propagation refresh lands here (`getIdToken(true)` + Riverpod role-provider rebuild after provisioning); smoke-test web push/VAPID end-to-end.
**Plans**: 4/4 plans complete
- [x] 03-01-PLAN.md — Firebase bootstrap, Riverpod auth/role spine, three role-gated Navigator dashboards, Material 3 theme
- [x] 03-02-PLAN.md — Foreground claims refresh, flag-only response hook, adaptive Material 3 shell at 600/840dp
- [x] 03-03-PLAN.md
- [x] 03-04-PLAN.md
**UI hint**: yes

### Phase 4: Feature Verticals — Live Class, Exams & Admin
**Goal**: Teachers can run live classes and publish exams, students can join and be graded, and admins can manage the roster — all through finished in-app flows.
**Depends on**: Phase 3
**Requirements**: ADMIN-01, ADMIN-02, ADMIN-03, ADMIN-04, TEACH-01, TEACH-02, TEACH-03, TEACH-04, TEACH-05, TEACH-06, STUD-01, STUD-02, STUD-03, STUD-04, VID-01, VID-02, VID-03, NOTIF-04, EXAM-04
**Success Criteria** (what must be TRUE):
  1. An admin can create/edit/delete teacher and student accounts, create classes and assign teachers/students to them, assign a product by email (push, not email), and see user/meeting/exam counts on a monitoring dashboard.
  2. A teacher can schedule a Jitsi meeting and every student of that class receives a push with a direct join link; a teacher can create and publish a timed MCQ exam and students receive a publish push.
  3. A student can join the live class inside the app via the platform-appropriate integration (native SDK on Android/iOS, IFrame on Web, webview on macOS, external launch on Linux/Windows) through a reusable `JitsiMeetingRoom` widget with screen share, chat, hand-raise, and A/V controls; video is P2P with zero server recording, and moderator controls are best-effort on public `meet.jit.si`.
  4. A student can open a published exam only within its window, see a countdown driven by a server-time offset that resyncs on reconnect, answer per-student shuffled questions that auto-submit at zero, and see the graded result immediately; the teacher can view all submissions.
  5. All three push triggers — product assigned, meeting created/started, exam published — fire end-to-end to the intended recipients.
**Research flags**: Highest-priority spike — validate Jitsi Web IFrame + macOS webview + Linux/Windows external embedding, and confirm the public-instance moderator ceiling before promising admit/mute; document fallbacks and best-effort moderation in UI copy. Countdown uses a server-time offset with incremental autosave.
**Plans**: 10/10 plans complete (0/10 complete)
**Wave 1**
- [x] 04-01-PLAN.md — API spine, package-legitimacy gate, tracer and admin Overview counts

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 04-02-PLAN.md — Role section navigation through AdaptiveShell
- [x] 04-05-PLAN.md — JitsiMeetingRoom platform-strategy facade

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 04-03-PLAN.md — Admin account CRUD and class management
- [x] 04-06-PLAN.md — Teacher roster, meetings/Start class and metadata-only exam list route

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 04-04-PLAN.md — Admin product assignment by email and all four push kinds
- [x] 04-07-PLAN.md — Teacher exam builder, publish gating and read-only results
- [x] 04-08-PLAN.md — Student exam list, server draft autosave route and owner-only rule

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 04-09-PLAN.md — Student home, offset countdown attempt and graded result

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 04-10-PLAN.md — Authorized in-app live-class join and Meetings section

**Wave 1** — 04-01 (blocking package gate + tracer)
**Wave 2** — 04-02, 04-05 (parallel)
**Wave 3** — 04-03, 04-06 (parallel)
**Wave 4** — 04-04, 04-07, 04-08 (parallel)
**Wave 5** — 04-09
**Wave 6** — 04-10

**UI hint**: yes

### Phase 5: Rules Final, Build Docs & Tests
**Goal**: The shipped system is locked down, documented for all six targets, and verified.
**Depends on**: Phase 4
**Requirements**: PLAT-01, PLAT-04, PLAT-05
**Success Criteria** (what must be TRUE):
  1. Finalized `firestore.rules` enforce role-scoped access with no blanket `if true` / `auth != null` paths, and adversarial emulator tests prove a malicious student cannot read the answer key, self-promote `users.role`, or write another student's submission.
  2. A developer can follow per-platform build/run instructions to produce an installable Web PWA, Android APK/AAB, iOS build, and Linux/Windows/macOS desktop builds from the single codebase, with desktop minimum window size set.
  3. Unit, widget, and integration tests pass, and a six-target build matrix compiles green.
**Research flags**: Finalize rules against real access paths; design adversarial malicious-student emulator tests; run a Lighthouse PWA audit.
**Plans**: 3/3 plans complete
**Wave 1**
- [x] 05-01-PLAN.md — Finalize Firestore rules and prove the security contract with a tracked, credential-free adversarial emulator harness (PLAT-04)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 05-02-PLAN.md — Execute and record the runnable Node/Functions/Flutter/Web/Linux test-build matrix with honest UAT labels (PLAT-01)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 05-03-PLAN.md — Write the six-target build/run doc with the 840×600 dp minimum, PWA prerequisites, and verbatim limitation copy (PLAT-01, PLAT-05)

## Progress

**Execution Order:** Phases execute in numeric order: 1 → 2 → 3 → 4 → 5. Ask the user before starting the next phase.

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Project Structure & Firebase Foundation | 4/4 | Complete    | 2026-11-24 |
| 2. Cloud Functions Backend Contract | 5/5 | Complete | 2026-11-25 |
| 3. Flutter Core — Auth, Routing & Push Client | 4/4 | Complete    | 2026-11-25 |
| 4. Feature Verticals — Live Class, Exams & Admin | 10/10 | Complete    | 2026-11-28 |
| 5. Rules Final, Build Docs & Tests | 3/3 | Complete    | 2026-11-28 |
