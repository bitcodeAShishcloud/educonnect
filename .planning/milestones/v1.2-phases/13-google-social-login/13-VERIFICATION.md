---
phase: 13-google-social-login
verified: 2026-12-23T02:35:00Z
status: passed
score: 6/6 must-haves verified
covered_files:
  - ".planning/phases/13-google-social-login/13-01-PLAN.md"
  - ".planning/phases/13-google-social-login/13-01-SUMMARY.md"
  - ".planning/phases/13-google-social-login/13-02-PLAN.md"
  - ".planning/phases/13-google-social-login/13-02-SUMMARY.md"
  - ".planning/phases/13-google-social-login/13-03-PLAN.md"
  - ".planning/phases/13-google-social-login/13-03-SUMMARY.md"
  - ".planning/phases/13-google-social-login/13-04-PLAN.md"
  - ".planning/phases/13-google-social-login/13-04-SUMMARY.md"
  - ".planning/phases/13-google-social-login/13-05-PLAN.md"
  - ".planning/phases/13-google-social-login/13-05-SUMMARY.md"
  - ".planning/phases/13-google-social-login/13-06-PLAN.md"
  - ".planning/phases/13-google-social-login/13-06-SUMMARY.md"
  - ".planning/phases/13-google-social-login/13-07-PLAN.md"
  - ".planning/phases/13-google-social-login/13-07-SUMMARY.md"
  - "FIREBASE.md"
  - "app/lib/core/api/api_client.dart"
  - "app/lib/core/auth/auth_gate.dart"
  - "app/lib/core/auth/auth_providers.dart"
  - "app/lib/core/auth/google_auth.dart"
  - "app/lib/core/permissions/caller.dart"
  - "app/lib/core/routing/adaptive_shell.dart"
  - "app/lib/features/admin/users_screen.dart"
  - "app/lib/features/auth/account_screen.dart"
  - "app/lib/features/auth/pending_access_screen.dart"
  - "app/lib/features/auth/sign_in_screen.dart"
  - "app/pubspec.lock"
  - "app/pubspec.yaml"
  - "app/test/account_screen_test.dart"
  - "app/test/adaptive_shell_test.dart"
  - "app/test/admin_users_test.dart"
  - "app/test/api_client_test.dart"
  - "app/test/caller_provider_test.dart"
  - "app/test/google_auth_test.dart"
  - "app/test/pending_access_test.dart"
  - "app/test/sign_in_google_test.dart"
  - "docs/TEST-RESULTS.md"
  - "functions/src/middleware.js"
  - "functions/src/routes/adminRoutes.js"
  - "functions/src/routes/authRoutes.js"
  - "functions/src/services/firestoreService.js"
  - "functions/test/admin-audit.test.js"
  - "functions/test/adminUserConflict.test.js"
  - "functions/test/apiErrorDetails.test.js"
  - "functions/test/authBootstrap.test.js"
  - "functions/test/authMeProviders.test.js"
  - "functions/test/claimsByUid.test.js"
  - "functions/test/claimsLastAdmin.test.js"
  - "public/build-info.json"
covered_digest: "v4:sha256:f15ad06ac77a216f522d432fc9a809eaa7a35b8d1442425610c5b776f4d0c7a4"
behavior_unverified: 0
overrides_applied: 0
deferred:
  - truth: "Google sign-in works live from the deployed Altare origin (web popup, or redirect fallback when popup is blocked) and on real Android/iOS/macOS devices via the native google_sign_in SDK, including first-time bootstrap and Link Google for existing accounts."
    addressed_in: "Operator device/live-provider UAT (docs/TEST-RESULTS.md §v1.2 deferred operator UAT)"
    evidence: "No Google credentials/client IDs, authorized live Altare domain, physical devices, or macOS host are available here. Web popup and native branches are covered by injectable unit/widget fakes only; google_sign_in 7.2.0 native paths and macOS remain unproven live. GOOGLE-01..05 remain unchecked/Pending until operator verification."
  - truth: "The live Firebase project enforces 'one account per email address' and returns the expected credential-already-in-use conflict in both orders (admin-created email first, Google first); the operator verifies conflict resolution by signing in with the existing method and linking Google, plus Linux/Windows honest email/password copy on those desktops."
    addressed_in: "Operator live-console and desktop UAT"
    evidence: "Conflict behavior is tested with fake Auth/Firestore seams (typed 409 USER_EXISTS; in-memory pending credential; link after existing-method sign-in). The real Firebase project setting, popup behavior and desktop copy cannot be exercised in this environment."
  - truth: "The Functions integration emulator suites are green against the current HEAD."
    addressed_in: "Milestone closeout verification backlog (docs/TEST-RESULTS.md §Functions integration emulator suites)"
    evidence: "The 19 integration files were not re-run during the v1.2 closeout; their last observed green baseline was Phase 11 (2026-12-14, 19 files / 88 tests). Phase 14 later modified two of those files, so that baseline must not be attributed to current HEAD."
