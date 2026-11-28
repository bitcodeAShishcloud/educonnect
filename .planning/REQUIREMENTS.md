# Requirements: EduConnect

**Defined:** 2026-11-22
**Core Value:** A teacher can run a live class and an exam for their students, and every student can join and be graded, on any device, without the platform costing a cent to operate.

## v1 Requirements

Requirements for initial release. Each maps to roadmap phases.

### Authentication & Access

- [x] **AUTH-01**: User can sign in with email/password and receive a role claim (`admin`|`teacher`|`student`) issued by the backend
- [x] **AUTH-02**: User is routed to a role-specific dashboard with no cross-role data leakage
- [x] **AUTH-03**: User's role claim refreshes after an admin changes their role, without a manual sign-out (client `getIdToken(true)` + role-provider rebuild)
- [x] **AUTH-04**: User sees a responsive Material 3 interface with adaptive navigation (bottom bar on mobile, navigation rail on desktop/web) and phone/tablet/desktop breakpoints

### Administration

- [x] **ADMIN-01**: Admin can create, read, update, and delete teacher and student accounts
- [x] **ADMIN-02**: Admin can create classes/batches and assign teachers and students to them
- [x] **ADMIN-03**: Admin can assign a digital product/course to a student by email, which triggers a push notification to the student (no email sent)
- [x] **ADMIN-04**: Admin can view a monitoring dashboard with total users, active meetings, and scheduled exams

### Teaching

- [x] **TEACH-01**: Teacher can view assigned classes and their students
- [x] **TEACH-02**: Teacher can create and schedule a Jitsi meeting; the backend generates a unique hard-to-guess `jitsi_room_name` stored in Firestore
- [x] **TEACH-03**: A scheduled or started meeting triggers a push notification with a direct join link to every student of that class
- [x] **TEACH-04**: Teacher acts as meeting moderator on a best-effort basis (pre-join, local mute/screen share), with public-instance limitations documented
- [x] **TEACH-05**: Teacher can create MCQ exams (question text, options, correct index, marks), set start time and duration, and publish (triggers push)
- [x] **TEACH-06**: Teacher can view submissions and results for exams they created

### Students

- [x] **STUD-01**: Student can view enrolled classes, assigned products, upcoming meetings, and scheduled exams
- [x] **STUD-02**: Student can join a live class INSIDE the app via the platform-appropriate Jitsi integration (native SDK on Android/iOS, IFrame API on Web, webview/external launch on desktop)
- [x] **STUD-03**: Student can attempt a published exam only within its server-enforced window, with a live countdown timer, per-student question shuffle, and auto-submit at zero
- [x] **STUD-04**: Student can view their graded result immediately after submission

### Live Video

- [x] **VID-01**: A reusable `JitsiMeetingRoom` widget provides screen share, chat, hand-raise, and audio/video controls
- [x] **VID-02**: Live classes are P2P with ZERO server-side video recording or storage
- [x] **VID-03**: Web uses the Jitsi IFrame API; macOS uses a webview; Linux/Windows use an external-launch fallback
- [x] **VID-04**: Room names are generated server-side and are hard to guess

### Push Notifications

- [x] **NOTIF-01**: On login the app requests permission, generates an FCM token (VAPID on Web), and appends it to the user's `fcm_tokens` array
- [x] **NOTIF-02**: On logout the app removes only the current device's token from Firestore
- [x] **NOTIF-03**: Backend notification service uses `sendEachForMulticast()` and automatically cleans up invalid/expired tokens from Firestore
- [x] **NOTIF-04**: Push triggers fire for (1) product assigned, (2) meeting created/started, (3) exam published
- [x] **NOTIF-05**: Web includes `firebase-messaging-sw.js`, a foreground `onMessage` toast, and a PWA manifest with iOS 16.4+ Add-to-Home-Screen push support
- [x] **NOTIF-06**: Desktop uses a Firestore-listener + local-notification fallback, with the native-push limitation documented honestly

### Exam Integrity (server-authoritative)

- [x] **EXAM-01**: Exam access is server-enforced at `start_time`; students are denied direct exam reads and receive sanitized questions with no answer key
- [x] **EXAM-02**: A submission is accepted only within `start_time + duration_minutes` (+1 minute grace), validated with server time
- [x] **EXAM-03**: Server auto-grades against `correct_option_index`, saves `marks_obtained` and `auto_submitted`, and writes idempotently per student/exam
- [x] **EXAM-04**: The countdown uses a server-time offset (never device clock) and resyncs on reconnect

### Platform & Delivery

