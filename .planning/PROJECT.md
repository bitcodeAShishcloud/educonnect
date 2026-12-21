# EduConnect

## What This Is

EduConnect is a cross-platform Ed-Tech application built from a single Flutter codebase that runs on Web (responsive, installable PWA), Android (APK/AAB), iOS, Linux desktop, Windows, and macOS desktop. It serves three roles — Admin, Teacher, and Student — with Role-Based Access Control enforced by Firebase custom claims, in Firestore Security Rules, and in every Cloud Function. Teachers schedule embedded Jitsi Meet live classes and publish MCQ exams; students join classes and take timed exams inside the app; admins manage users, classes, batches, and digital product assignments. All notifications are push-based via FCM, and all infrastructure stays inside free-tier limits.

## Core Value

A teacher can run a live class and an exam for their students, and every student can join and be graded, on any device, without the platform costing a cent to operate.

## Current Milestone: v1.2 Deploy & Scale

**Goal:** Take EduConnect from partial deployment to a fully deployed, capacity-verified app: frontend and backend hosted on Altare (Firebase Auth/Firestore/FCM stay on Google's free tier), Google social login, and a caching/optimization layer that measurably cuts Firestore reads and writes.

**Target features:**
- Full app hosting on Altare Always Free (frontend + backend), with `API_BASE_URL` wiring and a live health check
- Google social login button (the Firebase Google provider is already enabled in the project)
- Valkey (Redis-compatible) caching layer on Altare's Always Free 64 MB instance, scoped to non-authoritative reads only
- 100-user capacity validation with documented max-load numbers against the Firestore free quotas
- Read/write hot-path fixes: student exam list scan, draft autosave debounce, admin list pagination

## Requirements

### Validated

- ✓ Firebase setup contract with placeholder-only config, VAPID/service-account guidance, custom-claims script and fail-closed rules draft — Phase 1
- ✓ Gen 2 Functions on Blaze with documented real spend guardrails (`maxInstances`, 256 MiB, emulator-first, no hard cap claim) — Phase 1
- ✓ Complete server-authoritative HTTPS contract: RBAC middleware, claims, Admin/Teacher/Student/Meetings/Exams routes, FCM service, sanitized exams and server-time grading — Phase 2
- ✓ Server-generated unguessable Jitsi room names with no client-controlled room field — Phase 2
- ✓ Flutter client core: sign-in, role routing, three adaptive dashboards, FCM token lifecycle, PWA/SW, desktop fallback and claims refresh — Phase 3
- ✓ Full role feature verticals: admin CRUD/classes/products/monitoring, teacher meetings/exams/results, student home/live join/timed exam/result, fail-closed rules and all three push triggers — Phase 4
- ✓ Finalized fail-closed Firestore rules with adversarial emulator proof, six-target build/run docs, honest test/build matrix and PWA limitations — Phase 5
- ✓ Admin Control Center: teacher permissions, on-behalf actions, class overrides, cancellations, announcements and the privileged audit log (20/20 requirements) — v1.1 milestone

### Active

All Active requirements are hypotheses until shipped and validated. v1.0 and v1.1 shipped and archived; the v1.2 scope is defined under `## Current Milestone` above and in the milestone's REQUIREMENTS.

**Deploy & Scale (v1.2)**
- [ ] The backend API is live on Altare Always Free, and the web frontend reaches it through `API_BASE_URL`
- [ ] A user can sign in with Google from the login screen (web popup and native mobile flow)
- [ ] Repeat reads for cacheable, non-authoritative data are served from Valkey instead of Firestore, with a documented hit ratio
- [ ] A 100-user load scenario is validated against the Firestore free quotas, with documented headroom and a max-load estimate
- [ ] Student exam listing and draft autosave cost measurably fewer Firestore reads/writes, verified by tests
- [ ] Admin list surfaces are paginated so reads stay bounded as data grows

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
*Last updated: 2026-12-22 after starting milestone v1.2 (Deploy & Scale)*