---

# Phase 13: Google Social Login Verification Report

**Phase Goal:** A user can sign in with Google on web (popup) and native mobile, a first-time Google user gets exactly one least-privilege profile, and a signed-in user with no role lands on a terminal pending-access screen instead of an endless spinner — without breaking the existing sign-in FCM token lifecycle.
**Verified:** 2026-12-23T02:35:00Z
**Status:** passed (in-repo implementation; live Google/device UAT is deferred and NOT claimed verified)

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Platform-branched Google auth: web uses `signInWithPopup` (redirect only on popup-blocked), native uses `google_sign_in` 7.2.0 + `signInWithCredential`, and Linux/Windows show honest email/password copy instead of a Google button; web never calls native `authenticate()`. | ✓ VERIFIED | `app/lib/core/auth/google_auth.dart` exports the evaluator/backends; `google_auth_test.dart` (21 cases) and `sign_in_google_test.dart` (11 cases) pass inside Flutter 432/432 (exit 0); analyzer clean. |
| 2 | A first-time Google user gets exactly one student-only profile via server `POST /auth/bootstrap` (idempotent, transactional, body ignored); non-Google stays pending; unverified is refused; duplicate emails are typed `409 USER_EXISTS` in both orders. | ✓ VERIFIED | `functions/test/authBootstrap.test.js` (8), `adminUserConflict.test.js` (5), `apiErrorDetails.test.js` (4), `claimsByUid.test.js` (6), `claimsLastAdmin.test.js` (8) pass inside backend 419/419; `authRoutes.js`/`firestoreService.js`/`middleware.js` implement the locked contract. |
| 3 | A signed-in user with no role sees a terminal pending-access screen with Retry/Check again and Sign out (never an endless spinner); role is never written client-side. | ✓ VERIFIED | `app/lib/features/auth/pending_access_screen.dart` + pure `authSurfaceFor` in `auth_gate.dart`; `pending_access_test.dart` (14 cases), including automatic single bootstrap, forced token refresh/invalidation and sign-out clearing. |
| 4 | An existing email/password user can resolve a Google conflict by signing in with the existing method and linking Google; Account shows email, role, linked providers and Link Google where supported. | ✓ VERIFIED | `google_auth.dart` conflict capture/link, `account_screen.dart`, `caller.dart` provider projection, `adaptive_shell.dart` account entry; `account_screen_test.dart` (12), `caller_provider_test.dart`, `adaptive_shell_test.dart`, `sign_in_google_test.dart` pass; `authMeProviders.test.js` (7) passes. |
| 5 | Admin can assign a role by UID from the users screen with typed 404/LAST_ADMIN/generic feedback, and duplicate create shows fixed copy from additive `details.uid`; API `details` parsing is additive. | ✓ VERIFIED | `app/lib/features/admin/users_screen.dart`, `api_client.dart`; `admin_users_test.dart` (17 cases) and `api_client_test.dart` details cases pass; `claimsByUid.test.js`/`claimsLastAdmin.test.js`/`adminUserConflict.test.js` pass. |
| 6 | Provider setup docs and committed web bundle reflect Google login; analyzer and full suites are clean at the closing bundle commit. | ✓ VERIFIED | `FIREBASE.md` §3/§10/§13 updated with Google provider/authorized-domain/client-ID placeholders; `4e97e96` rebuilt `public/` at `dfa3fe0`; `flutter analyze` `No issues found!`; Flutter 432/432 and backend 419/419 pass. |

