# Phase 1: Project Structure & Firebase Foundation — Research

**Researched:** 2026-11-22
**Domain:** Greenfield repo scaffolding (Flutter 6-target + Firebase Gen 2 Functions), Firebase setup contract, Firestore rules draft, Blaze cost guardrails
**Confidence:** MEDIUM

<user_constraints>
## User Constraints

> No `CONTEXT.md` exists for this phase. These locked decisions are copied verbatim from the orchestrator's scope statement and the authoritative project brief (`PROJECT.md` / `ROADMAP.md`). The planner MUST honor them; do not research or plan alternatives.

### Locked Decisions (verbatim from orchestrator scope)
- Gen 2 Functions on Blaze with real spend cap
- public meet.jit.si
- fresh Firebase project with docs + placeholder config only
- phase-gated execution
- single Flutter codebase for six targets
- no real credentials in this environment
- **Granularity:** coarse
- **Response language:** English

### Source-of-truth constraints (verbatim from PROJECT.md)
- "Tech stack: Flutter (single codebase, all 6 targets) + Riverpod + Material 3; Node.js Firebase Cloud Functions (Gen 2) with Express-style routing; Firebase Auth, Firestore, FCM; Jitsi Meet via `jitsi_meet_flutter_sdk`." [VERIFIED: .planning/PROJECT.md:102]
- "Infrastructure cost: Free-tier-only — no paid services. Cloud Functions Gen 2 requires the Blaze (pay-as-you-go) plan with a billing account; decision is to enable Blaze with a $0 budget alert and stay inside the free monthly quota. This must be documented honestly in Phase 1." [VERIFIED: .planning/PROJECT.md:103]
- "Security: Custom-claims RBAC verified in Firestore Rules AND in every Cloud Function. Exam access, timing, and grading must be server-enforced; the client is never authoritative. Room names must be generated server-side and hard to guess." [VERIFIED: .planning/PROJECT.md:104]
- "Privacy/data: No video recording or storage anywhere server-side." [VERIFIED: .planning/PROJECT.md:105]
- "Firebase environment: Fresh project. Phase 1 delivers setup steps, placeholder config, VAPID key generation steps, service-account JSON handling guidance, and a custom-claims setup script; no real credentials are available in this environment." [VERIFIED: .planning/PROJECT.md:106]
- "Desktop limitations: Desktop platforms cannot receive native FCM; fallback must be real (Firestore listeners + local notifications) and the limitation documented." [VERIFIED: .planning/PROJECT.md:107]
- "Real Firebase credentials committed to this repository — the environment cannot create a Firebase project; Phase 1 delivers setup steps, placeholder config files, and scripts, and the user supplies credentials" (Out of Scope) [VERIFIED: .planning/PROJECT.md:84]
- "Build in phases — ask the user before starting the next phase; keep each response focused on the current phase only" [VERIFIED: .planning/PROJECT.md:75]

### Deferred Ideas (OUT OF SCOPE for this phase)
- Cloud Functions Gen 1 fallback; self-hosted Jitsi; native desktop push; email notifications; server-side video recording/storage; paid third-party services. [VERIFIED: .planning/PROJECT.md:77-85]
- Phase 2 owns all Cloud Functions **routes**, the sanitized-exam projection, the exam-key schema split, room-name generation, and FCM cleanup. Phase 3 owns the functional web push/PWA client. Phase 5 finalizes rules and the six-target build matrix. Do not pull that work forward. [VERIFIED: .planning/ROADMAP.md:37-87]

### AGENTS.md directives (project instructions)
- Follow GSD workflow entry points (`/gsd-fast`, `/gsd-quick`, `/gsd-debug`, `/gsd-execute-phase`); "Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it." [VERIFIED: ./AGENTS.md (GSD Workflow Enforcement)]
- Treat the stack table in AGENTS.md (`research/STACK.md`) as the pinned version source; use `flutter pub add` / registry verification rather than hand-typed stale pins.
- No project skills exist in `.claude/skills/` or `.agents/skills/` (verified by directory check this session). `agent_skills` config is empty; self-load query returned nothing.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description (verbatim from REQUIREMENTS.md) | Research Support |
|----|---------------------------------------------|------------------|
| PLAT-02 | "Firebase setup steps (project, Auth enable, Firestore rules draft, VAPID keys, service-account JSON, custom-claims script) delivered in Phase 1" [VERIFIED: .planning/REQUIREMENTS.md:66] | Setup guide contract (SETUP.md), VAPID generation steps, service-account/ADC guidance, `scripts/setClaims.js`, `firebase.json`/`.firebaserc`, placeholder `firebase_options.dart`, deny-by-default `firestore.rules` draft mirroring all five collections. |
| PLAT-06 | "Gen 2 Functions on Blaze with real spend guardrails (`maxInstances`, memory cap, emulator-first development) documented honestly" [VERIFIED: .planning/REQUIREMENTS.md:70] | Verified billing facts: Blaze mandatory; budget alerts notify only; Cloud Run functions spend cap governs Cloud Functions but is Preview and **delayed, not a hard cap**; `maxInstances` + 256 MiB + emulator-first; true stop = disable billing. See BILLING.md contract. |
</phase_requirements>

## Summary

Phase 1 is a **scaffolding-and-contract phase**, not an implementation phase. There is no existing code (workspace was empty at init; Git initialized 2026-11-22 [VERIFIED: .planning/PROJECT.md:90]). The deliverable is a checkout that contains a reproducible `/app` Flutter scaffold (all six platform folders), a `/functions` Gen 2 Express-style skeleton with pinned manifests, root Firebase configuration, a **draft** `firestore.rules` mirroring the five specified collections, a `scripts/setClaims.js` custom-claims helper, and two documents: a Firebase setup guide with placeholder-only config and a blunt Blaze cost note. No real Firebase credentials, no live project resources, no feature routes, and no finalized rules belong in this phase.

The standard approach is to let the official generators define the canonical file layout (`flutter create --platforms=...`, `firebase init`) and then commit the generated structure with pinned dependency versions and placeholders. The rules draft must be deliberately fail-closed — role from `request.auth.token.role`, no `if true`, no blanket `auth != null`, students denied all reads of `exams` — because Firestore Rules cannot hide `correct_option_index` and the answer-key/schema split is a Phase 2 decision [CITED: .planning/research/PITFALLS.md:37-57]. The claims script must merge existing claims before writing and must read the role from an argument/env, never from a client payload, because `setCustomUserClaims` overwrites all claims [CITED: .planning/research/PITFALLS.md:13-33].

