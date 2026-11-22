# Architecture Research

**Domain:** Cross-platform Ed-Tech app — Flutter client + Firebase serverless backend (Firestore/Auth/Functions Gen 2/FCM) + embedded Jitsi video, free-tier-first
**Researched:** 2026-11-22
**Confidence:** MEDIUM (official Firebase/pub.dev docs cross-checked; greenfield project so no codebase to validate against; one important platform-support correction found — see Integration Points)

## Standard Architecture

### System Overview

The defining architectural decision is a **split data path**: the Flutter client reads most data *directly from Firestore* under Security Rules (fast, realtime, cheap), but every privileged or authoritative operation goes through a **single Cloud Functions Gen 2 Express app** using the Admin SDK (which bypasses Rules). The client is untrusted; the server is authoritative for roles, room names, exam timing/grading, and notifications.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  CLIENT LAYER (untrusted) — Flutter, one codebase, 6 targets               │
│  Web/PWA · Android · iOS · Linux · Windows · macOS                          │
│  ┌──────────┐ ┌───────────────┐ ┌──────────────┐ ┌────────────────────────┐ │
│  │ Auth UI  │ │ Role shell    │ │ Feature UIs  │ │ JitsiMeetingRoom facade│ │
│  │ Riverpod │ │ NavBar/Rail   │ │ Admin/Teach/ │ │ native SDK | iframe/web │ │
│  │ state    │ │ dashboards    │ │ Student      │ │ view (platform split)  │ │
│  └────┬─────┘ └───────┬───────┘ └──────┬───────┘ └───────────┬────────────┘ │
│       └───────────────┴────────────────┴─────────────────────┘               │
│                    TWO OUTBOUND PATHS (below)                               │
└───────────┬─────────────────────────────────┬───────────────────────────────┘
            │ (A) Direct reads/submits        │ (B) HTTPS + ID token
            │     rules-gated (realtime)      │     privileged ops
            ▼                                 ▼
┌───────────────────────────┐   ┌───────────────────────────────────────────────┐
│ FIRESTORE SECURITY RULES  │   │ CLOUD FUNCTIONS GEN 2 — one Express app       │
│ - request.auth.token.role │   │ onRequest(app) → verifyIdToken → requireRole  │
│ - per-collection allow    │   │ → service → Admin SDK (bypasses Rules)        │
│ - DENY student exam reads │   │ Routes: auth/admin/teacher/student/meetings   │
│   (answer-key protection) │   │ Owner: claims · room-name gen · grading ·    │
│ (cannot hide fields)      │   │         FCM fan-out · privileged writes       │
└───────────┬───────────────┘   └───────────┬───────────────────────────────────┘
            │                               │
            ▼                               ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│ DATA LAYER — Cloud Firestore (Admin SDK bypasses Rules for server writes)   │
│ users · classes · meetings · exams · submissions                            │
└─────────────────────────────────────────────────────────────────────────────┘
            │                               │
            ▼                               ▼