**Score:** 6/6 in-repo must-haves verified. Live device/popup/provider checks are deferred, not counted as verified.

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `functions/src/routes/authRoutes.js`, `services/firestoreService.js`, `src/middleware.js` | Bootstrap, claims-by-uid recovery, `/auth/me` email/providers, typed errors | ✓ VERIFIED | Tested by authBootstrap/authMeProviders/apiErrorDetails/claimsByUid/claimsLastAdmin suites |
| `app/lib/core/auth/google_auth.dart` | Web popup/redirect, native SDK, conflict link abstraction | ✓ VERIFIED | Platform matrix tested with injectable backends; no widget imports SDK directly |
| `app/lib/features/auth/pending_access_screen.dart`, `auth_gate.dart` | Terminal pending state + sign-out clearing | ✓ VERIFIED | 14 pending tests; no-role surface is terminal |
| `app/lib/features/auth/account_screen.dart`, `features/auth/sign_in_screen.dart` | Provider rows, Link Google, conflict UI, desktop note | ✓ VERIFIED | Account/sign-in widget suites pass |
| `app/lib/features/admin/users_screen.dart`, `app/lib/core/api/api_client.dart` | Assign-by-UID card and additive error `details` | ✓ VERIFIED | Widget/parse tests pass |
| `FIREBASE.md`, `public/build-info.json` | Google setup docs + refreshed bundle | ✓ VERIFIED | Doc contract green; current bundle origin stamp dfa3fe0 |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `sign_in_screen.dart` | `google_auth.dart` | Google auth service provider | ✓ WIRED | Widget tests exercise popup/redirect/native/desktop branches through fakes |
| `sign_in_screen.dart` | `POST /api/auth/bootstrap` | Pending credential + AuthGate/PendingAccessScreen | ✓ WIRED | One automatic attempt per mount; Retry re-reads server state via forced token refresh |
| `PendingAccessScreen` | `roleProvider` | Forced `getIdToken(true)` + invalidation | ✓ WIRED | Tests confirm role only comes from refreshed server claims |
| `AuthGate` login | `signIn_screen.dart` | Email/password sign-in then pending Google link | ✓ WIRED | `sign_in_google_test.dart` covers link success/failure and credential retention |
| `UsersScreen` assign card | `POST /api/auth/claims` | `allowed: {'uid','role'}` + typed feedback | ✓ WIRED | Widget tests cover 404/409 LAST_ADMIN/success; backend tests cover recovery/audit |
| `adminRoutes.js` create | conflict details | `409 USER_EXISTS` + `details.uid` | ✓ WIRED | Backend and widget tests cover precheck and race mapping |

### Requirements Coverage

| Requirement | Status | Blocking Issue |
|-------------|--------|----------------|
| GOOGLE-01: Google sign-in on web/native; honest Linux/Windows copy | ✗ PENDING — implementation verified, live/device UAT open | No Google credentials, deployed authorized origin or physical devices; GOOGLE-01 unchecked |
| GOOGLE-02: least-privilege single bootstrap profile; typed duplicate conflict | ✗ PENDING — implementation verified, live-project UAT open | Fake seams prove logic; live Firebase project settings/order behavior not checked |
| GOOGLE-03: terminal pending-access screen with Retry/Sign out | ✗ PENDING — implementation verified, live account UAT open | Widget tests pass; live signed-in no-role account check pending |
| GOOGLE-04: resolve email/password conflict by existing sign-in + link Google | ✗ PENDING — implementation verified, live link-flow UAT open | Real popup/provider link flow and both conflict orders pending operator run |
| GOOGLE-05 (P2): link Google from profile and see linked providers | ✗ PENDING — implementation verified, live provider check open | Provider projection/account UI tested; live linked-provider status pending |

**Coverage:** 0/5 requirements marked satisfied live; 5/5 in-repo implementation surfaces verified.

### Deferred Operator UAT

1. **Web popup on deployed Altare origin** — add the Altare host to Firebase Auth Authorized domains, wait for propagation, then verify popup sign-in (no strict COOP) and redirect fallback from the deployed origin.
2. **Native devices** — verify Android/iOS/macOS Google sign-in (including unproven macOS path), first-time bootstrap, pending-access screen, admin role assignment by UID, and Link Google; verify Linux/Windows email/password copy.
3. **Conflict + provider behavior** — confirm the real project's "one account per email" behavior in both account-creation orders and resolve a conflict by linking after existing-method sign-in.
4. **Integration suites** — re-run the 19 Functions integration emulator files at current HEAD; they were not re-run in this closeout (last green Phase 11 baseline does not cover Phase 14's integration edits).

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| — | — | No TODO/FIXME/stubs or credential material in phase-modified source/tests; fixed UI copy mapped from error codes only | ℹ️ Info | None |

## Gaps Summary

No in-repo gaps: platform routing, bootstrap, pending access, conflict linking, account provider UI, admin assign-by-UID and additive error details pass unit/widget suites, analyzer and the rebuilt bundle. All live Google sign-in/popup/device checks remain deferred operator UAT above; GOOGLE-01..05 stay unchecked/Pending.

---
_Verified: 2026-12-23T02:35:00Z_
_Verifier: the agent (in-repo verification; live Google/device UAT deferred)_