**Two findings materially sharpen the plan.** (1) The roadmap's research flag is resolved: official Firebase docs state verbatim that "Cloud Functions for Firebase (both 1st and 2nd gen) relies on Cloud Run functions, so a spend cap on Cloud Run functions is essentially a spend cap on Cloud Functions for Firebase, too" [CITED: https://firebase.google.com/docs/functions/quotas]. (2) **That spend cap is itself not a hard cap**: it is Preview, enforcement is delayed by minutes, and overages during the delay are billed; set the budget slightly below the absolute limit, and the only true stop is disabling billing [CITED: https://firebase.google.com/docs/projects/billing/spend-caps]. The BILLING.md contract must say this explicitly — "$0 budget alert" alone was never sufficient, and even the cap is a mitigation, not a guarantee.

**Primary recommendation:** Author the scaffold and config as source artifacts with registry-verified pins; write the setup docs with placeholders + ADC/`.env.example` only; ship a fail-closed rules draft with explicit Phase 2/5 TODOs; and gate every command that needs a toolchain (Flutter/Dart/Firebase CLI/emulators/builds) behind a human-verify or CI checkpoint, because **Flutter, Dart, and firebase-tools are NOT installed in this environment** (verified this session).

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| `/app` Flutter scaffold + six-target build matrix | Browser / Client | CDN / Static (Web PWA build) | Client-tier source; the Web target is deployed as a static PWA. Phase 1 creates folders/manifests only — no feature UI. |
| `/functions` Gen 2 Express skeleton | API / Backend | — | One `onRequest(app)` deployment will host all routes; Phase 1 pins deps and a skeleton only. |
| Placeholder `firebase_options.dart` + VAPID/service-account guidance | API / Backend | Browser / Client | Config is generated by FlutterFire CLI from the developer's own project; VAPID public key is a runtime `--dart-define`, never a committed constant. |
| Firestore rules draft (5 collections) | Database / Storage | API / Backend | Rules are evaluated at the database tier; the Admin SDK (claims script, future functions) bypasses them, so authorization must also exist in code. |
| `scripts/setClaims.js` custom-claims helper | API / Backend | Database / Storage (Firebase Auth) | Admin SDK write to Firebase Auth claims; must never be callable from the client. |
| Blaze $0 guardrails docs (spend cap, `maxInstances`, 256 MiB, emulator-first) | API / Backend | External Service (GCP Billing / Cloud Run) | Spend cap + budget configured in console; instance/memory limits in function config; emulator-first is a local dev practice. |
| Root `firebase.json` / `.firebaserc` / emulator config | API / Backend | External Service (Firebase project) | CLI deployment descriptor; binds local repo to a placeholder/demo project alias. |

<standard_stack>
## Standard Stack

### Core (Phase 1 install surface)

