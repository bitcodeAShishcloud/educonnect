# Stack Research

**Domain:** Cross-platform (6-target) Flutter Ed-Tech app + Firebase Gen 2 serverless backend, free-tier-first
**Researched:** 2026-11-22
**Confidence:** MEDIUM (cross-referenced live WebSearch + direct pub.dev/Firebase docs fetches; no Context7 MCP available in this runtime, so the classify-confidence seam rates websearch findings MEDIUM. Version numbers below were read directly from official package pages on 2026-11-22 and are as current as this date.)

> **Version policy for downstream phases:** every pin below was verified on 2026-11-22. Flutter/Dart and FlutterFire ship ~monthly. Use `flutter pub add <pkg>` (which resolves the latest compatible version) rather than hand-typing a stale caret pin, and re-check pub.dev at Phase 1. Do **not** use `latest_version` as a literal string — it is not a valid version constraint.

---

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
| firebase_options.dart (flutterfire_cli) | `flutterfire configure` generated | Per-platform config placeholders | Phase 1: generate from a *dummy* project or hand-write placeholders; never commit real credentials. |
| firebase_emulator_suite (firebase-tools) | bundled with firebase-tools | Local Auth + Firestore + Functions testing at $0 | Mandatory for development: keeps you inside the $0 budget cap by avoiding live deploys. |

### Development Tools

| Tool | Purpose | Notes |
|------|---------|-------|
| Firebase CLI (`firebase-tools`) | Deploy Functions, manage projects, run emulators | Install `npm i -g firebase-tools`. Use `--project <demo-id>` with emulators. |
| FlutterFire CLI | Generate `lib/firebase_options.dart` | `dart pub global activate flutterfire_cli`; add `~/.pub-cache/bin` to PATH. |
| Firebase Local Emulator Suite | Auth/Functions/Firestore local dev | `firebase emulators:start --only auth,functions,firestore`; no Blaze spend. |
| Flutter DevTools + Riverpod Inspector | Provider graph debugging | Riverpod 3 ships a devtool extension. |
| Firebase Console budget alerts + Cloud Run `maxInstances` | Cost guardrail | Budget alerts alone are NOT a hard cap — see billing section. |

---

## Critical Finding: Jitsi on Web (brief needs correction)

The brief says "`jitsi_meet_flutter_sdk` on Android/iOS/**Web**". **This is not possible with that package** — its own README lists Web as ❌ (Android ✅ API 24–26+, iOS ✅ 15.1+ only). The recommended, honest implementation:

- **Android / iOS:** embed via `jitsi_meet_flutter_sdk` (`JitsiMeet().join(JitsiMeetConferenceOptions(room: jitsiRoomName, ...))`). This is the real native SDK with moderator/chat/screen-share features.
- **Web:** render the Jitsi room as an **iframe using Jitsi's iframe API** (`https://meet.jit.si/<room>` with the `external_api.js` script) inside the Flutter web page via `dart:js_interop` / `package:web` (Flutter 3.50 deprecates `dart:html`/`dart:js_util`), or simply launch the room via `url_launcher`. Because `webview_flutter` does not support Web, an iframe (not a WebView widget) is the only in-app option on the web target.
- **macOS desktop:** `webview_flutter` can embed `meet.jit.si/<room>`.
- **Linux / Windows desktop:** external launch only (`url_launcher`), documented honestly.
- **All platforms:** the server still generates the hard-to-guess `jitsi_room_name` and saves it to Firestore; zero video is recorded/stored server-side. Public `meet.jit.si` requires **no API key and no JWT** for basic rooms — keep authentication off the Jitsi side and rely on the unguessable room name as the access control (document this as a deliberate trade-off).

---

## Cloud Functions Gen 2: runtime + Express wiring

**Runtime selection (as of 2026-11-22):**
- Node 20 is **decommissioned** (cannot deploy) — do not use.
- Node 18 is deprecated — do not use.
- **Node 22** — recommended default; fully supported by Firebase docs and `firebase-admin` 14.
- **Node 24** — valid for Gen 2 only (supported to 2028-10-31), requires `firebase-tools ≥14.26.0`. Firebase's own docs lagged in listing it at research time; use only after confirming your CLI version.

