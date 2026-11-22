<!-- GSD:project-start source:PROJECT.md -->

## Project

**EduConnect**

EduConnect is a cross-platform Ed-Tech application built from a single Flutter codebase that runs on Web (responsive, installable PWA), Android (APK/AAB), iOS, Linux desktop, Windows, and macOS desktop. It serves three roles — Admin, Teacher, and Student — with Role-Based Access Control enforced by Firebase custom claims, in Firestore Security Rules, and in every Cloud Function. Teachers schedule embedded Jitsi Meet live classes and publish MCQ exams; students join classes and take timed exams inside the app; admins manage users, classes, batches, and digital product assignments. All notifications are push-based via FCM, and all infrastructure stays inside free-tier limits.

**Core Value:** A teacher can run a live class and an exam for their students, and every student can join and be graded, on any device, without the platform costing a cent to operate.

### Constraints

- **Tech stack**: Flutter (single codebase, all 6 targets) + Riverpod + Material 3; Node.js Firebase Cloud Functions (Gen 2) with Express-style routing; Firebase Auth, Firestore, FCM; Jitsi Meet via `jitsi_meet_flutter_sdk`.
- **Infrastructure cost**: Free-tier-only — no paid services. Cloud Functions Gen 2 requires the Blaze (pay-as-you-go) plan with a billing account; decision is to enable Blaze with a $0 budget alert and stay inside the free monthly quota. This must be documented honestly in Phase 0.
- **Security**: Custom-claims RBAC verified in Firestore Rules AND in every Cloud Function. Exam access, timing, and grading must be server-enforced; the client is never authoritative. Room names must be generated server-side and hard to guess.
- **Privacy/data**: No video recording or storage anywhere server-side.
- **Firebase environment**: Fresh project. Phase 0 delivers setup steps, placeholder config, VAPID key generation steps, service-account JSON handling guidance, and a custom-claims setup script; no real credentials are available in this environment.
- **Desktop limitations**: Desktop platforms cannot receive native FCM; fallback must be real (Firestore listeners + local notifications) and the limitation documented.

<!-- GSD:project-end -->

<!-- GSD:stack-start source:research/STACK.md -->

## Technology Stack

## Recommended Stack

### Core Technologies

| Technology | Version (verified 2026-11-22) | Purpose | Why Recommended |
|------------|-------------------------------|---------|-----------------|
| Flutter SDK (stable) | **3.50.0** (Dart **3.14.0**) | Single codebase → Web, Android, iOS, Linux, Windows, macOS | Latest stable; only channel suitable for production. 3.50 defaults Android to AGP 9.3.1 / Gradle 9.5.0 / compileSdk 36 / minSdk 24, aligns with the native minimums of Jitsi SDK and flutter_local_notifications. (Confidence MEDIUM — Flutter blog + release notes + 3 trackers agree) |
| Dart language | **3.14** (ships with Flutter 3.50) | Language/runtime | Required by the newest Riverpod (min Dart 3.12) and flutter_local_notifications 23.x (min Dart 3.12). |
| Riverpod | **flutter_riverpod / riverpod 3.5.0** (hooks_riverpod 3.5.0 optional) | State management, dependency injection, auth/async state | Locked by project. Riverpod 3 stable since 2025-09; handles loading/error states natively, is testable without `BuildContext`, and covers all 6 targets. Use `flutter_riverpod` only; add `hooks_riverpod` only if you want `useTextEditingController`-style hooks. |
| Firebase Core (FlutterFire) | **firebase_core 5.2.0** | Firebase app init, native/JS SDK pinning via BoM | Required bootstrap for every other Firebase plugin; verified publisher `firebase.google.com`. |
| Firebase Auth | **firebase_auth 7.1.0** | Email/Password sign-in (locked decision) | Email/password is free to 50K MAU; `firebase_auth` is the only official Flutter Auth plugin and supports Web + desktop (macOS/Windows β). |
| Cloud Firestore | **cloud_firestore 7.1.0** | `users`, `classes`, `meetings`, `exams`, `submissions`; real-time listeners | Real-time listeners give us the desktop push fallback and the monitoring dashboard for free; 50K reads/20K writes per day free quota is ample at this scale. |
| Firebase Cloud Messaging | **firebase_messaging 17.1.0** | Push on Web/Android/iOS; token capture into `fcm_tokens` | Free, unlimited; only official FCM plugin. Web path needs VAPID + service worker (see wiring below). |
| Firebase Cloud Functions (Gen 2) | **firebase-functions 7.4.0**, **firebase-admin 14.5.0**, **firebase-tools ≥15.x** | All backend routes, RBAC middleware, FCM send, auto-grading | Gen 2 runs on Cloud Run: concurrency up to 1000/instance, 60-min HTTP timeout, scales to zero, and is the only supported generation going forward. `firebase-admin` 14 requires Node ≥22. |
| Node.js runtime (Functions) | **Node.js 22** (safe default); **Node.js 24** acceptable (Gen 2 only) | Functions runtime | Node 20 was decommissioned 2026-10-30; Node 18 deprecated. Node 22 is fully documented by Firebase and supported through 2027-10-31 on Gen 1 / 2028-10-31 on Gen 2; Node 24 (Gen 2 only, to 2028-10-31, needs firebase-tools ≥14.26.0) is the longer-lived option. Pick 22 for least surprises, 24 for longevity once CLI is confirmed current. |
| Express (in Functions) | **express 5.x** + `cors` | Express-style routing inside `onRequest(app)` | Firebase's own docs show passing a full Express app to `onRequest()`; one deployed function hosts all Admin/Teacher/Student/Meetings/Exams routes, which is exactly the "no separate server hosting" requirement. |
| Jitsi (Android/iOS) | **jitsi_meet_flutter_sdk 13.2.0** (verified publisher `jitsi.org`; GitHub main shows 13.3.4) | Embedded live classes on mobile | Official Jitsi-maintained SDK; full in-app meeting UX (screen share, chat, moderator controls). Requires Flutter ≥3.38, Android minSdk 24–26 / compileSdk 35+, iOS 15.1+. **Does NOT support Web** — see critical finding below. |