┌──────────────────────┐   ┌──────────────────────────────────────────────────┐
│ FCM (delivery only)  │   │ Jitsi Meet (public meet.jit.si — P2P video)      │
│ fcm_tokens in users  │◄──┤ no video persisted server-side                   │
│ sendEachForMulticast │   │ room name generated server-side, unguessable    │
└──────────────────────┘   └──────────────────────────────────────────────────┘
```

### Component Responsibilities

| Component | Owns | Boundary / Communicates With | Implementation |
|-----------|------|------------------------------|----------------|
| Flutter client (UI + Riverpod) | Presentation, local state, adaptive shell, client-side question shuffle & countdown, FCM token registration, deep links | Calls Functions over HTTPS with ID token; reads allowed collections directly from Firestore; registers tokens with FCM; launches Jitsi | Flutter 3.x, Riverpod, Material 3 |
| Role-based shell / router | Route guards, adaptive navigation (NavBar ↔ Rail), dashboard selection by role | Consumes auth role from ID token; renders feature UIs | `go_router` or nested Navigator + `LayoutBuilder` breakpoints |
| Firestore Security Rules | Gate **direct client** access; enforce ownership, role, exam answer-key protection | Applies to client SDK traffic only; Admin SDK (Functions) bypasses them | `firestore.rules`, rules v2 |
| Cloud Functions Express app | All privileged/authoritative writes: user+role creation, class/assignment management, meeting creation + room-name generation, exam publish, exam grading, FCM fan-out, token cleanup | Verifies Firebase ID token + role on every route; uses Admin SDK for Auth/Firestore/Messaging | Node.js, `firebase-functions/v2/https` `onRequest(app)`, Express |
| Auth/claims service | `setCustomUserClaims`, role changes, propagation guidance | Called by admin routes; writes claims (ID token) + `users` doc | `firebase-admin/auth` |
| Notification service | Multicast FCM send (≤500 tokens/call), invalid-token cleanup, notification payloads | Reads `fcm_tokens` from Firestore; called by meeting/exam/product routes | `getMessaging().sendEachForMulticast` |
| Exam service | Serve **sanitized** questions (no answer key), enforce server-time window, prevent duplicates, auto-grade, write `submissions` | Called by student routes; reads/writes Firestore as admin | Node + `FieldValue.serverTimestamp()` |
| Meeting service | Generate 128-bit unguessable room name, write `meetings`, trigger notification, manage status | Called by teacher routes | Node `crypto.randomBytes` |
| FCM | Message delivery only; no business logic | Tokens stored in `users.fcm_tokens`; server is sole sender | `firebase_messaging` (client) + Admin SDK (server) |
| Jitsi | P2P video; no recording/storage | Client joins with server-issued room name; no server callback | Native SDK (mobile) / IFrame API (web/desktop) |

**Security boundary rule of thumb:** if a write changes someone else's data, sets a role/mark, generates a secret, or sends a notification → it lives in Cloud Functions. If it is a read of non-sensitive data the owner is allowed to see → read directly from Firestore under Rules.

---

## Recommended Project Structure

Repository root (greenfield — nothing exists yet):

```
teaching_app/
├── app/                       # Flutter (all 6 targets)
├── functions/                 # Node.js Cloud Functions Gen 2
├── firestore.rules            # canonical rules (deployed from root)
├── firestore.indexes.json
├── firebase.json              # hosting/functions/rules config
├── .firebaserc                # placeholders only (no real project IDs)
├── scripts/                   # repo-level setup helpers (VAPID, service-account guidance)
└── .planning/                 # GSD planning docs (this research lives here)
```

### `/app` — Flutter (feature-first + shared core)

```
app/
├── lib/
│   ├── main.dart
│   ├── bootstrap.dart              # Firebase.initializeApp, platform guards, FCM init
│   ├── firebase_options.dart       # PLACEHOLDER in Phase 0; real config supplied by user
│   ├── core/
│   │   ├── config/                 # constants, env flags, breakpoints
│   │   ├── theme/                  # Material 3 theme, responsive breakpoints
│   │   ├── router/                 # adaptive router + role guards + deep links
│   │   ├── network/                # ApiClient: attaches ID token to Functions calls
│   │   ├── errors/                 # Failure types, centralized error mapping
│   │   └── platform/               # kIsWeb / dart:io guards, conditional imports
│   ├── data/
│   │   ├── models/                 # User, Class, Meeting, Exam, Submission (freezed)
│   │   ├── repositories/           # firestore_repository, functions_repository,
│   │   │                           #   notification_repository
│   │   └── services/               # fcm_service, jitsi_service,
│   │                               #   local_notification_service (desktop fallback)
│   ├── state/                      # global Riverpod providers
│   │   ├── auth_provider.dart      # auth state, role from getIdTokenResult
│   │   └── app_providers.dart
│   ├── features/
│   │   ├── auth/                   # login screen + auth controllers
│   │   ├── shell/                  # adaptive scaffold (NavBar/NavRail), dashboards
│   │   ├── admin/                  # user CRUD, classes/batches, product assignment, monitoring
│   │   ├── teacher/                # class roster, meeting scheduling, exam builder, results
│   │   ├── student/                # enrolled classes, join, results, assigned products
│   │   ├── exams/                  # shared exam UI: countdown, shuffle, submit (student uses)
│   │   └── meetings/               # JitsiMeetingRoom facade + join flow
│   └── generated/                  # freezed/json_serializable output
├── web/
│   ├── index.html
│   ├── manifest.json               # PWA install + iOS 16.4+ Add-to-Home-Screen push
│   └── firebase-messaging-sw.js    # service worker (FCM web background/foreground)
├── android/ ios/ linux/ windows/ macos/
├── test/                           # unit tests
├── integration_test/               # widget/integration tests
└── pubspec.yaml
```

**Rationale:** `features/` maps 1:1 to the three panels + two cross-cutting verticals (exams, meetings) so Phase 3 can add whole features without touching core. `core/` holds cross-cutting infra so role routing and error handling have a single home. `data/` isolates Firestore vs Functions vs notification concerns behind repositories, so switching a read from direct-Firestore to Function-backed (e.g. for exam sanitization) is a one-file change.

### `/functions` — Node.js Gen 2 (single Express app)

```
functions/
├── src/
│   ├── index.js                    # entry: initializeApp(); exports.api = onRequest(app, {cors})
│   ├── app.js                      # Express assembly: json, authenticate, routes, errorHandler
│   ├── config/
│   │   ├── firebase.js             # getAuth()/getFirestore()/getMessaging() singletons
│   │   └── env.js
│   ├── middleware/
│   │   ├── authenticate.js         # verifyIdToken(Bearer) → req.user with role claims
│   │   ├── requireRole.js          # requireRole('admin'|'teacher'|'student') factory
│   │   ├── validate.js             # request body validation
│   │   └── errorHandler.js         # consistent { error: { code, message } } responses
│   ├── routes/
│   │   ├── authRoutes.js           # create user + role, role refresh info
│   │   ├── adminRoutes.js          # users CRUD, classes/batches, product assignment, dashboard
│   │   ├── teacherRoutes.js        # roster, create meeting, create/publish exam, results
│   │   ├── studentRoutes.js        # getExamForStudent, submitExam, my results
│   │   └── meetingRoutes.js        # join info, status transitions
│   ├── services/
│   │   ├── claimsService.js        # setCustomUserClaims + users doc write
│   │   ├── notificationService.js  # sendEachForMulticast + invalid-token cleanup
│   │   ├── meetingService.js       # room-name gen + meetings writes + notify
│   │   ├── examService.js          # sanitize questions, timing checks, grade, submissions
│   │   └── firestoreService.js     # shared query/transaction helpers
│   ├── utils/
│   │   ├── roomName.js             # crypto.randomBytes(16).toString('hex') → 128-bit name
│   │   └── time.js                 # server-time window + 1-min grace logic
│   └── scripts/
│       └── setClaims.js            # Phase 0 one-off custom-claims bootstrap script
├── package.json
├── .eslintrc / eslint.config.*
└── test/                           # unit (services) + integration (Functions emulator)
```

**Rationale:** one deployed Express function (`exports.api`) keeps cold-start surface and deployment simple on the free tier; all routes share auth/role/error middleware so "verify role in every function" is enforced structurally, not by copy-paste. Services hold business logic so routes stay thin and unit-testable. `scripts/` keeps the one-off claims setup out of runtime code.

---

## Architectural Patterns

### Pattern 1: Server-authoritative privileged write (Admin SDK bypasses Rules)

**What:** Client calls an HTTPS route with its Firebase ID token; middleware verifies the token and role; the route performs all sensitive state changes via the Admin SDK.
**When to use:** Any change to roles, marks, room names, class membership, or any outbound notification.
**Trade-offs:** Adds a network hop and cold-start latency, but it is the only correct place for authority; Rules cannot be trusted for cross-cutting logic.

```js
// functions/src/app.js
const app = express();
app.use(express.json());
app.use(authenticate);            // verifyIdToken → req.user { uid, role }
app.use('/auth',   authRoutes);
app.use('/admin',  requireRole('admin'),   adminRoutes);
app.use('/teacher',requireRole('teacher'), teacherRoutes);
app.use('/student',requireRole('student'), studentRoutes);
app.use('/meetings', meetRoutes);          // role checked per-route
app.use(errorHandler);

