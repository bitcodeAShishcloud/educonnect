---
phase: 06-permission-model-audit-foundation
reviewed: 2026-12-12T03:50:31Z
depth: standard
files_reviewed: 24
files_reviewed_list:
  - app/lib/core/permissions/caller.dart
  - app/lib/core/permissions/caller_provider.dart
  - app/lib/core/permissions/permission_keys.dart
  - app/lib/core/auth/claims_refresh_observer.dart
  - app/lib/features/admin/admin_read_providers.dart
  - app/lib/features/admin/audit_log_screen.dart
  - app/lib/features/admin/overview_screen.dart
  - app/lib/features/admin/permissions_screen.dart
  - app/lib/features/teacher/exam_builder_screen.dart
  - app/lib/features/teacher/meetings_screen.dart
  - functions/src/constants/auditActions.js
  - functions/src/constants/permissions.js
  - functions/src/middleware.js
  - functions/src/routes/adminRoutes.js
  - functions/src/routes/authRoutes.js
  - functions/src/routes/teacherRoutes.js
  - functions/src/services/auditService.js
  - functions/src/services/firestoreService.js
  - functions/src/services/permissionService.js
  - firestore.rules
  - firestore.indexes.json
  - scripts/test-firestore-rules.test.js
  - scripts/test-firestore-rules.adversarial.test.js
  - scripts/rules-harness/package.json
findings:
  critical: 1
  warning: 6
  info: 9
  total: 16
  necessity: 0
status: issues_found
---

# Phase 6: Code Review Report

**Reviewed:** 2026-12-12T03:50:31Z
**Depth:** standard
**Files Reviewed:** 24
**Status:** issues_found

## Summary

Adversarial review of the Phase 6 permission/audit source set at standard depth. 16 findings: 1 critical, 6 warnings, 9 info.

The strongest finding is in the role-change route: an invalid `role` string is committed to the target user document (and audited as a successful role change) *before* `setRole` validates it, leaving the target locked behind `TOKEN_STALE`. Warnings cluster around client/server contract edges: the bounded TOKEN_STALE retry is attached only to `/auth/me`, which can never emit TOKEN_STALE, so the teacher write flows that actually receive it have no refresh path; audit date filters serialize local wall-clock time without an offset; and two admin routes compute read-modify-write state outside their transactions.

Focus areas that held under inspection (no finding recorded): `authorizePrivileged` fresh-read with the documented admin bypass and default-deny `requirePermission`; the last-admin guard being a transactional admin-set read in both delete and claims paths; the audit summary allow-list/scalar validation and transactional co-writes; server-only rules for `audit_logs` and the TTL `expire_at` field; and index coverage for all 9 declared audit filter shapes.

## Critical Issues

### CR-01: Role-change route persists an invalid role before validation, corrupting the user document and the audit trail

**File:** `functions/src/routes/authRoutes.js:56-108`
**Issue:** The route only checks that `role` is a non-empty string (lines 62-64). The Firestore transaction then writes `{ role }` to `users/{uid}` (line 92) and records a `role.change` audit entry with `outcome: 'success'` (lines 93-104). Only afterwards does `setRole(uid, role)` (line 108) validate the value against `ALLOWED_ROLES`. A typo or crafted value (`"superadmin"`, `"admin "`, or even a non-string object) is therefore committed to the profile: the target's token role no longer matches the document, so `authorizePrivileged` rejects every privileged request with `TOKEN_STALE` until an admin re-runs the change, and the audit log falsely records a successful role change. `adminRoutes` validates `ALLOWED_ROLES` before writing on user creation, so this route is the inconsistent one.
**Fix:** Validate before the transaction (import `ALLOWED_ROLES` from `../middleware`, already exported):
```js
if (!ALLOWED_ROLES.includes(role)) {
  throw new ApiError(
    'INVALID_ROLE', 422,
    `invalid role '${role}'; allowed roles: ${ALLOWED_ROLES.join(', ')}`
  );
}
```
Keep `setRole`'s own validation as defense in depth, but never write the document first.

## Warnings

### WR-01: Bounded TOKEN_STALE retry is wired only to `/auth/me`, which can never return TOKEN_STALE

**File:** `app/lib/core/permissions/caller_provider.dart:28-47,68-82`
**Issue:** `withStaleTokenRetry` (one forced refresh, one retry, then fixed copy) is the documented client contract for `401 TOKEN_STALE`, but its only caller is `callerProvider`, which fetches `auth/me`. `/auth/me` is guarded by `requireRole` only and never runs `authorizePrivileged` (`functions/src/routes/authRoutes.js:33`), so it cannot emit `TOKEN_STALE` — the retry path is effectively dead. Meanwhile the flows that *do* receive `TOKEN_STALE` from `authorizePrivileged` (teacher create meeting/exam/publish, admin permission PATCH) call `postJson`/`patchJson` directly and only special-case 403 (`exam_builder_screen.dart:369-380,396-405`; `meetings_screen.dart:169-181`; `permissions_screen.dart:155-162`). A stale-claim teacher sees the generic error with no refresh path. The helper also takes a provider `Ref`, so a widget (`WidgetRef`) cannot call it at all.
**Fix:** Change the helper to take the refresh action and the fetch, so both provider and widget callers can use it:
```dart
Future<T> withStaleTokenRetry<T>(
  Future<void> Function() refreshToken,
  Future<T> Function() fetch,
) async { /* same one-refresh/one-retry body */ }
```
Then wrap the teacher write calls: `await withStaleTokenRetry(ref.read(tokenRefreshHandlerProvider), () => _api.postJson(...))`, and on a surviving `TOKEN_STALE` invalidate `callerProvider`.

