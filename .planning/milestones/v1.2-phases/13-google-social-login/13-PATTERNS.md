# Phase 13: Google Social Login - Pattern Map

**Mapped:** 2026-12-22
**Files analyzed:** 19 new/modified source, test and doc artifacts (+ `public/` regenerated)
**Analogs found:** 17 strong / 19 (2 partial: the new `google_sign_in` platform driver and the committed web bundle rebuild)

> All analog paths below are git-tracked source. Where an analog is a test, its fake-provider harness is the pattern to reuse, not its assertions.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `functions/src/routes/authRoutes.js` (modify) | route / HTTP handler | request-response + transaction | itself (`/auth/me`, `/auth/claims`) | exact |
| `functions/src/routes/adminRoutes.js` (modify) | route / HTTP handler | request-response | itself (`POST /users`) | exact |
| `functions/src/services/firestoreService.js` (modify) | service / data access | CRUD + Auth SDK | itself (`createAuthUser`, `getDocument`) | exact |
| `functions/src/middleware.js` (modify) | middleware / error contract | request-response | itself (`ApiError`, `errorHandler`) | exact |
| `functions/test/authBootstrap.test.js` (new) | test | transactional fake store | `functions/test/claimsLastAdmin.test.js` | role-match |
| `functions/test/authMeProviders.test.js` (new) | test | route + fake Auth | `functions/test/authorize.test.js` + claims fake | role-match |
| `functions/test/claimsByUid.test.js` (new) | test | transactional fake store | `functions/test/claimsLastAdmin.test.js` | exact |
| `functions/test/adminUserConflict.test.js` (new) | test | route + fake Auth | `functions/test/adminRoutes.test.js` | role-match |
| `functions/test/apiErrorDetails.test.js` (new) | test | pure middleware | `functions/test/scaffold.test.js` | role-match |
| `app/lib/core/auth/google_auth.dart` (new) | client service / platform branch | SDK → Firebase credential | `app/lib/core/notifications/notification_service.dart` + `local_platform.dart` | strong |
| `app/lib/features/auth/sign_in_screen.dart` (modify) | widget / form | user gesture → SDK | itself | exact |
| `app/lib/features/auth/pending_access_screen.dart` (new) | widget / terminal state | bootstrap + token refresh | `app/lib/features/auth/sign_in_screen.dart` + `NoRoleView` | strong |
| `app/lib/core/auth/auth_gate.dart` (modify) | widget / gate | auth stream + role provider | itself | exact |
| `app/lib/features/auth/account_screen.dart` (new) | widget / pushed route | `/auth/me` read + link write | `app/lib/features/admin/users_screen.dart` (form/status) | strong |
| `app/lib/core/routing/adaptive_shell.dart` (modify) | widget / shell | navigation action | itself (`_appBarSignOutButton`) | exact |
| `app/lib/core/permissions/caller.dart` (modify) | model / parser | JSON projection | itself (`Caller.fromJson`) | exact |
| `app/lib/features/admin/users_screen.dart` (modify) | widget / CRUD form | API write + list reload | itself (`_create`, `_changeRole`) | exact |
| `app/pubspec.yaml` + `app/pubspec.lock` (modify) | manifest / lockfile | dependency resolution | itself (pinned pins) | exact |
| `app/test/google_auth_test.dart`, `sign_in_google_test.dart`, `pending_access_test.dart`, `account_screen_test.dart` (new) and `admin_users_test.dart`, `adaptive_shell_test.dart`, `caller_provider_test.dart` (modify) | test | widget/unit | `app/test/admin_users_test.dart` (`_StubClient`, ProviderScope overrides) | strong |
| `FIREBASE.md` (modify) | doc / operator runbook | static instructions | itself §3/§10 | exact |
| `public/**` (regenerate) | build artifact | compiled bundle | previous `public/` commit `5877c26` | exact (mechanical) |

## Pattern 1: Backend route stays thin; Admin SDK only in services

Analog: `functions/src/routes/adminRoutes.js` (`POST /users`) + `functions/src/services/firestoreService.js`.

```js
// adminRoutes.js
const userRecord = await createAuthUser(email, displayName);
const uid = userRecord.uid;
const claim = await setRole(uid, role);
await runAuditedTransaction(async (transaction) => {
  transaction.set(db().collection('users').doc(uid), buildUserDoc(uid, email, role, displayName));
  return { result: null, audit: buildEntry({ actor, action: AUDIT_ACTIONS.USER_CREATE, ... }) };
});
```

