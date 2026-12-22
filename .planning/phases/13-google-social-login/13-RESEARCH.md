# Phase 13: Google Social Login - Research

**Researched:** 2026-12-22
**Domain:** Firebase Auth Google provider (Web popup/redirect + native `google_sign_in`), Flutter platform branching, server-side first-sign-in provisioning, provider/link projection
**Confidence:** MEDIUM overall — the SDK APIs and repository contracts are verified from installed sources; the live Firebase project settings (authorized domains, one-account-per-email/trusted-provider behavior) and real-device Google consent are operator UAT (no credentials or devices here).

## Scope

Answer the questions the plans depend on:

1. Which Google sign-in path runs on each of the six Flutter targets, and which SDK calls are legal there?
2. How does a first-time Google user get exactly one least-privilege profile without the client being authoritative?
3. How are duplicate emails and account conflicts typed without leaking another account's data?
4. How are linked providers read and displayed without trusting the client?
5. What can be tested here (no Google credentials, no devices) versus what is deferred to operator UAT?

## Environment facts (verified this session)

- Flutter toolchain: `/home/oncehuman/flutter-350/bin/flutter` reports **Flutter 3.50.1 / Dart 3.14.0**. `AGENTS.md`/STACK pin 3.50.0; the local patch differs but the language and package constraints are unchanged.
- `app/pubspec.lock` resolves `firebase_auth 7.1.0`, `firebase_auth_platform_interface 9.2.0`, `firebase_auth_web 6.4.0`, `http 1.6.0`.
- `google_sign_in` is **not yet a dependency** of `app/pubspec.yaml`. The verified package source is `google_sign_in 7.2.0` (`/tmp/opencode/gsi`, pubspec: `sdk: ^3.7.0`, `flutter: ">=3.29.0"`, platforms android/ios/web with ios also serving macOS via `google_sign_in_ios`).
- pub.dev is reachable from this machine (HTTP 200), so `flutter pub get` can resolve the new pin.
- Node on this host is v26; `functions/package.json` pins `engines.node: "24"` and `.npmrc` sets `engine-strict=true`, so installs on this host emit EBADENGINE (expected; Altare runs Node 24).
- No Firebase service account, Google OAuth client, Altare app or Android/iOS/macOS device is available. The committed `public/` bundle was last built against `https://educonnect.go.altare.global` (`public/build-info.json`, commit `1dab3e0`).

## Findings

### F1. Platform matrix for Google sign-in

| Target | Path | SDK calls |
|--------|------|-----------|
| Web | Firebase popup | `FirebaseAuth.signInWithPopup(GoogleAuthProvider())`; on `popup-blocked` fall back to `signInWithRedirect` and consume `getRedirectResult` on the next load. **Never** call `google_sign_in.authenticate()` on web. |
| Android / iOS / macOS | Native Google SDK | `GoogleSignIn.instance.initialize(...)` once → `authenticate()` → `account.authentication.idToken` → `GoogleAuthProvider.credential(idToken: idToken)` → `FirebaseAuth.signInWithCredential`. |
| Linux / Windows | None | No Google button; fixed honest email/password-only copy. |

`google_sign_in 7.2.0` exposes `GoogleSignIn.instance`, `Future<void> initialize({String? clientId, String? serverClientId, String? nonce, String? hostedDomain})`, `Future<GoogleSignInAccount> authenticate({List<String> scopeHint})`, `bool supportsAuthenticate()` and `Future<void> signOut()`. `GoogleSignInAccount.authentication` exposes `idToken` (access tokens are a separate authorization client). Exceptions are `GoogleSignInException` with `GoogleSignInExceptionCode.canceled`, `.interrupted`, `.uiUnavailable`, `.unknownError`. The docs require `initialize` exactly once before other calls.