Set exactly one major version as a string (a range like `>=22` is rejected by the CLI):

```json
// functions/package.json
{
  "name": "functions",
  "engines": { "node": "22" },
  "main": "lib/index.js",
  "dependencies": {
    "firebase-admin": "^14.5.0",
    "firebase-functions": "^7.4.0",
    "express": "^5.0.0",
    "cors": "^2.8.5"
  }
}
```

If `firebase.json` contains a `functions.runtime` key it overrides `package.json` — set it to `nodejs22` (or `nodejs24`) consistently in one place only.

**Express integration (one function, all routes):**

```js
// functions/index.js (CommonJS shown; ESM with "type":"module" also supported)
const { onRequest } = require('firebase-functions/https'); // v7 flat subpath; 'firebase-functions/v2/https' also resolves
const { logger } = require('firebase-functions');
const express = require('express');
const cors = require('cors');
const { authMiddleware, requireRole } = require('./middleware/rbac');

const app = express();
app.use(cors({ origin: true }));
app.use(express.json());
app.use(authMiddleware); // verify Firebase ID token from Authorization: Bearer <token>

app.get('/api/classes', requireRole(['admin','teacher','student']), listClasses);
app.post('/api/meetings', requireRole(['teacher','admin']), createMeeting);   // generates jitsi_room_name server-side
app.post('/api/exams/:id/submit', requireRole(['student']), submitExam);      // server-enforced window + auto-grade

exports.api = onRequest({ region: 'us-central1', maxInstances: 5 }, app);
```

- Gen 2 HTTP functions are Cloud Run functions; `onRequest(app)` mounts the whole Express app under the function name prefix (`.../api/...`).
- Enforce RBAC twice: Firestore Security Rules (custom claims) **and** `requireRole` middleware in every route. Exam start/duration and auto-grading must be computed from server time (`admin.firestore.FieldValue.serverTimestamp()` / `Date.now()` on the server), never from client input.
- Use `admin.messaging().sendEachForMulticast()` for FCM and prune tokens that return `410 Gone` / `messaging/registration-token-not-registered` from each user's `fcm_tokens` array.
- Keep functions **region-pinned** and **low-memory** (256 MiB) to stay inside free GB-seconds.

---

## FCM Web: VAPID + service worker + PWA wiring (exact path)

1. **Generate VAPID keys** (Phase 1, user does this in their own fresh project): Firebase Console → **Settings (gear) → General → Cloud Messaging → Web configuration → Web Push certificates → Generate key pair**. Copy the **public** key (base64url string). Store only a placeholder in the repo.
2. **Request permission + token** on web only (do on login, in response to a user gesture — browsers silently/block deny otherwise):

```dart
final messaging = FirebaseMessaging.instance;
await messaging.requestPermission(); // user gesture required on web
String? token;
if (DefaultFirebaseOptions.currentPlatform == DefaultFirebaseOptions.web) {
  token = await messaging.getToken(vapidKey: const String.fromEnvironment('VAPID_PUBLIC_KEY'));
} else {
  token = await messaging.getToken();
}
// append token to users/{uid}.fcm_tokens (FieldValue.arrayUnion), remove on logout (arrayRemove)
FirebaseMessaging.onMessage.listen(_showForegroundToast); // local toast via flutter_local_notifications
```

   - Also register `onRegistered`/`onTokenRefresh` listeners so rotated Firebase Installation IDs are re-saved; prune dead tokens server-side.
