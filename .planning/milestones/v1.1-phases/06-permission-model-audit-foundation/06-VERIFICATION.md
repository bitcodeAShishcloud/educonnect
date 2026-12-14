---
phase: 06-permission-model-audit-foundation
verified: 2026-12-12T04:49:22Z
status: passed
score: 33/33 must-haves verified
covered_files:
  - ".planning/phases/06-permission-model-audit-foundation/06-01-PLAN.md"
  - ".planning/phases/06-permission-model-audit-foundation/06-01-SUMMARY.md"
  - ".planning/phases/06-permission-model-audit-foundation/06-02-PLAN.md"
  - ".planning/phases/06-permission-model-audit-foundation/06-02-SUMMARY.md"
  - ".planning/phases/06-permission-model-audit-foundation/06-03-PLAN.md"
  - ".planning/phases/06-permission-model-audit-foundation/06-03-SUMMARY.md"
  - ".planning/phases/06-permission-model-audit-foundation/06-04-PLAN.md"
  - ".planning/phases/06-permission-model-audit-foundation/06-04-SUMMARY.md"
  - "app/lib/core/auth/claims_refresh_observer.dart"
  - "app/lib/core/permissions/caller.dart"
  - "app/lib/core/permissions/caller_provider.dart"
  - "app/lib/core/permissions/permission_keys.dart"
  - "app/lib/features/admin/admin_read_providers.dart"
  - "app/lib/features/admin/audit_log_screen.dart"
  - "app/lib/features/admin/overview_screen.dart"
  - "app/lib/features/admin/permissions_screen.dart"
  - "app/lib/features/teacher/exam_builder_screen.dart"
  - "app/lib/features/teacher/meetings_screen.dart"
  - "app/test/admin_permissions_screen_test.dart"
  - "app/test/audit_log_screen_test.dart"
  - "app/test/caller_provider_test.dart"
  - "app/test/teacher_exams_test.dart"
  - "app/test/teacher_permission_gating_test.dart"
  - "app/test/teacher_screens_test.dart"
  - "docs/BUILD.md"
  - "firestore.indexes.json"
  - "firestore.rules"
  - "functions/app.js"
  - "functions/src/constants/auditActions.js"
  - "functions/src/constants/permissions.js"
  - "functions/src/middleware.js"
  - "functions/src/routes/adminRoutes.js"
  - "functions/src/routes/authRoutes.js"
  - "functions/src/routes/teacherRoutes.js"
  - "functions/src/services/auditService.js"
  - "functions/src/services/firestoreService.js"
  - "functions/src/services/permissionService.js"
  - "functions/test/admin-audit.test.js"
  - "functions/test/audit-query.test.js"
  - "functions/test/auditService.test.js"
  - "functions/test/authorize.test.js"
  - "functions/test/claimsLastAdmin.test.js"
  - "functions/test/integration/claims-last-admin.integration.test.js"
  - "functions/test/integration/permissions.integration.test.js"
  - "functions/test/permission-route.test.js"
  - "scripts/rules-harness/package.json"
  - "scripts/test-firestore-rules.adversarial.test.js"
  - "scripts/test-firestore-rules.test.js"
covered_digest: "v4:sha256:3902a1b325e543ca6851934e75770bfad2f9e7702eb0cca35b9b639877157a6a"
behavior_unverified: 0
overrides_applied: 0
re_verification:
  previous_status: human_needed
  previous_score: 30/33
  gaps_closed:
    - "Long teacher name/email ellipsize to one line with the full value in the confirmation dialog and the Semantics label (UI-SPEC backstop)."
    - "Long actor/target audit values ellipsize per cell with the full value in tooltip/semantics (UI-SPEC backstop)."
    - "The Overview tile subtitle ellipsizes to one line; the full description lives on the pushed screen (UI-SPEC backstop)."
  gaps_remaining: []
  regressions: []
deferred:
  - truth: "Visual breakpoint UAT: Teacher permissions and Audit log layouts at <600dp and >=600dp on a running app."
    addressed_in: "End-of-phase operator UAT"
    evidence: "Widget tests assert the phone-width and 400/1100dp overflow behavior; actual visual rendering, hit regions and the 600dp switch still need human eyes on a running app. Same operator-UAT class as Phases 1-5."
  - truth: "Blocked-teacher device replay: reason line, tooltip and Semantics on a device, then the replayed request as a typed 403."
    addressed_in: "End-of-phase operator UAT"
    evidence: "Each half is automated: widget tests prove the disabled affordances and the emulator integration suite proves 403 PERMISSION_REQUIRED then 200 after a grant. The joint sign-in UX needs an operator with seeded roles."
  - truth: "Audit TTL policy and rules/index deployment: gcloud firestore fields ttls update expire_at --collection-group=audit_logs --enable-ttl plus firebase deploy --only firestore:rules,firestore:indexes."
    addressed_in: "End-of-phase operator UAT"
    evidence: "No gcloud binary, Blaze project or real credentials exist in this environment; the exact commands are documented in docs/BUILD.md §9 and expire_at is written and asserted at 180 days by auditService.test.js."
  - truth: "Live Firebase credentials E2E: real project sign-in, grant/revoke propagation and push delivery."
    addressed_in: "End-of-phase operator UAT"
    evidence: "Only the demo-educonnect emulator is available here; real credentials are operator-supplied. Grant/revoke propagation and stale-token recovery are emulator-proven."