[ASSUMED] Android needs `serverClientId` = the Firebase **web** OAuth client ID to mint a Firebase-compatible ID token; iOS/macOS take the client ID from `GoogleService-Info.plist`. Since no client ID exists in this repo, the client accepts an optional compile-time `GOOGLE_SERVER_CLIENT_ID` (`--dart-define`) and documents it for the operator. This is an operator configuration step, not a code fact we can verify here.

### F2. Web popup mechanics and COOP

`signInWithPopup` needs the deploying origin in Firebase Auth **Authorized domains** (Phase 12 operator step adds the Altare host). A strict `Cross-Origin-Opener-Policy` (e.g. `same-origin`) severs the popup's opener and breaks the popup handshake; Phase 12 deliberately sets no COOP header (`functions/app.js`), which must stay true. The platform interface's web layer converts JS errors with `OAuthProvider.credentialFromError`, so a `FirebaseAuthException` from a popup conflict carries `.credential` on web (`firebase_auth_platform_interface 9.2.0`, `firebase_auth_web 6.4.0` `web_utils.dart`). On native, `credential` may be null; the native path already holds the Google `idToken` before exchanging it, so the pending credential can be rebuilt with `GoogleAuthProvider.credential(idToken: ...)`.

`FirebaseAuthException.code` is the unprefixed lowercase code (`account-exists-with-different-credential`, `credential-already-in-use`, `email-already-exists`, `popup-closed-by-user`, `cancelled-popup-request`, `popup-blocked`, `requires-recent-login`, `provider-already-linked`, `network-request-failed`).

### F3. First-sign-in provisioning is a server decision

The client is untrusted; a Google sign-in only proves the Auth identity. The locked contract is `POST /api/auth/bootstrap` behind `authenticate` only (no role requirement, because a first-time user has no role claim yet), with the body ignored:

- Read the Auth record server-side (`getAuth().getUser(uid)`): email, `emailVerified`, `providerData[].providerId`, display name.
- Only a verified Google-provider user is auto-provisioned, always as `student`. Non-Google verified users without a profile stay pending. Unverified Google users get `403 EMAIL_NOT_VERIFIED`.
- One Firestore transaction reads `users/{uid}`; only when missing does it query `users` by email (single-field equality needs no composite index) and refuse a duplicate with `409 USER_EXISTS`. On create it writes `buildUserDoc(uid, email, 'student', displayName)` and a `USER_CREATE` audit row in the same transaction. `setRole(uid, 'student')` runs after commit (document-first, claim-second), matching the existing claims route.
- Repeat calls return the existing role with no writes. Role is never inferred from the Google profile, display name or email domain.
- The Auth project's "one account per email address" setting is the outer uniqueness guard; the transaction query is defense in depth. Its exact trusted-provider behavior for Google-first vs password-first sign-in is a UAT flag (F8).

### F4. Extending the claims route to uid-only targets

`POST /api/auth/claims` currently 404s when `users/{uid}` is missing. The locked decision extends it: after validating `uid`/`role`, read the Auth record (unknown uid → 404), and inside the transaction create the missing document from the Auth email/display name with the assigned role and a `USER_CREATE` audit row (`summary: { role }`), or keep the existing update path (`ROLE_CHANGE` `{ from, to }`, teacher-permission delete, last-admin guard). `setRole` stays after commit. This is the admin recovery path that makes the pending screen's "Check again" useful (GOOGLE-03).

### F5. Admin create duplicate handling

`POST /api/admin/users` is Auth-first today. The locked decision adds `getUserByEmail(email)` after input validation and before `createUser`: an existing Auth account returns `409 USER_EXISTS` with the existing uid, creates no credential and writes no audit row. The race between the precheck and `createUser` still exists; `createUser` throws `auth/email-already-exists`, which the route maps to the same typed 409 (uid included when a follow-up lookup succeeds, omitted otherwise). Auditing stays success-only.

### F6. Typed error details without widening the envelope for everything

