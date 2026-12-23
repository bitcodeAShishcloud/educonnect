# Phase 13: Google Social Login - Context

**Gathered:** 2026-12-22
**Status:** Ready for planning

<domain>
## Phase Boundary

Sign in with Google on Web (popup from the Altare origin) and Android/iOS/macOS (native `google_sign_in` SDK), honest email/password-only copy on Linux/Windows, server-side first-sign-in bootstrap that creates exactly one least-privilege `student` profile, a terminal pending-access screen with Retry and Sign out for signed-in users without a role, typed account-conflict resolution that links Google only after the existing method signs in, and a signed-in Account screen showing email, role and linked providers with a Link Google action. Existing email/password auth, custom-claim RBAC (`admin`/`teacher`/`student`), the FCM token lifecycle and the Phase 12 single-origin Altare host stay intact.

</domain>

<decisions>
## Implementation Decisions

### Google provisioning policy
- A verified first-time Google user with no `users/{uid}` document gets exactly one server-created profile with role `student` via `POST /api/auth/bootstrap`; the user lands on the student dashboard immediately, and `teacher`/`admin` roles still require an admin claims change
- Bootstrap is idempotent, transactional and body-free; role is never inferred from the Google profile, display name or email domain

### Link Google flow
- On `account-exists-with-different-credential` (or `credential-already-in-use` / `email-already-exists`), the client keeps the pending Google credential only in memory; after the user signs in with the existing method, Google is automatically linked to that same uid and a confirmation is shown
- No silent account merge, no second uid for the same email, and no `fetchSignInMethodsForEmail` lookup

### Account surface
- Every role dashboard exposes an AppBar account icon that opens an Account screen showing email, role, linked sign-in providers and a Link Google action; the existing Sign out entry stays where it is

### Auth API & data contracts
- Only verified Google-provider Auth users are auto-provisioned as `student` by `POST /api/auth/bootstrap`; non-Google verified Auth users without a profile stay pending until an admin assigns a role — **Reversibility:** costly — the server-enforced Auth provisioning policy and any profiles it creates persist; switching to admin-approval-only later requires changing the route and handling already-provisioned profiles
- Extending the existing admin claims route so assigning a role by uid creates a missing `users/{uid}` document from the Auth record with the assigned role inside the transaction plus audit — **Reversibility:** costly — this changes a published admin API contract and creates profile documents on role assignment
- Extending `GET /api/auth/me` with a `providers` allow-list array (`password`, `google.com`) read live from Auth `providerData` — **Reversibility:** costly — this changes a published API response contract consumed by the Account screen

### Decided autonomously
- [Platform implementation] Q: "Which Google sign-in path runs per target?" → Selected: "Web uses FirebaseAuth.signInWithPopup(GoogleAuthProvider()); Android/iOS/macOS use google_sign_in 7.x initialize/authenticate then GoogleAuthProvider.credential(idToken) and signInWithCredential; Linux/Windows render no Google button and show fixed email/password-only copy; web never calls google_sign_in.authenticate()" — cheap to undo: the platform branch lives in one Flutter auth helper and ships with the app build
- [Popup handling] Q: "What happens when the web popup is blocked or closed?" → Selected: "Fall back to signInWithRedirect when popup-blocked; treat popup-closed-by-user and cancelled as no-ops; map other failures to fixed non-leaking copy; never render raw SDK payloads" — cheap to undo: one helper branch
- [Auth lifecycle] Q: "How do Google sign-ins refresh claims and sign out?" → Selected: "After bootstrap call refreshRole() (forced getIdToken(true) then invalidate roleProvider); reuse signOut() which unsubscribes the announcement topic before FirebaseAuth.signOut; AuthGate authStateChanges listener handles FCM token unregister; no client-side role inference or navigation" — cheap to undo: reuses existing seams with local code
- [Pending state] Q: "What renders for a signed-in user whose role is still null?" → Selected: "Terminal PendingAccessScreen with Retry/Check again (forced token refresh plus roleProvider invalidation and bootstrap retry where applicable) and Sign out; never the 40dp indefinite spinner" — cheap to undo: widget and state change in AuthGate
- [Bootstrap transaction] Q: "How is bootstrap idempotent and duplicate-safe?" → Selected: "Transaction reads users/{uid}, then duplicate-email query only when missing; creates one student doc; setRole merge-safe after commit; repeat call returns existing role with no writes; typed 409 USER_EXISTS and 403 EMAIL_NOT_VERIFIED; body is ignored" — cheap to undo: service logic with unit tests
- [Admin create conflict] Q: "What does POST /api/admin/users do when the email already exists in Auth?" → Selected: "Call getUserByEmail first and return typed 409 USER_EXISTS containing the existing uid; never create a duplicate Auth user; audit only successful creates" — cheap to undo: route handler and tests
- [Conflict mapping] Q: "How are Google account conflict errors handled?" → Selected: "Catch account-exists-with-different-credential, credential-already-in-use and email-already-exists with fixed copy; retain only the pending Google credential in memory during existing-method sign-in, then linkWithCredential to the same uid; never fetchSignInMethodsForEmail or auto-merge" — cheap to undo: client auth helper logic
- [Role safety] Q: "Can Google profile or email domain determine role or authorization?" → Selected: "No; role comes only from server-written custom claims; bootstrap reads email/emailVerified/provider from the Auth record; privileged role changes stay admin-only on /auth/claims" — cheap to undo: invariant enforced in service code and tests