---

# Phase 6: Permission Model & Audit Foundation Verification Report

**Phase Goal:** Admins can grant or revoke each teacher's scheduling and exam permissions, and every privileged action is recorded in a tamper-resistant audit log.
**Verified:** 2026-12-12T04:49:22Z
**Status:** passed
**Re-verification:** Yes — after gap closure (the three UI-SPEC backstop truths were abstained in the prior `human_needed` report; commit `d149d7c` adds the missing named widget tests)

## Goal Achievement

The phase goal is observably achieved in the codebase. The permission model is Firestore-sourced and enforced on every privileged request, the last admin cannot be removed through either API path, and the audit log is server-only, schema-fixed, summary-whitelisted and expiry-stamped. The three UI-SPEC backstop rows that were abstained as `insufficient_spec` in the prior report are now explicitly asserted by named widget tests in `d149d7c`, and all four re-run suites are green in this session (Functions 129/129, Flutter `analyze` clean, Flutter 166/166, structural rules 14/14). The remaining items are operator UAT/deploy handoffs that no local toolchain can execute, recorded under `deferred:` and not blocking the phase goal.

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | [SC1] Admin can grant or revoke each teacher's class-scheduling and exam-creation permission, and sees every teacher's current permission state in one place | ✓ VERIFIED | `adminRoutes.js:497` PATCH `/teachers/:uid/permissions` is the only writer (`permissionService.setPermissions`); `GET /teachers` projection at 538; `permissions_screen.dart` renders both switches per row from server state; widget tests for grant/revoke PATCH body pass. |
| 2 | [SC2] A teacher without a permission sees the affected actions disabled with an accessible label, and the server rejects the action with a typed 403 even when the client is bypassed | ✓ VERIFIED | `requirePermission` (`middleware.js:113-125`) returns 403 `PERMISSION_REQUIRED`; widget tests assert disabled `onPressed`, visible reason, tooltip and `Semantics(enabled:false)`; emulator suite proves 403-then-200 after a grant and the demoted-admin 401. |
| 3 | [SC3] Every privileged admin action writes an audit entry carrying actor, action, target, summary, outcome and a server timestamp | ✓ VERIFIED | All seven v1.0 admin mutations, permission PATCH, role change, and delete run through `runAuditedTransaction`/`recordWithin`; `admin-audit.test.js` enumerates each route and asserts one entry per success, zero per rejection; retry hook still yields exactly one. |
| 4 | [SC4] Admin can browse the audit log with pagination and filters by actor, action, target and date | ✓ VERIFIED | `listAudit` validates and composes only `AUDIT_FILTER_SHAPES`; cursor is base64url `millis:docId` over `created_at desc`; `audit-query.test.js` covers all three 422 codes and tied-timestamp pagination; `audit_log_screen.dart` stages/applies filters and paginates. |
| 5 | [SC5] Audit entries are server-written only, client-immutable, free of secrets and answer keys, and carry an expiry at 180 days | ✓ VERIFIED | `firestore.rules:104-106` `allow read, write: if false`; adversarial emulator run proves admin/teacher/student/unauthenticated all fail read/create/update/delete (33/33); `assertSafeSummary` allow-list; `expire_at` = now + 180 days asserted by `auditService.test.js`. TTL deletion itself is operator config (deferred). |
| 6 | [06-01] A literal true in `users/{uid}.permissions.<key>` is the only allow; an absent map, absent key, false or any non-boolean value denies | ✓ VERIFIED | `middleware.js:119-125` (`=== true`); `sanitizePermissions` normalizes non-objects to `{}`; `authorize.test.js` covers false/absent/`'true'`. |
| 7 | [06-01] `authorizePrivileged` re-reads `users/{uid}` on every privileged request, attaches `{uid, role, email, permissions}` and returns 401 TOKEN_STALE when the document role differs from the token role | ✓ VERIFIED | `middleware.js:90-111`; reader is per-request (`defaultCallerProfileReader` → `getDocument`); no module-scope profile cache (`authorize.test.js` "re-reads the profile on every request"); emulator test demotes the document and gets 401 TOKEN_STALE. |
| 8 | [06-01] `requirePermission` returns a typed 403 PERMISSION_REQUIRED for a teacher without the flag and admits admins | ✓ VERIFIED | `middleware.js:119-124`; tests admit an admin without any flag and deny false/absent/non-boolean. |
| 9 | [06-01] A permission change and its audit entry commit in one Firestore transaction; a forced retry yields exactly one audit row | ✓ VERIFIED | `permissionService.js:55-99` one `runTransaction` with `recordWithin` inside; `permission-route.test.js:324` retry hook asserts `rows.length == 1`. |
| 10 | [06-01] `audit_logs` is unreadable and unwritable by any client; admins read it only through GET /api/admin/audit | ✓ VERIFIED | Deny-all rules block; `listAudit` is the only reader and is mounted behind `requireRole(['admin'])` + `authorizePrivileged`; adversarial emulator checks pass. |
| 11 | [06-01] Every audit entry carries actor_uid, actor_role, actor_label (caller profile email), action, target_type, target_id, summary, outcome, created_at (server timestamp) and expire_at equal to server time plus 180 days | ✓ VERIFIED | `auditService.js:171-189`; `auditService.test.js:65` asserts the exact key set, serverTimestamp sentinel and the 180-day delta within tolerance. |
| 12 | [06-01] GET /api/auth/me returns uid, role and the fresh permissions map | ✓ VERIFIED | `authRoutes.js:39-50` reads `users/{uid}` and returns `sanitizePermissions(doc?.permissions)`; no TOKEN_STALE on this read (deliberate). |
| 13 | [06-02] Every existing admin mutation (user create/patch/delete, class create/patch/delete, product assign) writes exactly one audit entry in the same Firestore transaction as its document change | ✓ VERIFIED | `adminRoutes.js` each handler wraps its write in `runAuditedTransaction` (or `patchClassInTransaction` with an audit entry); `admin-audit.test.js` enumerates seven mutations for success and rejection. |
| 14 | [06-02] Deleting or demoting the last remaining admin is rejected with 409 LAST_ADMIN and leaves the user document unchanged | ✓ VERIFIED | Claims: `authRoutes.js:95-101`; delete: `adminRoutes.js:225-253`; unit tests assert 409 + unchanged document; emulator `claims-last-admin.integration.test.js` 4/4 pass. |
| 15 | [06-02] A role change updates users.role and writes one role.change audit entry in one transaction before the claim is written; the response keeps tokenRefreshRequired true | ✓ VERIFIED | `authRoutes.js:85-126` transaction then `setRole`; `claimsService.setRole` returns `tokenRefreshRequired: true`; integration test asserts document/claim convergence and stale-token aftermath. |
| 16 | [06-02] A role change away from teacher clears the permissions map in the same transaction | ✓ VERIFIED | `authRoutes.js:103-108` `FieldValue.delete()` when `from === 'teacher' && role !== 'teacher'`; `claimsLastAdmin.test.js:360,391` assert deleted vs preserved. |
| 17 | [06-02] GET /api/admin/audit validates every parameter, paginates with a stable cursor over created_at desc plus document id, and never returns expire_at | ✓ VERIFIED | `auditService.js:338-390`; `projectEntry` omits `expire_at`; `audit-query.test.js` asserts INVALID_QUERY / INVALID_DATE_RANGE / INVALID_CURSOR, tied-timestamp exactly-once, exact projection keys. |
| 18 | [06-02] GET /api/admin/teachers projects uid, email, name and permissions for teacher documents only | ✓ VERIFIED | `adminRoutes.js:538-556` filters `role == 'teacher'`, projects the four fields, default-deny sanitizes; `audit-query.test.js:407` asserts admin/student fixtures are excluded. |
| 19 | [06-03] A teacher without scheduleClasses sees Schedule Meeting and Start class disabled with the exact reason string as visible text, tooltip and Semantics label with enabled false | ✓ VERIFIED | `meetings_screen.dart:292-322,362-381`; `teacher_permission_gating_test.dart` asserts `onPressed == null`, one visible text, one tooltip, `semantics.properties.enabled == false`. |
| 20 | [06-03] A teacher without createExams sees Create Exam and Publish Exam disabled with the exact reason string as visible text, tooltip and Semantics label with enabled false | ✓ VERIFIED | `exam_builder_screen.dart:508-534,622-632`; gating tests assert both controls' disabled state and semantics. |
| 21 | [06-03] A 403 response renders fixed client copy keyed by the status code, never the server message, and invalidates the caller state | ✓ VERIFIED | `handlePermissionDenied` (`caller_provider.dart:64-71`) returns fixed copy only for 403 and invalidates; meetings create and exam create/publish call it; tests assert one caller invalidation and no server message. (The admin save-path 403 does not invalidate — recorded info-level IN-02, outside the must-have scope.) |
| 22 | [06-03] A 401 TOKEN_STALE response forces exactly one getIdToken(true) refresh and retries once; a second stale response shows the fixed session copy | ✓ VERIFIED | `withStaleTokenRetry` (`caller_provider.dart:32-54`); caller tests assert one refresh + two requests, then `kSessionStaleCopy`; wired into meeting create/status, exam create/publish and the admin permission PATCH (WR-01 fix). |
| 23 | [06-03] Caller state is invalidated on app resume and after a permission 403 | ✓ VERIFIED | `claims_refresh_observer.dart:62-65`; caller tests assert resume invalidation and 403 invalidation. |
| 24 | [06-03] End class stays enabled without any permission | ✓ VERIFIED | `meetings_screen.dart:385-389` End class is never gated; widget test asserts `onPressed != null` while blocked. |
| 25 | [06-04] Overview always renders both admin-tools tiles (keys admin-tools-permissions, admin-tools-audit) which push full-screen routes on the root navigator without changing the shell section | ✓ VERIFIED | `overview_screen.dart:81-96,25-29`; widget test taps both and asserts the section index is unchanged. |
| 26 | [06-04] Every teacher row renders both switches reflecting server state with keys permission-switch-schedule-{uid} and permission-switch-exams-{uid}, and the caption reads 1 teacher / N teachers | ✓ VERIFIED | `permissions_screen.dart:241-264,379-383`; tests assert row state, both key shapes and the pluralized caption. |
| 27 | [06-04] Granting opens an Allow dialog and blocking opens a destructive Block dialog with the exact UI-SPEC copy; a failed save reverts the switch and shows a Dismissable action error | ✓ VERIFIED | Dialogs at `permissions_screen.dart:94-118`; revert at 138-144,169-189; tests assert per-direction copy, destructive fill, revert and Dismiss. |
| 28 | [06-04] The audit screen stages filters locally, applies them on Apply filters (resetting to the first page), hides Clear filters until a filter is set, and rejects From > To with the destructive inline copy while Apply filters is disabled | ✓ VERIFIED | `audit_log_screen.dart` staged vs applied state; `audit_log_screen_test.dart` asserts the exact query on apply, the invalid-range copy and disabled Apply, and Clear visibility. |
| 29 | [06-04] Audit entries render newest first with a composed Semantics label, local-time timestamps formatted MMM d, yyyy · h:mm a, and a Load more action while more entries exist | ✓ VERIFIED | `admin_read_providers.dart:198-204,273-275`; `audit_log_screen.dart:435-438` composes one node; tests assert ordering, timestamp pattern, composed semantics, and Load more disappearing at `has_more:false`. |
| 30 | [06-04] A 403 on either screen renders You don't have access to this. and no privileged data | ✓ VERIFIED | `permissions_screen.dart:192-204`, audit screen error branch; both tests assert fixed copy and zero rows/entries. |
| 31 | [06-04] Long teacher name/email ellipsize to one line with the full value in the confirmation dialog and the Semantics label (backstop) | ✓ VERIFIED | `d149d7c` test "a long teacher name and email ellipsize to one line with the full value in the row Semantics label and the confirmation dialog": asserts `maxLines == 1`, `overflow == TextOverflow.ellipsis`, `RenderParagraph.didExceedMaxLines == true` for both values, the row Semantics label `'$longName, $longEmail'`, and the untruncated name in the Allow dialog. Passes in the 166/166 run. |
| 32 | [06-04] Long actor/target audit values ellipsize per cell with the full value in tooltip/semantics (backstop) | ✓ VERIFIED | `d149d7c` looped test at 400dp and 1100dp: `find.byTooltip(longActor)`/`find.byTooltip(longTarget)` present, `maxLines == 1`, `TextOverflow.ellipsis`, `didExceedMaxLines == true` per cell, and the composed `audit-entry-long1` Semantics label contains both full values. Both widths pass in the 166/166 run. |
| 33 | [06-04] The Overview tile subtitle ellipsizes to one line; the full description lives on the pushed screen (backstop) | ✓ VERIFIED | `d149d7c` test "the Admin tools tile subtitle ellipsizes to one line at phone width and the pushed screen carries the full capability": at 400dp asserts `maxLines == 1` and `TextOverflow.ellipsis` for both tile subtitles, the longest subtitle actually exceeds max lines, and the pushed `PermissionsScreen` shows `kScheduleSwitchLabel` and `kExamsSwitchLabel`. Passes in the 166/166 run. |

