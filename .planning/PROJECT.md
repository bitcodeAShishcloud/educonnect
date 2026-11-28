# EduConnect

## What This Is

EduConnect is a cross-platform Ed-Tech application built from a single Flutter codebase that runs on Web (responsive, installable PWA), Android (APK/AAB), iOS, Linux desktop, Windows, and macOS desktop. It serves three roles — Admin, Teacher, and Student — with Role-Based Access Control enforced by Firebase custom claims, in Firestore Security Rules, and in every Cloud Function. Teachers schedule embedded Jitsi Meet live classes and publish MCQ exams; students join classes and take timed exams inside the app; admins manage users, classes, batches, and digital product assignments. All notifications are push-based via FCM, and all infrastructure stays inside free-tier limits.

## Core Value

A teacher can run a live class and an exam for their students, and every student can join and be graded, on any device, without the platform costing a cent to operate.

## Requirements

### Validated

- ✓ Firebase setup contract with placeholder-only config, VAPID/service-account guidance, custom-claims script and fail-closed rules draft — Phase 1
- ✓ Gen 2 Functions on Blaze with documented real spend guardrails (`maxInstances`, 256 MiB, emulator-first, no hard cap claim) — Phase 1
- ✓ Complete server-authoritative HTTPS contract: RBAC middleware, claims, Admin/Teacher/Student/Meetings/Exams routes, FCM service, sanitized exams and server-time grading — Phase 2
- ✓ Server-generated unguessable Jitsi room names with no client-controlled room field — Phase 2
- ✓ Flutter client core: sign-in, role routing, three adaptive dashboards, FCM token lifecycle, PWA/SW, desktop fallback and claims refresh — Phase 3
- ✓ Full role feature verticals: admin CRUD/classes/products/monitoring, teacher meetings/exams/results, student home/live join/timed exam/result, fail-closed rules and all three push triggers — Phase 4
- ✓ Finalized fail-closed Firestore rules with adversarial emulator proof, six-target build/run docs, honest test/build matrix and PWA limitations — Phase 5

### Active

All Active requirements are hypotheses until shipped and validated.

**Platform & UX**
- [ ] One Flutter codebase builds and runs on Web (responsive + installable PWA), Android (APK/AAB), iOS, Linux desktop, Windows desktop, and macOS desktop
- [ ] Riverpod state management throughout; Material 3 design; fully responsive with adaptive navigation (bottom bar on mobile, navigation rail on desktop/web) and phone/tablet/desktop breakpoints
- [ ] Per-platform build/run instructions documented; PWA install support; desktop window minimum size

**Backend, Auth & RBAC**
- [ ] Node.js backend implemented as Firebase Cloud Functions (Gen 2) with Express-style routing — no separate server hosting; auto-scaling; free-quota-friendly
- [ ] Firebase Authentication (Email/Password) and Cloud Firestore as the database
- [ ] RBAC via Firebase custom claims (`role: 'admin' | 'teacher' | 'student'`) set from the backend, enforced in Firestore Security Rules AND verified in every Cloud Function
- [ ] Firestore schema exactly as specified: `users`, `classes`, `meetings`, `exams`, `submissions` (full field definitions in Context below)

**Admin Panel (desktop/web-first)**
- [ ] CRUD for teachers and students
- [ ] Create classes/batches and assign teachers and students to them
- [ ] Assign digital products/courses to students by email → triggers Push Notification (not email)
- [ ] Monitoring dashboard: total users, active meetings, scheduled exams, overview

**Teacher Panel**
- [ ] View assigned classes and students
- [ ] Live Class: create/schedule a Jitsi meeting from the panel → backend generates a unique hard-to-guess `jitsi_room_name` server-side → automatic push notification with a direct join link to ALL students of that class
- [ ] Teacher acts as Jitsi moderator: admit students, mute, screen share
- [ ] Exams: create MCQ exams (question text, options, correct index, marks), set start time + duration, publish → triggers push notification
- [ ] View exam results/submissions

**Student Panel (mobile-first, works everywhere)**
- [ ] View enrolled classes, assigned products, upcoming meetings, scheduled exams
- [ ] Join live class INSIDE the app via an embedded Jitsi container
- [ ] Attempt exams with a live countdown timer; question shuffle per student; AUTO-SUBMIT at zero
- [ ] View graded result immediately after submission

**Embedded Live Video**
- [ ] Reusable `JitsiMeetingRoom` Flutter widget with screen share, chat, hand-raise, and audio/video controls
- [ ] `jitsi_meet_flutter_sdk` on Android/iOS/Web; desktop embeds via webview or launches the Jitsi web room externally
- [ ] Server-side unique room-name generation saved to Firestore; ZERO server-side video recording/storage — P2P streaming only

**Push Notifications**
- [ ] `firebase_messaging`: on login request permission, generate FCM token (VAPID for web) and append to the user's `fcm_tokens` array; on logout remove only the current device's token
- [ ] Web: `firebase-messaging-sw.js` service worker + foreground `onMessage` toast; `manifest.json` with iOS 16.4+ Add-to-Home-Screen push support
- [ ] Backend: reusable notification service using `admin.messaging().sendEachForMulticast()` with automatic cleanup of invalid/expired tokens from Firestore
- [ ] Notification triggers: (1) product assigned, (2) meeting created/started, (3) exam published
- [ ] Desktop (Linux/Windows/macOS): graceful fallback via Firestore listeners + local notifications, with the limitation documented honestly

**Exam Portal**
- [ ] Accessible ONLY at `start_time` — server-enforced
- [ ] Server-side validation in a Cloud Function: submission must fall within `start_time + duration_minutes` (+1 minute grace), auto-grade against `correct_option_index`, save score in `submissions`
- [ ] Client-side question shuffle per student, live countdown, auto-submit at zero