| Library / Tool | Verified version (2026-11-22) | Purpose in Phase 1 | Why Standard |
|----------------|-------------------------------|--------------------|--------------|
| Flutter SDK (stable) | 3.50.0 (Dart 3.14.0) | `flutter create` scaffold for six targets | Stable channel only; satisfies Jitsi (≥3.38) and local-notifications (≥3.44) floors [CITED: .planning/research/STACK.md:17-18] |
| `flutter_riverpod` / `riverpod` | 3.5.0 (published 2026-11-06) | Pin in `pubspec.yaml`; no provider code yet | Locked by brief [CITED: .planning/research/STACK.md:19] |
| FlutterFire set | `firebase_core` 5.2.0, `firebase_auth` 7.1.0, `cloud_firestore` **7.2.0**, `firebase_messaging` 17.1.0 | Pin in `pubspec.yaml`; placeholder init config | Official publisher; upgrade as a set. **Note:** project STACK.md lists `cloud_firestore` 7.1.0 but pub.dev returned **7.2.0** today — use `flutter pub add` to resolve [VERIFIED: pub.dev API 2026-11-22] |
| `firebase-functions` | **7.4.0** (published 2026-11-05) | Gen 2 `onRequest(app)` skeleton | Official Google repo; no postinstall [VERIFIED: npm registry + package-legitimacy gate 2026-11-22] |
| `firebase-admin` | **14.5.1** (published 2026-11-12) | Claims script + future Admin SDK writes | Requires Node ≥22 [CITED: .planning/research/STACK.md:24]. Package gate flagged SUS "too-new" — see audit |
| `express` / `cors` | express **5.3.0**, cors **2.8.6** | Express-style routing skeleton | Firebase docs show a full Express app passed to `onRequest()` [CITED: .planning/research/STACK.md:26,90-110] |
| Node.js (Functions runtime) | **22** in `package.json` `engines` | Deploy target for Gen 2 functions | Node 20 decommissioned, 18 deprecated [CITED: .planning/research/STACK.md:25] |
| `firebase-tools` (Firebase CLI) | **15.37.0** (published 2026-11-19) | `firebase init`, emulators, deploy | CLI requires Node ≥18; local Node 26 satisfies it [CITED: https://firebase.google.com/docs/cli.md.txt]. Gate flagged SUS "too-new" — see audit |

### Supporting

| Library / Tool | Verified version | Purpose | When to Use |
|----------------|------------------|---------|-------------|
| `jitsi_meet_flutter_sdk` | **13.3.4** (published 2026-11-19) | Pin in `pubspec.yaml`; decision recorded: **Android/iOS only** | Project STACK.md says 13.2.0 / GitHub main 13.3.4; pub.dev now returns 13.3.4. Web unsupported — IFrame/external fallbacks are Phase 4 [CITED: .planning/research/PITFALLS.md:61-81] |
| `flutter_local_notifications` | 23.0.3 | Pin for desktop push fallback (used Phase 3) | Min Flutter 3.44 / compileSdk 37 — fine on 3.50 [CITED: .planning/research/STACK.md:33] |
| `webview_flutter` | 4.14.1 | Pin for macOS Jitsi embed (used Phase 4) | No Web/Linux/Windows [CITED: .planning/research/STACK.md:34] |
| `url_launcher` | resolve via `flutter pub add` | External Jitsi fallback (Phase 4) | — |
| `flutterfire_cli` | `dart pub global activate flutterfire_cli` | Generates `lib/firebase_options.dart` from developer's own project | Developer runs it; commit only placeholder output [CITED: .planning/research/STACK.md:44,189] |
| Firebase Local Emulator Suite | bundled with `firebase-tools` | Auth/Functions/Firestore at $0 | Mandatory for all development to honor $0 [CITED: .planning/research/STACK.md:45] |

### Alternatives Considered

| Instead of | Could Use | Tradeoff (why not in Phase 1) |
|------------|-----------|-------------------------------|
| `flutter create --platforms=...` generated folders | Hand-written platform folders | Missing native config breaks six-target builds; generation is canonical |
| `firebase init` + committed `firebase.json` | Console-only config | Not reproducible; CLI-deployed rules also overwrite console rules [CITED: https://firebase.google.com/docs/cli.md.txt] |
| Admin SDK claims script | Custom REST endpoint that sets claims |Phase 2 owns all routes; a root script is sufficient for bootstrap and cannot be called by clients |
| `firebase-admin` 14 on Node 22 | Node 24 (Gen 2, to 2028-10-31) | Node 22 is the least-surprise default; Node 24 requires CLI ≥14.26.0 and is a later decision [CITED: .planning/research/STACK.md:25] |
| Cloud Run functions spend cap + `maxInstances` | "$0 budget alert only" | Alert is notification-only; not a cap [CITED: https://firebase.google.com/docs/projects/billing/firebase-pricing-plans] |

**Installation (documented for the developer; cannot be executed here — see Environment Availability):**
```bash
# Flutter app (from repo root)
cd app
flutter create --platforms=web,android,ios,linux,windows,macos . \
  --project-name educonnect --org com.example.educonnect
flutter pub add flutter_riverpod firebase_core firebase_auth cloud_firestore \
  firebase_messaging flutter_local_notifications jitsi_meet_flutter_sdk \
  webview_flutter url_launcher
flutter pub get

# Functions
npm install -g firebase-tools          # or: npm i -g firebase-tools@15
cd ../functions && npm init -y
npm install firebase-functions@^7.4.0 firebase-admin@^14.5.0 express@^5.0.0 cors@^2.8.5

# CLI bootstrap (developer's own fresh Firebase project)
cd .. && firebase login && firebase init   # or hand-author firebase.json/.firebaserc as committed scaffold
dart pub global activate flutterfire_cli
flutterfire configure                       # emits placeholder-safe config; never commit real values
```

**Version verification performed this session:**
- npm view: `firebase-functions` 7.4.0 (modified 2026-11-05), `firebase-admin` 14.5.1 (2026-11-12), `express` 5.3.0 (2026-11-07), `cors` 2.8.6, `firebase-tools` 15.37.0 (2026-11-19) — all [VERIFIED: npm registry 2026-11-22].
- pub.dev API: `flutter_riverpod` 3.5.0, `firebase_core` 5.2.0, `firebase_auth` 7.1.0, `cloud_firestore` 7.2.0, `firebase_messaging` 17.1.0, `jitsi_meet_flutter_sdk` 13.3.4, `flutter_local_notifications` 23.0.3, `webview_flutter` 4.14.1 — all [VERIFIED: pub.dev API 2026-11-22].
- **Policy:** use `flutter pub add` / caret ranges, never the literal string `latest_version` [CITED: .planning/research/STACK.md:7].
</standard_stack>

## Package Legitimacy Audit

> Package Legitimacy Gate run via `gsd_run query package-legitimacy check --ecosystem npm ...` plus `npm view` version and `scripts.postinstall` checks on 2026-11-22. No package has a `postinstall` script (supply-chain signal clean).

| Package | Registry | Age / published | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----------------|-----------|-------------|---------|-------------|
| `firebase-functions` | npm | 2026-09-15 first / 2026-11-05 modified | 4.45M/wk | github.com/firebase/firebase-functions | OK | Approved — pin `^7.4.0` |
| `firebase-admin` | npm | 2026-11-12 | 14.5M/wk | github.com/firebase/firebase-admin-node | **SUS** ("too-new") | Keep — `firebase-admin` `14.5.1` [WARNING: flagged as suspicious — verify before using.] Planner must add `checkpoint:human-verify` before install. Note: official Google repo + very high downloads; recency is a mechanical flag. |
| `express` | npm | 2026-10-09 / 2026-11-07 | 209M/wk | github.com/expressjs/express | OK | Approved — pin `^5.0.0` |
| `cors` | npm | 2026-01-22 | 130M/wk | github.com/expressjs/cors | OK | Approved — pin `^2.8.5` |
| `firebase-tools` | npm | 2026-11-18 / 2026-11-19 | 5.31M/wk | github.com/firebase/firebase-tools | **SUS** ("too-new") | Keep — `firebase-tools` `15.37.0` [WARNING: flagged as suspicious — verify before using.] Planner must add `checkpoint:human-verify` before install. Official Google repo; project STACK.md requires ≥15.x. |

**Packages removed due to SLOP verdict:** none.
**Packages flagged as suspicious (SUS):** `firebase-admin`, `firebase-tools` — planner inserts `checkpoint:human-verify` before each install.
**Flutter packages (pub.dev):** the formal gate covers npm/PyPI/crates only. Versions were verified directly against the pub.dev API this session; publishers are recorded as `firebase.google.com` and `jitsi.org` in project research [CITED: .planning/research/STACK.md:20-27,272-275] but could not be re-confirmed via the pub.dev API endpoint used (it does not expose publisher fields) — treat publisher identity as project-level CITED, not freshly VERIFIED.

<architecture_patterns>
## Architecture Patterns

### System Architecture Diagram (data flow, not file list)

```
 [Developer / CI checkout]  <-- ENTRY POINT: repo checkout, no credentials in env
        |
        +--> /app scaffold  ==flutter create --platforms=...==>
        |        +--> android/ ios/ web/ linux/ windows/ macos/ (generated folders)
        |        +--> lib/firebase_options.dart  [PLACEHOLDER] --(developer runs `flutterfire configure` on OWN project)--> Firebase Console
        |        +--> web/ manifest.json + firebase-messaging-sw.js  [STUBS; functional wiring is Phase 3]
        |        `==flutter build <target>==>` six-target build matrix  [CHECKPOINT: toolchain absent here]
        |
        +--> /functions scaffold: package.json (engines.node=22) + index.js skeleton
        |        +--> onRequest(app) Express skeleton --(routes added Phase 2)--> future RBAC API
        |        `==firebase emulators:start --only auth,functions,firestore==>` local Emulator Suite (9099/5001/8080)
        |
        +--> root firebase.json + .firebaserc  --(firebase init / deploy)--> Firebase project (EXTERNAL BOUNDARY)
        |        `==firestore.rules DRAFT==>` Firestore: users | classes | meetings | exams | submissions
        |                                          ^ Admin SDK BYPASSES rules
        |
        +--> docs/SETUP.md --(manual console steps)--> Firebase Console:
        |        +--> Email/Password Auth enabled
        |        +--> Web Push VAPID key pair -> public key to --dart-define, private key never committed
        |        `--> service-account JSON -> developer's local path via GOOGLE_APPLICATION_CREDENTIALS (gitignored)
        |                     |
        |                     `--> scripts/setClaims.js -> Admin SDK -> Firebase Auth custom claim `role`
        |
        `--> docs/BILLING.md --> GCP Console: budget alert (notify only) + Cloud Run functions spend cap
                                       |
                                       <DECISION> usage still inside free quota?
                                          yes -> continue, emulator-first
                                          no  -> cap pauses service (delayed, not hard) / disable billing = TRUE STOP
```

### Recommended Project Structure

```
teaching_app/
├── .planning/                     # GSD planning artifacts (existing)
├── app/                           # Flutter app — `flutter create --platforms=...` output
│   ├── android/ ios/ web/ linux/ windows/ macos/   # six generated platform folders
│   ├── lib/
│   │   ├── main.dart              # minimal bootstrap placeholder (Firebase init in Phase 3)
│   │   └── firebase_options.dart  # PLACEHOLDER values only — regenerated by developer
│   ├── web/
│   │   ├── index.html
│   │   ├── manifest.json          # stub with TODO; functional PWA wiring Phase 3
│   │   └── firebase-messaging-sw.js  # stub with TODO; background push Phase 3
│   ├── test/                      # smoke-test placeholder
│   ├── pubspec.yaml               # pinned deps (flutter pub add)
│   └── analysis_options.yaml
├── functions/                     # Gen 2 Functions — one Express app
│   ├── package.json               # engines.node = "22", pinned deps
│   ├── index.js                   # onRequest(app) skeleton; routes Phase 2
│   ├── .eslintrc / lint config    # optional, keep minimal this phase
│   └── .gitignore
├── scripts/
│   └── setClaims.js               # custom-claims setter; service account via env, no committed secrets [VERIFIED: .planning/ROADMAP.md:31]
├── docs/
│   ├── SETUP.md                   # Firebase project / Auth / VAPID / service account / claims steps
│   └── BILLING.md                 # blunt Blaze $0 note (see contract below)
├── firestore.rules                # DRAFT, deny-by-default, five collections
├── firestore.indexes.json         # empty index scaffold
├── firebase.json                  # functions source, firestore rules, emulators config
├── .firebaserc                    # placeholder/demo project alias only
├── .env.example                   # VAPID_PUBLIC_KEY, GOOGLE_APPLICATION_CREDENTIALS, API base URL placeholders
└── .gitignore                     # service-account JSON, .env, firebase-debug.log, node_modules, build/
```

### Source-of-truth schema — verbatim (required before writing the rules draft)

> Quoted verbatim because the rules draft may only use these exact collection/field/status values. [VERIFIED: .planning/PROJECT.md:91-96]
```
- Firestore schema (as specified):
  - `users`: `uid`, `name`, `email`, `role` (`admin`|`teacher`|`student`), `fcm_tokens` (array, multi-device), `assigned_products` (array of product IDs), `created_at`
  - `classes`: `class_id`, `batch_name`, `teacher_id`, `student_ids` (array of UIDs), `created_at`
  - `meetings`: `meeting_id`, `class_id`, `teacher_id`, `title`, `scheduled_time`, `jitsi_room_name` (unique hard-to-guess string generated SERVER-SIDE), `status` (`scheduled`|`ongoing`|`ended`)
  - `exams`: `exam_id`, `class_id`, `teacher_id`, `title`, `start_time`, `duration_minutes`, `total_marks`, `questions` (array of `{id, question_text, options[], correct_option_index, marks}`), `status` (`draft`|`published`)
  - `submissions`: `submission_id`, `exam_id`, `student_id`, `answers` (map question_id → selected_option_index), `marks_obtained`, `submitted_at`, `auto_submitted` (bool)
```
Also verbatim: "RBAC via Firebase custom claims (`role: 'admin' | 'teacher' | 'student'`) set from the backend, enforced in Firestore Security Rules AND verified in every Cloud Function" [VERIFIED: .planning/PROJECT.md:29].

### Pattern 1: Fail-closed rules DRAFT mirroring the five collections

**What:** A committed `firestore.rules` that fails closed by default, reads role from the token claim, makes `users.role` immutable to clients, denies student reads of `exams`, and locks `submissions` to the owner — with explicit TODOs for Phase 2/5 finalization.
**When to use:** Phase 1 only. It is a **draft**; do not deploy it to the live project as final. It is safe to load in the emulator.
**Why:** Firestore Rules cannot hide fields. A student-readable `exams` doc leaks the entire `correct_option_index` answer key; an `allow update: if request.auth.uid == uid` rule lets a student self-promote `role` [CITED: .planning/research/PITFALLS.md:37-57,217-222]. The schema split (`exam_keys` deny-all doc / sanitized projection) is a **Phase 2** decision — do not invent extra collections in this draft [CITED: .planning/research/SUMMARY.md:82-87,141-143].

```firestore
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // DRAFT (Phase 1). Finalize against real access paths in Phase 2/5.
    function signedIn() { return request.auth != null; }
    function roleIs(name) { return signedIn() && request.auth.token.role == name; }
    function isOwner(uid) { return signedIn() && request.auth.uid == uid; }
    function roleUnchanged() { return request.resource.data.role == resource.data.role; }
    function ownsSubmission(doc) { return signedIn() && request.auth.uid == doc.data.student_id; }

    match /users/{uid} {
      allow read: if isOwner(uid) || roleIs('admin');             // TODO Phase 5: teacher roster reads
      allow create: if roleIs('admin');                           // role assignment is Admin SDK only
      allow update: if isOwner(uid) && roleUnchanged();           // TODO Phase 2: restrict to fcm_tokens only
      allow delete: if roleIs('admin');
    }
    match /classes/{classId} {
      allow read: if signedIn();                                   // TODO Phase 2: teacher_id/student_ids membership
      allow write: if roleIs('admin');
    }
    match /meetings/{meetingId} {
      allow read: if signedIn();                                   // TODO Phase 2: class membership
      allow write: if roleIs('admin') || roleIs('teacher');        // TODO Phase 2: server-only create w/ jitsi_room_name
    }
    match /exams/{examId} {
      allow read: if false;   // answer key (correct_option_index) must never reach a student token;
                              // sanitized questions served by a Phase 2 function.
      allow write: if roleIs('admin') || roleIs('teacher');
    }
    match /submissions/{submissionId} {
      allow read: if ownsSubmission(resource) || roleIs('admin') || roleIs('teacher');
      allow create, update: if ownsSubmission(request.resource);  // TODO Phase 2: marks_obtained server-only
      allow delete: if false;
    }
    // No `match /{document=**}` with `if true` or blanket `auth != null`.
  }
}
```
> Field/collection/status/role values above are all from the verbatim schema quote. Helper function names and rule structure are patterns [CITED: https://firebase.google.com/docs/firestore/security/rules-conditions]. `get()`/`exists()` role lookups cost a read even on denial (10/20 call limits) — another reason to prefer the token claim [CITED: same].

### Pattern 2: Custom-claims bootstrap script (`scripts/setClaims.js`)

**What:** A developer-run Node script that sets `role` on a Firebase Auth user via the Admin SDK, reading credentials from the environment and merging existing claims.
**When to use:** Local setup only; never shipped in the client or called by a route (Phase 2 owns the claims endpoint).
**Why:** `setCustomUserClaims` **overwrites all claims**; merging is mandatory, and the 1000-byte cap/reserved-key rules apply [CITED: .planning/research/PITFALLS.md:16-25]. Firebase CLI docs confirm `GOOGLE_APPLICATION_CREDENTIALS` is the supported ADC path; `firebase login:ci` is now deprecated [CITED: https://firebase.google.com/docs/cli.md.txt].

```js
// scripts/setClaims.js — Phase 1 scaffold. No credentials or real UIDs committed.
// Usage: GOOGLE_APPLICATION_CREDENTIALS=/secure/path/sa.json node scripts/setClaims.js <uid> <role>
const admin = require('../functions/node_modules/firebase-admin'); // resolved from pinned functions deps

admin.initializeApp({ credential: admin.credential.applicationDefault() }); // reads GOOGLE_APPLICATION_CREDENTIALS

async function setClaim(uid, role) {
  // Role values are exactly: 'admin' | 'teacher' | 'student' (from PROJECT.md schema)
  if (!['admin', 'teacher', 'student'].includes(role)) throw new Error('invalid role');
  const user = await admin.auth().getUser(uid);
  const current = user.customClaims ?? {};
  await admin.auth().setCustomUserClaims(uid, { ...current, role }); // MERGE — never replace all claims
  console.log(`role=${role} set for ${uid}; client must call getIdToken(true) to refresh (Phase 3).`);
}
const [uid, role] = process.argv.slice(2);
if (!uid || !role) { console.error('usage: node scripts/setClaims.js <uid> <role>'); process.exit(1); }
setClaim(uid, role).catch((e) => { console.error(e); process.exit(1); });
```

### Pattern 3: The BILLING.md contract (wording the planner should require)

**What:** A short doc whose statements are checkable against official sources. Required by PLAT-06 success criterion 4 [VERIFIED: .planning/ROADMAP.md:33].
**When to use:** Write once in Phase 1; revisit in Phase 2/5.

Required blunt statements:
1. "Cloud Functions Gen 2 requires the **Blaze** plan with a linked billing account; Spark cannot deploy functions. Linking a billing account auto-upgrades the project to Blaze." [CITED: https://firebase.google.com/docs/projects/billing/firebase-pricing-plans]
2. "A **budget alert is NOT a spend cap** — it only sends notifications; it does not pause usage or charges." [CITED: https://firebase.google.com/docs/projects/billing/firebase-pricing-plans]
3. "A spend cap **on Cloud Run functions governs Cloud Functions for Firebase** (both generations rely on Cloud Run functions)." [CITED: https://firebase.google.com/docs/functions/quotas]
4. "**Even the spend cap is not a hard cap**: it is Preview, enforcement can be delayed by several minutes, overages during that delay are billed, and you should set the budget slightly below your absolute limit. The only true stop is disabling billing." [CITED: https://firebase.google.com/docs/projects/billing/spend-caps]
5. "Mandatory guardrails: Cloud Run functions spend cap + budget alerts at low thresholds, `maxInstances: 3–5` per function, 256 MiB memory, region pinning, and **emulator-first** development so live deploys are rare. Function container storage incurs a small charge even inside the free invocation quota." [CITED: .planning/research/STACK.md:262-265 + https://firebase.google.com/docs/functions/quotas]
6. "No-cost quotas reset on different cycles: Functions monthly; Firestore daily (50K reads / 20K writes / 20K deletes). Firestore reads from real-time listeners and rules `get()` lookups are the main cost driver." [CITED: .planning/research/STACK.md:263-265]

### Anti-Patterns to Avoid
- **Committing real credentials:** service-account JSON, real `firebase_options.dart`, VAPID private key, or filled `.env`. Commit placeholders + `.gitignore` entries only [VERIFIED: .planning/PROJECT.md:84,106].
- **Deploying the draft rules as "final":** rules are drafted in Phase 1 and finalized in Phase 5 against real access paths [VERIFIED: .planning/ROADMAP.md:114,143].
- **`if true` / blanket `auth != null` / no `rules_version = '2'`:** full DB exposure and v1 semantics [CITED: .planning/research/PITFALLS.md:40-49].
- **Hard-coding stale pins or `latest_version`:** use `flutter pub add` and caret ranges [CITED: .planning/research/STACK.md:7].
- **Telling the user "$0 budget alert keeps us free":** factually wrong and a quality-gate failure [CITED: https://firebase.google.com/docs/projects/billing/firebase-pricing-plans].
- **Treating the spend cap as instantaneous:** official docs explicitly warn about delayed enforcement [CITED: https://firebase.google.com/docs/projects/billing/spend-caps].
- **Pulling Phase 2/3/4 work into Phase 1:** no routes, no auth UI, no Jitsi widget, no functional service worker in this phase.
</architecture_patterns>

<dont_hand_roll>
## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Six platform folders / native build config | Hand-written `android/ ios/ web/ linux/ windows/ macos/` | `flutter create --platforms=web,android,ios,linux,windows,macos` | Generated native config (Gradle, plist, CMake, runner) is subtle; hand-rolling breaks builds |
| Firebase project config file | Custom config format | `firebase.json` + `.firebaserc` via `firebase init` | CLI/deploy contract; `$schema` validation; emulator ports |
| Per-platform Firebase app config | Hand-typed API keys | `flutterfire configure` → `firebase_options.dart` (placeholder committed) | Cross-dependency with native files; official generator |
| Setting custom claims | Custom Auth REST call or in-app script | Admin SDK script + `setCustomUserClaims`, merging claims | Overwrite semantics, 1000-byte cap, token propagation [CITED: .planning/research/PITFALLS.md:13-33] |
| Local backend testing | Deploying to test Firebase project | Firebase Local Emulator Suite (`auth,functions,firestore`) | Only way to honor $0 during development |
| VAPID key generation | Custom key generator | Firebase Console → Cloud Messaging → Web Push certificates | Browser/Firebase-compatible key pair; store public key only [CITED: .planning/research/STACK.md:121] |
| Service-account loading | Copying JSON into repo | `GOOGLE_APPLICATION_CREDENTIALS` / `applicationDefault()` | Official ADC; keeps keys out of git [CITED: https://firebase.google.com/docs/cli.md.txt] |
| Express route hosting (Phase 2 skeleton) | Separate server/Hestia/Nginx | One `onRequest(app)` Gen 2 function | "No separate server hosting"; scales to zero [CITED: .planning/research/STACK.md:26,199] |

**Key insight:** Every artifact in Phase 1 is either generated by an official tool or is a checked-in document/config. Custom code is limited to a tiny claims helper and a rules draft. Anything more is either Phase 2+ work or a reinvention of a solved security/config problem.
</dont_hand_roll>

## Common Pitfalls

### Pitfall 1: Presenting "$0 on Blaze" as a hard guarantee
**What goes wrong:** Docs say "budget alert set to $0, so we're free"; spend cap is described as absolute; surprise bill arrives.
**Why it happens:** Budget alerts only notify; Cloud Functions requires a billing account; container storage is charged; even the spend cap is Preview with delayed enforcement and billed overages. [CITED: https://firebase.google.com/docs/functions/quotas, https://firebase.google.com/docs/projects/billing/firebase-pricing-plans, https://firebase.google.com/docs/projects/billing/spend-caps]
**How to avoid:** Ship the six required BILLING.md statements above; configure a spend cap below the absolute limit; `maxInstances` 3–5, 256 MiB, emulator-first; document that disabling billing is the only true stop.
**Warning signs:** No spend cap configured; alerts-only budget presented as protection; any claim that the cap is instantaneous.

### Pitfall 2: A "harmless" rules draft that leaks answers or permits self-promotion
**What goes wrong:** `exams` readable by students exposes `correct_option_index`; `users/{uid}` owner-update lets students change `role`; blanket `auth != null` opens all collections.
**Why it happens:** Rules are drafted before access paths are final, and convenient rules look reasonable. Rules cannot filter fields, and the Admin SDK bypasses rules. [CITED: .planning/research/PITFALLS.md:37-57]
**How to avoid:** Use the fail-closed draft above; role from `request.auth.token.role`; `roleUnchanged()`; `exams` read denied; `submissions` owner-scoped; TODO markers; emulator test as malicious student.
**Warning signs:** Any `if true`/blanket `auth != null`; a rules file that grows without a Phase 5 finalization task.

### Pitfall 3: Credential leakage into the repo
**What goes wrong:** Service-account JSON, real `firebase_options.dart`, or VAPID private key committed; a tempting shortcut since this environment has none.
**Why it happens:** Developers run `flutterfire configure` against a real project and commit generated output; `.env` not gitignored.
**How to avoid:** `.gitignore` for `*serviceAccount*.json`, `.env`, `firebase-debug.log`, `node_modules/`; commit only placeholder values and `.env.example`; use ADC in the claims script; document that the developer supplies credentials locally. [VERIFIED: .planning/PROJECT.md:84,106]
**Warning signs:** Any real project ID / API key / private key in a tracked file.

### Pitfall 4: Toolchain absence mistaken for "scaffold is verified"
**What goes wrong:** Plan claims six-target build matrix green, but Flutter/Dart/Firebase CLI do not exist in this environment (verified: all MISSING; Node 26/npm 12/git 2.55 present).
**Why it happens:** Success criteria are written as if the environment were fully provisioned.
**How to avoid:** Treat scaffold files as source artifacts; include exact developer commands; gate `flutter build`/`flutter pub get`/`firebase emulators:start`/`flutterfire configure` behind a `checkpoint:human-verify` (or CI) task. Do not report builds as passing here.
**Warning signs:** A task with verification "flutter build web succeeds" executed in this environment.

### Pitfall 5: Version drift and invalid pins
**What goes wrong:** Copying project STACK.md pins blindly (`cloud_firestore` 7.1.0, Jitsi 13.2.0) though pub.dev now reports 7.2.0 / 13.3.4; using `latest_version` literal.
**Why it happens:** FlutterFire/Jitsi ship frequently; training/project-research pins go stale within weeks.
**How to avoid:** `flutter pub add` to resolve, caret ranges in `package.json`, re-check registries (done this session), record the resolution date in the docs. [CITED: .planning/research/STACK.md:7]
**Warning signs:** A literal `latest_version`; a pin that predates 2026-11-22 without justification.

### Pitfall 6: Rules deployment conflict
**What goes wrong:** Rules edited in the Firebase console are silently overwritten by a later CLI deploy (or vice versa).
**Why it happens:** Firebase CLI deployment overwrites console rules for that product. [CITED: https://firebase.google.com/docs/cli.md.txt]
**How to avoid:** Make `firestore.rules` the single source of truth; document "do not edit rules in console"; use `firebase deploy --only firestore` only in Phase 5 after finalization.
**Warning signs:** Divergent console and repo rules.

<!-- This phase is greenfield — no Runtime State Inventory section (no rename/refactor/migration), and no Validation Architecture section (`workflow.nyquist_validation` is explicitly `false` in `.planning/config.json`). Security Domain section is included because `security_enforcement` is enabled. -->

## Code Examples

Verified patterns from official sources and project research:

### `firebase.json` scaffold (shape from official CLI reference)
```json
// Source: https://firebase.google.com/docs/cli.md.txt (firebase.json comprehensive example)
{
  "$schema": "https://raw.githubusercontent.com/firebase/firebase-tools/master/schema/firebase-config.json",
  "firestore": {
    "rules": "firestore.rules",
    "indexes": "firestore.indexes.json"
  },
  "functions": [
    {
      "source": "functions",
      "codebase": "default",
      "ignore": ["**/.*", "**/node_modules/**", "**/firebase-debug.log"],
      "predeploy": ["npm --prefix \"$RESOURCE_DIR\" run lint"]
    }
  ],
  "emulators": {
    "auth": { "port": 9099 },
    "functions": { "port": 5001 },
    "firestore": { "port": 8080 },
    "ui": { "enabled": true, "port": 4000 },
    "singleProjectMode": true
  }
}
```
> `.firebaserc` must contain only a **placeholder/demo** project alias — no real project ID. Firebase docs note `.firebaserc` is normally committed for teams but should not be for starter templates [CITED: https://firebase.google.com/docs/cli.md.txt]. `firebase init` re-run overwrites the corresponding `firebase.json` section back to defaults [CITED: same].

### `functions/package.json` (from project research)
```json
// Source: .planning/research/STACK.md:73-86 (versions updated from npm registry this session)
{
  "name": "functions",
  "engines": { "node": "22" },
  "main": "index.js",
  "scripts": { "lint": "eslint .", "serve": "firebase emulators:start --only functions" },
  "dependencies": {
    "firebase-admin": "^14.5.0",
    "firebase-functions": "^7.4.0",
    "express": "^5.0.0",
    "cors": "^2.8.5"
  }
}
```
> If `firebase.json` also declares `functions.runtime`, set it consistently (`nodejs22`) or omit it so `engines.node` is the single source of truth [CITED: .planning/research/STACK.md:88].

### Gen 2 Express skeleton (`functions/index.js`)
```js
// Source: .planning/research/STACK.md:92-110 (skeleton only — no routes until Phase 2)
const { onRequest } = require('firebase-functions/https'); // v7 flat subpath; /v2/https also resolves
const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors({ origin: true }));
app.use(express.json());
// Phase 2: app.use(authMiddleware); then requireRole([...]) on each route group.