**Score:** 33/33 truths verified (0 present-behavior-unverified; the 3 former backstop abstentions are now behaviorally asserted)

### Deferred Items

Items not executable in this environment but explicitly handed off to operator UAT/deploy. Per the
Phases 1-5 precedent these do not affect the `passed` status.

| # | Item | Addressed In | Evidence |
|---|------|-------------|----------|
| 1 | Visual breakpoint UAT (<600dp and >=600dp layouts on a running app) | End-of-phase operator UAT | Widget tests now assert the overflow backstops at phone width and 400/1100dp; visual rendering and the 600dp switch still need human eyes. |
| 2 | Blocked-teacher device replay (reason line/tooltip/Semantics, then curl 403) | End-of-phase operator UAT | Widget tests prove the disabled affordances; the emulator integration suite proves 403-then-200. The joint sign-in UX needs an operator. |
| 3 | Audit TTL policy and rules/index deployment | End-of-phase operator UAT | `gcloud firestore fields ttls update expire_at --collection-group=audit_logs --enable-ttl` and `firebase deploy --only firestore:rules,firestore:indexes` documented in `docs/BUILD.md` §9; no gcloud/Blaze project here. |
| 4 | Live Firebase credentials E2E (grant/revoke propagation, push) | End-of-phase operator UAT | Only the demo-educonnect emulator exists here; real credentials are operator-supplied. |