**Delivery & Quality**
- [ ] Phase 1: Full project structure (`/app` Flutter + `/functions` Node.js), Firebase setup steps (project, Auth enable, Firestore rules draft, VAPID keys, service account JSON, custom-claims setup script)
- [ ] Phase 2: Cloud Functions — auth/claims endpoints, RBAC middleware, FCM notification service, ALL API routes (Admin, Teacher, Student, Meetings, Exams)
- [ ] Phase 3: Flutter core — auth screen, auth state (Riverpod), role-based routing & dashboards, FCM token handler + `firebase-messaging-sw.js` + `manifest.json`
- [ ] Phase 4: `JitsiMeetingRoom` widget, meeting scheduling flow, Exam Portal (timer, shuffle, auto-submit), admin user/class management
- [ ] Phase 5: Firestore security rules final, per-platform build/run instructions (web, android, ios, linux, windows, macOS), basic tests
- [ ] Clean, modular, well-commented code with proper error handling throughout
- [ ] Build in phases — ask the user before starting the next phase; keep each response focused on the current phase only

### Out of Scope

- **Server-side video recording/storage, cloud recording, or playback archives** — explicit requirement: P2P streaming only, zero video data persisted
- **Self-hosted Jitsi / custom-branded meetings** — public `meet.jit.si` chosen for zero setup and cost; a configurable self-host URL may be added later
- **Email-based notifications** — product assignment explicitly triggers push only
- **Cloud Functions Gen 1 fallback** — Gen 2 selected with a Blaze spend cap; no runtime migration planned
- **Native push notifications on Linux/Windows/macOS** — platform limitation; Firestore listeners + local notifications fallback, documented honestly rather than faked
- **Real Firebase credentials committed to this repository** — the environment cannot create a Firebase project; Phase 1 delivers setup steps, placeholder config files, and scripts, and the user supplies credentials
- **Paid third-party services** — hard constraint: free-tier-only infrastructure

## Context

- Full technical brief supplied by the user on 2026-11-22, specifying the stack, schema, panels, features, and five delivery phases (Phase 1–4). This document captures that brief verbatim in intent; downstream phases should treat it as the source of truth.
- Workspace `/home/oncehuman/Ashish/teaching_app` was empty at initialization; Git repository initialized on 2026-11-22. No existing code, no codebase map, no existing Firebase project.
- Firestore schema (as specified):
  - `users`: `uid`, `name`, `email`, `role` (`admin`|`teacher`|`student`), `fcm_tokens` (array, multi-device), `assigned_products` (array of product IDs), `created_at`
  - `classes`: `class_id`, `batch_name`, `teacher_id`, `student_ids` (array of UIDs), `created_at`
  - `meetings`: `meeting_id`, `class_id`, `teacher_id`, `title`, `scheduled_time`, `jitsi_room_name` (unique hard-to-guess string generated SERVER-SIDE), `status` (`scheduled`|`ongoing`|`ended`)
  - `exams`: `exam_id`, `class_id`, `teacher_id`, `title`, `start_time`, `duration_minutes`, `total_marks`, `questions` (array of `{id, question_text, options[], correct_option_index, marks}`), `status` (`draft`|`published`)
  - `submissions`: `submission_id`, `exam_id`, `student_id`, `answers` (map question_id → selected_option_index), `marks_obtained`, `submitted_at`, `auto_submitted` (bool)
- Execution preference: phase-gated delivery — the user must be asked before starting the next phase, and each response stays focused on the current phase.
- Runtime context: OpenCode with GSD agents installed; `AGENTS.md` is the project instruction file; planning docs are Git-tracked.

## Constraints

- **Tech stack**: Flutter (single codebase, all 6 targets) + Riverpod + Material 3; Node.js Firebase Cloud Functions (Gen 2) with Express-style routing; Firebase Auth, Firestore, FCM; Jitsi Meet via `jitsi_meet_flutter_sdk`.
- **Infrastructure cost**: Free-tier-only — no paid services. Cloud Functions Gen 2 requires the Blaze (pay-as-you-go) plan with a billing account; decision is to enable Blaze with a $0 budget alert and stay inside the free monthly quota. This must be documented honestly in Phase 1.
- **Security**: Custom-claims RBAC verified in Firestore Rules AND in every Cloud Function. Exam access, timing, and grading must be server-enforced; the client is never authoritative. Room names must be generated server-side and hard to guess.
- **Privacy/data**: No video recording or storage anywhere server-side.
- **Firebase environment**: Fresh project. Phase 1 delivers setup steps, placeholder config, VAPID key generation steps, service-account JSON handling guidance, and a custom-claims setup script; no real credentials are available in this environment.
- **Desktop limitations**: Desktop platforms cannot receive native FCM; fallback must be real (Firestore listeners + local notifications) and the limitation documented.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Project name: EduConnect | Short, brandable; user-selected | — Pending |
| One Flutter codebase for all six targets | Explicit requirement; single source of truth | — Pending |
| Cloud Functions Gen 2 with Express-style routing | Explicit requirement; no separate server hosting, auto-scaling | — Pending |
| Blaze plan with $0 budget alert (not Spark) | Gen 2 functions require a billing account; free quota keeps cost at zero — honest handling of the free-tier constraint | — Pending |
| Public `meet.jit.si` Jitsi instance | Zero setup, free, P2P; no self-hosted server needed | — Pending |
| Fresh Firebase project; docs + scripts + placeholders only | Environment cannot create a Firebase project or hold real credentials | — Pending |
| Phase-gated execution with user confirmation between phases | Explicit user instruction ("ask me before starting the next phase") | — Pending |
| Desktop push fallback via Firestore listeners + local notifications | FCM unsupported natively on desktop; honest documented limitation | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-11-28 after Phase 5*
