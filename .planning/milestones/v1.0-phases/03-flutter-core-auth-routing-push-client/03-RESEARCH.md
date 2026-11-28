# Phase 3: Flutter Core — Auth, Routing & Push Client - Research

**Researched:** 2026-11-25
**Domain:** Flutter client core — Firebase Auth/Riverpod state, role-based adaptive navigation, FCM token lifecycle + web PWA push, desktop notification fallback
**Confidence:** MEDIUM

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- [Auth state] Q: "How is auth state modeled?" → Selected: "Riverpod `authStateProvider` streaming `FirebaseAuth.authStateChanges()` with decoded role claim from `getIdToken(true)`" — cheap to change: single provider, no persisted schema.
- [Role routing] Q: "Where is role enforced in the client?" → Selected: "Top-level `AuthGate` + role-based `GoRouter`/Navigator branches; dashboards are separate widgets, not one re-skinned shell" — cheap to change: routing table only; server remains authoritative.
- [Token writes] Q: "How are FCM tokens stored?" → Selected: "Client-direct `arrayUnion` on login (VAPID key on web), `arrayRemove` only the presenting device's token on logout" — cheap to change: one helper; matches Phase 2 context decision D-07.
- [Claims refresh] Q: "When does the client force a token refresh?" → Selected: "After any claims write response carrying `tokenRefreshRequired: true`, then rebuild the Riverpod role provider" — cheap to change: additive hook in auth provider.
- [Desktop fallback] Q: "How do desktop targets handle notifications?" → Selected: "Firestore listener for meeting/exam events + `flutter_local_notifications`, with the native-push limitation stated in-app" — cheap to change: one platform facade.
- [UI anchor] Q: "What is the sign-in focal point?" → Selected: "The accent-filled Sign In button is the primary visual anchor; icon-only controls get `Tooltip`/`Semantics` labels" — cheap to change: styling/accessibility only.

### the agent's Discretion

Internal folder layout, widget decomposition, and test structure are at the agent's discretion within the approved UI-SPEC and the Phase 2 route contract (`/api/<role>/<resource>`).

### Deferred Ideas (OUT OF SCOPE)

None beyond previously recorded out-of-scope items (self-hosted Jitsi, moderator guarantees, rich exam types, native desktop push, payments).

</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| AUTH-01 | User can sign in with email/password and receive a role claim (`admin`\|`teacher`\|`student`) issued by the backend | `firebase_auth` sign-in + ID-token claim decode; role values verbatim at `functions/src/middleware.js:10`; AuthGate gating |
| AUTH-02 | User is routed to a role-specific dashboard with no cross-role data leakage | Separate admin/teacher/student widgets + role branches; client routing is UX, server RBAC remains authority (`functions/app.js:21-23`) |
| AUTH-03 | Role claim refreshes after admin changes role without manual sign-out (`getIdToken(true)` + role-provider rebuild) | Official propagation path confirmed; foreground hook + `tokenRefreshRequired` response hook (`functions/src/services/claimsService.js:40`) |
| AUTH-04 | Responsive Material 3 UI with adaptive navigation (bottom bar phone, rail desktop/web) and breakpoints | UI-SPEC breakpoints 600/840dp; `NavigationBar`/`NavigationRail`; 48×48dp min targets |
| NOTIF-01 | On login request permission, generate FCM token (VAPID on Web), append to `fcm_tokens` | `getToken(vapidKey:)` + `requestPermission()`, client `arrayUnion`; `fcm_tokens` field verbatim at `functions/src/services/firestoreService.js:91` |
| NOTIF-02 | On logout remove only current device's token | `arrayRemove` of the exact presenting token; server-side precedent uses `FieldValue.arrayRemove(token)` at `functions/src/services/notificationService.js:62` |
| NOTIF-05 | Web includes `firebase-messaging-sw.js`, foreground `onMessage` toast, PWA manifest with iOS 16.4+ Home-Screen push | SW at root, compat SDK pins, `onMessage`, manifest 192/512 icons, `apple-touch-icon`, HTTPS |
| NOTIF-06 | Desktop uses Firestore-listener + local-notification fallback with honest limitation note | Platform facade + `flutter_local_notifications`; **event-source gap** documented in Open Questions |

</phase_requirements>

## Summary

Phase 3 is the first client phase. The repository already contains a complete, tested server contract from Phase 2 and a deliberately inert Flutter scaffold from Phase 1. The client work is therefore integration, not invention: bootstrap Firebase, stream auth state through Riverpod, decode the role claim from the ID token, branch to three genuinely distinct Material 3 dashboards, and register/remove FCM tokens against the existing `users/{uid}.fcm_tokens` array. All authority stays server-side — the client reads a signed claim and renders UX; it never decides what a role may do. [VERIFIED: functions/app.js:21-23 — `app.use(authenticate);` and role guards mounted before routers]