### Required Artifacts

All declared artifacts exist, are substantive (not stubs) and remain wired into a real call path (regression-checked this round; only two Dart test files changed since the prior verification).

| Artifact | Expected | Status | Details |
| -------- | ----------- | ------ | ------- |
| `functions/src/constants/permissions.js` | Canonical permission key set | ✓ VERIFIED | Frozen two-key list + `isPermissionKey`; consumed by middleware, permission service, audit service, Dart mirror. |
| `functions/src/constants/auditActions.js` | Canonical action codes | ✓ VERIFIED | Nine frozen codes; consumed by routes, service, UI mirror. |
| `functions/src/services/auditService.js` | Only audit writer/reader | ✓ VERIFIED | `buildEntry`, `recordWithin`, `runAuditedTransaction`, `record`, `listAudit`, `AUDIT_FILTER_SHAPES`; 401 substantive lines. |
| `functions/src/services/permissionService.js` | Only permission writer | ✓ VERIFIED | Validate → transactional read/merge → update + one audit row (`runTransaction` at line 55, `recordWithin` at 85). |
| `functions/src/middleware.js` | `authorizePrivileged` / `requirePermission` | ✓ VERIFIED | Exported and mounted in `app.js` on `/admin` and `/teacher`, and on the claims route; `TOKEN_STALE` at 99, `PERMISSION_REQUIRED` at 123. |
| `functions/test/permission-route.test.js` | Route + transaction + projection tests | ✓ VERIFIED | 12 tests incl. retry exactly-once and `MUTABLE_USER_FIELDS` guard. |
| `functions/test/authorize.test.js` | Middleware tests | ✓ VERIFIED | 11 tests: missing profile, stale role, fresh attach, no cache, admin bypass, literal-true, construction rejection. |
| `functions/test/integration/permissions.integration.test.js` | Emulator proof | ✓ VERIFIED | 6/6 pass in a fresh `emulators:exec` session during the prior verification (403-then-200, ongoing/ended asymmetry, TOKEN_STALE); unchanged since. |
| `functions/test/admin-audit.test.js` | Seven mutations audited | ✓ VERIFIED | Success/rejection per route, retry exactly-once, notify-after-commit. |
| `functions/test/audit-query.test.js` | Query contract + index coverage | ✓ VERIFIED | Validates against the same `AUDIT_FILTER_SHAPES` the route uses; index JSON asserted. |
| `functions/test/claimsLastAdmin.test.js` | Last-admin + convergence | ✓ VERIFIED | Both 409 paths, permissions clearing, claim-after-commit, 409-never-500. |
| `functions/test/integration/claims-last-admin.integration.test.js` | Emulator proof | ✓ VERIFIED | 4/4 pass in the prior verification (both 409s, promote→demote convergence, stale token TOKEN_STALE); unchanged since. |
| `app/lib/core/permissions/permission_keys.dart` | Dart mirror | ✓ VERIFIED | Exactly the two shared strings + `all`. |
| `app/lib/core/permissions/caller.dart` | Typed caller | ✓ VERIFIED | Boolean-only parse, default-deny getters. |
| `app/lib/core/permissions/caller_provider.dart` | Provider + stale/403 contracts | ✓ VERIFIED | `callerProvider`, `withStaleTokenRetry`, `handlePermissionDenied`, `handleStaleSession`, fixed copy. |
| `app/test/caller_provider_test.dart` | Provider tests | ✓ VERIFIED | Parse, bearer call, one refresh/retry, second stale copy, non-stale passthrough, 403 invalidation, resume invalidation. |
| `app/test/teacher_permission_gating_test.dart` | Widget gating tests | ✓ VERIFIED | Meetings blocked/granted/403, exams blocked/granted/403, End class enabled. |
| `app/lib/features/admin/permissions_screen.dart` | Permission management UI | ✓ VERIFIED | Rows, dialogs, per-uid sequencing, revert, banner, fail-closed 403, ellipsis + full-value Semantics. |
| `app/lib/features/admin/audit_log_screen.dart` | Audit browse UI | ✓ VERIFIED | Staged filters, range validation, table/card layouts, per-cell Tooltip + ellipsis, composed semantics, Load more. |
| `app/lib/features/admin/admin_read_providers.dart` | Read providers | ✓ VERIFIED | Teacher projection, action mirror, filter path, cursor accumulation, formatters. |
| `app/test/admin_permissions_screen_test.dart` | UI tests | ✓ VERIFIED | 15 tests incl. tiles, dialog copy, single-key PATCH, revert, 403, and the two new backstop tests (Overview subtitle, long teacher name/email). |
| `app/test/audit_log_screen_test.dart` | UI tests | ✓ VERIFIED | 17 tests incl. exact query, pagination, layouts, semantics, empty/error/403, and the new per-cell tooltip/ellipsis test at 400dp and 1100dp. |