// functions/src/index.js
exports.api = onRequest({ cors: true /* configure real origins in prod */ }, app);
```

### Pattern 2: Direct Firestore reads under Rules (realtime, cheap)

**What:** For non-sensitive lists (classes, meetings metadata, own submissions, assigned products), the client uses Firestore snapshot listeners; Rules constrain each read.
**When to use:** Dashboards, rosters, "upcoming" lists, result display.
**Trade-offs:** Realtime UX and lower function cost; but Rules are **not filters** — every query must include the constraint (e.g. `where('student_ids','array-contains', uid)`) or the whole query is denied. `get()` lookups in Rules cost a billed read even on deny (limits: 10 single / 20 multi).

### Pattern 3: Sanitized projection to protect the exam answer key

**What:** Firestore Rules cannot hide individual fields — if a student can read `exams/{id}`, they get `questions[].correct_option_index`. Therefore Rules **deny** student reads of `exams`, and a Function returns a stripped exam.
**When to use:** Every student exam fetch.
**Trade-offs:** One extra function call per exam start; worth it to keep the key out of student hands. (Alternative: a separate server-only `exam_answer_keys` collection — deviates from the fixed schema, so not recommended here.)

```js
// examService.js — return only safe fields
const safe = {
  examId, title, start_time, duration_minutes, total_marks,
  questions: exam.questions.map(({ id, question_text, options, marks }) =>
    ({ id, question_text, options, marks })),   // NO correct_option_index
  serverTime: Date.now(),                       // client syncs countdown to SERVER time
};
```

### Pattern 4: Platform facade over video (one API, platform-specific impls)

**What:** A single `JitsiMeetingRoom` widget/facade exposes `join(roomName, displayName)`; internally it dispatches to the native SDK on Android/iOS and to an iframe/webview using the Jitsi IFrame API on web/desktop.
**When to use:** All meeting joins.
**Trade-offs:** Slight wrapper complexity, but prevents platform checks from leaking into feature code and lets Phase 3 proceed before every platform is verified.

---

## Data Flow

### Request Flow (privileged operation)

```
[User action] → Flutter feature → FunctionsRepository (HTTPS + ID token)
      → onRequest(Express) → authenticate(verifyIdToken) → requireRole
      → route → service → Admin SDK → Firestore / Auth / Messaging
      → JSON response → Riverpod state → UI update
