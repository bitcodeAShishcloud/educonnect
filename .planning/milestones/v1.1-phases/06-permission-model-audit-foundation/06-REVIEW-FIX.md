---
phase: 06-permission-model-audit-foundation
fixed_at: 2026-12-12T04:14:43Z
review_path: .planning/phases/06-permission-model-audit-foundation/06-REVIEW.md
iteration: 1
findings_in_scope: 7
fixed: 7
skipped: 0
status: all_fixed
---

# Phase 6: Code Review Fix Report

**Fixed at:** 2026-12-12T04:14:43Z
**Source review:** `.planning/phases/06-permission-model-audit-foundation/06-REVIEW.md`
**Iteration:** 1
**Scope:** `critical_warning` (CR-01 and WR-01..WR-06; no necessity findings in scope)

**Summary:**
- Findings in scope: 7
- Fixed: 7
- Skipped: 0

## Fixed Issues

### CR-01: Role-change route persists an invalid role before validation

**Files modified:** `functions/src/routes/authRoutes.js`
**Commit:** `c630430`
**Applied fix:** Imported `ALLOWED_ROLES` from the shared middleware and validated `role` against it before the Firestore transaction, so an invalid role can never be committed to `users/{uid}` or audited as a successful `role.change`. `setRole`'s own validation stays as defense in depth.
**Status:** fixed

### WR-01: Bounded TOKEN_STALE retry is wired only to `/auth/me`

**Files modified:** `app/lib/core/permissions/caller_provider.dart`, `app/lib/features/teacher/meetings_screen.dart`, `app/lib/features/teacher/exam_builder_screen.dart`, `app/lib/features/admin/permissions_screen.dart`
**Commit:** `ece71f1`
**Applied fix:** `withStaleTokenRetry` now takes the refresh action and the fetch closure (usable from both a provider `Ref` and a widget `WidgetRef`) instead of a provider `Ref`. The privileged write flows that can actually receive `TOKEN_STALE` from `authorizePrivileged` are wrapped: teacher meeting create and status PATCH, exam create and publish, and the admin permission PATCH. A new `handleStaleSession` helper invalidates `callerProvider` and returns the fixed session copy when the stale error survives the one retry. `callerProvider` keeps using the same helper.
**Status:** fixed

### WR-02: Audit date filters serialize local wall-clock time without an offset

**Files modified:** `app/lib/features/admin/admin_read_providers.dart`, `app/test/audit_log_screen_test.dart`
**Commit:** `27785dc`
**Applied fix:** `buildAuditPath` now converts the local day bounds (`from` at 00:00, `to` at 23:59:59.999) to UTC before serializing, so the request carries an explicit `Z` offset and the server's `Date.parse` cannot reinterpret the value in the server's timezone. The screen test now asserts the offset is present and that parsing the bound back lands on the selected local day (timezone-independent), replacing the old offset-less string expectation.
**Status:** fixed

### WR-03: Product assignment computes the merged array outside the transaction

**Files modified:** `functions/src/routes/adminRoutes.js`
**Commit:** `540f454`
**Applied fix:** The user document is now read with `transaction.get` inside `runAuditedTransaction`, the `assigned_products` array is merged there, and the merged array is written in the same transaction; `runAuditedTransaction`'s returned result feeds the response. A concurrently deleted target now yields a typed 404 instead of a commit-time failure. Two concurrent assignments can no longer lose one product while both audit rows claim success.
**Status:** fixed: requires human verification (concurrency logic is exercised by the transaction retry tests, but the lost-update scenario itself is not directly test-harnessed)

### WR-04: Class creation uses `set` on a client-supplied id and silently overwrites

**Files modified:** `functions/src/routes/adminRoutes.js`
**Commit:** `a5784e0`
**Applied fix:** Class creation reads the target document with `transaction.get` inside the transaction and throws `ALREADY_EXISTS` (409) when it exists, before any write or audit entry. A duplicate `class_id` can no longer wipe the existing class's membership while auditing a `class.create`.
**Status:** fixed

### WR-05: Meetings "Retry" re-runs scheduling even when the failure came from start/end status

**Files modified:** `app/lib/features/teacher/meetings_screen.dart`, `app/test/teacher_screens_test.dart`
**Commit:** `5b3a86b`
**Applied fix:** Added `_retryAction`, set to `_schedule` or `() => _setStatus(meeting, status)` at each failure site and cleared when a new action starts; the Retry button now invokes exactly the failed action. A new widget test proves a failed status PATCH is retried as a second PATCH and never as a duplicate meeting POST.
**Status:** fixed

### WR-06: Single `_savingUid` guard allows concurrent saves whose responses can clobber each other

**Files modified:** `app/lib/features/admin/permissions_screen.dart`
**Commit:** `3878ad8`
**Applied fix:** Replaced the single `_savingUid` with a per-uid `_savingUids` set plus a per-uid request sequence number. A finished request only clears its own uid's flag, and a response (success, revert or error copy) is applied only when it belongs to the latest request for that uid, so out-of-order responses cannot overwrite a newer save or restore a stale snapshot.
**Status:** fixed: requires human verification (interleaving logic is not directly test-harnessed)

## Verification

Run from the main working tree (`/home/oncehuman/Ashish/teaching_app`; `workflow.use_worktrees` is `false` in this project's config, so no isolated worktree was used and the numbers below are reproducible from this checkout).

| Check | Result |
|-------|--------|
| `npm --prefix functions test` | 129 tests, 129 pass, 0 fail |
| Emulator: `claims-last-admin.integration.test.js` (own `emulators:exec` session) | 4 tests, 4 pass, 0 fail |
| Emulator: `admin.integration.test.js` (own `emulators:exec` session) | 11 tests, 11 pass, 0 fail |
| `flutter analyze` (app/) | No issues found |
| `flutter test` (app/) | 162 tests, all passed (baseline 161 + 1 new WR-05 regression test) |

---

_Fixed: 2026-12-12T04:14:43Z_
_Fixer: the agent (gsd-code-fixer)_
_Iteration: 1_