### Key Link Verification

| From | To | Via | Status | Details |
| ---- | --- | --- | ------ | ------- |
| `functions/src/middleware.js` | `functions/src/services/firestoreService.js` | Fresh `users/{uid}` read per privileged request through an injectable seam | ✓ WIRED | `defaultCallerProfileReader` lazy-requires `getDocument('users', uid)`; production path has no cache. |
| `functions/src/services/permissionService.js` | `functions/src/services/auditService.js` | `recordWithin(transaction, firestore, entry)` inside the same `runTransaction` | ✓ WIRED | `permissionService.js:85-96`; retry test proves one row. |
| `firestore.rules` | `audit_logs` collection | `allow read, write: if false` | ✓ WIRED | `firestore.rules:104-106`; adversarial emulator checks all contexts denied. |
| `functions/src/routes/teacherRoutes.js` | `functions/src/middleware.js` | `requirePermission` on meeting/exam create and start | ✓ WIRED | Lines 36, 50-55 (ongoing only), 82, 94-97. |
| `functions/src/routes/authRoutes.js` | `users.role` in Firestore | Transactional role write before the post-commit `setRole` claim write | ✓ WIRED | `authRoutes.js:85-126`; integration test asserts convergence and TOKEN_STALE. |
| `functions/src/routes/adminRoutes.js` | `functions/src/services/auditService.js` | `runAuditedTransaction` on every mutation | ✓ WIRED | Users, classes, product assign, permission PATCH, delete. |
| `firestore.indexes.json` | `functions/src/services/auditService.js` | One composite index per accepted filter shape, asserted by a unit test | ✓ WIRED | Nine shapes in `AUDIT_FILTER_SHAPES`; matching indexes at `firestore.indexes.json:27-95`; `audit-query.test.js:315` iterates the same constant. |
| `app/lib/core/permissions/caller_provider.dart` | `GET /api/auth/me` | `ApiClient.getJson` through the bearer seam | ✓ WIRED | `caller_provider.dart:90-93`; caller test asserts the path. |
| `app/lib/features/teacher/meetings_screen.dart` | `app/lib/core/permissions/caller_provider.dart` | `ref.watch` for disabled states | ✓ WIRED | `meetings_screen.dart:403-404` (`value?.canScheduleClasses ?? false`). |
| `app/lib/core/auth/claims_refresh_observer.dart` | `app/lib/core/permissions/caller_provider.dart` | Invalidate on resume | ✓ WIRED | `claims_refresh_observer.dart:62-65`; resume test asserts invalidation. |
| `app/lib/features/admin/overview_screen.dart` | `app/lib/features/admin/permissions_screen.dart` | Root-navigator `MaterialPageRoute` push | ✓ WIRED | `overview_screen.dart:25-29,87`; section index asserted unchanged and the new test asserts the pushed screen's capability labels. |
| `app/lib/features/admin/permissions_screen.dart` | `PATCH /api/admin/teachers/:uid/permissions` | `ApiClient.patchJson` | ✓ WIRED | `permissions_screen.dart:149-152`; test asserts the exact single-key body. |
| `app/lib/features/admin/audit_log_screen.dart` | `GET /api/admin/audit` | `auditLogProvider` with cursor and filters | ✓ WIRED | `admin_read_providers.dart:346-348,424-428`; screen test asserts the exact query string. |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
| -------- | ------------- | ------ | ------------------ | ------ |
| `permissions_screen.dart` | switch values (`_valueFor`) | `teacherPermissionsProvider` → `GET admin/teachers` → Firestore `users where role == teacher` | Yes — real query, server-merged PATCH response replaces the override | ✓ FLOWING |
| `audit_log_screen.dart` | entry list (`AuditLogState.entries`) | `auditLogProvider` → `GET admin/audit` → `listAudit` → Firestore `audit_logs` query | Yes — real query with cursor accumulation and id de-duplication | ✓ FLOWING |
| `meetings_screen.dart` / `exam_builder_screen.dart` | `allowed` | `callerProvider` → `GET auth/me` → `users/{uid}.permissions` | Yes — fresh server projection; null/loading denies | ✓ FLOWING |
| `overview_screen.dart` | admin-tools tiles | Static navigation entries | N/A — no dynamic data rendered | ✓ N/A |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Functions unit suite | `npm --prefix functions test` | tests 129, pass 129, fail 0 | ✓ PASS |
| Flutter static analysis | `cd app && /home/oncehuman/flutter-350/bin/flutter analyze` | No issues found | ✓ PASS |
| Flutter test suite | `cd app && /home/oncehuman/flutter-350/bin/flutter test` | 166 tests, All tests passed | ✓ PASS |
| Structural rules tests | `node --test scripts/test-firestore-rules.test.js` | 14 pass, 0 fail | ✓ PASS |
| Backstop widget tests (named) | `flutter test test/admin_permissions_screen_test.dart test/audit_log_screen_test.dart` | All 3 backstop tests pass (Overview subtitle, long teacher name/email, audit actor/target at 400dp and 1100dp) | ✓ PASS |