Rules to replicate:
- New Auth reads/writes (`getAuthUser`, `findAuthUserByEmail`) go in `firestoreService` beside `createAuthUser`, using the existing `authProvider()` seam so tests inject a fake.
- The route validates input first, then calls services; it never touches `getAuth()` directly.
- Auth side effects stay **outside** Firestore transactions; document + audit commit together; claims after commit.

## Pattern 2: Transaction + audit + claim ordering

Analog: `functions/src/routes/authRoutes.js` `POST /auth/claims`.

```js
await firestore.runTransaction(async (transaction) => {
  const snap = await transaction.get(ref);
  ...
  transaction.update(ref, update);
  recordWithin(transaction, firestore, buildEntry({ ... }));
});
const result = await setRole(uid, role); // only after commit
res.status(200).json(result);
```

For bootstrap: read `users/{uid}` first, query duplicates only when missing, `transaction.set(buildUserDoc(...))`, co-write `USER_CREATE`, then `setRole` only when a profile was created. For claims-by-uid: missing doc → `transaction.set` + `USER_CREATE`; existing doc → current update path unchanged (last-admin guard, teacher permission delete, `ROLE_CHANGE`).

## Pattern 3: Typed errors and fixed client copy

Analog: `functions/src/middleware.js` + `app/lib/core/api/api_client.dart` + `app/lib/shared/widgets/error_banner.dart`.

- `ApiError(code, status, message)` → `{ error: { code, message } }`; extend with optional `details` serialized only when supplied.
- Client `ApiException` parses only `code`/`message` (and the new `details`); UI maps codes to constants, never renders server text.
- Fixed copy lives once in `google_auth.dart` / `error_banner.dart` and is asserted verbatim in tests.

## Pattern 4: Platform branching in one helper

Analog: `app/lib/core/notifications/local_platform.dart` `desktopFallbackSupported` (`kIsWeb` checked before `defaultTargetPlatform`) and `notification_service.dart` facade.

```dart
bool get desktopFallbackSupported {
  if (kIsWeb) return false;
  return defaultTargetPlatform == TargetPlatform.linux || ...;
}
```

Phase 13 mirrors this with `googleAuthPlatformFor({required bool isWeb, required TargetPlatform platform})` returning `web | native | unsupported`, and one `GoogleAuthService` facade the widgets call. Widgets never import `google_sign_in` directly.

## Pattern 5: Riverpod provider seams in widget tests

Analog: `app/test/admin_users_test.dart`.

```dart
final overrides = [
  apiClientProvider.overrideWithValue(ApiClient(baseUrl: 'http://localhost:5001', httpClient: stub, getIdToken: () async => 'test-token')),
  tokenRefreshHandlerProvider.overrideWithValue(onRefresh),
];
await tester.pumpWidget(ProviderScope(overrides: overrides, child: MaterialApp(home: ...)));
```

Add `googleAuthServiceProvider`, `googleAuthPlatformProvider` and (for pending) `tokenRefreshHandlerProvider` overrides so widget tests never touch Firebase or the plugin channels. `callerProvider` is overridden with a plain `Caller` for the Account screen tests.

## Pattern 6: AppBar actions

Analog: `AdaptiveShell._appBarSignOutButton` (Semantics + Tooltip + `IconButton` with `BoxConstraints(minWidth: 48, minHeight: 48)`).

The account icon is the same shape with `Icons.account_circle_outlined`, `Colors.black87`, key `appbar-account`, inserted **before** the destructive sign-out action; it pushes `AccountScreen` on the root navigator.

## Pattern 7: Fixing test copy and keys together

Every string in the Copywriting Contract and every key in the Screen anatomy (`sign-in-google`, `sign-in-google-note`, `pending-access-screen`, `account-screen`, `appbar-account`, `assign-role-card`, …) is a shared constant or a literal `Key` asserted by a widget test. A copy change without its test update fails the suite.

## Anti-patterns carried from the repo's history

- Pathless `authenticate` in the static/SPA path (Phase 12) — never reintroduce.
- Role read from a response body or decoded client claim as authority (`token_refresh_hook.dart` comments) — the role always comes from the forced token/server.
- Raw SDK payload rendered in UI (`error_banner.dart`) or raw Auth record returned by an API.
- Caching the caller profile/permissions (`middleware.js` fresh-read contract) — the Account screen reuses the one provider read, never caches in module scope.
