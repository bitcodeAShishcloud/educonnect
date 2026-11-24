# Phase 2: Cloud Functions Backend Contract — Research

**Researched:** 2026-11-24
**Domain:** Firebase Gen 2 Express HTTPS API — token verification, custom-claims RBAC, server-authoritative exam grading, FCM fan-out, server-generated Jitsi room names, emulator test harness
**Confidence:** MEDIUM (official docs cross-checked + hands-on emulator probes; no HIGH tier available in this runtime, no live deploy)

<user_constraints>
## User Constraints

> Verbatim from `.planning/phases/02-cloud-functions-backend-contract/02-CONTEXT.md` (locked decisions). The planner MUST honor these; do not research or plan alternatives to them.

### Phase Boundary (verbatim)
"Implement the single Gen 2 Express application that owns every authoritative write: auth/claims, Admin, Teacher, Student, Meetings and Exams route groups; RBAC middleware; the FCM notification service with invalid-token cleanup; server-generated unguessable Jitsi room names; sanitized exam projections; and server-time exam window/grading. The Flutter client and final Firestore rules remain later phases." [VERIFIED: .planning/phases/02-cloud-functions-backend-contract/02-CONTEXT.md:9]

### Locked Decisions (verbatim)
- "`/api/<role>/<resource>` route naming — **Reversibility:** costly — public URLs consumed by the Flutter client; changing later requires coordinated client updates. Examples: `POST /api/auth/claims`, `/api/admin/users`, `/api/teacher/meetings`, `/api/student/exams`, `POST /api/exams/submit`." [VERIFIED: 02-CONTEXT.md:17]
- "Function-only sanitization — **Reversibility:** one-way — students are denied all direct `exams` reads; `getExamForStudent` strips `correct_option_index`; grading is server-side. No new collection, preserving the fixed five-collection schema." [VERIFIED: 02-CONTEXT.md:20]
- "Uniform `{ error: { code, message } }` with HTTP status mapped to code (401/403/404/409/422/500)" [VERIFIED: 02-CONTEXT.md:23]
- "Append stable string tokens, dedupe on register, delete only the presenting device's token on logout, prune invalid tokens from `sendEachForMulticast` responses" [VERIFIED: 02-CONTEXT.md:24]
- "Claims service returns `role` plus `tokenRefreshRequired: true` after a write; client calls `getIdToken(true)` in Phase 3" [VERIFIED: 02-CONTEXT.md:25]
- "`crypto.randomBytes(18).toString('base64url')` with an unguessable prefix, generated only in the create-meeting server route" [VERIFIED: 02-CONTEXT.md:26]

### the agent's Discretion (verbatim)
"Internal file layout, test organization, and emulator harness details are at the agent's discretion within the declared route contract." [VERIFIED: 02-CONTEXT.md:28-30]

### Deferred Ideas (OUT OF SCOPE, verbatim)
"None beyond phase scope. Self-hosted Jitsi, moderator guarantees, rich exam types, and native desktop push remain out of scope or deferred as previously recorded." [VERIFIED: 02-CONTEXT.md:64-65]

### Source-of-truth constraints (verbatim from PROJECT.md)
- "RBAC via Firebase custom claims (`role: 'admin' | 'teacher' | 'student'`) set from the backend, enforced in Firestore Security Rules AND verified in every Cloud Function" [VERIFIED: .planning/PROJECT.md:30]
- "Firestore schema exactly as specified: `users`, `classes`, `meetings`, `exams`, `submissions`" [VERIFIED: .planning/PROJECT.md:31]
- "Backend: reusable notification service using `admin.messaging().sendEachForMulticast()` with automatic cleanup of invalid/expired tokens from Firestore" [VERIFIED: .planning/PROJECT.md:60]
- "Access is ONLY at `start_time` — server-enforced ... submission must fall within `start_time + duration_minutes` (+1 minute grace), auto-grade against `correct_option_index`, save score in `submissions`" [VERIFIED: .planning/PROJECT.md:65-66]
- "Server-side unique room-name generation saved to Firestore; ZERO server-side video recording/storage — P2P streaming only" [VERIFIED: .planning/PROJECT.md:55]
- "no real credentials available in this environment" / "Real Firebase credentials committed to this repository" is Out of Scope [VERIFIED: .planning/PROJECT.md:85,107]
</user_constraints>

## Project Constraints (from AGENTS.md)

Actionable directives extracted from `./AGENTS.md` (authority equal to locked decisions):
- **Stack lock:** Flutter single codebase + Riverpod + Material 3; Node.js Firebase Cloud Functions **Gen 2** with Express-style routing; Firebase Auth, Firestore, FCM; Jitsi via `jitsi_meet_flutter_sdk`. [VERIFIED: ./AGENTS.md (Project/Constraints)]
- **Cost:** free-tier-only; Blaze + $0 budget alert with honest documentation, stay inside free quota. [VERIFIED: ./AGENTS.md]
- **Security:** custom-claims RBAC in Firestore Rules AND every Cloud Function; exam access/timing/grading server-enforced, client never authoritative; room names server-generated and hard to guess. [VERIFIED: ./AGENTS.md]
- **Privacy:** no video recording or storage anywhere server-side. [VERIFIED: ./AGENTS.md]
- **Credentials:** fresh project, placeholder config only; no real credentials in this environment. [VERIFIED: ./AGENTS.md]
- **Desktop:** desktop cannot receive native FCM; real Firestore-listener + local-notification fallback, documented. [VERIFIED: ./AGENTS.md]
- **GSD workflow:** use `/gsd-fast`, `/gsd-quick`, `/gsd-debug`, `/gsd-execute-phase`; "Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it." [VERIFIED: ./AGENTS.md (GSD Workflow Enforcement)]
- No project skills found (`agent_skills` empty in `.planning/config.json`); no `.claude/skills/` or `.agents/skills/` skill index in this repo. [VERIFIED: .planning/config.json read this session]

<phase_requirements>
## Phase Requirements

| ID | Description (verbatim from REQUIREMENTS.md) | Research Support |
|----|---------------------------------------------|------------------|
| PLAT-03 | "All Cloud Functions API routes implemented in Phase 2 (auth/claims, RBAC middleware, FCM service, Admin, Teacher, Student, Meetings, Exams)" [VERIFIED: .planning/REQUIREMENTS.md:67] | Single `onRequest(app)` Express assembly; global `authenticate` + per-group `requireRole`; route inventory in Architecture Patterns; exact pins already in `functions/package.json`. |
| VID-04 | "Room names are generated server-side and are hard to guess" [VERIFIED: .planning/REQUIREMENTS.md:45] | `crypto.randomBytes(18).toString('base64url')` = 144-bit entropy (locally verified), unguessable prefix, generated only in create-meeting route; never accept client room name. |
| NOTIF-03 | "Backend notification service uses `sendEachForMulticast()` and automatically cleans up invalid/expired tokens from Firestore" [VERIFIED: .planning/REQUIREMENTS.md:52] | 500-token chunks, ordered `responses[]`, dead-token codes (`messaging/registration-token-not-registered`, `UNREGISTERED`, `INVALID_ARGUMENT`), `arrayRemove` batch prune; FCM has no emulator → mock the sender. |
| EXAM-01 | "Exam access is server-enforced at `start_time`; students are denied direct exam reads and receive sanitized questions with no answer key" [VERIFIED: .planning/REQUIREMENTS.md:58] | Deny-student-reads rules baseline + function-only sanitized projection; never `res.json(exam)` raw; verified exam doc schema quote with `correct_option_index`. |
| EXAM-02 | "A submission is accepted only within `start_time + duration_minutes` (+1 minute grace), validated with server time" [VERIFIED: .planning/REQUIREMENTS.md:59] | Function-host `Date.now()` / `Timestamp.now()` vs server-side `start_time` and `duration_minutes`; never trust client timestamp. |
| EXAM-03 | "Server auto-grades against `correct_option_index`, saves `marks_obtained` and `auto_submitted`, and writes idempotently per student/exam" [VERIFIED: .planning/REQUIREMENTS.md:60] | Deterministic `submission_id` = `examId_uid` + `runTransaction` (retries, side-effect-free); `FieldValue.serverTimestamp()` for `submitted_at`. |
</phase_requirements>