Not re-run this session: the adversarial emulator rules harness (33/33) and the two Phase 6 emulator integration suites (6/6 and 4/4) from the prior verification. Since `619c847..d149d7c` touches only `app/test/admin_permissions_screen_test.dart` and `app/test/audit_log_screen_test.dart`, no Functions code, rules, indexes or integration test changed, so those results still apply.

### Probe Execution

Not applicable — no probe scripts are declared by the phase plans and no `scripts/*/tests/probe-*.sh` exists in the repository.

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| ----------- | ---------- | ----------- | ------ | -------- |
| PERM-01 | 06-01, 06-04 | Admin can allow/block each teacher's class scheduling (default blocked) | ✓ SATISFIED | `PATCH /admin/teachers/:uid/permissions` + permissions screen schedule switch; default-deny middleware; no migration write. |
| PERM-02 | 06-01, 06-04 | Admin can allow/block each teacher's exam creation/publishing | ✓ SATISFIED | Same route + exam switch; `createExams` gates `POST /exams` and publish. |
| PERM-03 | 06-01, 06-03 | Blocked teacher sees disabled actions with accessible labels; server rejects regardless | ✓ SATISFIED | Middleware 403 on direct calls (emulator-proven); four controls disabled with reason text + tooltip + Semantics. |
| PERM-04 | 06-04 | Admin sees every teacher's current permission state in one place | ✓ SATISFIED | `GET /admin/teachers` projection + `PermissionsScreen` rows/caption. |
| AUDT-01 | 06-01, 06-02 | Every privileged admin action records actor, action, target, summary, outcome, server timestamp | ✓ SATISFIED | `buildEntry` fixed schema; audited transactions on every mutation and role change. |
| AUDT-02 | 06-02, 06-04 | Admin can browse a paginated, filterable audit log | ✓ SATISFIED | Validated cursor query + `AuditLogScreen` staged filters/pagination. |
| AUDT-03 | 06-01 | Server-written only, client-immutable, free of secrets/answer keys, expire after 180 days | ✓ SATISFIED | Deny-all rules (emulator-proven), summary allow-list, `expire_at` + TTL operator docs. TTL deployment is deferred operator work. |