// Gen 2 guardrails live here; tune in Phase 2. Region pinned, low memory, capped concurrency.
exports.api = onRequest({ region: 'us-central1', maxInstances: 5, memory: '256MiB' }, app);
```
> `maxInstances`/`memory`/`region` values are the project's chosen guardrails [CITED: .planning/research/STACK.md:109-115]; verify exact option names in the installed `firebase-functions` 7.4.0 types during implementation. Rule of thumb: any write that changes another user's data, sets a role/mark, generates a secret, or sends a notification belongs in this function, not the client [CITED: .planning/research/SUMMARY.md:59].

### Emulator-first command set
```bash
# Source: .planning/research/STACK.md:45,235
firebase emulators:start --only auth,functions,firestore --project demo-educonnect
# Flutter → emulator: 10.0.2.2 (Android emulator) / localhost (web + desktop), via --dart-define API base URL
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Cloud Functions Gen 1 (`firebase-functions/v1`) | Gen 2 (`firebase-functions/https`, Cloud Run) | Ongoing migration; Node 20 decommissioned 2026-10-30 | Gen 2 required; Node 22+ [CITED: .planning/research/STACK.md:24-25] |
| Alerts-only $0 budget | Cloud Run functions spend cap + `maxInstances` + emulator-first | Spend caps in **Preview** as of 2026-11-22 | Delayed enforcement; set below limit; disabling billing is the only hard stop [CITED: https://firebase.google.com/docs/projects/billing/spend-caps] |
| `firebase login:ci` token | Application Default Credentials (`GOOGLE_APPLICATION_CREDENTIALS`) | CLI docs now mark `login:ci` deprecated | Use service-account JSON via ADC in scripts [CITED: https://firebase.google.com/docs/cli.md.txt] |
| Hand-typed Firebase config | `flutterfire configure` generated `firebase_options.dart` | FlutterFire standard | Commit placeholders only |
| `dart:html` / `dart:js_util` for web interop | `package:web` / `dart:js_interop` | Flutter 3.50 deprecates old APIs | Affects Phase 4 Jitsi IFrame, not Phase 1 [CITED: .planning/research/STACK.md:56] |
| Firebase Extensions for critical paths | Own Cloud Functions | Extensions service shuts down 2027-03-31 | Do not use Extensions [CITED: .planning/research/STACK.md:222] |
| Firestore rules v1 semantics | `rules_version = '2'` | Current rules language | Always declare v2 in the draft |

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `flutter create --platforms=web,android,ios,linux,windows,macos .` is the correct flag form. Flutter docs fetched confirm `flutter create <dir>` but the excerpt did not show `--platforms=`; project research uses it [CITED: .planning/research/STACK.md]. [ASSUMED] | Installation / Project Structure | Developer command fails; fallback: run `flutter create` then `flutter create --platforms=<each>` per target |
| A2 | Installing the Flutter SDK in this environment is impractical (large download, no toolchain present) so verification must be a human/CI checkpoint. [ASSUMED] — not probed (no install attempted). | Environment Availability / Pitfall 4 | Planner may choose to install; then builds can be verified locally |
| A3 | A $0 spend-cap budget may not be accepted; assume the smallest positive budget (e.g. $1–$5) with alerts at 50/80/100%. Not verified against console. [ASSUMED] | Open Questions / BILLING contract | Exact console minimum differs; developer adjusts in console |
| A4 | The rules-draft helper structure (top-scope functions, `ownsSubmission(request.resource)` on create) compiles under `rules_version = '2'`. Pattern from official docs, not emulator-compiled here (Firebase CLI absent). [ASSUMED] | Pattern 1 / Code Examples | Syntax error on first emulator load; fix during implementation |
| A5 | Pub.dev publishers (`firebase.google.com`, `jitsi.org`) are as recorded in project research; the pub.dev API endpoint used does not expose publisher fields. [ASSUMED] — see Package Legitimacy Audit | Package Legitimacy Audit | Identity check must be redone from package web pages before install |

## Open Questions

1. **Toolchain strategy for Phase 1 verification**
   - What we know: Flutter, Dart, firebase-tools, Java/Android SDK and Xcode are absent here; Node/npm/git/network are present. Official generators define the canonical scaffold.
   - What's unclear: whether the user expects this environment to install Flutter (heavy) or to receive source artifacts + exact commands with build verification deferred.
   - Recommendation: hand-author/commit the canonical scaffold and manifests, include the exact commands in SETUP.md, and add a `checkpoint:human-verify` task for `flutter pub get`, `flutter analyze`, six `flutter build` targets, and `firebase emulators:start`. Confirm this choice with the user at plan time (ties to A2).

2. **Service-account + project bootstrap depth**
   - What we know: no real credentials; ADC via `GOOGLE_APPLICATION_CREDENTIALS` is the current supported path; `firebase init` creates `firebase.json`/`.firebaserc`; `firebase projects:create` can create a project from CLI.
   - What's unclear: whether SETUP.md should document CLI project creation or console-only creation.
   - Recommendation: console-first instructions (simplest for a fresh project, matches brief) + note CLI alternative; never create real resources in this environment.

3. **How restrictive the rules draft should be**
   - What we know: phase split is draft now, final in Phase 5; deny-student-exam-reads is non-negotiable.
   - What's unclear: whether to include partial membership logic for classes/meetings in the draft.
   - Recommendation: keep the draft minimal and fail-closed with TODOs (as above); do not fake final rules that must be torn out in Phase 5.

4. **Spend-cap budget amount**
   - What we know: docs advise setting slightly below the absolute limit; overages during delay are billed; true stop = disable billing.
   - What's unclear: minimum accepted budget value in console (assumed $1–$5, A3).
   - Recommendation: instruct the operator to configure the smallest allowed positive Cloud Functions spend cap, set low-threshold alerts, and record that the cap is delayed — not a guarantee.

## Environment Availability

> Phase 1 depends on external toolchains even though it only emits source artifacts. Probed 2026-11-22 on this machine.

| Dependency | Required By | Available | Version | Fallback |
|------------|-------------|-----------|---------|----------|
| Flutter SDK | `/app` scaffold, `pub get`, six-target build matrix | ✗ | — | Hand-author canonical scaffold; `checkpoint:human-verify` for all Flutter commands |
| Dart SDK | `flutterfire_cli`, pub tooling | ✗ | — | Comes with Flutter; same checkpoint |
| Firebase CLI (`firebase-tools`) | `firebase init`, emulators, rules validation | ✗ (npm package installable; global binary absent) | npm registry 15.37.0 | Hand-author `firebase.json`/`.firebaserc`; emulator commands documented for developer |
| Java / Android SDK | Android platform build | ✗ | — | CI/human build; not needed to emit scaffold |
| Xcode | iOS/macOS builds | ✗ (Linux host) | — | CI/human; expected unavailable on Linux |
| Node.js | `/functions`, claims script, npm tooling | ✓ | v26.10.0 | — |
| npm | registry verification, dependency install | ✓ | 12.1.0 | — |
| git | commit research/docs | ✓ | 2.55.0 | — |
| Network (pub.dev, firebase docs, npm) | version verification, docs | ✓ (HTTP 200) | — | — |
| ctx7 / Context7 MCP | docs lookup | ✗ | — | Used official docs via WebFetch instead |
| Real Firebase credentials | none in Phase 1 (by design) | ✗ | — | Placeholders + ADC env var; user supplies locally |

**Missing dependencies with no fallback (for this environment):** Flutter/Dart toolchain and Firebase CLI prevent *executing* build/emulator verification here. This does not block producing source artifacts.
**Missing dependencies with fallback:** Android/iOS toolchains (CI/human builds); Context7 (official WebFetch used); credentials (placeholders).
**Note:** Node 26 is newer than the Functions deploy target (22) and satisfies the Firebase CLI's Node ≥18 floor; do not change `engines.node` to 26.

## Security Domain

> Included because `workflow.security_enforcement` is enabled (ASVS level 1, block on high) in `.planning/config.json`. Phase 1 writes no auth/session code, but it establishes the rules draft, claims bootstrap, and credential-handling contract.

### Applicable ASVS Categories (verified against Phase 1 stack)

| ASVS Category | Applies | Standard Control |
|---------------|---------|------------------|
| V2 Authentication | Yes (docs/config only) | Enable Email/Password in console; no client auth code this phase; service account via ADC only |
| V3 Session Management | No | No token/session handling until Phase 3 (`getIdToken(true)`, Riverpod rebuild) |
| V4 Access Control | Yes | `firestore.rules` draft reads `request.auth.token.role`; role immutable to clients; claims set only by Admin SDK script; no client-executable role writes |
| V5 Input Validation | Yes (rules-level) | Rules validate ownership/role; no user-input surfaces in Phase 1 skeleton; `express.json()` in skeleton, RBAC middleware in Phase 2 |
| V6 Cryptography | Yes (key handling) | VAPID key pair generated in Firebase Console — public key to `--dart-define`, private key never committed; service-account JSON gitignored; `crypto.randomBytes` room-name generation is Phase 2, not now |

### Known Threat Patterns for this phase's stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Answer-key exposure via student-readable `exams` doc | Information disclosure / Elevation | `allow read: if false` in draft; sanitized projection in Phase 2; prove via emulator tests in Phase 5 [CITED: .planning/research/PITFALLS.md:65-68] |
| Self-promotion by editing own `users/{uid}.role` | Elevation | `roleUnchanged()` in draft; Admin SDK-only role writes; role read from token claim [CITED: .planning/research/PITFALLS.md:46-48] |
| Credential/secret committed to repo | Information disclosure | `.gitignore` + placeholders + ADC; `.env.example` only [VERIFIED: .planning/PROJECT.md:84,106] |
| Overwrite of legacy claims by `setCustomUserClaims` | Elevation / Repudiation | Merge `(await getUser(uid)).customClaims` before write [CITED: .planning/research/PITFALLS.md:25] |
| Supply-chain via install scripts | Tampering | Gate run: no package has `postinstall`; two SUS packages flagged for human verify before install |
| Rules drift between console and repo | Elevation / Configuration risk | `firestore.rules` as single source of truth; document console-edit prohibition [CITED: https://firebase.google.com/docs/cli.md.txt] |
| Unbounded spend | Denial of wallet | Spend cap (delayed!) + alerts + `maxInstances` + 256 MiB + emulator-first + disable-billing as true stop |

## Sources

### Primary (HIGH-trust project source — authoritative for this project)
- `.planning/PROJECT.md` — brief, schema, constraints, out-of-scope, key decisions (source of truth; quoted with line ranges above).
- `.planning/ROADMAP.md:25-35` — Phase 1 goal, success criteria, research flags.
- `.planning/REQUIREMENTS.md:66,70,142,146` — PLAT-02 and PLAT-06 definitions and phase mapping.
- `.planning/research/STACK.md`, `PITFALLS.md`, `SUMMARY.md` — verified stack versions, platform constraints, pitfall mitigations (2026-11-22).
- `.planning/config.json` — `commit_docs: true`, `nyquist_validation: false`, `security_enforcement: true`.

### Secondary (official docs / registries, fetched or queried 2026-11-22)
- https://firebase.google.com/docs/functions/quotas — Blaze mandatory; Cloud Run functions spend cap governs Cloud Functions; Gen 2 limits; storage charge.
- https://firebase.google.com/docs/projects/billing/firebase-pricing-plans — budget alerts do not cap charges; Blaze auto-upgrade; quota reset cycles.
- https://firebase.google.com/docs/projects/billing/spend-caps — spend caps are Preview, delayed, billed overages, set below limit; Cloud Functions eligible via underlying Cloud Run functions.
- https://firebase.google.com/docs/cli.md.txt — `firebase.json` structure, emulators ports, ADC vs deprecated `login:ci`, rules-deploy overwrite behavior, `.firebaserc` guidance.
- https://firebase.google.com/docs/firestore/security/rules-conditions — rule conditions, `request.auth`, `get()` cost, rules-not-filters, custom functions.
- https://docs.flutter.dev/reference/flutter-cli, https://docs.flutter.dev/reference/create-new-app — `flutter create`/`build`/`analyze`/`test`/`doctor`; naming convention.
- npm registry (`npm view`, package-legitimacy seam) and pub.dev API — versions, publish dates, postinstall scripts, download counts.
- Confidence seam (`classify-confidence`): websearch = LOW, official-docs = LOW, context7 = MEDIUM (MCP/CLI unavailable this session). Accordingly this research claims **no HIGH tier for web-derived facts**; HIGH is reserved for direct quotes of project source files.

### Tertiary (LOW confidence — carried from project research, validate in implementation)
- Community-derived patterns (iOS PWA push, server-time exam timers) are out of Phase 1 scope; noted only in A4 and later-phase references.

## Metadata

**Research scope:**
- Core technology: Flutter 3.50 scaffold, Firebase Gen 2 / Blaze, Firestore rules draft, custom claims.
- Ecosystem: npm packages for `/functions`, pub.dev packages for `/app`, Firebase CLI + emulators.
- Patterns: fail-closed draft rules, ADC claims script, generated scaffolding, spend-cap contract.
- Pitfalls: billing honesty, credential leakage, rules draft safety, toolchain absence, version drift.

**Confidence breakdown:**
- Standard stack: MEDIUM — versions verified on registries today; publisher identity only CITED from project research; websearch seam rates LOW.
- Architecture: MEDIUM — official Firebase/Flutter docs plus authoritative project research; greenfield, no code to validate against.
- Pitfalls: MEDIUM-to-HIGH for billing — three separate official Firebase pages fetched and cross-checked this session; other pitfalls from project research.
- Code examples: MEDIUM — `firebase.json` shape and CLI facts from official docs; rules/claims patterns from project research, not emulator-compiled here.

**Research date:** 2026-11-22
**Valid until:** 2026-12-07 (14 days — FlutterFire/Jitsi versions and Firebase billing UI change fast; re-verify before execution)
</metadata>

---

*Phase: 01-project-structure-firebase-foundation*
*Research completed: 2026-11-22*
*Ready for planning: yes*