## Summary

Phase 2 turns the Phase 1 route-free skeleton into the **single authoritative HTTPS surface**. Phase 1 already delivered the deployment boundary — `exports.api = onRequest({ region: 'us-central1', maxInstances: 5, memory: '256MiB' }, app)` with `express` 5.3.0 / `cors` 2.8.6 / `firebase-admin` 14.5.1 / `firebase-functions` 7.4.0 pinned exactly, plus a fail-closed `firestore.rules` draft [VERIFIED: functions/index.js:25-28; functions/package.json:13-18; firestore.rules:1-66]. This phase adds middleware, services, route groups, and an emulator-proven test harness; it **does not** build Flutter UI, finalize Firestore rules, or deploy to a live project.

Three findings materially sharpen the plan. **(1) firebase-admin 14 has no `admin.auth()` / `admin.firestore()` on the root export** — verified locally this session (`Object.keys(require('firebase-admin'))` contains `initializeApp`, `getApps`, … but no `auth`); the implementation must use modular subpaths `firebase-admin/app`, `/auth`, `/firestore`, `/messaging` with `getAuth()`, `getFirestore()`, `getMessaging()` [VERIFIED: local module inspection 2026-11-24]. Older project docs use the legacy `admin.messaging()` style [CITED: .planning/PROJECT.md:60] — follow the installed API, not the prose. **(2) The Auth-emulator claims→token flow is proven hands-on** in this session: `accounts:signUp` (REST) → `setCustomUserClaims` via Admin SDK → `accounts:signInWithPassword` (REST) → `verifyIdToken(idToken)` returns the role claim and matching UID (`PROBE_RESULT: PASS`) [VERIFIED: local emulator probe 2026-11-24]. This makes a real authenticated-route integration harness feasible without credentials. **(3) There is no FCM emulator** — Admin SDK FCM calls require real credentials even under `emulators:start` [CITED: https://firebase.google.com/docs/functions/local-emulator]; the notification service must be structured so the sender can be injected/mocked, while the token-pruning logic is unit-testable with a fake `BatchResponse`.

**Primary recommendation:** Build thin Express 5 route handlers behind one global `authenticate` middleware and a `requireRole` factory, keep all authority in injectable services, and prove every route group with `node --test` unit tests plus an `emulators:exec` integration suite (Auth/Functions/Firestore emulators, demo project, no FCM calls). Preserve the Phase 1 pins and guardrails unchanged; introduce **no new npm packages**.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| HTTPS route groups + uniform error envelope | API / Backend | — | One Gen 2 `onRequest(app)` owns the public `/api/<role>/<resource>` contract; Express handles routing and error forwarding. |
| Token verification + custom-claims RBAC | API / Backend | Database / Storage (Firebase Auth) | `verifyIdToken` + `requireRole` in middleware; role read only from verified token, never request body. Rules mirror the same claim at the DB tier. |
| Claims provisioning (`POST /api/auth/claims`) | API / Backend | Database / Storage (Firebase Auth) | Admin SDK writes claims + `users` doc; returns `tokenRefreshRequired: true`; client force-refreshes in Phase 3. |
| Sanitized exam projection + grading | API / Backend | Database / Storage (Firestore) | Students denied direct `exams` reads because Rules cannot hide fields; the function returns only safe fields and computes marks from server-side data. |
| Jitsi room-name generation | API / Backend | External Service (Jitsi) | Secret generated server-side at meeting creation and stored in Firestore; Jitsi itself is public and stores nothing. |
| FCM fan-out + invalid-token pruning | API / Backend | External Service (FCM) | Sole sender; owns `sendEachForMulticast` chunking and dead-token removal from `users.fcm_tokens`. |
| Emulator integration harness | API / Backend | Database / Storage (Auth/Firestore emulators) | Proves RBAC and grading without live project spend; FCM sender mocked. |
| Firestore rules draft TODOs | Database / Storage | API / Backend | Phase 2 may tighten `users` update to `fcm_tokens`, but final rules stay Phase 5. |

## Standard Stack

### Core (Phase 2 uses the Phase 1 pins unchanged)

| Library / Tool | Verified version | Purpose in Phase 2 | Why Standard |
|----------------|------------------|--------------------|--------------|
| `firebase-functions` | **7.4.0** | `onRequest(app)` Gen 2 boundary; `RuntimeOptions` (`region`, `maxInstances`, `memory`, `timeoutSeconds`) | Flat subpath `firebase-functions/https` resolves locally [VERIFIED: local module inspection 2026-11-24]; official docs show passing a full Express app [CITED: https://firebase.google.com/docs/functions/http-events] |
| `express` | **5.3.0** | Route groups, middleware chain, error handler | Async rejected promises auto-forward to error middleware in v5 [CITED: https://expressjs.com/en/guide/migrating-5.html] |
| `firebase-admin` | **14.5.1** | `getAuth()` claims/token verification, `getFirestore()` transactions, `getMessaging()` multicast | Modular subpaths required in v14 [VERIFIED: local module inspection 2026-11-24]; flagged SUS "too-new" by legitimacy gate (see audit) |
| `cors` | **2.8.6** | Existing `app.use(cors({ origin: true }))` in skeleton | Phase 1 pin; avoid duplicating with `onRequest({cors:true})` unless intentionally replacing |
| Node.js (Functions engine) | **24** (exact string in `engines.node`) | Deploy target; local host is v26.10.0 | firebase-admin 14 dependency tree requires ≥24.12.0; `engine-strict=true` blocks clean install on other versions [VERIFIED: functions/.npmrc; functions/package.json:5-7] |
| `node:test` + `node:assert/strict` | Node built-in | Unit tests (no new dev dependency) | Already used by `functions/test/scaffold.test.js` [VERIFIED: functions/test/scaffold.test.js:6-7] |
| `firebase-tools` (via `npx`) | **15.37.0** | `emulators:exec` for Auth/Functions/Firestore | Verified working here in Phase 1 and again this session [VERIFIED: local emulator probe 2026-11-24] |

### Supporting

| Tool | Version | Purpose | When to Use |
|------|---------|---------|-------------|
| Auth emulator REST API | bundled with firebase-tools 15.37.0 | Non-interactive `signUp` / `signInWithPassword` to obtain claims-bearing ID tokens | Every authenticated integration test [CITED: https://firebase.google.com/docs/emulator-suite/connect_auth] |
| `@firebase/rules-unit-testing` | scratch install only (Phase 1 used `/tmp/opencode/gsd-rules-test`) | Optional rules assertions; Phase 2 tests focus on function routes | Only if a rules change is made; final adversarial rules tests are Phase 5 |
| Java runtime | **27** (present) | Firestore emulator requirement | Already proven working [VERIFIED: docs/EMULATOR-VALIDATION.md:16-19] |

### Alternatives Considered

| Instead of | Could Use | Tradeoff (why not in Phase 2) |
|------------|-----------|-------------------------------|
| `node --test` + HTTP calls against emulator | `firebase-functions-test` + Jest | Test SDK targets background/onCall functions; docs say for onRequest Express use it only if you need `functions.config()` or a real project [CITED: https://firebase.google.com/docs/functions/unit-testing]. Adds two new packages and a legitimacy gate; unnecessary. |
| One `onRequest(app)` with all route groups | Multiple deployed functions / callable-only functions | Breaks the single-contract decision and adds cold-start/deploy surface; locked pattern is one Express app. |
| Client-direct Firestore writes for FCM token array | New backend token register/unregister routes | `arrayUnion`/`arrayRemove` are idempotent and the rules draft already scopes owner updates to `fcm_tokens`; new routes would duplicate Phase 3 work and are not in the locked route examples. See Open Question 1. |
| Mocked FCM sender | Live FCM sends in emulator | No FCM emulator exists and no credentials are available; live calls would spend/blast real users [CITED: https://firebase.google.com/docs/functions/local-emulator]. |
| Exact Phase 1 pins | Caret ranges / `latest_version` | Phase 1 explicitly locked exact pins; `latest_version` is not a valid constraint [VERIFIED: functions/package.json:13-18]. |

**Installation:** no new packages. On a Node 24 host, `npm --prefix functions ci` reproduces the lockfile; in this environment the existing `functions/node_modules` is usable for emulator tests.

**Version verification (this session):** `npm view` returned `cors 2.8.6`, `express 5.3.0`, `firebase-admin 14.5.1`, `firebase-functions 7.4.0` — all [VERIFIED: npm registry 2026-11-24]. Locally resolved copies report the same versions [VERIFIED: local module inspection 2026-11-24]. Node 24 is a supported Cloud Functions runtime: firebase-tools **v14.26.0 added nodejs24** and Google Cloud's runtime table lists `nodejs24` [CITED: https://github.com/firebase/firebase-tools/releases/tag/v14.26.0; https://docs.cloud.google.com/functions/docs/runtime-support]. The Firebase `manage-functions` page still lists only 22/20/18 — treat it as lagging documentation, not a contradiction of the locked pin.

## Package Legitimacy Audit

> Gate run via `gsd_run query package-legitimacy check --ecosystem npm ...` plus `npm view` version and `scripts.postinstall` checks on 2026-11-24. **No Phase 2 package is newly introduced**; this re-audits the four runtime pins inherited from Phase 1.

| Package | Registry | Published | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----------|-----------|-------------|---------|-------------|
| `cors` | npm | 2026-01-22 | 130M/wk | github.com/expressjs/cors | OK | Approved (already pinned) |
| `express` | npm | 2026-10-09 | 210M/wk | github.com/expressjs/express | OK | Approved (already pinned) |
| `firebase-admin` | npm | 2026-11-12 | 14.4M/wk | github.com/firebase/firebase-admin-node | **SUS** ("too-new") | Keep — `firebase-admin` `14.5.1` [WARNING: flagged as suspicious — verify before using.] Planner must add `checkpoint:human-verify` before any clean install. Official Google repo; recency is a mechanical flag. |
| `firebase-functions` | npm | 2026-09-15 | 4.4M/wk | github.com/firebase/firebase-functions | OK | Approved (already pinned) |

**Packages removed due to SLOP verdict:** none.
**Packages flagged as suspicious (SUS):** `firebase-admin` — same Phase 1 flag, already accepted by human gate; re-use that checkpoint for a Node 24 clean install.
**No `postinstall` scripts:** all four report empty [VERIFIED: npm view 2026-11-24].
**New packages recommended in this research:** **none** — deliberately avoids a legitimacy gate for `firebase-functions-test`/Jest.

## Architecture Patterns

### System Architecture Diagram (data flow, not file list)

```
  Flutter client (Phase 3+) — sends Bearer ID token
        |
        | HTTPS /api/<role>/<resource>
        v
  ┌──────────────────────────────────────────────────────────────────────┐
  │ Gen 2 onRequest(app)  [region us-central1 | maxInstances 5 | 256MiB] │
  │  express.json → cors → authenticate(verifyIdToken)                  │
  │        ├─ /api/auth   → claimsService (admin only)                  │
  │        ├─ /api/admin  → requireRole('admin')  → services            │
  │        ├─ /api/teacher→ requireRole('teacher')→ meeting/exam svc     │
  │        ├─ /api/student→ requireRole('student')→ examService(sanitize)│
  │        ├─ /api/meetings → per-route role + membership               │
  │        └─ /api/exams  → requireRole('student') → submit/grade       │
  │  errorHandler → { error: { code, message } }                        │
  └───────┬──────────────────────────────┬───────────────────────────────┘
          │ Admin SDK (bypasses Rules)   │ injectable messaging sender
          v                              v
  ┌───────────────────────────┐   ┌──────────────────────────────┐
  │ Firestore                 │   │ FCM sendEachForMulticast     │
  │ users/classes/meetings/   │   │ ≤500 tokens/chunk            │
  │ exams/submissions         │   │ responses[] → prune dead     │
  │ runTransaction + timestamps│  └──────────────────────────────┘
  └───────────────────────────┘
          ^
          | emulated by Firebase Emulator Suite (Auth 9099 / Functions 5001 / Firestore 8080)
  Test harness: node --test + REST signUp → setCustomUserClaims → signInWithPassword → Bearer call
```

### Recommended Project Structure (agent's discretion — propose, not locked)

```
functions/
├── index.js                      # keep exports.api onRequest(app); wire app.js here
├── app.js                        # Express assembly: json, cors, authenticate, route mounts, errorHandler
├── config/firebase.js            # getAuth/getFirestore/getMessaging singletons (modular subpaths)
├── middleware/
│   ├── authenticate.js           # Bearer → verifyIdToken → req.user { uid, role }
│   ├── requireRole.js            # requireRole(['admin'|'teacher'|'student']) factory
│   └── errorHandler.js           # uniform envelope + status mapping
├── routes/
│   ├── authRoutes.js  adminRoutes.js  teacherRoutes.js
│   ├── studentRoutes.js  meetingRoutes.js  examRoutes.js
├── services/
│   ├── claimsService.js  notificationService.js
│   ├── meetingService.js  examService.js  firestoreService.js
├── utils/
│   ├── roomName.js               # crypto.randomBytes(18).toString('base64url') + prefix
│   ├── time.js                   # server-time window + 1-min grace
│   └── errors.js                 # ApiError(code,status,message)
├── test/
│   ├── *.test.js                 # unit: pure helpers + service logic with fakes
│   └── integration/*.test.js     # emulator-backed route tests (separate script)
├── package.json                  # exact pins unchanged; add scripts.test:integration only
```

**Rationale:** routes stay thin; all authority lives in services, which can be unit-tested with injected Firestore/messaging doubles. Organizing integration tests under `test/integration/` matters because the existing `node --test test/*.test.js` script does not recurse into subdirectories, so unit runs stay fast and credential-free [VERIFIED: functions/package.json:10; functions/test/scaffold.test.js:6].

### Route inventory (locked pattern; exact paths beyond the locked examples are proposals)

| Group | Method + path | Owns | Source |
|-------|---------------|------|--------|
| auth | `POST /api/auth/claims` | Provision target user's `role`; return `tokenRefreshRequired: true` | **Locked** [VERIFIED: 02-CONTEXT.md:17,25] |
| admin | `/api/admin/users` (GET/POST/PATCH/DELETE) | User CRUD + class assignment | Prefix locked [VERIFIED: 02-CONTEXT.md:17]; verbs proposed [ASSUMED] |
| admin | `/api/admin/classes`, `/api/admin/products/assign`, `/api/admin/dashboard` | Class/batch CRUD, product-by-email + push, counts | Proposed [ASSUMED] |
| teacher | `POST /api/teacher/meetings` | Create meeting + server room name + notify | **Locked path** [VERIFIED: 02-CONTEXT.md:17] |
| teacher | `/api/teacher/exams`, `/api/teacher/meetings/:id/status`, `/api/teacher/exams/:id/submissions` | Exam draft/publish, meeting start/end, results | Proposed [ASSUMED] |
| student | `/api/student/exams/:examId` | `getExamForStudent` sanitized projection | Prefix locked [VERIFIED: 02-CONTEXT.md:17]; param proposed [ASSUMED] |
| meetings | `/api/meetings/:meetingId/join` | Join info after per-route role + membership check | Proposed [ASSUMED] |
| exams | `POST /api/exams/submit` | Server-time window, auto-grade, idempotent save | **Locked path** [VERIFIED: 02-CONTEXT.md:17] |

### Pattern 1: Global authentication + role factory (structural RBAC)

**What:** `app.use(authenticate)` once; each group mounts `requireRole([...])` before its handlers. Role is read only from the verified token.
**When to use:** every route without exception; a forgotten per-route role check is a privilege escalation.
**Source:** official custom-claims and verify-id-tokens guidance [CITED: https://firebase.google.com/docs/auth/admin/verify-id-tokens; https://firebase.google.com/docs/auth/admin/custom-claims]; project architecture pattern [CITED: .planning/research/ARCHITECTURE.md:174-194].

### Pattern 2: Sanitized exam projection (no answer key leaves the server)

**What:** deny student direct `exams` reads in rules; `getExamForStudent` returns questions with only `{ id, question_text, options, marks }`, plus a server-time value for the client offset.
**When to use:** every student exam fetch; never return a raw Firestore exam document.
**Source:** rules cannot filter fields [CITED: .planning/research/PITFALLS.md:37-57]; sanitized example [CITED: .planning/research/ARCHITECTURE.md:202-216].

### Pattern 3: Idempotent, server-time grading transaction

**What:** compute `now` on the function host; check window against server-stored `start_time` and `duration_minutes` (+1 minute grace); deterministic submission ID; `runTransaction` reads before writes and does not mutate external state.
**When to use:** `POST /api/exams/submit`.
**Source:** [CITED: https://firebase.google.com/docs/firestore/manage-data/transactions]; [CITED: .planning/research/ARCHITECTURE.md:246-272].

### Pattern 4: Injectable notification sender + ordered cleanup

**What:** `notificationService` depends on a `send` function (default `getMessaging().sendEachForMulticast`); tests inject a fake `BatchResponse`. Prune by index from `responses[]` with `arrayRemove` batched per user.
**When to use:** all three push triggers; no live FCM in tests.
**Source:** [CITED: https://firebase.google.com/docs/cloud-messaging/send-message; https://firebase.google.com/docs/cloud-messaging/manage-tokens].

### Anti-Patterns to Avoid

- **Express 4 path syntax in Express 5:** bare `*`, optional `?`, inline regex, `res.json(obj, status)` — all break or change meaning [CITED: https://expressjs.com/en/guide/migrating-5.html].
- **Legacy Admin SDK calls:** `admin.auth()` / `admin.firestore()` / `admin.messaging()` on the root package — absent in firebase-admin 14.5.1 [VERIFIED: local module inspection 2026-11-24].
- **Trusting `req.body.role` as the caller's role:** only the verified token may establish identity/role; body role is only the *target's* new role under an admin-only route [CITED: .planning/research/PITFALLS.md:13-33].
- **Second `setCustomUserClaims` without merge:** it overwrites all claims [CITED: https://firebase.google.com/docs/auth/admin/custom-claims].
- **Returning the raw exam document or trusting client timestamps/marks:** answer-key leak and trivially bypassed grading [CITED: .planning/research/PITFALLS.md:90-109].
- **Piping every read through Functions:** kills realtime UX and burns free quota; non-sensitive lists stay direct-Firestore under rules [CITED: .planning/research/ARCHITECTURE.md:329-349].
- **Calling FCM from emulator tests:** no emulator, no credentials; mock the sender [CITED: https://firebase.google.com/docs/functions/local-emulator].

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| ID-token verification | Custom JWT parser / manual signature check | `getAuth().verifyIdToken()` from `firebase-admin/auth` | Official SDK handles signature, expiry, claims [CITED: https://firebase.google.com/docs/auth/admin/verify-id-tokens] |
| Role assignment | In-app self-service role write | `setCustomUserClaims` merged from `getUser().customClaims` | Overwrite semantics + propagation rules [CITED: official custom-claims doc] |
| Immutable room secret | `Math.random()`, meeting ID, or title-derived name | `crypto.randomBytes(18).toString('base64url')` + prefix | 144 bits of server entropy [VERIFIED: local Node check 2026-11-24] |
| Idempotent submission | "Check then `add()`" outside a transaction | Deterministic doc ID + `runTransaction` | Automatic retry on conflict; atomic all-or-nothing [CITED: https://firebase.google.com/docs/firestore/manage-data/transactions] |
| Server time | `new Date()` in a client payload | Function-host `Date.now()` / `Timestamp.now()` | Client clock is untrusted [CITED: .planning/research/PITFALLS.md:90-109] |
| Token cleanup | Custom retry/delete loop guessing error strings | `responses[]` + `arrayRemove`/batch | Ordered responses and documented error codes [CITED: official FCM docs] |
| Express app hosting | Separate Node server / NestJS / Gen 1 | Existing `exports.api = onRequest(...)` | Locked single-function contract; no separate hosting |
| Test framework | `firebase-functions-test` + Jest install | `node:test` + emulator HTTP calls | No new packages; test SDK is aimed at background/onCall functions [CITED: https://firebase.google.com/docs/functions/unit-testing] |

**Key insight:** Phase 2's custom code is almost entirely orchestration. The security-critical primitives (token verification, claims merging, transactions, multicast send, CSPRNG) are all provided by maintained official libraries — any reimplementation is both riskier and untestable in this credential-free environment.

## Common Pitfalls

### Pitfall 1: firebase-admin 14 modular API mismatch
**What goes wrong:** `admin.auth()`, `admin.firestore()`, `admin.messaging()` throw "is not a function"; code copied from older Firebase tutorials fails at runtime.
**Why it happens:** v14 root export no longer auto-loads service namespaces.
**How to avoid:** `const { initializeApp } = require('firebase-admin/app'); const { getAuth } = require('firebase-admin/auth');` etc. [VERIFIED: local module inspection 2026-11-24].
**Warning signs:** `TypeError: admin.auth is not a function` on first emulator request.

### Pitfall 2: Answer-key leak through an "almost sanitized" response
**What goes wrong:** `res.json(exam)` (or a spread that still includes `questions[].correct_option_index`) hands students the key; grading becomes meaningless.
**Why it happens:** Firestore Rules cannot hide fields, and a full-document read is the path of least resistance.
**How to avoid:** build the projection field-by-field from a whitelist; add an emulator assertion that the serialized response never contains `correct_option_index`. [VERIFIED: .planning/PROJECT.md:96 with verbatim schema quote below].
**Warning signs:** any route returning an exam document directly; a snapshot in logs showing `correct_option_index`.

### Pitfall 3: Client time / client marks trusted
**What goes wrong:** early access, late submissions, self-assigned scores.
**Why it happens:** countdown is a client UI concern, so time naturally lands there.
**How to avoid:** server computes the window and the grade; return a server-time value only to help the client offset its countdown [CITED: .planning/research/ARCHITECTURE.md:208-216].
**Warning signs:** `req.body.submitted_at`, `req.body.marks_obtained`, or device `DateTime.now()` used in a grading decision.

### Pitfall 4: Transaction used as if it runs once
**What goes wrong:** a notification is sent twice or state mutated twice when Firestore retries the transaction.
**Why it happens:** transaction functions re-run on concurrent edits [CITED: https://firebase.google.com/docs/firestore/manage-data/transactions].
**How to avoid:** only read/write Firestore inside the transaction; return the result and send notifications after commit.
**Warning signs:** duplicate FCM pushes; `console.log` side effects inside `runTransaction`.

### Pitfall 5: FCM cleanup that silently does nothing
**What goes wrong:** dead tokens accumulate, delivery rate drops, `failureCount` ignored.
**Why it happens:** `sendEachForMulticast` returns per-target results rather than throwing for each dead token.
**How to avoid:** iterate `response.responses`, prune by index on `messaging/registration-token-not-registered` / `UNREGISTERED` / `INVALID_ARGUMENT`; chunk at 500 [CITED: official FCM docs].
**Warning signs:** `successCount` logged but `responses[]` never inspected.

### Pitfall 6: Express 5 route syntax surprise
**What goes wrong:** a wildcard or optional-parameter path throws at startup, or `res.json(obj, 201)` silently misbehaves.
**Why it happens:** path-to-regexp v8 and removed signatures.
**How to avoid:** stick to literal segments and `:param`; use `res.status(n).json(...)` [CITED: https://expressjs.com/en/guide/migrating-5.html].
**Warning signs:** startup error mentioning `Missing parameter name` / reserved chars.

### Pitfall 7: Clean install fails on this host
**What goes wrong:** `npm ci` in `functions/` fails with `EBADENGINE` on Node 26; a contributor assumes the code is broken.
**Why it happens:** `engines.node = "24"` + `engine-strict=true` is deliberate [VERIFIED: functions/.npmrc; docs/EMULATOR-VALIDATION.md:39].
**How to avoid:** use existing `functions/node_modules` for emulator tests here; gate a clean install behind a Node 24 host / `checkpoint:human-verify`.
**Warning signs:** any plan task claiming a clean install passes on this machine.

### Pitfall 8: Test accidentally touches a live project
**What goes wrong:** a helper without `--project demo-educonnect` writes to real Firestore.
**Why it happens:** demo-project prefix is what makes emulator-only failure guaranteed [CITED: https://firebase.google.com/docs/emulator-suite/connect_auth].
**How to avoid:** always pass `--project demo-educonnect`; never set real `GOOGLE_APPLICATION_CREDENTIALS` in test scripts.
**Warning signs:** any non-`demo-` project ID in a test command.

<!-- Runtime State Inventory intentionally omitted: Phase 2 is a greenfield implementation, not a rename/refactor/migration. Validation Architecture intentionally omitted: workflow.nyquist_validation is explicitly false in .planning/config.json. -->

## Code Examples

> **In-repo value provenance:** the values used below are quoted verbatim from the source-of-truth files read this session. Values not covered by these quotes are explicitly marked `[ASSUMED]` or `[CITED]` and are proposals, not locked decisions.

### Verbatim source-of-truth values (quote before use)

**[VERIFIED: functions/package.json:5-18]**
```
"engines": { "node": "24" }
"dependencies": {
  "cors": "2.8.6",
  "express": "5.3.0",
  "firebase-admin": "14.5.1",
  "firebase-functions": "7.4.0"
}
```

**[VERIFIED: functions/index.js:25-28]**
```
exports.api = onRequest(
  { region: 'us-central1', maxInstances: 5, memory: '256MiB' },
  app
);
```

**[VERIFIED: .planning/PROJECT.md:30,92-97]**
```
`role: 'admin' | 'teacher' | 'student'`
- Firestore schema (as specified):
  - `users`: `uid`, `name`, `email`, `role` (`admin`|`teacher`|`student`), `fcm_tokens` (array, multi-device), `assigned_products` (array of product IDs), `created_at`
  - `classes`: `class_id`, `batch_name`, `teacher_id`, `student_ids` (array of UIDs), `created_at`
  - `meetings`: `meeting_id`, `class_id`, `teacher_id`, `title`, `scheduled_time`, `jitsi_room_name` (unique hard-to-guess string generated SERVER-SIDE), `status` (`scheduled`|`ongoing`|`ended`)
  - `exams`: `exam_id`, `class_id`, `teacher_id`, `title`, `start_time`, `duration_minutes`, `total_marks`, `questions` (array of `{id, question_text, options[], correct_option_index, marks}`), `status` (`draft`|`published`)
  - `submissions`: `submission_id`, `exam_id`, `student_id`, `answers` (map question_id → selected_option_index), `marks_obtained`, `submitted_at`, `auto_submitted` (bool)
```

**[VERIFIED: 02-CONTEXT.md:17,23,25,26]**
```
`/api/<role>/<resource>` ... `POST /api/auth/claims`, `/api/admin/users`, `/api/teacher/meetings`, `/api/student/exams`, `POST /api/exams/submit`
Uniform `{ error: { code, message } }` with HTTP status mapped to code (401/403/404/409/422/500)
Claims service returns `role` plus `tokenRefreshRequired: true` after a write
`crypto.randomBytes(18).toString('base64url')` with an unguessable prefix
```

**[VERIFIED: firestore.rules:45-50]**
```
match /exams/{examId} {
  allow read: if false;   // correct_option_index is an answer key; never let it reach a
                          // student token. TODO Phase 2: sanitized projection served by
                          // a Cloud Function (no exam_keys collection invented in this draft).
  allow write: if roleIs('admin') || roleIs('teacher');        // TODO Phase 2: server-only publish
}
```

### Modular Admin SDK + middleware chain
```js
// Sources: official verify-id-tokens doc + local module inspection 2026-11-24.
const { onRequest } = require('firebase-functions/https');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const express = require('express');

initializeApp();
const app = express();
app.use(express.json());
app.use(async (req, res, next) => {
  const header = req.get('Authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(new ApiError('UNAUTHENTICATED', 401, 'Missing bearer token'));
  const decoded = await getAuth().verifyIdToken(token); // role from verified token only
  req.user = { uid: decoded.uid, role: decoded.role };
  next();
});
// Express 5 forwards rejected async promises to the error handler automatically
// [CITED: https://expressjs.com/en/guide/migrating-5.html].
exports.api = onRequest(
  { region: 'us-central1', maxInstances: 5, memory: '256MiB', timeoutSeconds: 60 },
  app
);
```
> `region: 'us-central1'`, `maxInstances: 5`, `memory: '256MiB'` are verbatim Phase 1 guardrails [VERIFIED: functions/index.js:25-28]. `timeoutSeconds: 60` is a proposed blast-radius limit [ASSUMED]; `UNAUTHENTICATED` is a proposed code string — **only** the envelope shape and 401/403/404/409/422/500 statuses are locked [VERIFIED: 02-CONTEXT.md:23].

### Merge-safe claims service
```js
// Source: https://firebase.google.com/docs/auth/admin/custom-claims (overwrite semantics).
const { getAuth } = require('firebase-admin/auth');
async function setRole(uid, role) {                 // role: 'admin'|'teacher'|'student'
  const auth = getAuth();
  const user = await auth.getUser(uid);
  const current = user.customClaims ?? {};
  await auth.setCustomUserClaims(uid, { ...current, role }); // MERGE — never replace all
  return { uid, role, tokenRefreshRequired: true };
}
```
> Role values are verbatim [VERIFIED: .planning/PROJECT.md:30,93]. `tokenRefreshRequired: true` is verbatim [VERIFIED: 02-CONTEXT.md:25].

### Sanitized exam projection + server-time grade (idempotent)
```js
// Sources: .planning/research/ARCHITECTURE.md:208-216,246-272; Firestore transactions doc.
const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore');
const GRACE_MS = 60 * 1000;                                  // +1 minute grace [VERIFIED: .planning/PROJECT.md:66]

function projectExam(exam) {                                 // exam fields verbatim PROJECT.md:96
  return {
    examId: exam.exam_id,
    title: exam.title,
    start_time: exam.start_time,
    duration_minutes: exam.duration_minutes,
    total_marks: exam.total_marks,
    questions: exam.questions.map(({ id, question_text, options, marks }) =>
      ({ id, question_text, options, marks })),              // NO correct_option_index
    serverTime: Date.now(),                                  // response-only offset [CITED: ARCHITECTURE.md:214]
  };
}

async function submitExam(uid, examId, answers) {
  const db = getFirestore();
  const examRef = db.collection('exams').doc(examId);
  const submissionId = `${examId}_${uid}`;                   // deterministic [CITED: ARCHITECTURE.md:264]
  const submissionRef = db.collection('submissions').doc(submissionId);
  const now = Timestamp.now().toMillis();                    // server time, never req.body
  return db.runTransaction(async (t) => {
    const examSnap = await t.get(examRef);
    const existing = await t.get(submissionRef);
    if (existing.exists) return existing.data();             // idempotent replay [ASSUMED]
    const exam = examSnap.data();
    const start = exam.start_time.toMillis();
    const deadline = start + exam.duration_minutes * 60 * 1000 + GRACE_MS;
    if (now < start || now > deadline) throw new ApiError('OUTSIDE_WINDOW', 422, 'Outside exam window');
    const marks = exam.questions.reduce((sum, q) =>
      sum + (answers[q.id] === q.correct_option_index ? q.marks : 0), 0);
    t.set(submissionRef, {
      submission_id: submissionId, exam_id: examId, student_id: uid,
      answers, marks_obtained: marks,
      submitted_at: FieldValue.serverTimestamp(), auto_submitted: false,
    });
    return { submission_id: submissionId, marks_obtained: marks, auto_submitted: false };
  });                                                       // notify AFTER commit, never inside
}
```
> All Firestore field names (`exam_id`, `start_time`, `duration_minutes`, `total_marks`, `questions`, `correct_option_index`, `marks`, `submission_id`, `student_id`, `answers`, `marks_obtained`, `submitted_at`, `auto_submitted`) and collection names are verbatim [VERIFIED: .planning/PROJECT.md:92-97] with the quote above. `'OUTSIDE_WINDOW'` is a proposed code string [ASSUMED]; `serverTime` is a response-only field [CITED: .planning/research/ARCHITECTURE.md:208-216]. `start_time.toMillis()` assumes a Firestore `Timestamp` — see Open Question 2.

### Server-generated room name
```js
// Source: locked decision 02-CONTEXT.md:26 + node:crypto docs.
const { randomBytes } = require('node:crypto');
function generateJitsiRoomName() {
  return `ec-${randomBytes(18).toString('base64url')}`; // 144 bits + prefix
}
```
> `crypto.randomBytes(18).toString('base64url')` is verbatim locked [VERIFIED: 02-CONTEXT.md:26]; the `ec-` prefix string is proposed [ASSUMED]. 24-character output / 144-bit entropy verified locally [VERIFIED: local Node check 2026-11-24].

### FCM multicast + token pruning (injectable sender)
```js
// Sources: https://firebase.google.com/docs/cloud-messaging/send-message and manage-tokens.
const { getMessaging } = require('firebase-admin/messaging');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const MAX_TOKENS = 500;
async function notify(tokens, payload, send = (chunk) => getMessaging().sendEachForMulticast(chunk)) {
  const unique = [...new Set(tokens)];
  for (let i = 0; i < unique.length; i += MAX_TOKENS) {
    const chunk = unique.slice(i, i + MAX_TOKENS);
    const res = await send({ tokens: chunk, data: payload });
    const dead = res.responses
      .map((r, idx) => ({ r, token: chunk[idx] }))
      .filter(({ r }) => !r.success)
      .filter(({ r }) => /registration-token-not-registered|UNREGISTERED|INVALID_ARGUMENT/.test(r.error?.code ?? ''))
      .map(({ token }) => token);
    // prune `dead` from each owner's fcm_tokens via FieldValue.arrayRemove (batch per user)
  }
}
```
> `fcm_tokens` is verbatim [VERIFIED: .planning/PROJECT.md:93]; dedupe/prune behaviour is locked [VERIFIED: 02-CONTEXT.md:24]; 500 limit, ordered responses and error codes are [CITED: official FCM docs]. The exact regex and `send` injection shape are proposed [ASSUMED].

### Uniform error envelope
```js
// Source: locked envelope 02-CONTEXT.md:23; pattern from REST error-design guidance [CITED].
class ApiError extends Error {
  constructor(code, status, message) { super(message); this.code = code; this.status = status; }
}
function errorHandler(err, _req, res, _next) {
  const status = err instanceof ApiError ? err.status : 500;
  const code = err instanceof ApiError ? err.code : 'INTERNAL';
  res.status(status).json({ error: { code, message: err.message ?? 'Internal error' } });
}
```
> Shape and statuses 401/403/404/409/422/500 verbatim locked [VERIFIED: 02-CONTEXT.md:23]; code strings are proposed [ASSUMED].

### Emulator test invocation
```bash
# Sources: firebase local-emulator + connect-auth docs; flow verified by local probe 2026-11-24.
npm --prefix functions test                     # unit only: node --test test/*.test.js
npx --yes firebase-tools@15.37.0 emulators:exec \
  --only auth,functions,firestore --project demo-educonnect -- \
  "node --test functions/test/integration/*.test.js"
```
> `--project demo-educonnect` matches [VERIFIED: .firebaserc:1-5]; version 15.37.0 is the verified CLI available here [VERIFIED: npm view / local probe 2026-11-24]. HTTPS function URL shape is `http://HOST:PORT/PROJECT/REGION/NAME` [CITED: https://firebase.google.com/docs/functions/local-emulator].

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `admin.auth()` / `admin.firestore()` root namespaces | Modular `getAuth()` / `getFirestore()` / `getMessaging()` subpaths | firebase-admin v14 | Code copied from older tutorials fails at runtime [VERIFIED: local inspection 2026-11-24] |
| Express 4 paths (`/*`, optional `?`, `res.json(obj, status)`) | Express 5 named wildcards, braces, chained status | Express 5 / path-to-regexp v8 | Startup errors or silent behaviour changes [CITED: migration guide] |
| Registration-token-only FCM | FIDs preferred; `tokens` still co-supported during migration | Current FCM docs | Locked token-array decision remains valid; note deprecation [CITED: manage-tokens doc] |
| Node 20/18 Functions | Node 24 (Gen 2) pinned | 2026-10-30 decommission; firebase-tools 14.26.0 added nodejs24 | Deploy requires 24; local host 26 is for tests only [CITED: runtime docs] |
| `firebase login:ci` / console-only rules | ADC + CLI-sourced config | Phase 1 decision | No credentials in repo; emulator-first [CITED: Phase 1 research] |

**Deprecated/outdated:** Gen 1 `firebase-functions/v1` for new work; `Math.random()` room names; client-side authoritative grading; `admin.messaging()` legacy root call.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Exact route paths beyond the locked examples (e.g. `/api/meetings/:id/join`, `/api/admin/classes`) | Route inventory | Phase 3 client codes to different URLs; cheap to change before Phase 3, costly after. Confirm at plan time. |
| A2 | `start_time` stored as Firestore `Timestamp` and exposed as epoch millis (`toMillis()`); client sends ISO/millis for server conversion | Code examples / Open Question 2 | Grading comparisons throw or miscompare; fix with one conversion helper. |
| A3 | Duplicate submission returns the existing grade (HTTP 200 replay) rather than 409 | Pattern 3 | Client retry UX differs; 409 is also allowed by the locked status list. |
| A4 | Error code strings (`UNAUTHENTICATED`, `FORBIDDEN`, `OUTSIDE_WINDOW`, `INTERNAL`, …) | Code examples | Only the envelope shape/statuses are locked; strings are internal until Phase 3 maps them. |
| A5 | FCM tokens are written directly by the Phase 3 client via `arrayUnion`/`arrayRemove`; Phase 2 owns only sends + pruning | Don't Hand-Roll / Open Question 1 | Might need a register/unregister route if the user wants server-side dedupe. |
| A6 | `timeoutSeconds: 60`, concurrency left at default 80, no `minInstances` | Code examples / Open Questions | Performance/cost tuning only; guardrails already locked remain unchanged. |
| A7 | `serverTime` is the response field name for the client's countdown offset | Code examples | Phase 4 timer expects a different name; one-line rename. |
| A8 | Grading awards full `marks` per correct MCQ option, zero otherwise (no partial credit) | Code examples | Rich exam types are out of scope, so risk is low. |
| A9 | No new npm packages are needed; `node:test` suffices | Standard Stack | If a package is later required, run the legitimacy gate first. |
| A10 | `ec-` prefix is acceptable as the "unguessable prefix" in the locked room-name decision | Code example | Prefix is cosmetic; entropy comes from 18 random bytes. |

## Open Questions (RESOLVED)

All five questions below were resolved before planning. Each carries an inline RESOLVED pointer to the locked CONTEXT.md decision or the recorded COVERAGE.md opt-out; none remain open for the executor.

1. **Who writes `fcm_tokens`?** (ties to A5)
   - What we know: locked decision says "append stable string tokens, dedupe on register, delete only the presenting device's token on logout" [VERIFIED: 02-CONTEXT.md:24]; rules draft allows owner update with a TODO to restrict it to `fcm_tokens` [VERIFIED: firestore.rules:31]; Phase 3 owns the client token lifecycle [VERIFIED: .planning/ROADMAP.md:59-67].
   - What's unclear: whether dedupe/registration should be a backend route or a client `arrayUnion` write.
   - Recommendation: client direct write with `arrayUnion` (idempotent by definition) and `arrayRemove` on logout; Phase 2 notification service owns send-time pruning; Phase 5 rules restrict updates to that field. Confirm with the user at plan time; no new route unless they choose server-side registration.
    - RESOLVED: client-direct `arrayUnion`/`arrayRemove` writes with backend-owned send/pruning are locked in 02-CONTEXT.md:24 ([Token storage]) and 02-CONTEXT.md:29 ([FCM token writes]); no server-side registration route was chosen. The related revocation opt-out is recorded in COVERAGE.md.

2. **`start_time` representation on the wire and in Firestore** (ties to A2)
   - What we know: schema names the field but not its type [VERIFIED: .planning/PROJECT.md:96]; Phase 4 needs a countdown offset [VERIFIED: .planning/ROADMAP.md:79].
   - What's unclear: Firestore `Timestamp` vs epoch millis vs ISO string in the exam doc and in POST bodies.
   - Recommendation: store `Timestamp`; accept ISO-8601 or millis from the teacher client and convert server-side; return `serverTime` epoch millis plus `start_time` millis so Phase 4 can compute offset. Document the contract in the route handler validation.
    - RESOLVED: store Firestore `Timestamp`, return epoch millis — locked in 02-CONTEXT.md:30 ([Exam time wire format]); implemented by `toMillis`/`nowMillis` and `projectExam` in Plan 02-05.

3. **Duplicate submission status code** (ties to A3): 200 replay vs 409. Recommendation: 200 replay with the saved grade, since auto-submit and manual submit can race. RESOLVED: HTTP 200 replay with the saved grade is locked in 02-CONTEXT.md:31 ([Duplicate submission]); implemented by `submitExam` in Plan 02-05.

4. **Explicit function runtime options beyond the Phase 1 three** (ties to A6): add `timeoutSeconds: 60`? Concurrency stays default 80 (1–1000, needs ≥1 CPU; Gen 2's 256 MiB defaults to 1 CPU) [CITED: https://firebase.google.com/docs/functions/manage-functions]. Recommendation: add the timeout as a blast-radius guard; never add `minInstances` on a $0 budget. RESOLVED: `timeoutSeconds: 60`, default concurrency and no `minInstances` are locked in 02-CONTEXT.md:32 ([Function runtime]); set once in `functions/index.js` by Plan 02-01 and inherited by every later plan.

5. **Revocation checking:** `verifyIdToken` does not check whether a token was revoked [CITED: https://firebase.google.com/docs/auth/admin/verify-id-tokens]. Recommendation: skip for v1 (no sign-out-everywhere requirement); note in Security Domain. RESOLVED: skip for v1 — the `revokeRefreshTokens` / `check revocation` OPT-OUT is recorded in COVERAGE.md; the stale-token mitigation (`tokenRefreshRequired: true` plus client `getIdToken(true)`) is locked in 02-CONTEXT.md:25.

## Environment Availability

Probed 2026-11-24 on this machine.

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | functions runtime / tests | ✓ | v26.10.0 (deploy target is 24; `engine-strict` blocks clean install here) | Use existing `functions/node_modules` for tests; gate clean install to Node 24 host |
| npm | scripts / registry checks | ✓ | 12.1.0 | — |
| Java | Firestore emulator | ✓ | OpenJDK 27 | — |
| `firebase-tools` CLI | `emulators:exec` | ✓ via `npx --yes firebase-tools@15.37.0` (global binary absent) | 15.37.0 | npx is the documented invocation |
| `functions/node_modules` | runtime imports + emulator | ✓ | admin 14.5.1 / functions 7.4.0 / express 5.3.0 / cors 2.8.6 | — |
| Auth + Firestore + Functions emulators | integration tests | ✓ (Auth claims flow + Phase 1 Firestore rules both proven) | bundled with CLI 15.37.0 | — |
| FCM emulator | notification tests | ✗ (none exists) | — | Inject/mock `sendEachForMulticast`; unit-test pruning with fake `BatchResponse` |
| Real Firebase credentials / billing | live deploy | ✗ by design | — | Demo project + emulator only; no live deploy in Phase 2 |
| Flutter / Dart SDK | none in Phase 2 | ✗ | — | Not needed until Phase 3 |
| Context7 MCP | docs lookup | ✗ | — | Official docs fetched via WebFetch; cross-checked, MEDIUM confidence |
| Node 24 runtime | exact `engines.node` deploy contract | ✗ locally | — | `checkpoint:human-verify` on a Node 24 host before any install/deploy claim |

**Missing dependencies with no fallback:** none that block Phase 2 implementation — the credential-free emulator path covers all six requirements.
**Missing dependencies with fallback:** FCM (mock), Node 24 clean install (existing node_modules + human checkpoint), Context7 (official WebFetch).

## Security Domain

> Included because `workflow.security_enforcement` is enabled (ASVS level 1, block on high) in `.planning/config.json`. No `app/` changes this phase; the entire attack surface is the HTTPS API and its Admin SDK writes.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|------------------|
| V2 Authentication | Yes | `getAuth().verifyIdToken()` on every route; Bearer token from `Authorization` header; absent/invalid → 401. No custom password handling. |
| V3 Session Management | Partial | Firebase ID tokens are the only session artefact; claims propagation via `tokenRefreshRequired: true` + client `getIdToken(true)` in Phase 3; revocation check resolved as a v1 opt-out (Open Questions (RESOLVED) Q5; COVERAGE.md). |
| V4 Access Control | Yes | Role from verified token only; `requireRole` per group; membership checks (`classes.student_ids`, `teacher_id`) before exam/meeting access; `users.role` immutable to clients in rules draft. |
| V5 Input Validation | Yes | Validate `role` against the exact three values; validate answers map and exam IDs; reject client-supplied time, marks, room names; Express 5 auto-forwards validation errors to the envelope handler. |
| V6 Cryptography | Yes | `crypto.randomBytes(18).toString('base64url')` for room names; no hand-rolled JWT or signature logic; service-account/ADC only, never committed. |

### Known Threat Patterns for this stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Role escalation via request body | Elevation of privilege | Read `decoded.role`, never `req.body.role`; admin-only claims route validates the *target* role. |
| Answer-key disclosure | Information disclosure | Deny student `exams` reads in rules; field-by-field projection; emulator assertion that responses never contain `correct_option_index`. |
| Early/late exam access with altered device clock | Tampering | Function-host `Date.now()` / `Timestamp.now()`; +1 minute grace server-side only. |
| Duplicate/ambiguous submissions | Tampering / Repudiation | Deterministic `submission_id` + transaction; idempotent replay. |
| Guessable Jitsi room | Elevation of privilege | 144-bit server-generated name; no client-supplied room name; public instance has no JWT/lobby (documented trade-off). |
| Dead-token accumulation / push abuse | Denial of service / resource misuse | 500-token chunks, `maxInstances: 5`, prune invalid tokens, no unbounded fan-out. |
| Replay of stale ID token after role change | Elevation of privilege | `tokenRefreshRequired: true` response; client force-refresh; optionally check `auth_time` against `tokensValidAfterTime` later. |

## Sources

### Primary (HIGH confidence tier not available in this runtime; MEDIUM via cross-check)
- Official Firebase docs (fetched 2026-11-24, cross-checked against installed packages): `https://firebase.google.com/docs/functions/http-events`, `/functions/manage-functions`, `/functions/local-emulator`, `/functions/unit-testing`, `/auth/admin/verify-id-tokens`, `/auth/admin/custom-claims`, `/firestore/manage-data/transactions`, `/firestore/manage-data/add-data`, `/cloud-messaging/send-message`, `/cloud-messaging/manage-tokens`, `/emulator-suite/connect_auth`.
- Official Express 5 migration guide: `https://expressjs.com/en/guide/migrating-5.html` (path syntax, async promise rejection, removed signatures).
- Official Node.js `crypto` docs: `https://nodejs.org/api/crypto.html` (`randomBytes`).
- Official runtime evidence: `https://github.com/firebase/firebase-tools/releases/tag/v14.26.0`, `https://docs.cloud.google.com/functions/docs/runtime-support`.

### Local verification (this session)
- `firebase-admin` 14.5.1 root export inspection → no `auth`/`firestore` methods; modular subpaths resolve; `FieldValue.serverTimestamp/arrayUnion/arrayRemove`, `Timestamp.now`, `getMessaging`, `getFirestore`, `onRequest` all confirmed as functions.
- Auth emulator probe: signUp REST → `setCustomUserClaims` → signInWithPassword REST → `verifyIdToken` → role claim + UID match (`PROBE_RESULT: PASS`).
- `crypto.randomBytes(18).toString('base64url')` → 24-character output on Node v26.10.0.
- `npm view` versions + `package-legitimacy check` for the four pinned packages; no `postinstall` scripts.

### Secondary (MEDIUM — project research, already cross-checked in Phase 1)
- `.planning/research/ARCHITECTURE.md` (split data path, sanitized projection, exam flow, transaction idempotency).
- `.planning/research/PITFALLS.md` (claims race, answer leakage, timing, token lifecycle, billing honesty).
- `.planning/research/STACK.md`, `.planning/phases/01.../01-RESEARCH.md`, `docs/EMULATOR-VALIDATION.md`.

### Tertiary (LOW — not relied on for locked decisions)
- REST error-envelope guidance (Speakeasy, WSO2, Moesif community articles) used only to justify the already-locked envelope shape.
- `firebase-functions-test` HTTP testing discussion (StackOverflow) used only to justify avoiding new packages.

**GSD seam note:** `research-plan` routed six questions to context7, but no context7 MCP tool exists here; per protocol those were fetched from the same authoritative docs via WebFetch and cross-checked. All seven digests were cached via `research-store put` with `--confidence MEDIUM` from `classify-confidence` (`websearch` alone = LOW, cross-checked = MEDIUM, context7 = MEDIUM). Research-store keys: `7300ea87…`, `db7730d2…`, `7ee7fe1a…`, `a73ff952…`, `e8c707ca…`, `82f6de12…`, `b7a732e8…`.

## Metadata

**Confidence breakdown:**
- Standard stack: MEDIUM — versions verified against npm registry and locally installed modules; no HIGH tier available in this runtime.
- Architecture: MEDIUM — official Gen 2/Express/FCM docs plus project architecture research; no live deployment to validate.
- Pitfalls: MEDIUM — official docs plus hands-on emulator probes; community-only items marked LOW/tertiary.
- Overall: MEDIUM — all six phase requirements are supported by verifiable contracts; only route details beyond locked examples and wire-format choices remain assumptions.

**Research date:** 2026-11-24
**Valid until:** 2026-12-24 (30 days; Firebase Functions/FCM APIs move monthly — recheck pins before any clean install)