### the agent's Discretion
The user did not select "You decide" for any area. Low-level copy, layout placement, internal naming and test structure remain implementation details for planning (for example exact Google button label, Linux/Windows note wording, pending-access copy, Account screen layout and admin assign-by-uid form placement).

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `functions/src/routes/authRoutes.js` — `GET /auth/me` fixed projection and `POST /auth/claims` admin role change with last-admin guard, transaction + audit and merge-safe `setRole`; extend with `POST /auth/bootstrap` and role-by-uid missing-profile creation
- `functions/src/services/claimsService.js` — merge-safe `setRole(uid, role)` preserving unrelated claims, with injectable Auth provider for tests
- `functions/src/services/firestoreService.js` — `buildUserDoc`, `createAuthUser`, `updateAuthUser`, `getDocument`, `db` and audited-transaction helpers; needs Auth-record/`getUserByEmail` read and duplicate-email query for bootstrap and admin conflict
- `functions/src/middleware.js` — `authenticate` extracts only `{uid, role}` from a verified token; `requireRole`, `authorizePrivileged`, `ApiError`; bootstrap mounts behind `authenticate` only
- `functions/src/services/auditService.js` and `constants/auditActions.js` — `buildEntry`, `recordWithin`, `record`, `USER_CREATE`, `ROLE_CHANGE` for bootstrap/admin conflict/role assignment
- `app/lib/core/auth/auth_providers.dart` — `authStateProvider`, `roleProvider`, `signOut()` (topic unsubscribe first) and `refreshRole(ref)` forced refresh seam
- `app/lib/core/auth/auth_gate.dart` and `app/lib/core/routing/app_router.dart` — status gate, FCM listener, pending spinner to replace with terminal screen; `RoleRouter`/`NoRoleView`
- `app/lib/core/routing/adaptive_shell.dart` — shared AppBar/NavigationBar/NavigationRail shell; integration point for the account icon
- `app/lib/features/auth/sign_in_screen.dart` — email/password form with inline `ErrorBanner`, 40dp spinner and 48dp Sign In button; add Continue with Google and platform note
- `app/lib/shared/widgets/error_banner.dart` — fixed non-leaking copy constants such as `kSignInErrorCopy`
- `functions/test/` Node `--test` suites and integration tests — injectable Firestore/Auth seams and emulator-driven RBAC/claims tests

### Established Patterns
- Admin SDK access only in services; thin route handlers; mount-time role guards; identity/role only from the verified token; request body never an authority source
- Document write + audit in one Firestore transaction; claim write (`setRole`) after commit; document-first/claim-second ordering; `TOKEN_STALE` recovery through forced token refresh
- Riverpod providers drive UI; client never authorizes from decoded claims; `AuthGate` reacts only to auth stream and role provider
- Material 3 tokens: 8-point spacing multiples, weights 400/600, `#0D47A1` accent for primary actions, 48dp hit targets, fixed copy constants

### Integration Points
- `functions/app.js` mounts `createAuthRouter()` under `/api`; `POST /api/auth/bootstrap` rides the same router; `POST /api/auth/claims` is the admin role-by-uid path
- Firebase Auth Google provider and authorized domains (including the Altare host from Phase 12 `FIREBASE.md §10`) are operator console setup; no credentials in repo
- `app/pubspec.yaml` currently lacks `google_sign_in`; add the verified 7.x pin compatible with Flutter 3.50.1 / Dart 3.14.0 using the local toolchain `/home/oncehuman/flutter-350/bin/flutter`
- `app/lib/features/admin/users_screen.dart` already owns create-account and per-user role dropdown (claims route call); add assign-role-by-uid UI
- Committed `public/` web bundle needs a rebuild with `scripts/build-web.sh` (origin-only `API_BASE_URL`) after client changes so the deployed web target carries Phase 13; Flutter 3.50.1 is available at `/home/oncehuman/flutter-350/bin/flutter`, device/live-provider UAT remains operator work

</code_context>

<specifics>
## Specific Ideas

- User answers: first-time verified Google user -> create a `student` profile immediately; account conflict -> auto-link Google after signing in with the existing method; linked-provider/link UI -> App bar account icon on every dashboard opening an Account screen.
- Accepted contracts: bootstrap auto-provisions only verified Google-provider users; admin role-by-uid creates a missing profile from the Auth record; `GET /api/auth/me` carries provider ids.
- Research flags to verify at UAT: Firebase project "one account per email" setting and trusted-provider behavior, the popup from the Altare origin, and the unproven macOS `google_sign_in` path.
- Phase 13 requires operator device UAT for real Google sign-in on Android/iOS, the web popup on the deployed origin and the account-conflict link flow (no Google credentials or devices in this environment).

</specifics>

<deferred>
## Deferred Ideas

- Provider badges in the admin user list — useful admin UX but outside GOOGLE-01..05
- Google display name/photo mirrored into the user profile — additive fields deferred
- Blocking functions (`beforeSignIn`) or invite allow-list for closed registration — requires Identity Platform upgrade
- Sign in with Apple — App Store consideration after Google ships
- Real Android/iOS/macOS device UAT and live web popup on the Altare origin — operator run after deploy

</deferred>