- [x] **PLAT-01**: One Flutter codebase builds and runs on Web (installable PWA), Android (APK/AAB), iOS, Linux desktop, Windows desktop, and macOS desktop
- [x] **PLAT-02**: Firebase setup steps (project, Auth enable, Firestore rules draft, VAPID keys, service-account JSON, custom-claims script) delivered in Phase 1
- [x] **PLAT-03**: All Cloud Functions API routes implemented in Phase 2 (auth/claims, RBAC middleware, FCM service, Admin, Teacher, Student, Meetings, Exams)
- [x] **PLAT-04**: Finalized Firestore security rules and adversarial emulator tests
- [x] **PLAT-05**: Per-platform build/run instructions, PWA install, and desktop minimum window size documented
- [x] **PLAT-06**: Gen 2 Functions on Blaze with real spend guardrails (`maxInstances`, memory cap, emulator-first development) documented honestly

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### Moderation & Configuration

- **MODR-01**: Refined teacher moderator controls (admit/mute-others) once public-instance permissions are verified or self-hosting is approved
- **JITS-01**: Configurable self-hosted Jitsi URL

### Teacher & Student Tools

- **QBNK-01**: Question banks / exam question reuse
- **ATTN-01**: Attendance / participation summary
- **NOTF-01**: Notification deduplication and in-app notification center

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| Server-side video recording, cloud recording, playback archives | Explicit zero-storage requirement; cost and privacy/compliance burden |
| Self-hosted Jitsi / custom-branded meetings | Requires a server; breaks the free-tier-only constraint |
| Email notifications | Brief explicitly specifies push-only |
| Native push on Linux/Windows/macOS | FCM has no native desktop path; honest local-notification fallback instead |
| Paid/AI remote proctoring | Paid services excluded; invasive and unreliable |
| Rich exam types (essay, coding, file upload, image answers) | Brief specifies MCQ only; manual grading and storage scope explosion |
| Payments / paid-course marketplace / subscriptions | Out of scope; cost and compliance burden |
| General-purpose in-app chat/messaging | Moderation burden; Jitsi built-in chat covers the need |
| Client-side authority for exam timing or grading | Trivially bypassed; destroys exam credibility |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| AUTH-01 | Phase 3 (03-01) | Complete |
| AUTH-02 | Phase 3 (03-01) | Complete |
| AUTH-03 | Phase 3 | Complete |
| AUTH-04 | Phase 3 | Complete |
| ADMIN-01 | Phase 4 | Complete |
| ADMIN-02 | Phase 4 | Complete |
| ADMIN-03 | Phase 4 | Complete |
| ADMIN-04 | Phase 4 | Complete |
| TEACH-01 | Phase 4 | Complete |
| TEACH-02 | Phase 4 | Complete |
| TEACH-03 | Phase 4 | Complete |
| TEACH-04 | Phase 4 | Complete |
| TEACH-05 | Phase 4 | Complete |
| TEACH-06 | Phase 4 | Complete |
| STUD-01 | Phase 4 | Complete |
| STUD-02 | Phase 4 | Complete |
| STUD-03 | Phase 4 | Complete |
| STUD-04 | Phase 4 | Complete |
| VID-01 | Phase 4 | Complete |
| VID-02 | Phase 4 | Complete |
| VID-03 | Phase 4 | Complete |
| VID-04 | Phase 2 | Complete |
| NOTIF-01 | Phase 3 | Complete |
| NOTIF-02 | Phase 3 | Complete |
| NOTIF-03 | Phase 2 | Complete |
| NOTIF-04 | Phase 4 | Complete |
| NOTIF-05 | Phase 3 | Complete |
| NOTIF-06 | Phase 3 | Complete |
| EXAM-01 | Phase 2 | Complete |
| EXAM-02 | Phase 2 | Complete |
| EXAM-03 | Phase 2 | Complete |
| EXAM-04 | Phase 4 | Complete |
| PLAT-01 | Phase 5 | Complete |
| PLAT-02 | Phase 1 | Complete |
| PLAT-03 | Phase 2 | Complete |
| PLAT-04 | Phase 5 | Complete |
| PLAT-05 | Phase 5 | Complete |
| PLAT-06 | Phase 1 | Complete |

**Coverage:**
- v1 requirements: 38 total
- Mapped to phases: 38
- Unmapped: 0 ✓

**Per-phase counts:**
- Phase 1: 2 — PLAT-02, PLAT-06
- Phase 2: 6 — PLAT-03, VID-04, NOTIF-03, EXAM-01, EXAM-02, EXAM-03
- Phase 3: 8 — AUTH-01, AUTH-02, AUTH-03, AUTH-04, NOTIF-01, NOTIF-02, NOTIF-05, NOTIF-06
- Phase 4: 19 — ADMIN-01..04, TEACH-01..06, STUD-01..04, VID-01..03, NOTIF-04, EXAM-04
- Phase 5: 3 — PLAT-01, PLAT-04, PLAT-05

---
*Requirements defined: 2026-11-22*
*Last updated: 2026-11-22 after initial definition*