No orphaned requirements: every requirement mapped to Phase 6 in `REQUIREMENTS.md` appears in a plan's `requirements` field.

### Decision Coverage

No trackable decisions in CONTEXT.md (`check.decision-coverage-verify` returned `skipped: true`, reason "no trackable decisions").

### Test Quality Audit

| Test File | Linked Req | Active | Skipped | Circular | Assertion Level | Verdict |
| --------- | ---------- | ------ | ------- | -------- | --------------- | ------- |
| `functions/test/authorize.test.js` | PERM-03 | 11 | 0 | No | Behavioral (fresh-read per request, 401/403 codes) | ✓ ADEQUATE |
| `functions/test/permission-route.test.js` | PERM-01/02, AUDT-01 | 12 | 0 | No | Behavioral (retry exactly-once, body single key) | ✓ ADEQUATE |
| `functions/test/admin-audit.test.js` | AUDT-01 | 17 | 0 | No | Behavioral (per-route success/rejection, retry, post-commit notify) | ✓ ADEQUATE |
| `functions/test/audit-query.test.js` | AUDT-02 | 12 | 0 | No | Value/Behavioral (index JSON coverage, cursor ties) | ✓ ADEQUATE |
| `functions/test/claimsLastAdmin.test.js` | AUDT-01 | 8 | 0 | No | Behavioral (both 409 paths, convergence, 409-never-500) | ✓ ADEQUATE |
| `app/test/caller_provider_test.dart` | PERM-03 | 8 | 0 | No | Behavioral (one refresh/retry, invalidation counts) | ✓ ADEQUATE |
| `app/test/teacher_permission_gating_test.dart` | PERM-03 | 7 | 0 | No | Behavioral (widget semantics, disabled handlers, 403) | ✓ ADEQUATE |
| `app/test/admin_permissions_screen_test.dart` | PERM-01/02/04 | 15 | 0 | No | Behavioral (dialog copy, PATCH body, revert, real overflow via `didExceedMaxLines`, Semantics label) | ✓ ADEQUATE |
| `app/test/audit_log_screen_test.dart` | AUDT-02 | 17 | 0 | No | Behavioral (query string, pagination, semantics, per-cell tooltip/ellipsis at two widths) | ✓ ADEQUATE |

