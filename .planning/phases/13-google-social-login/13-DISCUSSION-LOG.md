# Phase 13: Google Social Login - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-22
**Phase:** 13-google-social-login
**Areas discussed:** Google provisioning, Link Google flow, Account surface, Auth API & data contracts

---

## Google provisioning

| Option | Description | Selected |
|--------|-------------|----------|
| Create a student profile | Write exactly one `users/{uid}` document with role `student` and set the matching claim; the user enters the student dashboard immediately. Teacher/admin roles still require an admin. | ✓ |
| Hold for admin role assignment | Create no role claim; the user sees the pending-access screen with Retry and Sign out until an admin assigns a role by uid. | |
| You decide | Leave the choice to the agent. | |

**User's choice:** Create a student profile
**Notes:** First-time verified Google user enters the student dashboard immediately; teacher/admin still require an admin.

### Auth API & data contracts

| Question | Option | Description | Selected |
|----------|--------|-------------|----------|
| Q1 Bootstrap scope | Only verified Google-provider Auth users | Matches GOOGLE-02; non-Google no-profile users stay pending for admin assignment. | ✓ |
| Q1 Bootstrap scope | Any verified Auth user without a profile | Also auto-provisions email/password Auth-only users as student. | |
| Q2 Assign role by missing uid | Extend the admin claims route to create the missing profile | Creates `users/{uid}` from the Auth record with the assigned role (transaction + audit). | ✓ |
| Q2 Assign role by missing uid | Keep 404; admin must pre-create the profile first | Pending users without a profile cannot be assigned a role by uid. | |
| Q3 Linked providers | Add a `providers` allow-list array to `GET /api/auth/me` | Reads live from Auth `providerData`; values limited to `password`, `google.com`. | ✓ |
| Q3 Linked providers | Add a separate `GET /api/auth/providers` route | New route for provider ids only. | |

**User's choice:** Accept all recommended answers for Q1, Q2 and Q3.
**Notes:** Hard-to-reverse Auth API & data contract choices accepted with recommendations.

---

## Link Google flow

| Option | Description | Selected |
|--------|-------------|----------|
| Auto-link after existing sign-in | Keep the pending Google credential in memory; after the existing-method sign-in succeeds, link it to the same uid and confirm. | ✓ |
| Confirm before linking | After the existing-method sign-in succeeds, show a confirmation dialog asking whether to link Google to this account. | |
| Link manually from Account | After signing in with the existing method, the user opens an Account screen and taps Link Google when ready. | |
| You decide | Leave the choice to the agent. | |

**User's choice:** Auto-link after existing sign-in
**Notes:** Pending credential stays in memory only; no auto-merge and no second uid.

---

## Account surface

| Option | Description | Selected |
|--------|-------------|----------|
| App bar account icon | An account icon on every role dashboard opens an Account screen with email, role, linked providers, Link Google, and Sign out stays in its existing place. | ✓ |
| Account nav destination | Add an Account destination to every role's NavigationBar/NavigationRail destination list. | |
| Inside sign-out dialog | Extend the existing AppBar sign-out dialog with account info, linked providers, and Link Google. | |
| You decide | Leave the choice to the agent. | |

**User's choice:** App bar account icon
**Notes:** Existing Sign out entry is unchanged.

---

## Decided autonomously

[auto] [Platform implementation] — Q: "Which Google sign-in path runs per target?" → Selected: "Web uses FirebaseAuth.signInWithPopup(GoogleAuthProvider()); Android/iOS/macOS use google_sign_in 7.x initialize/authenticate then GoogleAuthProvider.credential(idToken) and signInWithCredential; Linux/Windows render no Google button and show fixed email/password-only copy; web never calls google_sign_in.authenticate()" (reversible technical — decided autonomously: platform branch lives in one Flutter auth helper and ships with the app build)
[auto] [Popup handling] — Q: "What happens when the web popup is blocked or closed?" → Selected: "Fall back to signInWithRedirect when popup-blocked; treat popup-closed-by-user and cancelled as no-ops; map other failures to fixed non-leaking copy; never render raw SDK payloads" (reversible technical — decided autonomously: one helper branch)
[auto] [Auth lifecycle] — Q: "How do Google sign-ins refresh claims and sign out?" → Selected: "After bootstrap call refreshRole() (forced getIdToken(true) then invalidate roleProvider); reuse signOut() which unsubscribes the announcement topic before FirebaseAuth.signOut; AuthGate authStateChanges listener handles FCM token unregister; no client-side role inference or navigation" (reversible technical — decided autonomously: reuses existing seams with local code)
[auto] [Pending state] — Q: "What renders for a signed-in user whose role is still null?" → Selected: "Terminal PendingAccessScreen with Retry/Check again (forced token refresh plus roleProvider invalidation and bootstrap retry where applicable) and Sign out; never the 40dp indefinite spinner" (reversible technical — decided autonomously: widget and state change in AuthGate)
[auto] [Bootstrap transaction] — Q: "How is bootstrap idempotent and duplicate-safe?" → Selected: "Transaction reads users/{uid}, then duplicate-email query only when missing; creates one student doc; setRole merge-safe after commit; repeat call returns existing role with no writes; typed 409 USER_EXISTS and 403 EMAIL_NOT_VERIFIED; body is ignored" (reversible technical — decided autonomously: service logic with unit tests)
[auto] [Admin create conflict] — Q: "What does POST /api/admin/users do when the email already exists in Auth?" → Selected: "Call getUserByEmail first and return typed 409 USER_EXISTS containing the existing uid; never create a duplicate Auth user; audit only successful creates" (reversible technical — decided autonomously: route handler and tests)
[auto] [Conflict mapping] — Q: "How are Google account conflict errors handled?" → Selected: "Catch account-exists-with-different-credential, credential-already-in-use and email-already-exists with fixed copy; retain only the pending Google credential in memory during existing-method sign-in, then linkWithCredential to the same uid; never fetchSignInMethodsForEmail or auto-merge" (reversible technical — decided autonomously: client auth helper logic)
[auto] [Role safety] — Q: "Can Google profile or email domain determine role or authorization?" → Selected: "No; role comes only from server-written custom claims; bootstrap reads email/emailVerified/provider from the Auth record; privileged role changes stay admin-only on /auth/claims" (reversible technical — decided autonomously: invariant enforced in service code and tests)

## the agent's Discretion

The user did not select "You decide" for any area. Low-level copy, layout placement, internal naming and test structure remain planning details.

## Deferred Ideas

- Provider badges in the admin user list (outside GOOGLE-01..05)
- Google display name/photo mirrored into the profile
- Blocking functions / invite allow-list for closed registration
- Sign in with Apple
- Real device and live-origin UAT (operator)