```

### State Management

```
Firestore listeners (direct reads) ─┐
Function responses (writes/results) ─┼─→ Riverpod providers/controllers → widgets
FCM messages / deep links ──────────┘
```
Riverpod holds auth state (role from `getIdTokenResult`), cached lists from listeners, and per-feature controllers. Role in Riverpod drives UI only; never security.

### Key Data Flow 1 — Exam submission (most security-sensitive)

```
1. TEACHER creates exam (teacherRoutes → examService):
   writes exams{status:'draft', questions incl. correct_option_index,...}
   On publish: status='published' → notificationService → FCM to class students.

2. STUDENT opens exam → calls getExamForStudent(examId):
   - authenticate + requireRole('student'); verify enrollment (class.student_ids contains uid)
   - server-time check: now >= start_time, else reject (no early access)
   - returns SANITIZED questions (no correct_option_index) + serverTime  ← Pattern 3

3. CLIENT shuffles questions locally (UX only), runs countdown from serverTime+duration,
   and auto-submits at zero. Client clock is NOT authoritative.

4. STUDENT submits → submitExam(examId, answers):
   - re-verify token, role, enrollment
   - re-read exam server-side; window: start_time <= now <= start_time + duration_minutes + 1min
   - reject duplicates (deterministic doc id `${examId}_${uid}` or existence check) → idempotent
   - grade: compare answers map to questions[].correct_option_index
   - write submissions{marks_obtained, submitted_at: serverTimestamp(), auto_submitted}
   - return result