3. **`web/firebase-messaging-sw.js`** (background delivery). Use the Firebase **compat** SDK via `importScripts` (modular JS can't be loaded this way), with a pinned current version — verify the latest `firebasejs` version at install time; the Firebase codelab uses an old `9.6.10`, do not copy that literal:

```js
importScripts('https://www.gstatic.com/firebasejs/<PINNED_VERSION>/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/<PINNED_VERSION>/firebase-messaging-compat.js');
const firebaseConfig = { /* placeholders: apiKey, authDomain, projectId, messagingSenderId, appId */ };
firebase.initializeApp(firebaseConfig);
const messaging = firebase.messaging();
messaging.onBackgroundMessage((payload) => {
  self.registration.showNotification(payload.notification.title, {
    body: payload.notification.body,
    data: payload.data,
  });
});
self.addEventListener('notificationclick', (event) => { /* focus/open app route */ });
```

4. **Register the service worker** in `web/index.html`. Flutter's default `flutter_service_worker.js` registration must be removed/commented so it does not fight the FCM worker:

```html
<script>
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () =>
    navigator.serviceWorker.register('/firebase-messaging-sw.js'));
}
</script>
```

5. **PWA installability:** `web/manifest.json` with `name`, `short_name`, `start_url`, `display: standalone`, `background_color`, `theme_color`, and icons (192/512 PNG). For iOS 16.4+ Add-to-Home-Screen push, the app must be installed to the home screen **before** requesting permission; include `apple-touch-icon` in `index.html`. PWA requires HTTPS (or localhost) — a secure context is non-negotiable for the Push API.
6. **Desktop fallback:** Firestore real-time listeners on `users/{uid}` (watch a `notifications` subcollection or `fcm`-style events collection) → show `flutter_local_notifications` when a new event arrives. Document honestly: this only works while the app is running; it is not true OS-level push.

---

## Installation

```bash
# Flutter packages — prefer `flutter pub add` to auto-resolve current compatible versions
cd app
flutter pub add flutter_riverpod firebase_core firebase_auth cloud_firestore firebase_messaging \
  flutter_local_notifications jitsi_meet_flutter_sdk url_launcher
# optional: flutter pub add hooks_riverpod
flutter pub get

# Firebase CLI + Functions
npm install -g firebase-tools
cd functions
npm init -y
npm install firebase-admin@^14.5.0 firebase-functions@^7.4.0 express@^5.0.0 cors@^2.8.5

# Dev / codegen
dart pub global activate flutterfire_cli
flutterfire configure     # placeholder project in this environment
```

---

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| Riverpod 3 | BLoC / Cubit, `provider`, `get_it`+`injectable` | Only if team already has deep BLoC investment; Riverpod is locked by the brief and needs less boilerplate for auth/async state. |
| Gen 2 Functions + Express | Gen 1 Functions, standalone Cloud Run/NestJS server, callable-only functions | Gen 1 is legacy (Node 20 decommission, no concurrency). A separate server violates "no separate server hosting" and adds cost. Callable functions are fine for app-internal calls but awkward for arbitrary REST routing/webhooks. |
| Node 22 / 24 | Node 20/18 | Decommissioned/deprecated — never for a new project. |
| `jitsi_meet_flutter_sdk` (mobile) + iframe/webview/external (web/desktop) | `jitsi_meet_wrapper` (unmaintained), older `jitsi_meet` package, livekit/agora (paid beyond free tier) | Only the official SDK is Jitsi-maintained; third-party wrappers lag native SDKs. Paid CPaaS violates the free-tier constraint. |
| Firestore real-time listeners for desktop notifications | Local polling / email | Email is explicitly out of scope; polling wastes battery/quota. |
| Firebase Hosting for the PWA build (recommended addition) | Netlify/Vercel/GitHub Pages | All are free, but Firebase Hosting keeps one console, one domain, and has free 10 GB storage / 360 MB-day transfer. GitHub Pages works if you want zero Firebase coupling for the static shell. |

---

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

---

## Stack Patterns by Variant

**If targeting Web push specifically:**
- VAPID public key is a runtime `--dart-define`, never a committed constant; service worker config placeholders are filled by Phase 1 setup script.
- Use `onMessage` for foreground and `firebase-messaging-sw.js` for background; test in an HTTPS context.

**If running Functions locally during any phase:**
- Use the emulator suite exclusively; point the Flutter app at `10.0.2.2` (Android emulator) / `localhost` for desktop/web via a `--dart-define` API base URL. This is the primary mechanism for honoring the $0 budget.

**If Jitsi moderator controls are needed (teacher):**
- Set `isModerator: true` in `JitsiMeetConferenceOptions` on Android/iOS; on Web, iframe API `executeCommand` supplies equivalent controls. Document that `meet.jit.si` public rooms have no JWT auth — room-name secrecy is the control.

**If target platform is desktop (Linux/Windows/macOS):**
- No native FCM; rely on Firestore listeners + `flutter_local_notifications` (works only while app is open).
- Jitsi: webview embed on macOS, external launch on Linux/Windows.

---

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

---

## Billing / Free-Tier Reality (must be documented in Phase 1)

- **Cloud Functions Gen 2 requires the Blaze (pay-as-you-go) plan and a billing account.** Spark cannot run Functions at all. The locked decision (Blaze + $0 budget) is correct but must be explained honestly: Blaze has **no hard spend cap by default**.
- **No-cost quota retained on Blaze (per project, current 2026-11-22):** Functions 2M invocations/month, 400K GB-seconds, 200K CPU-seconds, 5 GB egress; Cloud Build 120 min/day; Artifact Registry 500 MB; Firestore 50K reads + 20K writes + 20K deletes **per day** (resets ~midnight PT, does not roll over), 1 GiB stored; Auth 50K MAU (email/password); FCM free; Hosting 10 GB stored / 360 MB/day transfer.
- **A Google Cloud budget/alert is not a hard cap** — it only notifies. Real guardrails: set `maxInstances` (e.g. 3–5) on every function, keep memory at 256 MiB, use the emulator for all development, set budget alerts at $0/$1, and (true stop) be prepared to disable billing. Note that exceeding 500 MB of function container storage incurs small Artifact Registry charges.
- **Cost driver to watch:** Firestore reads (real-time listeners bill a read on each update) and security-rule `get()` lookups. Paginate and cache; keep the `notifications` fan-out writes bounded.

---

## Sources

- Flutter 3.50 / Dart 3.14 announcement and release notes — flutter.dev/blog/whats-new-in-flutter-3-50, docs.flutter.dev/release/release-notes, dart.dev/blog/announcing-dart-3-14 (published 2026-11-11; MEDIUM).
- `firebase_core` 5.2.0, `firebase_auth` 7.1.0, `cloud_firestore` 7.1.0, `firebase_messaging` 17.1.0 — pub.dev package/versions pages, publisher `firebase.google.com` (fetched 2026-11-22; MEDIUM).
- Riverpod 3.5.0 — pub.dev `riverpod`, `flutter_riverpod`, `hooks_riverpod` version pages + changelog (2026-11-06; MEDIUM).
- `jitsi_meet_flutter_sdk` 13.2.0 + platform support — pub.dev package/versions/changelog and jitsi.github.io/handbook Flutter SDK page (MEDIUM).
- `flutter_local_notifications` 23.0.3 and `webview_flutter` 4.14.1 — pub.dev package/version pages (MEDIUM).
- Functions Gen 2 Node runtimes, Express `onRequest(app)`, and billing FAQ — firebase.google.com/docs/functions/{manage-functions,http-events,faq-and-troubleshooting}, Cloud Run functions release notes (2026-11; MEDIUM).
- FCM web VAPID + `firebase-messaging-sw.js` — firebase.google.com/docs/cloud-messaging/{web,flutter}/get-started and firebase.flutter.dev/docs/messaging/usage (2026-11; MEDIUM).
- Blaze no-cost quotas / budget-not-a-cap — firebase.google.com/pricing and firebase.google.com/docs/projects/billing/firebase-pricing-plans (2026-11; MEDIUM).

---
*Stack research for: EduConnect (Flutter + Firebase Gen 2 ed-tech, free-tier-first)*
*Researched: 2026-11-22*