### Supporting Libraries

| Library | Version (verified) | Purpose | When to Use |
|---------|--------------------|---------|-------------|
| flutter_local_notifications | **23.0.3** (23.x line) | Desktop push fallback + web foreground local toast | Required for Linux/Windows/macOS (no native FCM). 23.x supports all 6 targets; note it bumps min Flutter to 3.44, Android compileSdk 37 / AGP 9.1.1 — fine on Flutter 3.50. |
| webview_flutter | **4.14.1** | macOS desktop Jitsi embed (and Android/iOS fallback) | Use only on macOS (10.15+), Android (SDK 24+), iOS (13+). **Not available on Web/Linux/Windows** — those platforms must launch the Jitsi room externally (`url_launcher`). |
| url_launcher | latest stable (`flutter pub add url_launcher`) | Open `https://meet.jit.si/<room>` externally | Web (iframe alternative), Linux, Windows fallback Jitsi join path. |
| firebase_options.dart (flutterfire_cli) | `flutterfire configure` generated | Per-platform config placeholders | Phase 0: generate from a *dummy* project or hand-write placeholders; never commit real credentials. |
| firebase_emulator_suite (firebase-tools) | bundled with firebase-tools | Local Auth + Firestore + Functions testing at $0 | Mandatory for development: keeps you inside the $0 budget cap by avoiding live deploys. |

### Development Tools

| Tool | Purpose | Notes |
|------|---------|-------|
| Firebase CLI (`firebase-tools`) | Deploy Functions, manage projects, run emulators | Install `npm i -g firebase-tools`. Use `--project <demo-id>` with emulators. |
| FlutterFire CLI | Generate `lib/firebase_options.dart` | `dart pub global activate flutterfire_cli`; add `~/.pub-cache/bin` to PATH. |
| Firebase Local Emulator Suite | Auth/Functions/Firestore local dev | `firebase emulators:start --only auth,functions,firestore`; no Blaze spend. |
| Flutter DevTools + Riverpod Inspector | Provider graph debugging | Riverpod 3 ships a devtool extension. |
| Firebase Console budget alerts + Cloud Run `maxInstances` | Cost guardrail | Budget alerts alone are NOT a hard cap — see billing section. |

## Critical Finding: Jitsi on Web (brief needs correction)