5. Client reads its own submission directly from Firestore (Rules: student may read
   submission where student_id == uid) → shows grade immediately.
```
**Direction invariant:** answer keys flow teacher → Firestore → server only; they **never** reach the student client.

### Key Data Flow 2 — Meeting creation + notification fan-out

```
Teacher taps "Schedule class"
  → teacherRoutes.createMeeting(classId, title, scheduled_time)
  → verify token/role; verify class.teacher_id == uid (get())
  → meetingService: roomName = crypto.randomBytes(16).toString('hex')  (128-bit, unguessable)
  → write meetings{..., jitsi_room_name, status:'scheduled'}
  → collect class.student_ids → each student's fcm_tokens → chunk into groups of 500
  → sendEachForMulticast({data:{type:'meeting', meetingId, roomName,
                                url:'https://meet.jit.si/'+roomName}})
  → BatchResponse.responses (order preserved) → collect UNREGISTERED/INVALID_ARGUMENT tokens
  → batch-remove those tokens from users[].fcm_tokens
Student device: FCM background/foreground handler → notification tap/deep link
  → reads meeting metadata (Rules: class members only) → joins roomName in Jitsi facade.
```
**Note:** the room name is safe to expose to class members via Rules; outsiders cannot guess 128 bits. Jitsi itself is public, so the unguessable name is the *only* room access control (no JWT/lobby on `meet.jit.si` by default — see Gaps).

### Key Data Flow 3 — Auth & RBAC propagation

```
Admin creates teacher/student (adminRoutes):
  Admin SDK createUser(email,pass) → setCustomUserClaims(uid,{role}) → write users doc.
Client MUST call getIdToken(true) after a role change (or re-login) so Rules and Functions
  see the new claim — claims ride in the ID token, which is otherwise refreshed only on
  expiry/re-auth. Until then, the old role is enforced → "permission denied" right after
  a role change is expected, not a bug.
Every request: client sends ID token → verifyIdToken → role read from verified token.
Rules read the same role from request.auth.token.role.
```

### Key Data Flow 4 — FCM token lifecycle

```
Login → firebase_messaging: request permission → getToken() (VAPID on web)
  → append token to users[].fcm_tokens (client write allowed for own token array)