**Disabled tests on requirements:** 0 → no blocker.
**Circular patterns detected:** 0 → no blocker. (Index coverage reads the deployed index JSON, an independent source; all other expectations are hand-written fixtures. The new overflow assertions require the rendered paragraph to actually exceed its constraint, so they cannot pass vacuously.)
**Insufficient assertions:** 0 → the three former backstop rows are now explicitly asserted.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| — | — | No TBD/FIXME/XXX, no placeholder/coming-soon, no empty-return stubs, no hardcoded-empty props in the phase's source files | — | None. The only matches for stub greps are legitimate initial states overwritten by server responses. |
| `firestore.rules` | 31 | Pre-existing `allow create: if roleIs('admin')` on `users` (06-REVIEW IN-05) | ℹ️ Info | An admin client can create a user document directly, bypassing the audited API. No privilege escalation (all other rules authorize from token claims) and outside the Phase 6 must-haves; recorded, not blocking. |
| `functions/src/routes/adminRoutes.js` | 388-412 | Class delete existence check outside the transaction (06-REVIEW IN-07) | ℹ️ Info | A race could audit a no-op delete; the exactly-one-audit-row must-have still holds. Outside the critical/warning fix scope. |

### Code-Review Fix Verification (06-REVIEW-FIX)

Each fix commit is an ancestor of HEAD (re-checked with `git merge-base --is-ancestor`) and the fixed code is present in the working tree.

| Finding | Commit | In HEAD | Code evidence |
| ------- | ------ | ------- | ------------- |
| CR-01 role validated before commit | `c630430` | ✓ | `authRoutes.js:71-81` validates `ALLOWED_ROLES` before the transaction; `setRole` remains defense in depth. |
| WR-01 stale-token retry on write flows | `ece71f1` | ✓ | `withStaleTokenRetry(refresh, fetch)` used by caller, meeting create/status, exam create/publish, admin permission PATCH. |
| WR-02 audit date bounds as UTC instants | `27785dc` | ✓ | `admin_read_providers.dart:163-171` converts local day bounds with `.toUtc()`. |
| WR-03 product assignment merged in transaction | `540f454` | ✓ | `adminRoutes.js:441-464` reads `transaction.get(ref)` and merges inside. |
| WR-04 class create existence check | `a5784e0` | ✓ | `adminRoutes.js:301-313` throws 409 `ALREADY_EXISTS` before any write/audit. |
| WR-05 retry the failed action | `5b3a86b` | ✓ | `meetings_screen.dart` `_retryAction` set per failure site; Retry invokes it. |
| WR-06 per-uid save sequencing | `3878ad8` | ✓ | `permissions_screen.dart:64-68,127-189` per-uid set + request sequence guards every response. |

The 06-REVIEW info findings (IN-01..IN-09) remain open by design (the fix scope was `critical_warning`); none maps to a must-have failure.

### Gaps Summary

No must-have gap was found. The phase goal is achieved by the code: Firestore-sourced permissions with a fresh read per privileged request and the documented admin bypass, literal-true default-deny, an atomic last-admin guard on both the claims and delete paths, a server-only audit log with a whitelisted summary and a 180-day `expire_at`, and a single bounded TOKEN_STALE refresh/retry wired into every write flow that can receive it. The prior report's only open must-have concern was the three UI-SPEC backstop rows without behavioral evidence; `d149d7c` now asserts each of them with named widget tests that require real overflow (`didExceedMaxLines`), the full value in tooltip/Semantics/dialog, and the pushed-screen labels, and all of them pass in the 166/166 suite. All four re-run suites are green, and the remaining work is operator UAT/deploy (visual breakpoints, device replay, TTL/index deploy, live credentials) recorded under `deferred:` per the Phases 1-5 precedent.

---

_Verified: 2026-12-12T04:49:22Z_
_Verifier: the agent (gsd-verifier)_