### WR-02: Audit date filters serialize local wall-clock time without a timezone offset

**File:** `app/lib/features/admin/admin_read_providers.dart:148-168`
**Issue:** `DateTime(y, m, d).toIso8601String()` on a local `DateTime` produces no offset suffix (e.g. `2026-01-01T00:00:00.000`). The server parses it with `Date.parse` (`functions/src/services/auditService.js:268`), and ECMAScript treats offset-less date-times as the *server's* local time (UTC on Cloud Run). For any user not in UTC the selected calendar day is shifted by their offset: a UTC+5:30 admin's "From Jan 1" actually starts at 05:30 local, silently dropping 5.5 hours of entries; a UTC-8 admin's "To Jan 1" ends 8 hours into Jan 2.
**Fix:** Send the instant that local midnight represents:
```dart
params['from'] = DateTime(from.year, from.month, from.day).toUtc().toIso8601String();
params['to'] =
    DateTime(to.year, to.month, to.day, 23, 59, 59, 999).toUtc().toIso8601String();
```

### WR-03: Product assignment computes the merged array outside the transaction (lost update)

**File:** `functions/src/routes/adminRoutes.js:429-450`
**Issue:** `assigned_products` is read with `getDocument` and merged *before* `runAuditedTransaction`; the transaction then writes the precomputed array. Two concurrent assignments of different products both read the same `existing` and the second commit overwrites the first product, while the audit log contains a success entry for each. This is the same race class that `patchClassInTransaction` deliberately solves for class membership.
**Fix:** Read and merge inside the transaction:
```js
await runAuditedTransaction(async (transaction) => {
  const ref = db().collection('users').doc(uid);
  const snap = await transaction.get(ref);
  if (!snap.exists) throw new ApiError('NOT_FOUND', 404, 'user not found');
  const existing = Array.isArray(snap.data().assigned_products)
    ? snap.data().assigned_products : [];
  const assignedProducts = [...new Set([...existing, product])];
  transaction.update(ref, { assigned_products: assignedProducts });
  return { result: assignedProducts, audit: buildEntry({ /* ... */ }) };
});
```

### WR-04: Class creation uses `set` on a client-supplied id and silently overwrites an existing class

**File:** `functions/src/routes/adminRoutes.js:300-317`
**Issue:** `transaction.set(doc(class_id), buildClassDoc(...))` replaces the entire document when `class_id` already exists. A duplicate id wipes the previous class's `teacher_id`/`student_ids` membership (students lose access) and the audit entry still says `class.create`. Nothing in the route checks existence first.
**Fix:** Use a create-only write inside the transaction:
```js
const ref = db().collection('classes').doc(class_id);
const existing = await transaction.get(ref);
if (existing.exists) {
  throw new ApiError('ALREADY_EXISTS', 409, 'class_id already exists');
}
transaction.set(ref, buildClassDoc(class_id, batch_name, teacher_id, student_ids));
```
(or `transaction.create(ref, ...)` if the Admin SDK version supports it).

### WR-05: Meetings "Retry" re-runs scheduling even when the failure came from start/end status

**File:** `app/lib/features/teacher/meetings_screen.dart:184-206,379-382`
**Issue:** `_actionError` is shared by `_schedule` and `_setStatus`, but the Retry button is hardwired to `_schedule`. After a failed "Start class"/"End class" PATCH, pressing Retry posts a brand-new meeting using the current form values (if non-empty) instead of retrying the status change — creating a duplicate meeting.
**Fix:** Store the failed action and retry that: `VoidCallback? _retryAction;` set to `_schedule` or `() => _setStatus(meeting, status)` at each failure site, and use `onPressed: _retryAction` on the Retry button.

### WR-06: Single `_savingUid` guard allows concurrent saves whose responses can clobber each other

**File:** `app/lib/features/admin/permissions_screen.dart:58-61,112-171`
**Issue:** `_savingUid` holds one uid and `finally { _savingUid = null; }` runs even when a *second* save started in the meantime, re-enabling the first row while its request is still in flight. Two saves for the same teacher can then overlap, and because each success handler replaces `_overrides[uid]` with its own response's merged map, an out-of-order response can leave the UI showing a map missing the other toggle's value until a manual refresh. `revert()` on failure can likewise restore a stale snapshot over a later successful save.
**Fix:** Track in-flight requests per uid (e.g. `final Set<String> _savingUids` plus a per-uid request sequence number), only clear the flag for the uid that finished, and apply a response only if it belongs to the latest request for that uid.

## Info

### IN-01: `/auth/me` returns the token role, not the fresh document role it claims to expose