- **Android / iOS:** embed via `jitsi_meet_flutter_sdk` (`JitsiMeet().join(JitsiMeetConferenceOptions(room: jitsiRoomName, ...))`). This is the real native SDK with moderator/chat/screen-share features.
- **Web:** render the Jitsi room as an **iframe using Jitsi's iframe API** (`https://meet.jit.si/<room>` with the `external_api.js` script) inside the Flutter web page via `dart:js_interop` / `package:web` (Flutter 3.50 deprecates `dart:html`/`dart:js_util`), or simply launch the room via `url_launcher`. Because `webview_flutter` does not support Web, an iframe (not a WebView widget) is the only in-app option on the web target.
- **macOS desktop:** `webview_flutter` can embed `meet.jit.si/<room>`.
- **Linux / Windows desktop:** external launch only (`url_launcher`), documented honestly.
- **All platforms:** the server still generates the hard-to-guess `jitsi_room_name` and saves it to Firestore; zero video is recorded/stored server-side. Public `meet.jit.si` requires **no API key and no JWT** for basic rooms — keep authentication off the Jitsi side and rely on the unguessable room name as the access control (document this as a deliberate trade-off).

## Cloud Functions Gen 2: runtime + Express wiring

- Node 20 is **decommissioned** (cannot deploy) — do not use.
- Node 18 is deprecated — do not use.
- **Node 22** — recommended default; fully supported by Firebase docs and `firebase-admin` 14.
- **Node 24** — valid for Gen 2 only (supported to 2028-10-31), requires `firebase-tools ≥14.26.0`. Firebase's own docs lagged in listing it at research time; use only after confirming your CLI version.
- Gen 2 HTTP functions are Cloud Run functions; `onRequest(app)` mounts the whole Express app under the function name prefix (`.../api/...`).
- Enforce RBAC twice: Firestore Security Rules (custom claims) **and** `requireRole` middleware in every route. Exam start/duration and auto-grading must be computed from server time (`admin.firestore.FieldValue.serverTimestamp()` / `Date.now()` on the server), never from client input.
- Use `admin.messaging().sendEachForMulticast()` for FCM and prune tokens that return `410 Gone` / `messaging/registration-token-not-registered` from each user's `fcm_tokens` array.
- Keep functions **region-pinned** and **low-memory** (256 MiB) to stay inside free GB-seconds.

## FCM Web: VAPID + service worker + PWA wiring (exact path)

## Installation

# Flutter packages — prefer `flutter pub add` to auto-resolve current compatible versions

# optional: flutter pub add hooks_riverpod

# Firebase CLI + Functions