`ApiError(code, status, message)` and `errorHandler` emit exactly `{ error: { code, message } }` today; `ApiException` on the client mirrors `{ statusCode, code, message }`. The admin conflict copy needs the existing uid. Add an optional `details` object to `ApiError`, serialized as `error.details` **only** for owned `ApiError`s that supplied it (existing envelopes stay byte-identical), and parse it on the client into `ApiException.details`. Never attach details to non-`ApiError` failures, and never echo raw SDK/Auth payloads.

### F7. Reading linked providers

`GET /api/auth/me` is a read behind `requireRole(['admin','teacher','student'])` and currently returns `{ uid, role, permissions }`. Extend it with:

- `email` — profile document email, falling back to the Auth record email, else `null`.
- `providers` — the allow-list `['password', 'google.com']` filtered by the live Auth `providerData` provider IDs, deduplicated and in canonical allow-list order. Never return other provider IDs or the raw Auth record.

A missing Auth record (`auth/user-not-found`) must degrade to `providers: []` rather than a 500. The Account screen consumes the same projection through the existing `callerProvider`, so permissions and providers share one fresh read and one `TOKEN_STALE` retry contract.

### F8. UAT flags (operator, deferred)

- Enable the Google provider in the Firebase console (support email) and add the Altare host to Authorized domains; confirm `https://educonnect.go.altare.global` is the deployed origin.
- Confirm the project's "one account per email address" setting and what Google-first sign-in does to an existing password account (trusted-provider replacement vs `account-exists-with-different-credential`). The client handles both: a same-uid Google sign-in keeps the role; a conflict holds the credential for the link flow.
- Verify the web popup on the deployed origin (no COOP), Android/iOS Google consent with real OAuth clients, and the macOS `google_sign_in_ios` path (documented but unproven in this repo).
- Verify Linux/Windows copy and that no Google button renders there.

### F9. What is testable here

- Backend: Node `--test` with injected fake Auth/Firestore providers (the established `__set*` seams), proving bootstrap idempotency/duplicate/transaction/audit/claim ordering, `/auth/me` provider projection, claims-by-uid creation, last-admin preservation and admin duplicate conflicts.
- Flutter: pure platform matrix and exception-code mapping; the pending-credential controller; widget tests with fake `GoogleAuthService` / stub `http.Client` / overridden providers for the Google button and platform note, pending-access screen states, account screen, AppBar icon, admin assign card and conflict copy.
- Not testable here: real Google consent, real Firebase project settings, live popup, real `google_sign_in` plugin channels.

## Testing architecture implication

Keep Firebase and the Google SDK behind one injectable service (`GoogleAuthService` with a real Firebase implementation and a fake for widget tests) plus pure classifiers for platform and error codes. Backend keeps Admin SDK access in `firestoreService`/`claimsService` with the existing `__setAuthProvider`/`__setFirestoreProvider` seams so no test touches the network.

## Sources

- `google_sign_in 7.2.0` source + README (`/tmp/opencode/gsi/lib/google_sign_in.dart`, `README.md`) — API surface, platform support, initialize-once contract, exception codes.
- `firebase_auth 7.1.0` / `firebase_auth_platform_interface 9.2.0` / `firebase_auth_web 6.4.0` installed sources (`~/.pub-cache/hosted/pub.dev`) — `signInWithPopup`, `signInWithRedirect`, `getRedirectResult`, `signInWithCredential`, `linkWithCredential`, `linkWithPopup`, `GoogleAuthProvider.credential`, `FirebaseAuthException.credential`.
- `functions/src/routes/authRoutes.js`, `adminRoutes.js`, `services/firestoreService.js`, `claimsService.js`, `middleware.js`, `test/claimsLastAdmin.test.js` — existing contracts and fake-provider harness shapes.
- `.planning/phases/13-google-social-login/13-CONTEXT.md`, `13-UI-SPEC.md` — locked decisions, copy and widget keys.
- `AGENTS.md`, `.planning/research/STACK.md`, `functions/app.js` (COOP deliberately absent) — project constraints.