**File:** `functions/src/routes/authRoutes.js:30-44`
**Issue:** The comment says the route must answer when the document role diverges from the token because "the client needs the fresh state to recover", but the projection returns `role: req.user.role` (the stale claim) while only `permissions` are read fresh. A demoted admin keeps seeing the admin role in `Caller.role`. Currently latent (`Caller.role` has no consumer in `app/lib`), but the contract and the code disagree.
**Fix:** Return the document role when present: `role: doc?.role ?? req.user.role`, or correct the comment if the token role is deliberate.

### IN-02: Permission-save 403 does not invalidate `callerProvider`, deviating from the documented 403 contract

**File:** `app/lib/features/admin/permissions_screen.dart:155-162`
**Issue:** `caller_provider.dart:49-64` documents that a 403 must invalidate the cached caller so affected controls re-render disabled, and the teacher screens do exactly that through `handlePermissionDenied`. This screen hand-rolls the 403 copy and skips the invalidation.
**Fix:** `final denied = handlePermissionDenied(ref.invalidate, error); _actionError = denied ?? kPermissionSaveErrorCopy;`

### IN-03: `_gatedControl` announces `enabled: true` while the button can be disabled for incompleteness

**File:** `app/lib/features/teacher/exam_builder_screen.dart:498-530`
**Issue:** `Semantics(enabled: allowed, ...)` derives from the permission flag only. When `allowed` is true but `_canCreate`/`_canPublish` is false, the rendered `FilledButton` is disabled while the semantics node claims it is enabled.
**Fix:** Pass the effective enablement: `enabled: allowed && onPressed != null`.

### IN-04: Created meetings are rendered twice after the list reloads

**File:** `app/lib/features/teacher/meetings_screen.dart:109,404-419`
**Issue:** `_created` is never reconciled with `stored`. Once `teacherMeetingsProvider` refetches (or is invalidated), the same meeting appears in both lists and is rendered as two cards (the create-response copy keeps the room name, the stored copy does not).
**Fix:** Deduplicate by `meetingId` when composing the list, preferring the `_created` entry (it carries the room name).

### IN-05: `users` create rule lets an admin client bypass the audited admin API

**File:** `firestore.rules:27-41`
**Issue:** `allow create: if roleIs('admin')` permits a direct client write of an arbitrary user document (role, permissions, tokens) with no audit entry and no Auth account. It does not escalate privileges (all other rules authorize from token claims), but it is a side door around the server-owned schema this phase establishes.
**Fix:** Make creation server-only (`allow create: if false;`) and rely on `POST /api/admin/users`, or constrain the rule to non-authority fields.

### IN-06: The UI offers filter combinations the API rejects with 422

**File:** `app/lib/features/admin/admin_read_providers.dart:148-168` (with `functions/src/services/auditService.js:31-65,343-358`)
**Issue:** An actor value containing `@` is routed to `actor_label`, but only `actor_label` alone has a filter shape. Combining an email actor with `action` or `target` produces `actor_label+...`, which `resolveFilterShape` rejects with 422; the screen renders it as the generic load error. The UI cannot know whether the actor text is an email or a uid, so this is reachable by normal use.
**Fix:** Either declare `actor_label+action`, `actor_label+target_id` (and the triple) in `AUDIT_FILTER_SHAPES` plus indexes, or have the UI resolve/validate the actor form before enabling Apply.

### IN-07: Class deletion checks existence outside the transaction and can audit a no-op

**File:** `functions/src/routes/adminRoutes.js:380-404`
**Issue:** `getClass` runs before the transaction; if the class is deleted in between, `transaction.delete` succeeds as a no-op and a `class.delete` success entry is written for a document that never existed at commit time. Conversely a 404 is returned only for the pre-check race window's loser.
**Fix:** Read the document inside the transaction (`transaction.get(ref)`), throw `NOT_FOUND` there, and delete + audit only when it exists.

### IN-08: `BuilderQuestion.isComplete` bounds the answer index against blank options

**File:** `app/lib/features/teacher/exam_builder_screen.dart:62-69`
**Issue:** Completeness checks `answerIndex < options.length`, where `options` includes empty trailing option fields, while the "at least 2 options" check counts only non-empty ones. A question with options `["A", "B", ""]` and answer index 2 is treated as complete and submitted with a blank correct option.
**Fix:** Validate against the non-empty options (or reject empty options) before considering the question complete; the server should also reject an answer index pointing at an empty option.

### IN-09: Status-change 403 keeps the control enabled (no caller invalidation, generic copy)

**File:** `app/lib/features/teacher/meetings_screen.dart:184-206`
**Issue:** `_setStatus` catches `on Object` only. A revoked teacher pressing "Start class" gets `kTeacherMeetingsErrorCopy` and the Start button stays enabled, unlike `_schedule`, which uses `handlePermissionDenied` to invalidate `callerProvider` and re-render the control disabled.
**Fix:** Catch `ApiException` first and call `handlePermissionDenied(ref.invalidate, error)`; reuse the 403 branch for the status path.

---

_Reviewed: 2026-12-12T03:50:31Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