# Dev / codegen

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| Riverpod 3 | BLoC / Cubit, `provider`, `get_it`+`injectable` | Only if team already has deep BLoC investment; Riverpod is locked by the brief and needs less boilerplate for auth/async state. |
| Gen 2 Functions + Express | Gen 1 Functions, standalone Cloud Run/NestJS server, callable-only functions | Gen 1 is legacy (Node 20 decommission, no concurrency). A separate server violates "no separate server hosting" and adds cost. Callable functions are fine for app-internal calls but awkward for arbitrary REST routing/webhooks. |
| Node 22 / 24 | Node 20/18 | Decommissioned/deprecated — never for a new project. |
| `jitsi_meet_flutter_sdk` (mobile) + iframe/webview/external (web/desktop) | `jitsi_meet_wrapper` (unmaintained), older `jitsi_meet` package, livekit/agora (paid beyond free tier) | Only the official SDK is Jitsi-maintained; third-party wrappers lag native SDKs. Paid CPaaS violates the free-tier constraint. |
| Firestore real-time listeners for desktop notifications | Local polling / email | Email is explicitly out of scope; polling wastes battery/quota. |
| Firebase Hosting for the PWA build (recommended addition) | Netlify/Vercel/GitHub Pages | All are free, but Firebase Hosting keeps one console, one domain, and has free 10 GB storage / 360 MB-day transfer. GitHub Pages works if you want zero Firebase coupling for the static shell. |

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| Cloud Functions **Gen 1** (`firebase-functions/v1`) | Legacy runtime; Node 20 decommissioned 2026-10-30, Node 18 deprecated, no request concurrency, being pushed to migrate | Gen 2 (`firebase-functions/https` or `/v2/https`) |
| **Node 18 / Node 20** for Functions | Deprecated / decommissioned — deploys fail | Node 22 (or 24 for Gen 2) |
| `firebase-functions` **v3 or older** / `firebase-admin` **≤13** | Missing Gen 2 APIs; `firebase-admin` 14 requires Node ≥22 anyway | `firebase-functions ^7.4`, `firebase-admin ^14.5` |
| `firebase_auth: latest_version` or guessing pins | `latest_version` is not a valid constraint; stale training-data pins break `pub get` | `flutter pub add` and verify on pub.dev |
| **`jitsi_meet_flutter_sdk` on Web** | Package explicitly lists Web ❌ | Jitsi iframe API or `url_launcher` on Web |
| `webview_flutter` on Web / Linux / Windows | Package supports only Android/iOS/macOS | iframe (Web), external launch (Linux/Windows) |
| **Self-hosted Jitsi / JaaS paid plan / any video recording** | Setup + hosting cost; video persistence explicitly out of scope | Public `meet.jit.si`, P2P, zero server-side video |
| Firebase **Realtime Database** | Second database adds complexity; Firestore already covers schema + listeners | Firestore |
| Client-side authoritative exam timing/grading | Client clock and code are untrusted; violates requirement | Server-enforced window in a Cloud Function using server time |
| Legacy FCM server key / deprecated registration-token APIs; storing raw push endpoints | Deprecated by Firebase; FIDs are the supported model, dead tokens must be pruned | Firebase Installation IDs, `sendEachForMulticast()`, prune `410 Gone` |
| Old `firebasejs` v7/v8 `gstatic` URLs copied from 2022-era tutorials in `firebase-messaging-sw.js` | Outdated compat SDK; breaks with current Firebase config | Pin a current `firebasejs` compat version |
| Firebase **Extensions** for critical paths | Extensions service shuts down 2027-03-31; most run on Gen 1 | Own Cloud Functions |
| Provider / global singletons for auth state | Loses testability and lifecycle handling; project locked to Riverpod | Riverpod providers |
| Treating a **GCP budget alert as a spend cap** | A budget does not stop usage; only alerts | `maxInstances`, budget alerts, and (last resort) disabling billing |

## Stack Patterns by Variant

- VAPID public key is a runtime `--dart-define`, never a committed constant; service worker config placeholders are filled by Phase 0 setup script.
- Use `onMessage` for foreground and `firebase-messaging-sw.js` for background; test in an HTTPS context.
- Use the emulator suite exclusively; point the Flutter app at `10.0.2.2` (Android emulator) / `localhost` for desktop/web via a `--dart-define` API base URL. This is the primary mechanism for honoring the $0 budget.
- Set `isModerator: true` in `JitsiMeetConferenceOptions` on Android/iOS; on Web, iframe API `executeCommand` supplies equivalent controls. Document that `meet.jit.si` public rooms have no JWT auth — room-name secrecy is the control.
- No native FCM; rely on Firestore listeners + `flutter_local_notifications` (works only while app is open).
- Jitsi: webview embed on macOS, external launch on Linux/Windows.

## Version Compatibility

| Package | Compatible With | Notes |
|---------|-----------------|-------|
| Flutter 3.50.0 / Dart 3.14.0 | all recommended packages | 3.50 is new (2026-11-11); if a plugin shows issues, drop to 3.47.9 (Dart 3.13.7) — but check Jitsi's `>=3.38` and local-notifications 23.x's `>=3.44` floors. |
| firebase_core 5.2.0, firebase_auth 7.1.0, cloud_firestore 7.1.0, firebase_messaging 17.1.0 | each other | FlutterFire packages cross-depend on matching platform interfaces; upgrade them as a set via `flutter pub add`. Firebase BoM 4.11.0 (Mar 2026) pins native Android/Apple/JS SDKs. |
| riverpod / flutter_riverpod / hooks_riverpod 3.5.0 | Dart ≥3.12 | Keep all three on the same version if more than one is used. |
| jitsi_meet_flutter_sdk 13.2.0 | Flutter ≥3.38, Android minSdk 24–26 / compileSdk 35+, iOS 15.1+ | README and GitHub main disagree on exact minSdk (24 vs 26) — set **26** to be safe. Web unsupported. |
| flutter_local_notifications 23.x | Flutter ≥3.44, Dart ≥3.12, Android compileSdk 37 / AGP 9.1.1 | Aligns with Flutter 3.50 defaults; if staying on 3.47, use the 22.x line instead. |
| webview_flutter 4.14.1 | Android SDK 24+, iOS 13+, macOS 10.15+ | No Web/Linux/Windows. |
| firebase-functions 7.x + firebase-admin 14.x | Node 22 or 24 | `firebase-admin` 14 refuses Node <22. Use `firebase-functions ^7.4.0`. |