Logout → remove ONLY the current device's token.
Web: firebase-messaging-sw.js + onMessage foreground toast; manifest.json for iOS 16.4+ PWA.
Desktop: no native FCM → Firestore listener + local_notification_service fallback.
```

---

## Scaling Considerations

| Scale | Architecture Adjustments |
|-------|--------------------------|
| 0–1k users (target) | Single Express function + direct Firestore reads; no min instances; Blaze $0 alert. This is sufficient — do not over-engineer. |
| 1k–10k users | Watch Firestore read costs from `get()` in Rules and from fan-out token lookups; chunk FCM at 500; add composite indexes for `where`+`orderBy`; monitor cold-start latency. Consider `minInstances: 1` **only** if latency demands it (it costs money). |
| 10k+ users | Split routes into multiple deployed functions to shrink cold-start surface; cache class rosters; use FCM topics for broadcast-style notices; revisit Jitsi for JWT/lobby access control. |

**Scaling priorities:** (1) FCM fan-out + token cleanup correctness first (broken notifications are user-visible); (2) Firestore read-cost discipline (Rules `get()` calls, N+1 token lookups); (3) cold starts last.

---

## Anti-Patterns

### Anti-Pattern 1: Assuming Rules can hide a field
**What people do:** Let students read `exams/{id}` and hope to hide `correct_option_index`.
**Why wrong:** Rules grant document-level access; there is no field-level read filtering. The answer key leaks.
**Instead:** Deny student exam reads; serve sanitized questions via `getExamForStudent`; grade server-side.

### Anti-Pattern 2: Trusting client time or client-submitted marks
**What people do:** Use `DateTime.now()` on device to gate exam access / compute score.
**Why wrong:** Device clocks are wrong or manipulated; client code is fully controllable by an attacker.
**Instead:** Use server time (`request.time` / Admin SDK timestamps) and compute `marks_obtained` only in `submitExam`.

### Anti-Pattern 3: Client-generated Jitsi room names
**What people do:** Let the client pick the room name and write it.
**Why wrong:** Guessable/duplicate names let outsiders join (Jitsi rooms are public).
**Instead:** Generate a 128-bit random name server-side; never accept a client-supplied room name.

### Anti-Pattern 4: Routing every read through Cloud Functions
**What people do:** Proxy all Firestore reads via the backend "for consistency."
**Why wrong:** Kills realtime UX, adds latency/cold starts, and burns function quota on the free tier.
**Instead:** Direct rules-gated reads for safe data; Functions only for privileged writes/sanitized projections.

### Anti-Pattern 5: Not refreshing the ID token after role changes
**What people do:** Set claims then expect immediate UI/Rules update.
**Why wrong:** Claims are cached in the ID token; stale token → false denials.
**Instead:** Client calls `getIdToken(true)` after a successful role-change response.

### Anti-Pattern 6: Assuming the Jitsi Flutter SDK embeds inline on web/desktop
**What people do:** Build one inline `JitsiMeetingRoom` expecting it to work everywhere.
**Why wrong:** `jitsi_meet_flutter_sdk` supports Android/iOS only and launches a native full-screen meeting — not an inline view; Web/desktop unsupported.
**Instead:** Platform facade — native SDK on mobile, Jitsi IFrame API in iframe/webview on web/desktop (see Gaps).

---

## Integration Points

### External Services

| Service | Integration Pattern | Notes / Gotchas |
|---------|---------------------|-----------------|
| Firebase Auth | Client SDK sign-in; Admin SDK for user+claims creation | Claims propagate only via ID token refresh; force refresh after role change. Claims ≤1000 bytes, access-control only. |
| Firestore | Client SDK (direct reads) + Admin SDK (server writes) | Rules don't apply to Admin SDK. Rules are not filters; `get()` costs a read even on deny (10/20 call limits). |
| Cloud Functions Gen 2 | `onRequest(app)` Express app, one deployment | Blaze plan required; configure CORS; always terminate responses; cold starts; free quota. |
| FCM | `firebase_messaging` client + Admin `sendEachForMulticast` | ≤500 tokens/call; response order preserved for cleanup; token field deprecated in favour of FID but still works; web needs VAPID + service worker. |
| Jitsi | Native SDK (Android/iOS) + IFrame API (web/desktop) | Public `meet.jit.si`; no server-side video storage; room name is sole access control; true moderation needs JWT/lobby (out of scope). |

### Internal Boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| Flutter ↔ Functions | HTTPS JSON, Bearer ID token | One `ApiClient` adds the token; typed repositories per feature. |
| Flutter ↔ Firestore | Client SDK + listeners | Only allowed collections; no answer keys; queries mirror Rules constraints. |
| Functions ↔ Firestore/Auth | Admin SDK | Bypasses Rules; all authority centralized here. |
| Functions ↔ FCM | Admin Messaging | Sole sender; owns token cleanup. |
| Client ↔ Jitsi | Native SDK / IFrame | No Firestore writes from Jitsi; status changes go through a route. |

---

## Build Order & Phase Dependencies

Backend-first is deliberate: exam integrity, RBAC, room-name secrecy and notification fan-out are all server-authoritative. Building the client first would encourage insecure direct writes that must later be torn out. Rules are *drafted* in Phase 0 to pin the schema contract, but *finalized* in Phase 4 when every read/write path is known.

| Phase | Name | Depends On | Components Built This Phase | Why This Order |
|-------|------|-----------|------------------------------|----------------|
| 0 | Structure & Firebase setup | — | Repo layout (`/app`, `/functions`, root Firebase config); placeholder configs; Firestore rules **draft**; VAPID + service-account guidance; `scripts/setClaims.js` | Establishes schema/API contract and tooling before any code; no real creds needed. |
| 1 | Cloud Functions | Phase 0 schema/config | `index.js`/`app.js`, middleware (auth + requireRole), claims service, notification service, meeting/exam services, ALL routes | Owns every authoritative write; defines the HTTPS API the client will consume. Test with emulator. |
| 2 | Flutter core | Phase 1 API contract; Phase 0 schema | `bootstrap`, auth screen, auth_provider, role router + adaptive shell/dashboards, FCM token handler, web `manifest.json` + `firebase-messaging-sw.js` | Can now call real endpoints; establishes navigation/state groundwork for features. |
| 3 | Jitsi + exams + admin management | Phase 2 shell/state; Phase 1 meeting/exam routes | `JitsiMeetingRoom` facade + scheduling flow, Exam Portal (timer/shuffle/auto-submit), admin user/class CRUD + monitoring | Vertical features plug into existing shell and backend; highest-value, built last among functional work. |
| 4 | Rules final + build docs + tests | All above | Finalize `firestore.rules` against real access patterns; per-platform build/run docs; unit/widget/integration tests | Rules correctness requires knowing all paths; docs/tests validate the finished system. |

**Dependency graph:** `P0 → P1 → P2 → P3 → P4`. P1 and P2 are sequential (client consumes the backend contract); within P3, meetings/exams/admin are independent verticals that can be built in any sub-order.

**Phase research flags:** Phase 1 needs deeper research on Gen 2 cold-start/billing controls and emulator setup; Phase 3 needs platform-spike research for Jitsi web/desktop embedding and moderator controls (see Gaps). Phase 2 patterns are standard.

---

## Gaps to Address (phase-specific research)

- **Jitsi moderator controls:** public `meet.jit.si` does not provide true "admit from lobby / mute others" via the free tier. Requirement says teacher moderates. Need to verify what is achievable with JWT + a controlled Jitsi instance vs. document an honest limitation. Research before Phase 3.
- **Jitsi web/desktop embedding:** `jitsi_meet_flutter_sdk` explicitly does NOT support Web; need to validate the IFrame API approach (iframe on web, webview on desktop) and room-name passing. Research/spike before Phase 3.
- **Exam answer-key design:** confirm the deny-student-reads + sanitized-function approach against the fixed schema; validate with emulator tests that no path leaks `correct_option_index`. Resolve in Phase 1/4.
- **Gen 2 free-tier guardrails:** confirm Blaze $0 budget alert behavior and that no `minInstances`/egress setting causes charges; document in Phase 0/1.
- **Custom-claims propagation UX:** decide where the client calls `getIdToken(true)` (after admin role-change response vs. on auth-state listener) — implement in Phase 2.

---

## Sources

- Firebase — Custom Claims: https://firebase.google.com/docs/auth/admin/custom-claims (official; claims via Admin SDK, propagation, 1000-byte limit) — confidence MEDIUM (cross-checked)
- Firebase — Firestore Rules conditions: https://firebase.google.com/docs/firestore/security/rules-conditions (official; `get()` costs, access-call limits, custom functions, rules-not-filters) — confidence MEDIUM
- Firebase — HTTP/Express functions (Gen 2): https://firebase.google.com/docs/functions/http-events (official; `onRequest(app)`, CORS, termination) — confidence MEDIUM
- Firebase — FCM send messages: https://firebase.google.com/docs/cloud-messaging/send-message (official; `sendEachForMulticast`, 500 max, ordered responses, FID vs token) — confidence MEDIUM
- pub.dev — jitsi_meet_flutter_sdk 13.3.4: https://pub.dev/packages/jitsi_meet_flutter_sdk (official publisher jitsi.org; Android/iOS only, no Web) — confidence MEDIUM
- pub.dev — firebase_messaging 17.1.0: https://pub.dev/packages/firebase_messaging (official publisher; platforms Android/iOS/macOS/Web) — confidence MEDIUM
- Confidence tiers obtained from the GSD `classify-confidence` seam: websearch/webfetch alone = LOW; cross-checked against official docs = MEDIUM. No HIGH tier claimed because the project is greenfield (no implementation to verify against) and websearch returned no independent corroboration.

---
*Architecture research for: EduConnect (cross-platform, free-tier Ed-Tech)*
*Researched: 2026-11-22*