Two research findings most affect planning. First, the official Firebase custom-claims documentation confirms exactly three propagation paths (re-auth, normal expiry refresh, explicit `getIdToken(true)`) and warns that `setCustomUserClaims` overwrites all claims; the repo already implements the merge-safe write and returns `tokenRefreshRequired: true` to the caller. [CITED: https://firebase.google.com/docs/auth/admin/custom-claims] Since Phase 2 has **no** Firestore metadata/refresh channel, AUTH-03's "next foreground" requirement must be client-driven (`AppLifecycleState.resumed` → `getIdToken(true)` → decode → invalidate role provider), with the `tokenRefreshRequired` response hook as an additive second trigger. [ASSUMED — design interpretation; no refresh channel exists in the read backend code]

Second, the current FlutterFire docs mark the registration-token API (`getToken()`) as deprecated in favour of Firebase Installation IDs (`register()`/`onRegistered`), but the Phase 2 sender is `sendEachForMulticast({ tokens })` over `users.fcm_tokens`. [CITED: https://firebase.google.com/docs/cloud-messaging/flutter/get-started] The locked decision therefore requires `getToken(vapidKey:)` on web with `onTokenRefresh` re-registration; FID migration is a v2 concern and must be documented as such rather than silently substituted. [ASSUMED — compatibility judgment; no FID→token exchange exists in the backend]

**Primary recommendation:** Keep Phase 3 dependency-free of new packages: decode role locally from the ID token, use a top-level `AuthGate` + plain role branches, and implement a single notification platform facade. Treat every real credential, VAPID key, PWA icon asset, Flutter toolchain install, and end-to-end push smoke test as an explicit human gate — this environment has no Flutter/Dart and cannot run `flutter test` or `flutter build`.

### Verbatim In-Repo Values (source of truth — quoted, not paraphrased)

Every in-repo discrete value used in this document or in the code skeletons below is quoted here from a file opened this session. [VERIFIED: app/pubspec.yaml:15-28]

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

[VERIFIED: functions/src/middleware.js:10 — `const ALLOWED_ROLES = ['admin', 'teacher', 'student'];`]
[VERIFIED: functions/src/middleware.js:61 — `res.status(status).json({ error: { code, message } });`]
[VERIFIED: functions/src/routes/authRoutes.js:17-19 — `router.get('/auth/me', requireRole(['admin', 'teacher', 'student']), (req, res) => {` / `res.status(200).json({ uid: req.user.uid, role: req.user.role });`]
[VERIFIED: functions/src/services/claimsService.js:40 — `return { uid, role, tokenRefreshRequired: true };`]
[VERIFIED: functions/src/services/firestoreService.js:85-94 — `uid, email, role, fcm_tokens: [], assigned_products: [], created_at: FieldValue.serverTimestamp(),`]
[VERIFIED: functions/src/services/notificationService.js:58-62 — `.collection('users')` / `.where('fcm_tokens', 'array-contains', token)` / `await doc.ref.update({ fcm_tokens: FieldValue.arrayRemove(token) });`]
[VERIFIED: firestore.rules:28-33 — `allow read: if isOwner(uid) || roleIs('admin');` and `allow update: if isOwner(uid) && roleUnchanged();`]
[VERIFIED: firestore.rules:46 — `allow read: if false;`]
[VERIFIED: functions/index.js:27 — `{ region: 'us-central1', maxInstances: 5, memory: '256MiB', timeoutSeconds: 60 }`]
[VERIFIED: functions/src/services/meetingService.js:115-122 — `kind: 'meeting-created'` and `joinUrl: buildJoinUrl(jitsiRoomName)`]
[VERIFIED: functions/src/services/examService.js:334-338 — `kind: 'exam-published'`]
[VERIFIED: app/web/manifest.json:5-9 — `"display": "standalone",` / `"theme_color": "#0d47a1",` / `"icons": []`]
[VERIFIED: app/web/index.html:18 — `navigator.serviceWorker.register('/firebase-messaging-sw.js');`]
[VERIFIED: app/lib/main.dart:8 — `runApp(const SizedBox.shrink());`]

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Email/password sign-in | API / Backend (Firebase Auth) | Browser / Client | Firebase Auth owns credentials; client only collects input and holds the session. [VERIFIED: app/pubspec.yaml:23 — `firebase_auth: 7.1.0`] |
| Auth-state stream + role claim decode | Browser / Client | API / Backend | Locked: Riverpod provider streams `authStateChanges()` and decodes the claim issued by the backend. |
| Role-based routing / three dashboards | Browser / Client | — | Pure UX gating; server RBAC is the real boundary. [VERIFIED: functions/app.js:23 — `app.use(authenticate);`] |
| Adaptive Material 3 navigation | Browser / Client | — | Widget-tree concern across all six targets. |
| FCM token registration / removal | Browser / Client | Database / Storage | Client writes its own token into `users/{uid}.fcm_tokens`; server reads it for fan-out. [VERIFIED: firestore.rules:31 — owner update allowed while `roleUnchanged()`] |
| Web push delivery (SW + PWA) | CDN / Static | Browser / Client | `firebase-messaging-sw.js` and `manifest.json` are root-served static assets. |
| Desktop notification fallback | Browser / Client | Database / Storage | Firestore listener supplies events; local notifications present them. Needs an event source (see Open Questions). |

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Flutter SDK (stable) | 3.50.0 / Dart 3.14.0 | Six-target client | Locked in AGENTS.md + STACK.md; satisfies `flutter_local_notifications` 23.x floor. [CITED: .planning/research/STACK.md:17-18] |
| flutter_riverpod | 3.5.0 | Auth state, DI, role provider | Locked by CONTEXT.md; testable without `BuildContext`. [VERIFIED: app/pubspec.yaml:21] |
| firebase_core | 5.2.0 | `Firebase.initializeApp()` bootstrap | Required before any Firebase plugin. [VERIFIED: app/pubspec.yaml:22] |
| firebase_auth | 7.1.0 | Email/password sign-in, ID token claim | Official plugin; desktop supported. [VERIFIED: app/pubspec.yaml:23] |
| cloud_firestore | 7.2.0 | `fcm_tokens` write + desktop listener | Real-time listeners power the fallback. [VERIFIED: app/pubspec.yaml:24] |
| firebase_messaging | 17.1.0 | FCM token, foreground `onMessage` | Official plugin; VAPID on web. [VERIFIED: app/pubspec.yaml:25] |
| flutter_local_notifications | 23.0.3 (23.0.4 available) | Desktop fallback + web foreground toast | All six targets. [VERIFIED: app/pubspec.yaml:26] |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| Material 3 (`package:flutter/material.dart`) | bundled | `NavigationBar` / `NavigationRail`, theme, Sign In button | All screens; no third-party UI kit. [CITED: .planning/phases/03-.../03-UI-SPEC.md:23-25] |
| `dart:js_interop` / `package:web` | bundled with Flutter 3.50 | Any web interop (optional) | Only if a custom web install prompt is added; avoid `dart:html`. [CITED: STACK.md:56] |
| jitsi_meet_flutter_sdk | 13.3.4 | **Not used in Phase 3** — Phase 4 only | Present in pubspec; do not import yet. [VERIFIED: app/pubspec.yaml:27] |
| webview_flutter | 4.14.1 | **Not used in Phase 3** — Phase 4 only | Present in pubspec. [VERIFIED: app/pubspec.yaml:28] |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Plain `Navigator` + `AuthGate` branches (recommended) | `go_router` 18.1.4 | CONTEXT allows "GoRouter/Navigator". `go_router` is **not** in `pubspec.yaml`; adding it needs a verified pin + human gate. Plain Navigator needs zero new dependency and suits three role branches. [ASSUMED — `go_router` name/version from training + pub.dev registry query, not authoritative docs] |
| Decode role from ID token claim (recommended) | `GET /api/auth/me` probe | Probe exists at `/api/auth/me` but needs an HTTP client package (none pinned). Local decode is free and matches the locked provider decision. [VERIFIED: functions/src/routes/authRoutes.js:17-19] |
| `getToken(vapidKey:)` + token array (locked) | FID `register()`/`onRegistered` | Docs now recommend FIDs, but backend sends to registration tokens; FID migration needs a server-side exchange. [CITED: https://firebase.google.com/docs/cloud-messaging/flutter/get-started] |
| Firestore-listener desktop fallback (locked) | OS-native desktop push | Not available; explicitly out of scope. |

**Installation:** No new packages on the recommended path. If the toolchain is available, re-resolve pins with `flutter pub add flutter_riverpod firebase_core firebase_auth cloud_firestore firebase_messaging flutter_local_notifications` (never `latest_version`) — this environment cannot run it. [VERIFIED: app/pubspec.yaml:3-7 comment]

**Version verification:** `flutter` / `dart` are not installed (verified this session), so `flutter pub add` could not be run. Registry cross-check via `https://pub.dev/api/packages/<pkg>` on 2026-11-25 returned: `flutter_riverpod 3.5.0`, `firebase_core 5.2.0`, `firebase_auth 7.1.0`, `cloud_firestore 7.2.0`, `firebase_messaging 17.1.0`, `flutter_local_notifications 23.0.4`. [CITED: pub.dev package API] The single drift is `flutter_local_notifications` 23.0.3 → 23.0.4 (patch); **do not hand-edit the pin** — apply it with `flutter pub add` under a toolchain, or leave as-is with a human note.

## Package Legitimacy Audit

No new external package is installed on the recommended path — every Phase 3 dependency is already pinned in `app/pubspec.yaml` from Phase 1. [VERIFIED: app/pubspec.yaml:21-28] The Package Legitimacy Gate was therefore not required for this phase; registry currency was still checked against pub.dev (see Version verification).

| Package | Registry | Age / Publisher | Verdict | Disposition |
|---------|----------|-----------------|---------|-------------|
| flutter_riverpod 3.5.0 | pub.dev | current pin | OK (existing pin) | Approved |
| firebase_core 5.2.0 | pub.dev | `firebase.google.com` | OK (existing pin) | Approved |
| firebase_auth 7.1.0 | pub.dev | `firebase.google.com` | OK (existing pin) | Approved |
| cloud_firestore 7.2.0 | pub.dev | `firebase.google.com` | OK (existing pin) | Approved |
| firebase_messaging 17.1.0 | pub.dev | `firebase.google.com` | OK (existing pin) | Approved |
| flutter_local_notifications 23.0.3 | pub.dev | third-party, widely used | OK (existing pin) | Approved; note 23.0.4 patch drift |
| `go_router` | pub.dev | registry query only, name from training/CONTEXT | `[ASSUMED]` | **Not adopted.** If the planner chooses it: run `package-legitimacy check`, pin a verified version, and insert a `checkpoint:human-verify` before adding the dependency. |

**Packages removed due to SLOP:** none.
**Packages flagged suspicious:** none on the recommended path.

## Architecture Patterns

### System Architecture Diagram

```
                       ┌──────────────────────────┐
   App launch / tap ──►│ main(): Firebase.init +   │
   (6 targets)         │ ProviderScope + MaterialApp│
                       └────────────┬─────────────┘
                                    │
                       ┌────────────▼─────────────┐
                       │ authStateProvider streams │◄── Firebase Auth (Auth SDK)
                       │ authStateChanges()        │    email/password sign-in
                       └────────────┬─────────────┘
                                    │ signed in?
                     ┌──────────────┴───────────────┐
                   NO│                              │YES
                     ▼                              ▼
        ┌────────────────────┐      ┌───────────────────────────────┐
        │ Sign In screen     │      │ getIdToken(true) → decode role │◄── claim issued server-side
        │ (accent CTA, error)│      │ → roleProvider rebuild        │    (tokenRefreshRequired hook)
        └────────────────────┘      └───────────────┬───────────────┘
                                                    │ role = admin|teacher|student
                                        ┌───────────┼────────────┐
                                        ▼           ▼            ▼
                                  admin dash   teacher dash   student dash
                                  (rail, wide) (adaptive)     (bottom bar)
                                        └───────────┬────────────┘
                                                    │ adaptive shell (600 / 840dp)
                       ┌────────────────────────────▼───────────────────────────┐
                       │ Notification platform facade                             │
                       │  mobile/web: requestPermission → getToken(vapidKey?)     │
                       │              → arrayUnion into users/{uid}.fcm_tokens    │
                       │  web: onMessage → foreground toast; SW → background      │
                       │  desktop: Firestore event listener → local notification   │
                       └───────┬───────────────────────────┬──────────────────────┘
                               │                           │
                    ┌──────────▼──────────┐      ┌──────────▼──────────┐
                    │ Firestore           │      │ FCM (server send)   │
                    │ users.fcm_tokens    │◄─────┤ sendEachForMulticast│
                    │ (client writes own) │      │ (Phase 2, unchanged)│
                    └─────────────────────┘      └─────────────────────┘
```

Data flow: sign-in → token claim → role branch → dashboard; notification registration → `fcm_tokens` → server fan-out; desktop events → local toast. No client path writes role or grades. [VERIFIED: firestore.rules:31 — `roleUnchanged()` gates owner updates]

### Recommended Project Structure

```
app/lib/
├── main.dart                    # replace the current SizedBox.shrink() shell
├── firebase_options.dart        # unchanged placeholders
├── core/
│   ├── auth/
│   │   ├── auth_providers.dart  # authStateProvider + roleProvider + refresh()
│   │   └── auth_gate.dart       # signed-in / unknown / signed-out states
│   ├── notifications/
│   │   ├── notification_service.dart  # single platform facade
│   │   ├── push_platform.dart         # FCM (mobile/web) implementation
│   │   └── local_platform.dart        # desktop listener + local notification
│   ├── routing/app_router.dart  # role branches, adaptive shell
│   └── theme/app_theme.dart     # Material 3 colors from UI-SPEC
├── features/
│   ├── auth/sign_in_screen.dart
│   └── dashboard/
│       ├── admin_dashboard.dart
│       ├── teacher_dashboard.dart
│       └── student_dashboard.dart
└── shared/widgets/
    ├── empty_state.dart         # "Nothing here yet"
    ├── error_banner.dart
    └── notification_toast.dart
app/web/
├── index.html                   # add iOS meta + apple-touch-icon; keep SW registration
├── manifest.json                # fill icons[] (192 + 512) and description
├── firebase-messaging-sw.js     # replace inert stub with compat-SDK handler
└── icons/                       # NEW: 192/512/maskable + apple-touch-icon (human gate)
app/test/
├── auth_providers_test.dart
├── auth_gate_test.dart
└── notification_service_test.dart
```

### Pattern 1: Auth gate + rebuildable role provider

**What:** A single top-level gate consumes the auth stream and a role provider; each state (`unknown` / `signedOut` / `signedIn` with a role) maps to one branch. The role provider exposes an invalidating `refresh()` that forces `getIdToken(true)` and re-decodes the claim. [VERIFIED: CONTEXT.md decisions — see `<user_constraints>`]
**When to use:** Every screen; no feature widget reads role directly from `FirebaseAuth`.
**Example:** see Code Examples below.

### Pattern 2: Two complementary claims-refresh triggers

**What:** (a) on app resume, `getIdToken(true)` + invalidate role provider (covers the promoted user, since Phase 2 has no metadata channel); (b) on any API response containing `tokenRefreshRequired: true`, call the same invalidate hook (covers the admin client that wrote claims). [CITED: https://firebase.google.com/docs/auth/admin/custom-claims — the three propagation paths]
**When to use:** AUTH-03; both triggers are additive to the same provider method.

### Pattern 3: Notification platform facade

**What:** One facade with `register(deviceToken)`, `unregister()`, and `showInApp(message)`; platform check selects FCM (mobile/web) or Firestore-listener + local notification (desktop). Web passes the VAPID public key from a `--dart-define`. [CITED: https://firebase.google.com/docs/cloud-messaging/flutter/get-started]
**When to use:** Login/logout and every foreground toast; feature screens in Phase 4 consume only the facade.

### Pattern 4: Root-served service worker + foreground `onMessage`

**What:** Background delivery is JavaScript (`firebase-messaging-sw.js` at web root); foreground delivery is Dart `onMessage`. Both are required — the SW alone does not deliver foreground toasts, and `onMessage` alone does not deliver background pushes. [CITED: https://firebase.google.com/docs/cloud-messaging/flutter/receive-messages]

### Anti-Patterns to Avoid

- **Client routing as a security boundary:** hiding a widget is not access control. Role gating in Flutter is UX; rules and functions are authoritative. [VERIFIED: firestore.rules:46 — `allow read: if false;` for `exams`]
- **Persisting role in shared preferences:** creates a stale-role cache and a tamper target; role comes only from the ID token.
- **Trusting `tokenRefreshRequired` from a client body:** the flag is a server response, not an authority input; the backend already reads role only from the verified token. [VERIFIED: functions/src/middleware.js:29-30 — `verifyIdToken(match[1])` / `req.user = { uid: decoded.uid, role: decoded.role };`]
- **Calling FCM APIs on desktop unguarded:** `getToken()` has no native desktop path; guard by platform and fall back.
- **Hand-building the service worker with an old pinned SDK:** copy the compat `importScripts` shape from current FlutterFire docs and take the version from FlutterFire's `firebase_sdk_version.dart`, not a 2022 codelab. [CITED: https://firebase.google.com/docs/cloud-messaging/flutter/receive-messages]
- **Registering the SW with a scope inconsistent with the token API:** the current `index.html` registers root scope, matching the locked `getToken()` flow; the newer FID flow uses `/firebase-cloud-messaging-push-scope`. Pick one and keep Dart + JS aligned. [CITED: https://firebase.google.com/docs/cloud-messaging/flutter/receive-messages]

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| FCM token generation / web VAPID | Custom push subscription code | `firebase_messaging` `requestPermission()` + `getToken(vapidKey:)` + `onTokenRefresh` | Browser push, VAPID, and token rotation have many edge cases. [CITED: https://firebase.google.com/docs/cloud-messaging/flutter/get-started] |
| Background web push | Custom fetch/event handler | `firebase-messaging-sw.js` with compat `importScripts` + `onBackgroundMessage` | Official SW contract; scope rules are subtle. |
| Foreground toast | Custom overlay state machine | `onMessage` + `flutter_local_notifications` (0-or-1, latest wins) | Plugin handles channels/platform presentation. |
| Desktop "push" | Polling loop or fake notification | Firestore listener + local notification + honest in-app note | Real fallback, documented limit. [CITED: STACK.md:167] |
| Auth state persistence | Shared-prefs role cache | Riverpod provider over `authStateChanges()` | Locked decision; no persisted schema. |
| HTTP error envelope | Ad-hoc string matching | Parse `{ error: { code, message } }` from the shared middleware | Matches the backend contract verbatim. [VERIFIED: functions/src/middleware.js:61] |
| Adaptive breakpoints | Hand-written media queries | `NavigationBar` (<600dp) / `NavigationRail` (≥600dp) per UI-SPEC | Canonical Material 3 thresholds, already locked. |

**Key insight:** every risky piece here already has an official implementation or an existing backend contract. Phase 3's job is wiring, and the only genuinely new design decision is where desktop notification events come from.

## Common Pitfalls

### Pitfall 1: Claims propagation race (AUTH-03)
**What goes wrong:** Admin writes a role, but the user's existing ID token still carries the old claim; the user sees the wrong dashboard and rules reject writes.
**Why it happens:** Claims live in the token, not the Auth profile; the Admin SDK write is not instantly visible. [CITED: https://firebase.google.com/docs/auth/admin/custom-claims]
**How to avoid:** Force `getIdToken(true)` on foreground resume and on `tokenRefreshRequired`, then invalidate the role provider; never cache the decoded role.
**Warning signs:** "I promoted X but they still see the student UI"; only sign-out/in fixes it. [CITED: PITFALLS.md:13-33]

### Pitfall 2: FCM token lifecycle (NOTIF-01/02)
**What goes wrong:** Tokens append on every login without dedupe; logout removes the wrong token; rotated token leaves the device subscribed; web push silently fails without VAPID.
**Why it happens:** A token is treated as a permanent identity instead of a per-device, rotatable value. [CITED: PITFALLS.md:113-132]
**How to avoid:** `arrayUnion` at login, `arrayRemove` of the *exact presenting* token at logout, `onTokenRefresh` → rewrite, dedupe before write, clear local token on account switch. Pass VAPID via `--dart-define`.
**Warning signs:** `fcm_tokens` grows on every start; pushes arrive after logout; "works on Android, nothing on web."

### Pitfall 3: Web push / PWA installability (NOTIF-05)
**What goes wrong:** Manifest exists but app is not installable; SW at wrong scope; foreground-only handler; iOS tab gets no push.
**Why it happens:** PWA is treated as a file, not a browser contract. [CITED: https://web.dev/learn/pwa/installation]
**How to avoid:** 192 + 512 icons, `display: standalone`, HTTPS, controlling SW, `apple-touch-icon`, request permission only after a user gesture from a Home-Screen web app on iOS 16.4+. [CITED: https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados]
**Warning signs:** Lighthouse PWA fails; SW 404; no background notification.

### Pitfall 4: Desktop fallback with no event source (NOTIF-06)
**What goes wrong:** A listener is attached to a collection that the server never writes, so desktop never shows a notification — a stub that "looks done."
**Why it happens:** Phase 2 fan-out sends FCM data messages only; it does **not** persist a notification event to Firestore, and students cannot read `exams` at all. [VERIFIED: functions/src/services/notificationService.js:72-98; firestore.rules:46]
**How to avoid:** Decide the event source before writing the facade (see Open Questions); show the "only while the app is open" note in the desktop dashboard.

### Pitfall 5: Client-side role trust
**What goes wrong:** A user edits a widget flag or a local value to see the admin dashboard.
**Why it happens:** Treating UI state as authorization.
**How to avoid:** Role branch is derived only from the signed claim; every privileged operation still goes through `verifyIdToken` + `requireRole`. [VERIFIED: functions/app.js:35-47]

## Code Examples

Grounded patterns, not copy-paste-ready code. Exact Riverpod 3 class/method names and Flutter API spellings below are `[ASSUMED]` — no Flutter/Dart toolchain and no authoritative Riverpod doc fetch succeeded this session (`riverpod.dev` doc URLs returned 404). All *project-specific values* used are quoted verbatim in the "Verbatim In-Repo Values" block above.

### Bootstrap (replace the inert scaffold)

```dart
// [ASSUMED: standard FlutterFire bootstrap shape; not compiled this session]
// Replaces: runApp(const SizedBox.shrink());  [VERIFIED: app/lib/main.dart:8]
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Firebase.initializeApp(
    options: DefaultFirebaseOptions.currentPlatform,
  );
  runApp(const ProviderScope(child: EduConnectApp()));
}
```

### Auth state + rebuildable role provider (AUTH-01/02/03)

```dart
// [ASSUMED: Riverpod 3 provider surface; must be compiled with the toolchain]
// Role values are exactly ['admin', 'teacher', 'student']  [VERIFIED: functions/src/middleware.js:10]
// The auth stream is locked by CONTEXT.md (see <user_constraints>).
final authStateProvider = StreamProvider<User?>((ref) {
  return FirebaseAuth.instance.authStateChanges();
});

// getIdToken(true) is one of the three official propagation paths.
// [CITED: https://firebase.google.com/docs/auth/admin/custom-claims]
Future<String?> resolveRole() async {
  final user = FirebaseAuth.instance.currentUser;
  if (user == null) return null;
  final result = await user.getIdTokenResult(true); // force refresh
  return result.claims?['role'] as String?;
}

// The same invalidate/refresh method is called on foreground resume AND when a
// server response carries `tokenRefreshRequired: true`.
// [VERIFIED: functions/src/services/claimsService.js:40]
Future<void> refreshRole() async {
  // rebuild the role provider here (invalidate + re-resolve), never cache the old token
}
```

### FCM token lifecycle (NOTIF-01/02)

```dart
// [ASSUMED: firebase_messaging 17.1.0 API shape; VAPID via --dart-define]
// On web: requestPermission() must follow a user gesture; getToken(vapidKey:)
// is deprecated but is the token form the Phase 2 sender consumes.
// [CITED: https://firebase.google.com/docs/cloud-messaging/flutter/get-started]
final token = kIsWeb
    ? await messaging.getToken(
        vapidKey: const String.fromEnvironment('VAPID_PUBLIC_KEY'),
      )
    : await messaging.getToken();

// Write only this device's token into the user's fcm_tokens array.
// [VERIFIED: functions/src/services/firestoreService.js:91 — `fcm_tokens: [],`]
await userDoc.update({'fcm_tokens': FieldValue.arrayUnion([token])});

// on logout, remove exactly the presenting token, never the whole array.
// [VERIFIED: functions/src/services/notificationService.js:62]
await userDoc.update({'fcm_tokens': FieldValue.arrayRemove([currentToken])});

messaging.onTokenRefresh.listen((newToken) { /* dedupe + rewrite */ });
FirebaseMessaging.onMessage.listen(_showForegroundToast);
```

### Web background handler (NOTIF-05)

```js
// [CITED: https://firebase.google.com/docs/cloud-messaging/flutter/receive-messages]
// importScripts both compat SDKs, initialize with placeholder config, expose `messaging`.
// Pin the version from FlutterFire's firebase_sdk_version.dart at implementation time.
importScripts('https://www.gstatic.com/firebasejs/<PINNED>/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/<PINNED>/firebase-messaging-compat.js');
firebase.initializeApp({ /* PLACEHOLDER_* config */ });
const messaging = firebase.messaging();
messaging.onBackgroundMessage((payload) => { /* showNotification */ });
```

`web/index.html` already registers `/firebase-messaging-sw.js` at root scope [VERIFIED: app/web/index.html:18]; add iOS meta tags and `apple-touch-icon`, and supply 192/512 icons to the currently empty `"icons": []` [VERIFIED: app/web/manifest.json:9]. [CITED: https://web.dev/learn/pwa/installation]

### Desktop fallback skeleton (NOTIF-06 — event source undecided)

```dart
// [ASSUMED: event collection is an OPEN QUESTION; do not invent a path]
// Server payload kinds already defined: 'meeting-created', 'meeting-status',
// 'exam-published'.  [VERIFIED: functions/src/services/meetingService.js:115-122;
//                     functions/src/services/examService.js:334-338]
_events.listen((event) {
  if (event.kind == 'meeting-created' || event.kind == 'exam-published') {
    localNotifications.show(title: event.title, body: event.body);
  }
});
// Show in-app note: notifications only work while the app is open.
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Role cached in local storage / read from request body | Decode from verified ID token; server `verifyIdToken` + `requireRole` | Current Firebase RBAC guidance [CITED: custom-claims doc] | No client escalation path |
| One-shot `getToken()` | `onTokenRefresh`/`onRegistered` streams | FlutterFire FCM 17.x [CITED: FCM get-started] | Rotation must be handled; token array must be rewritten |
| Manifest file = "PWA done" | Manifest + controlling SW + HTTPS + icons | Modern installability criteria [CITED: web.dev/MDN] | Lighthouse audit is the real check |
| One FCM path for all platforms | Platform facade: FCM vs Firestore-listener fallback | Project constraint (no desktop FCM) | Honest UX note required on desktop |
| `getToken()` as primary | Firebase Installation IDs recommended by docs | Current FlutterFire docs | Backend still token-based → document the tension, don't silently migrate |

**Deprecated/outdated:**
- Registration-token API (`getToken()`) is marked deprecated in current FlutterFire docs but remains the only shape matching the locked `sendEachForMulticast({ tokens })` backend. [CITED: https://firebase.google.com/docs/cloud-messaging/flutter/get-started]
- `dart:html` / `dart:js_util` for web interop — Flutter 3.50 prefers `dart:js_interop` / `package:web`. [CITED: STACK.md:56]
- Old `gstatic` firebasejs v7/v8 URLs in service workers — pin a current compat version. [CITED: PITFALLS.md:221]

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Exact Riverpod 3 provider class/method names for the auth stream and notifier | Code Examples | Executor typecheck fails; re-check against Riverpod 3 docs under a toolchain |
| A2 | Foreground `getIdToken(true)` is sufficient for AUTH-03 because Phase 2 has no metadata channel | Pattern 2, Pitfall 1 | Promoted user may need one extra foreground cycle; acceptable per ROADMAP success criterion 2 |
| A3 | `getToken(vapidKey:)` registration tokens remain sendable through Phase 5 despite deprecation | Standard Stack, State of the Art | Push breaks after a future SDK removal; migration needs backend token exchange |
| A4 | Desktop notification events will be supplied by a server-written event source (not yet designed) | Pitfall 4, Open Questions | NOTIF-06 becomes a stub; must be resolved before implementing the facade |
| A5 | No HTTP client package is added in Phase 3; role decoded from the ID token locally | Alternatives, Pattern 3 | If a `/api/auth/me` probe is required, add `http` with a verified pin + human gate |
| A6 | PWA icon assets (192/512/maskable/apple-touch-icon) will be supplied by a human | Environment Availability | Web installability fails Lighthouse |
| A7 | Web permission request piggybacks on the Sign In button gesture | Pattern 3, Open Questions | iOS may suppress the prompt; requires an explicit "Enable notifications" tap |
| A8 | `go_router` (18.1.4) is a viable alternative if routing needs grow | Alternatives | New dependency; name known only from training + registry query |

## Open Questions

1. **Desktop notification event source (blocking for NOTIF-06).**
   - What we know: Phase 2 sends FCM data messages only; it never writes a notification document. Students cannot read `exams` (`allow read: if false`). `meetings` is readable by any signed-in user under the current draft rules.
   - What's unclear: which Firestore document the desktop listener should watch for `exam-published` and product-assignment events.
   - Recommendation: add a minimal, server-written `users/{uid}`-owned notification-event document (client read-only, no client write), or have Phase 4 write one per recipient; keep the Phase 3 facade reading that single event abstraction. Surface as a planning decision needing human approval because it adds an additive backend write outside Phase 2's completed scope. [VERIFIED: functions/src/services/notificationService.js:72-98; firestore.rules:46]
2. **Router implementation.** CONTEXT allows "GoRouter/Navigator". Recommend plain `Navigator` + `AuthGate` (zero new dependency). If `go_router` is chosen, run the legitimacy gate and add a human checkpoint first.
3. **Claims-refresh wiring in Phase 3.** The `tokenRefreshRequired` flag only appears in claims-write responses, and Phase 3 has no admin provisioning UI (Phase 4 does). Recommend implementing the invalidate/refresh *method* now, wiring foreground refresh now, and connecting the response hook when an HTTP client lands in Phase 4 — confirm this interpretation is acceptable.
4. **VAPID key and real Firebase config.** No credentials in this environment. Confirm the human will supply them via `--dart-define` and regenerate `firebase_options.dart` locally; placeholders must remain committed.
5. **PWA icons + iOS gesture.** Who supplies icons, and is a separate "Enable notifications" control required for iOS rather than reusing the Sign In gesture?

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Flutter SDK + Dart | compile/test/build all client code | ✗ | — | Source-level verification only; human install gate |
| Node.js | firebase-tools / emulators | ✓ but incompatible | v26.10.0 | Switch to Node 22/24 via a version manager |
| firebase-tools | emulator smoke test, deploy | ✗ under Node 26 | — | Install under Node 22; human gate |
| Java | Android tooling | ✓ | OpenJDK 27 | — |
| pub.dev registry | version verification | ✓ | current | — |
| Firebase project + credentials | Firebase init, Auth, FCM | ✗ | — | Committed placeholders; human gate |
| VAPID public key | Web push | ✗ | — | `--dart-define` placeholder; human gate |
| PWA icons 192/512/apple-touch | Installability | ✗ (`"icons": []`) | — | Human asset gate |
| Firestore emulator | Claims/push smoke tests | ✗ (blocked by Node) | — | Defer to human with Node 22 |

**Missing dependencies with no fallback:** Flutter/Dart toolchain (blocks `flutter test`, `flutter analyze`, all six builds); real Firebase project + VAPID (blocks end-to-end push smoke test); PWA icon assets (blocks installability).

**Missing dependencies with fallback:** firebase-tools under Node 26 — switch Node version. Observed failure this session (positive falsification, quoted): `npm error notsup Required: {"node":"20 || 22 || 24"}` / `npm error notsup Actual:   {"node":"v26.10.0","npm":"12.1.0"}`. [VERIFIED: shell probe 2026-11-25]

**Environment rule for the planner:** never emit a `flutter` command as if it were runnable here. All build/test/deploy verification is a `checkpoint:human-verify` gate.

## Security Domain

`security_enforcement` is enabled and ASVS level is 1 in `.planning/config.json:50-51`. [VERIFIED: .planning/config.json:50-51]

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|------------------|
| V2 Authentication | yes | Firebase Auth email/password; client never handles passwords beyond the form; token verified server-side |
| V3 Session Management | yes | ID token lifecycle; `getIdToken(true)` on foreground + `tokenRefreshRequired`; no local role persistence |
| V4 Access Control | yes | Token-claim role drives `AuthGate` branches (UX); Firestore rules + `requireRole` remain authoritative [VERIFIED: functions/app.js:35-47] |
| V5 Input Validation | yes | Sign-in form validation; API error envelope `{ error: { code, message } }` parsed, never rendered as raw HTML [VERIFIED: functions/src/middleware.js:61] |
| V6 Cryptography | no (custom) | No hand-rolled crypto; VAPID key injected at runtime, never committed; HTTPS required for push |

### Known Threat Patterns for Flutter + Firebase client

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Stale role claim after promotion | Elevation of privilege / Tampering | Force `getIdToken(true)`, invalidate role provider, re-route [CITED: custom-claims doc] |
| Client-supplied role/uid | Elevation of privilege | Server reads only `verifyIdToken` result; never body role [VERIFIED: functions/src/middleware.js:29-30] |
| Cross-role view leakage | Information disclosure | Three distinct dashboard widgets + server-side access control; no shared cross-role data view |
| FCM token retained after logout | Information disclosure / Repudiation | `arrayRemove` exact presenting token; clear local token on account switch |
| Malicious service worker scope / HTTP origin | Tampering / Spoofing | Root-served SW, HTTPS only, pinned compat SDK |
| Toast body injection | Tampering | Render notification payload as plain text; clamp to 3 lines; no `HtmlWebView` rendering |

## Sources

### Primary (HIGH confidence)
- In-repo source of truth opened this session: `functions/src/routes/authRoutes.js`, `functions/src/middleware.js`, `functions/src/services/claimsService.js`, `functions/src/services/notificationService.js`, `functions/src/services/meetingService.js`, `functions/src/services/examService.js`, `functions/src/services/firestoreService.js`, `functions/app.js`, `functions/index.js`, `firestore.rules`, `app/pubspec.yaml`, `app/lib/main.dart`, `app/lib/firebase_options.dart`, `app/web/index.html`, `app/web/manifest.json`, `app/web/firebase-messaging-sw.js`, `app/pubspec.yaml`, `.planning/config.json`, `03-CONTEXT.md`, `03-UI-SPEC.md`, `REQUIREMENTS.md`, `ROADMAP.md`, `research/STACK.md`, `research/PITFALLS.md`. Verbatim values quoted above with file:line citations.

### Secondary (MEDIUM confidence — seam tier)
- https://firebase.google.com/docs/auth/admin/custom-claims — three propagation paths, `getIdToken(true)`, overwrite semantics, 1000-byte cap, metadata refresh pattern.
- https://firebase.google.com/docs/cloud-messaging/flutter/get-started — VAPID, `getToken(vapidKey:)`, `requestPermission`, FID migration, deprecation note.
- https://firebase.google.com/docs/cloud-messaging/flutter/receive-messages — `onMessage`, SW `importScripts` shape, root vs push scope, `getInitialMessage`/`onMessageOpenedApp`.
- https://web.dev/learn/pwa/installation, https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Installable_PWAs — installability criteria, HTTPS, icons.
- https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados — iOS 16.4+ Home-Screen web push, user-gesture permission.
- pub.dev package API (`flutter_riverpod`, `firebase_core`, `firebase_auth`, `cloud_firestore`, `firebase_messaging`, `flutter_local_notifications`, `go_router`) — currency check 2026-11-25.

### Tertiary (LOW confidence — flagged for validation)
- Riverpod 3 exact provider API names (`StreamProvider` / notifier surface) — no successful authoritative fetch; tagged `[ASSUMED]`.
- `go_router` as a viable alternative — package name from training/CONTEXT + registry query only; tagged `[ASSUMED]`.
- Community PWA/Flutter articles returned by WebSearch — used only as corroboration, never as a source of record.

## Metadata

**Confidence breakdown:**
- Standard stack: MEDIUM — versions verified against pub.dev registry and in-repo pins; Riverpod 3 exact API not re-fetched.
- Architecture: MEDIUM — backend contract read directly from source; desktop event source unresolved.
- Pitfalls: MEDIUM — drawn from prior official-doc-grounded research plus a successful custom-claims/FCM doc fetch.
- Environment: HIGH for the "no Flutter/Dart / Node 26 incompatible" findings (direct probes with quoted output).

**Research date:** 2026-11-25
**Valid until:** 2026-12-09 (14 days — SDK/push APIs move quickly; re-check at Phase 4 start)

**Graph context:** disabled in config — no graph queries run.
**Validation Architecture:** omitted — `workflow.nyquist_validation` is explicitly `false` in `.planning/config.json:25`. [VERIFIED: .planning/config.json:25]