## Billing / Free-Tier Reality (must be documented in Phase 0)

- **Cloud Functions Gen 2 requires the Blaze (pay-as-you-go) plan and a billing account.** Spark cannot run Functions at all. The locked decision (Blaze + $0 budget) is correct but must be explained honestly: Blaze has **no hard spend cap by default**.
- **No-cost quota retained on Blaze (per project, current 2026-11-22):** Functions 2M invocations/month, 400K GB-seconds, 200K CPU-seconds, 5 GB egress; Cloud Build 120 min/day; Artifact Registry 500 MB; Firestore 50K reads + 20K writes + 20K deletes **per day** (resets ~midnight PT, does not roll over), 1 GiB stored; Auth 50K MAU (email/password); FCM free; Hosting 10 GB stored / 360 MB/day transfer.
- **A Google Cloud budget/alert is not a hard cap** — it only notifies. Real guardrails: set `maxInstances` (e.g. 3–5) on every function, keep memory at 256 MiB, use the emulator for all development, set budget alerts at $0/$1, and (true stop) be prepared to disable billing. Note that exceeding 500 MB of function container storage incurs small Artifact Registry charges.
- **Cost driver to watch:** Firestore reads (real-time listeners bill a read on each update) and security-rule `get()` lookups. Paginate and cache; keep the `notifications` fan-out writes bounded.

## Sources

- Flutter 3.50 / Dart 3.14 announcement and release notes — flutter.dev/blog/whats-new-in-flutter-3-50, docs.flutter.dev/release/release-notes, dart.dev/blog/announcing-dart-3-14 (published 2026-11-11; MEDIUM).
- `firebase_core` 5.2.0, `firebase_auth` 7.1.0, `cloud_firestore` 7.1.0, `firebase_messaging` 17.1.0 — pub.dev package/versions pages, publisher `firebase.google.com` (fetched 2026-11-22; MEDIUM).
- Riverpod 3.5.0 — pub.dev `riverpod`, `flutter_riverpod`, `hooks_riverpod` version pages + changelog (2026-11-06; MEDIUM).
- `jitsi_meet_flutter_sdk` 13.2.0 + platform support — pub.dev package/versions/changelog and jitsi.github.io/handbook Flutter SDK page (MEDIUM).
- `flutter_local_notifications` 23.0.3 and `webview_flutter` 4.14.1 — pub.dev package/version pages (MEDIUM).
- Functions Gen 2 Node runtimes, Express `onRequest(app)`, and billing FAQ — firebase.google.com/docs/functions/{manage-functions,http-events,faq-and-troubleshooting}, Cloud Run functions release notes (2026-11; MEDIUM).
- FCM web VAPID + `firebase-messaging-sw.js` — firebase.google.com/docs/cloud-messaging/{web,flutter}/get-started and firebase.flutter.dev/docs/messaging/usage (2026-11; MEDIUM).
- Blaze no-cost quotas / budget-not-a-cap — firebase.google.com/pricing and firebase.google.com/docs/projects/billing/firebase-pricing-plans (2026-11; MEDIUM).

<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->

## Conventions

Conventions not yet established. Will populate as patterns emerge during development.
<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->

## Architecture

Architecture not yet mapped. Follow existing patterns found in the codebase.
<!-- GSD:architecture-end -->

<!-- GSD:skills-start source:skills/ -->

## Project Skills

No project skills found. Add skills to any of: `.claude/skills/`, `.agents/skills/`, `.cursor/skills/`, `.github/skills/`, or `.codex/skills/` with a `SKILL.md` index file.
<!-- GSD:skills-end -->

<!-- GSD:workflow-start source:GSD defaults -->

## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:
- `/gsd-fast` for a trivial task inline, with no subagents and no PLAN.md
- `/gsd-quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd-debug` for investigation and bug fixing
- `/gsd-execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->

<!-- GSD:profile-start -->

## Developer Profile

> Profile not yet configured. Run `/gsd-profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.
<!-- GSD:profile-end -->
