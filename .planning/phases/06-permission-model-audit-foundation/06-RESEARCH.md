# Phase 6: Permission Model & Audit Foundation - Research

**Researched:** 2026-12-12
**Domain:** Firebase Gen 2 Express backend authorization + append-only audit log + Flutter admin/teacher UI (EduConnect v1.1)
**Confidence:** HIGH for codebase-grounded findings (v1.0 source read this session); MEDIUM for Firebase platform behavior (official docs); LOW/ASSUMED where explicitly tagged.

## Summary

Phase 6 is a foundation phase inside an already-shipped, server-authoritative system. The v1.0 architecture already has the right shape: one Express app behind `authenticate`, role guards applied at mount time, Admin-SDK-only writes for sensitive collections, and a fail-closed `firestore.rules`. Phase 6 adds three thin layers to that shape rather than a new tier: a **fresh-read caller context** (`authorizePrivileged` + `requirePermission`), a **server-owned permission field** on `users/{uid}`, and an **append-only `audit_logs` collection** written atomically with each privileged mutation and read only through an admin API projection. No new npm or Flutter package is required; the only new "technology" is Firestore platform configuration (TTL policy, composite indexes, index exemption).

Three planning-critical findings surfaced from reading the v1.0 code:

1. **The role document and the role claim can diverge.** `claimsService.setRole()` writes only the custom claim (`functions/src/services/claimsService.js:38`); nothing updates `users/{uid}.role` after creation. A strict `authorizePrivileged` that fails closed on `profile.role !== token.role` would strand every role-changed user in `TOKEN_STALE` forever. Phase 6 must make the claims route write the Firestore role (and audit it), and the client must handle a typed stale-token response by forcing a token refresh.
2. **The last-admin guard is bypassable through the existing client-side delete rule.** `firestore.rules:38` allows an admin client to delete any user document directly. A server-only guard on `DELETE /api/admin/users/:uid` does not cover that path. The rule should become server-only (`allow delete: if false`) for the guard to mean anything.
3. **TTL is a deploy-time policy, not code.** No `gcloud` binary and no real credentials exist in this environment, so the TTL policy must be delivered as documented setup plus a config assertion. TTL deletion is asynchronous (typically within 24 hours) and expired documents remain queryable until deleted, so tests must assert the `expire_at` value, never that a document disappeared.

**Primary recommendation:** Build the audit service and caller-context middleware first, wire them into every existing admin mutation and the claims route, then layer the permission field, the admin permission screen, and the teacher disabled-action UX on top. Keep permission keys in one Node constants module and one Dart constants file. Treat UI gating as advisory only; the server check is the control.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **Permission storage:** Firestore `users/{uid}.permissions` read fresh on every privileged request; keep `role` as the only custom claim. Reversibility: costly — persisted data model and every privileged route depends on it; user-approved.
- **Migration:** Existing teachers are blocked at rollout (decided during milestone definition) — implement as default-deny (`permission === true` required), so no data migration write is needed.
- **Retention:** Audit entries expire after 180 days (Firestore TTL).
- **Class delete:** Archive, preserve results (later phase, recorded here for consistency).
- **Audit read path:** Admin-only API projection with pagination and filters; rules deny all client access (reversible: client and one route).
- **Audit write path:** In the same Firestore transaction/batch as the mutation where possible; notification sends stay post-commit (reversible: service internals).
- **Middleware:** `authorizePrivileged` re-reads `users/{uid}` per request and attaches `{uid, role, permissions}`; `requirePermission(name)` gates teacher routes with `=== true`; admins bypass (reversible: middleware only).
- **Last-admin guard:** Reject demoting/deleting the last remaining admin (reversible: one check).
- **Teacher UX:** Affected actions disabled with tooltip/semantics label; no banner (matches milestone decision).
- **Permission UI:** Material switches per teacher row in one admin permission screen (reversible: UI only).

### the agent's Discretion
Internal file layout, audit schema field names beyond the required actor/action/target/summary/outcome/timestamp, filter set details, and test organization.

### Deferred Ideas (OUT OF SCOPE)
- Reason field per permission change, audit export, claims mirror, per-class permissions (Future Requirements in REQUIREMENTS.md).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| PERM-01 | Admin can allow or block each teacher's class scheduling (default blocked; every existing teacher blocked at rollout) | Default-deny model (`permissions?.scheduleClasses === true`), admin permission route, `requirePermission('scheduleClasses')` on meeting create; no backfill write |
| PERM-02 | Admin can allow or block each teacher's exam creation and publishing (default blocked) | Same field map with `createExams`; gate both create and publish teacher routes |
| PERM-03 | A blocked teacher sees the affected actions disabled with accessible labels, and the server rejects them regardless of the client | `requirePermission` returns typed 403; Flutter `callerProvider` + disabled control + reason line + tooltip + `Semantics(enabled: false)`; adversarial curl-equivalent emulator test |
| PERM-04 | Admin sees every teacher's current permission state in one place | Dedicated teacher projection endpoint + one `PermissionsScreen` with two labelled switches per teacher row |
| AUDT-01 | Every privileged admin action records actor, action, target, summary, outcome, and server timestamp | `auditService.record()` with a fixed schema; transactional co-write; `FieldValue.serverTimestamp()`; whitelisted summary |
| AUDT-02 | Admin can browse a paginated, filterable audit log | `GET /api/admin/audit` with cursor pagination (`startAfter`) and actor/action/target/date filters; Flutter audit screen with staged filters and "Load more" |
| AUDT-03 | Audit entries are server-written only, client-immutable, free of secrets or answer keys, and expire after 180 days | Rules `allow read, write: if false`; Admin-SDK-only writer; per-action summary whitelist; `expire_at` + Firestore TTL policy + index exemption |
</phase_requirements>

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Permission storage (`users.permissions`) | Database / Storage | API / Backend | Persisted on the user document; written only by the Admin SDK via the permission service |
| Permission enforcement on teacher routes | API / Backend | — | `requirePermission` in the Express chain; client never decides authority |
| Permission grant/revoke management | API / Backend | Browser / Client | Server validates target + writes + audits; Flutter only renders switches and sends intent |
| Audit entry creation | API / Backend | Database / Storage | Admin-SDK-only writer, inside the mutation transaction |
| Audit read projection | API / Backend | Database / Storage | Admin-only route; rules deny all client access |
| Audit immutability | Database / Storage (rules) | API / Backend | `audit_logs` match block denies read/write to clients; no update/delete code path exists |
| Audit retention | Database / Storage | API / Backend | Firestore TTL policy on `expire_at`; value written server-side |
| Audit browse UI | Browser / Client (Flutter) | — | Renders the API projection; filters are intent only |
| Teacher permission UX | Browser / Client (Flutter) | API / Backend | Client disables controls from `/api/auth/me`; server still rejects |
| Last-admin protection | API / Backend | Database / Storage (rules) | Guard in the user-delete and role-change paths; rules must close the direct-delete bypass |

## Standard Stack

### Core (existing only — no packages added)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| express | 5.3.0 | Route app + middleware chain | Already the single server; Express 5 auto-forwards rejected async handlers to `next(err)` [CITED: expressjs.com/en/guide/error-handling.html] |
| firebase-admin | 14.5.1 | Firestore/Auth Admin SDK, transactions, TTL timestamp fields | Already owns every privileged write |
| firebase-functions | 7.4.0 | Gen 2 `onRequest(app)` | Existing deployment unit; no new function |
| firebase-tools (via npx) | 15.37.0 | Emulator suite + rules harness | Verified present this session |
| Flutter SDK | 3.50.1 | Client UI | `/home/oncehuman/flutter-350/bin/flutter` verified this session |
| flutter_riverpod | 3.5.0 | Caller/permission state | Existing state pattern [VERIFIED: app/pubspec.yaml:21] |
| http | 1.6.0 | `ApiClient` transport | Existing single HTTP path [VERIFIED: app/pubspec.yaml:29] |
| cloud_firestore | 7.2.0 | (Optional) owner read of own user doc | Existing dependency [VERIFIED: app/pubspec.yaml:24] |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| Material 3 widgets | bundled with Flutter 3.50.1 | `Switch`, `SwitchListTile`, `Tooltip`, `Semantics`, `showDatePicker`, `PaginatedDataTable`/cards | All new UI; no widget package |
| `MaterialLocalizations` | bundled | Audit timestamp/date display fallback | Only if `intl` is not added (UI contract wants `MMM d, yyyy · h:mm a`, which may justify a tiny local formatter) |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Firestore `users.permissions` + fresh read | Custom claims | Rejected by CONTEXT: up-to-1-hour stale window defeats instant revocation |
| Firestore TTL policy | Scheduled function deleting old audit rows | TTL is free of invocations and code; scheduled cleanup adds a function and eventual-consistency anyway |
| Cursor pagination (`startAfter`) | Offset/`.offset()` | Offset bills skipped docs and is unstable under inserts; cursors are the documented pattern |
| Admin API projection for audit | Client reads under rules | Rejected by CONTEXT; deny-all keeps actor history out of the client SDK |

**Installation:**
```bash
# No new Flutter packages and no new npm packages for Phase 6.
# Infrastructure configuration only (documented, not executable here):
#   gcloud firestore fields ttls update expire_at --collection-group=audit_logs --enable-ttl
#   firebase deploy --only firestore:rules,firestore:indexes
```

## Package Legitimacy Audit

No external packages are installed in this phase. The package legitimacy gate is not applicable: Phase 6 adds only in-repo modules, Firestore configuration, and Material widgets already bundled with the SDK.

## Architecture Patterns

### System Architecture Diagram

```
Admin/Teacher Flutter client (untrusted)
   │  Bearer ID token (role claim only)
   ▼
authenticate (existing)                    req.user = {uid, role}
   ▼
requireRole([...]) (existing, mount-time)
   ▼
authorizePrivileged (NEW)                   reads users/{uid} fresh
   │   missing profile ──────────────► 403 FORBIDDEN
   │   doc role ≠ token role ────────► 401 TOKEN_STALE
   ▼
req.caller = {uid, role, permissions}
   ▼
requirePermission(name) (NEW, teacher routes only)
   │   admin ────────────────────────► bypass
   │   permissions[name] === true ───► next()
   │   otherwise ────────────────────► 403 PERMISSION_REQUIRED
   ▼
route handler
   ├─ admin permission route ──► permissionService (transaction)
   │                              ├─ write users.permissions
   │                              └─ write audit_logs entry
   ├─ admin audit route ──────► auditService.list (cursor + filters)
   ├─ user delete / role change ► last-admin guard (transaction)
   │                              ├─ reject 409 LAST_ADMIN
   │                              └─ mutate + audit
   └─ existing admin mutations ► mutate + audit (transaction/batch)
   ▼
post-commit only: notificationService (FCM / notification_events)
```

### Recommended Project Structure
```
functions/src/
├── middleware.js                 # + authorizePrivileged, requirePermission (or split to middleware/authorize.js)
├── constants/
│   ├── permissions.js            # PERMISSION_KEYS = ['scheduleClasses','createExams']
│   └── auditActions.js           # canonical action codes shared with the audit filter UI
├── services/
│   ├── permissionService.js      # setPermissions(actor, targetUid, patch) + audit
│   └── auditService.js           # buildEntry / record(tx) / list(query)
├── routes/
│   ├── adminRoutes.js            # + /teachers (projection), /teachers/:uid/permissions, /audit
│   ├── authRoutes.js             # /auth/me returns permissions; /auth/claims syncs doc role + audit
│   └── teacherRoutes.js          # requirePermission on meeting create, exam create/publish
app/lib/
├── core/permissions/
│   ├── caller_provider.dart      # GET /api/auth/me → Caller(uid, role, permissions)
│   └── permission_keys.dart      # mirrors functions/src/constants/permissions.js
├── features/admin/
│   ├── permissions_screen.dart   # switches, dialogs, save/revert
│   └── audit_log_screen.dart     # filters, load more, entries
└── shared/widgets/               # reuse ErrorBanner/EmptyState; optional permission-gated button helper
```

### Pattern 1: Fresh-read caller authorization

**What:** Re-read `users/{uid}` on every privileged request instead of trusting the token's role or any cached value.

**When to use:** On the `/admin` and `/teacher` mounts, after `requireRole`.

**Example:**
```js
// functions/src/middleware.js (shape; exact placement is planner discretion)
async function authorizePrivileged(req, _res, next) {
  try {
    const profile = await readUserProfile(req.user.uid); // injectable seam for unit tests
    if (!profile) throw new ApiError('FORBIDDEN', 403, 'caller profile missing');
    if (profile.role !== req.user.role) {
      // A demoted admin keeps an admin claim until token expiry: fail closed.
      throw new ApiError('TOKEN_STALE', 401, 'role changed; refresh the token');
    }
    req.caller = { uid: req.user.uid, role: profile.role, permissions: profile.permissions ?? {} };
    return next();
  } catch (err) { return next(err); }
}

function requirePermission(name) {
  return (req, _res, next) => {
    if (req.caller?.role === 'admin') return next();          // admin bypass
    if (req.caller?.permissions?.[name] === true) return next();
    return next(new ApiError('PERMISSION_REQUIRED', 403, `missing permission: ${name}`));
  };
}
```

**Key facts (verified this session):**
- `authenticate` attaches `req.user = { uid: decoded.uid, role: decoded.role };` [VERIFIED: functions/src/middleware.js:29-31].
- Admin and teacher groups are mounted with mount-time role guards: `app.use('/admin', requireRole(['admin']), createAdminRouter());` and `app.use('/teacher', requireRole(['teacher', 'admin']), createTeacherRouter());` [VERIFIED: functions/app.js:35-41].
- Express 5 automatically forwards a rejected async handler/middleware to the error handler [CITED: expressjs.com/en/guide/error-handling.html], but the existing code style uses explicit try/catch + `next(err)`; keep it for consistency.
- Never cache the profile in module scope: Cloud Run instance reuse would defeat revocation [CITED: .planning/research/v1.1-SUMMARY.md].

### Pattern 2: Default-deny permission model with canonical keys

**What:** `users/{uid}.permissions` is a small map; only a literal `true` allows. Absent map, absent key, `false`, `"true"`, or any other value denies.

**Canonical keys (recommended, not yet in code):** `scheduleClasses`, `createExams` [CITED: .planning/research/v1.1-STACK.md:26]. Define once in `functions/src/constants/permissions.js` and mirror in `app/lib/core/permissions/permission_keys.dart`. Never write a bare string literal in a route, test, or widget.

**Data shape:**
```js
users/{uid}: {
  ...existing fields...,
  permissions: { scheduleClasses: false, createExams: false },
  permissions_updated_at: <serverTimestamp>,
  permissions_updated_by: <admin uid>
}
```

**Rules already protect the field:** the `users` owner update allows only `fcm_tokens` and requires the role unchanged:
`allow update: if isOwner(uid) && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['fcm_tokens']) && roleUnchanged();` [VERIFIED: firestore.rules:34-37]. Keep it that way; never add `permissions` to that rule or to `MUTABLE_USER_FIELDS` (`new Set(['name','email','fcm_tokens','assigned_products'])`) [VERIFIED: functions/src/routes/adminRoutes.js:41-46].

**Recommended admin route:** `PATCH /api/admin/teachers/:uid/permissions` (under the admin mount) with body `{ scheduleClasses?: boolean, createExams?: boolean }`.
- Reject unknown keys (422 `INVALID_FIELD`), non-boolean values (422), empty patch (422 `EMPTY_UPDATE`), and a target that is missing or not a teacher (422 `INVALID_TEACHER_ID`).
- Inside `runTransaction`: read target doc, merge the patch, write `permissions`, `permissions_updated_at/by`, and one audit entry; return the merged map.
- Do not grant to students "for later" (Pitfall 18 in v1.1-PITFALLS).

### Pattern 3: Transactional audit with post-commit side effects

**What:** The audit entry is a Firestore write inside the same transaction/batch as the mutation it describes. FCM, Auth claim writes, and other external effects run only after commit.

**Why:** A Firestore transaction body is retried on contention but commits exactly once, so co-located writes are exactly-once. External effects inside the callback would duplicate on retry.

**Recommended schema (field names beyond the required ones are discretion):**
```js
audit_logs/{autoId}: {
  actor_uid, actor_role,
  action,                    // canonical code, e.g. 'permission.grant'
  target_type,               // 'user' | 'class'
  target_id,
  on_behalf_of: null,        // reserved; Phase 7 fills it
  summary,                   // whitelisted scalars only
  outcome: 'success' | 'failure',
  created_at: FieldValue.serverTimestamp(),
  expire_at: Timestamp.fromMillis(Date.now() + 180 * 24 * 60 * 60 * 1000)
}
```
- `expire_at` cannot be derived from `FieldValue.serverTimestamp()` in the same write; compute it from the server clock. Both values are server-generated, never client input.
- Summary whitelist per action, e.g. `{ permission: 'createExams', from: false, to: true }`, `{ from: 'teacher', to: 'admin' }`, `{ reason: 'last_admin' }`. Never store room names, FCM tokens, answer keys, grades, emails, or whole documents.
- Audit coverage recommendation: instrument every existing admin mutation (user create/patch/delete, class create/patch/delete, product assign) plus permission changes and role changes, so success criterion 3 is true now rather than only for new routes. Where an external side effect exists (Auth user create/delete, claims write, FCM), the audit is written in the Firestore step and the external step is documented as post-commit; a failure after the Firestore commit returns 500 but leaves an audited record.
- Last-admin refusal: write a `failure` entry best-effort after the 409 decision. An audit-write failure must never turn the 409 into a 500.

### Pattern 4: Admin-only audit projection with cursor pagination

**What:** `GET /api/admin/audit` is the only read path. Rules deny everything else.

**Rules block:**
```
match /audit_logs/{eventId} {
  allow read, write: if false;   // server-written; admins read via the API projection
}
```
Add `audit_logs` to the `COLLECTIONS` list in `scripts/test-firestore-rules.test.js` (currently `['users','classes','meetings','exams','submissions']`) and to the adversarial emulator test.

**Query contract (recommended):**
- Params: `limit` (default 25, max 100), `cursor` (opaque: last `created_at` millis + document id), `actor` (uid, or email resolved server-side), `action` (canonical code), `target` (uid), `from`/`to` (ISO dates, inclusive).
- Query: `where(eq filters).orderBy('created_at','desc').limit(limit + 1)`; `has_more`/`next_cursor` from the extra row.
- Validate every param: `limit` integer in range, strings with a max length (e.g. 128), action from the known constant set (or bounded string), `from <= to` else 422.
- Project timestamps to ISO strings in the response; do not leak raw `Timestamp` objects or `expire_at`.
- Resolve `actor_label`/`target_label` for the distinct uids on the page with bounded reads (≤ page size), or denormalize a display label at write time (PII trade-off).

**Index strategy:** equality filter + `orderBy(created_at desc)` needs a composite index per supported combination. Recommended starting point: one index per equality field (`actor_uid+created_at`, `action+created_at`, `target_id+created_at`) and, if the UI allows combining filters, either add the combination indexes or apply one filter server-side and refine the rest over a bounded page scan. The emulator does **not** enforce indexes, so add a unit test that every filter combination the API accepts is backed by a declared index in `firestore.indexes.json`.

**TTL configuration:**
- Write `expire_at` on every entry; add a TTL policy for collection group `audit_logs`, field `expire_at` (console or `gcloud firestore fields ttls update expire_at --collection-group=audit_logs --enable-ttl`) [CITED: firebase.google.com/docs/firestore/ttl].
- TTL deletion is asynchronous and typically completes within 24 hours; expired docs remain queryable until deleted. Retention is best-effort, not a hard cutoff.
- TTL deletes count as delete operations (cost) [CITED: firebase.google.com/docs/firestore/ttl].
- Add a single-field index exemption for `expire_at` via `fieldOverrides` in `firestore.indexes.json` (`{"collectionGroup":"audit_logs","fieldPath":"expire_at","indexes":[]}`) [ASSUMED syntax; verify at implementation].

### Pattern 5: Role-document coherence and the last-admin guard

**Finding:** `setRole` merges claims only:
`await auth.setCustomUserClaims(uid, { ...current, role });` [VERIFIED: functions/src/services/claimsService.js:36-38]. No code path updates `users/{uid}.role` after `createUserDocument` [VERIFIED: functions/src/services/firestoreService.js:106-108]. If `authorizePrivileged` compares doc role to token role, a role change must also update the doc.

**Recommended role-change flow (`POST /api/auth/claims`):**
1. Validate uid/role (existing).
2. In a transaction: read target user; if target.role === 'admin' and the new role is not admin and admin count ≤ 1 → 409 `LAST_ADMIN`; else update `users.role`, write audit `role.change`.
3. Then call `setRole` (merge-safe claims).
4. Return `tokenRefreshRequired: true` (existing shape).
5. If step 3 fails, return 500; the doc/claim mismatch surfaces as `TOKEN_STALE` on the user's next request until the admin retries (idempotent). Document the window.

**Delete flow (`DELETE /api/admin/users/:uid`):** the current order deletes the Auth credential first, then the doc [VERIFIED: functions/src/routes/adminRoutes.js:155-170]. Preserve fail-closed behavior but run the last-admin count before either delete, and audit the deletion. Options: (a) count in a transaction, then Auth delete, then doc delete + audit (small TOCTOU between count and delete); (b) transaction deletes the doc + audit, then Auth delete (a failed Auth delete leaves a credential with no profile, which `authorizePrivileged` rejects as 403). Recommendation: (b) is fail-closed for authorization; note the change from CR-01's ordering and let the planner/user confirm.

**Rules bypass to close:** `allow delete: if roleIs('admin');` [VERIFIED: firestore.rules:38] lets an admin client delete the last admin doc directly, bypassing any API guard. Recommend `allow delete: if false;` (deletes go through the audited API) plus an adversarial rules test. Also note the count query must run inside the transaction as a query read (`tx.get(collection.where('role','==','admin'))`) because aggregation `count()` is not a transaction read.

### Pattern 6: Client caller state and disabled-action UX

**What:** `/api/auth/me` grows from `{uid, role}` to `{uid, role, permissions}` [VERIFIED: functions/src/routes/authRoutes.js:17-19]. A Riverpod `callerProvider` caches it for UI only; a 403 on a privileged action invalidates it.

**Facts/constraints:**
- No app code currently calls `auth/me` (grep this session) — Phase 6 introduces the first consumer, so the response extension is backward compatible.
- `/auth/me` is outside the `/admin` and `/teacher` mounts; either mount a lighter `loadCaller` there or read the user doc in the handler. It should not raise `TOKEN_STALE` (it is a read, not a privileged action).
- The permission check in the app is `permissions?.[key] === true`; everything else is denied.
- Disabled control contract (UI-SPEC): keep position, `onPressed: null`, reason line below, same string as `Tooltip.message` and `Semantics` label with `enabled: false`. No screen-level banner.
- On typed 403 (`ApiException.statusCode == 403`) render fixed client copy, never the server message, and invalidate `callerProvider` so the control re-renders disabled.
- The existing `claims_refresh_observer` refreshes role on resume; extend it (or the caller provider) to invalidate `callerProvider` too, so a grant/revoke shows up on resume.

### Anti-Patterns to Avoid
- **Permissions in custom claims:** stale for up to an hour; contradicts instant revocation. Claims stay role-only.
- **Module-scope permission cache:** defeats revocation on warm Cloud Run instances.
- **UI-only gating:** a blocked teacher can curl the route. Always `requirePermission`.
- **`permissions` in `MUTABLE_USER_FIELDS` or the owner rules diff:** a self-grant path.
- **Best-effort audit after the mutation:** a crash silently loses the record. Co-write it.
- **Snapshotting whole documents into audit:** leaks answer keys, room names, tokens, grades.
- **Trusting the token role alone on admin routes:** a demoted admin keeps the claim until expiry; `authorizePrivileged` fails closed.
- **Client-readable audit collection:** leaks other users' actions and metadata; use the API projection.
- **Relying on TTL for correctness:** expired docs remain queryable; filter by `created_at`, not by hoping deletion happened.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Atomic mutation + audit | Manual "write then try to write audit" | `db.runTransaction` (existing firebase-admin) | Retries are exactly-once for the transaction body |
| Audit retention | Cron/scheduled function deleting old rows | Firestore TTL policy on `expire_at` | No code, no invocations, managed deletes |
| Pagination | Offset math or "load everything and slice" | `orderBy('created_at','desc')` + `startAfter` cursor | Stable under inserts, bills only the page |
| Token verification | New JWT parsing | Existing `authenticate` | Already centralized and tested |
| Loading/error state in Flutter | `bool _loading` + `String? _error` for new providers | Riverpod `AsyncValue`/`FutureProvider` | Matches existing app patterns; less state to desync |
| Disabled controls with accessible reason | Custom gesture detector | `FilledButton(onPressed: null)` + `Tooltip` + `Semantics` | Material handles focus/disabled semantics |
| Permission key strings | Literals in each layer | Shared constants (Node + Dart) | Prevents flag-name drift across four layers |
| Date display in audit UI | Hand-rolled parsing | `MaterialLocalizations` or a tiny formatter (add `intl` only if needed) | Locale-correct and already available |

**Key insight:** The only genuinely novel logic in this phase is the query/filter/pagination contract and the multi-path last-admin guard; everything else is wiring existing, tested primitives together.

## Common Pitfalls

### Pitfall 1: Stale `users.role` makes `TOKEN_STALE` permanent
**What goes wrong:** Role changes update only the claim; the fresh-read middleware sees a mismatch on every request and 401s forever.
**Why it happens:** The v1.0 claims route predates any doc/claim comparison.
**How to avoid:** Make the claims route write `users.role` (transaction + audit) before/with the claim; have the client force-refresh on `TOKEN_STALE`; add an emulator test (promote teacher → next request succeeds after refresh).
**Warning signs:** A role-changed user can never call a privileged route again; doc role and token role disagree.

### Pitfall 2: Privilege escalation through the permission field
**What goes wrong:** `permissions` ends up in the owner update rule or `MUTABLE_USER_FIELDS`, or the route trusts a body `permissions` value.
**How to avoid:** Keep the field server-only; dedicated admin route only; validate target role; adversarial test as a teacher attempting a self-grant on `users/{me}` → `permission-denied` and on the permission route → 403.
**Warning signs:** `permissions` appears in a client write path; a teacher token can flip its own flag.

### Pitfall 3: Last-admin guard bypassed by another removal path
**What goes wrong:** The API refuses, but the direct admin client delete rule (or self-demotion, or two concurrent deletes) still removes the last admin.
**How to avoid:** Close the rules delete path; guard both delete and claims routes; read the admin set inside a transaction; test each path.
**Warning signs:** No admin left; every admin route 403s; only console access recovers.

### Pitfall 4: Audit written outside the mutation or duplicated on retry
**What goes wrong:** A crash loses the entry, or a retried transaction sends two pushes/two audit rows.
**How to avoid:** Firestore writes (mutation + audit) inside one transaction; FCM/Auth after commit; forced-conflict test asserting exactly one entry.
**Warning signs:** `notify(...)` or a non-transactional `audit.add()` inside `runTransaction`.

### Pitfall 5: Audit log leaks secrets or PII
**What goes wrong:** Logging the meeting/exam/user document puts `jitsi_room_name`, `correct_option_index`, `fcm_tokens`, email into a long-lived collection.
**How to avoid:** Per-action summary whitelist; unit test that each action's summary keys are in an allow-list; never spread a document.

### Pitfall 6: TTL treated as a hard retention cutoff
**What goes wrong:** Tests expect documents to disappear; compliance assumes exact 180-day deletion.
**How to avoid:** Assert `expire_at ≈ created_at + 180 days`; document the ≤24 h async window; never depend on TTL for query correctness. The emulator is unlikely to enforce TTL [ASSUMED] — verify or test only the field.

### Pitfall 7: Cursor pagination skips or duplicates rows
**What goes wrong:** Ties on `created_at` make `startAfter(timestamp)` ambiguous.
**How to avoid:** Include the document id in the cursor (order by `created_at desc` then document id, or resolve the cursor snapshot with one get). Test with several entries sharing a timestamp.

### Pitfall 8: Missing composite index discovered only in production
**What goes wrong:** The emulator serves any query, so a filter combination passes tests and fails live with `FAILED_PRECONDITION`.
**How to avoid:** Declare indexes in `firestore.indexes.json` and unit-test the accepted filter combinations against that file.

### Pitfall 9: Flag-name drift across Node, rules, Dart, and docs
**What goes wrong:** `scheduleClasses` vs `canScheduleClasses` vs `schedule_classes`.
**How to avoid:** One Node constants module, one Dart constants file, and tests importing the constants.

### Pitfall 10: Raw 403 message rendered to the user
**What goes wrong:** The server message ("missing permission: createExams") leaks internals or contradicts UI copy.
**How to avoid:** Client keys on `statusCode == 403` and renders the fixed UI-SPEC copy.

### Pitfall 11: Blocking "end meeting" when permission is revoked mid-class
**What goes wrong:** A teacher whose permission is revoked cannot end a live meeting, leaving students stuck.
**How to avoid:** Gate create/start, never `ended`. Decide explicitly whether the `ongoing` transition is gated (see Open Questions).

### Pitfall 12: Teacher disabled state has no accessible reason
**What goes wrong:** A greyed button with no explanation; screen readers announce nothing.
**How to avoid:** Reason line + tooltip + `Semantics(enabled: false)`; widget test asserts the semantics label.

## Code Examples

### Transaction: permission update + audit
```js
// Source: repo conventions (firestoreService injectable provider) + v1.1-ARCHITECTURE Pattern 3
async function setPermissions(actor, targetUid, patch) {
  const firestore = db();
  return firestore.runTransaction(async (tx) => {
    const ref = firestore.collection('users').doc(targetUid);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ApiError('NOT_FOUND', 404, 'user not found');
    const user = snap.data();
    if (user.role !== 'teacher') throw new ApiError('INVALID_TEACHER_ID', 422, 'target is not a teacher');
    const before = user.permissions ?? {};
    const after = { ...before, ...patch };
    tx.update(ref, {
      permissions: after,
      permissions_updated_at: FieldValue.serverTimestamp(),
      permissions_updated_by: actor.uid,
    });
    tx.set(firestore.collection('audit_logs').doc(), buildAuditEntry({
      actor, action: 'permission.update', targetType: 'user', targetId: targetUid,
      summary: { changed: diffPermissions(before, after) }, outcome: 'success',
    }));
    return after;
  });
}
```

### Audit read: cursor + filters
```js
// Source: firebase.google.com/docs/firestore/query-data/order-limit-data (orderBy/limit contract)
let query = db().collection('audit_logs');
if (filters.actorUid) query = query.where('actor_uid', '==', filters.actorUid);
if (filters.action) query = query.where('action', '==', filters.action);
if (filters.targetId) query = query.where('target_id', '==', filters.targetId);
if (filters.from) query = query.where('created_at', '>=', filters.from);
if (filters.to) query = query.where('created_at', '<=', filters.to);
query = query.orderBy('created_at', 'desc').limit(limit + 1);
if (cursor) query = query.startAfter(cursor.timestamp, cursor.docId); // exact index strategy: see Open Questions
const snap = await query.get();
const rows = snap.docs.slice(0, limit).map(toAuditProjection);
const hasMore = snap.docs.length > limit;
```

### Rules: deny-all audit collection
```
// Source: firestore.rules fail-closed posture (v1.0)
match /audit_logs/{eventId} {
  allow read, write: if false;
}
```

### Flutter: permission-gated action
```dart
// Source: 06-UI-SPEC.md (disabled action contract) + Material 3
final bool allowed = ref.watch(callerProvider).valueOrNull?.canSchedule ?? false;
Tooltip(
  message: 'You don\'t have permission to schedule classes. Ask an admin to enable it.',
  child: Semantics(
    enabled: allowed,
    label: 'Schedule Meeting',
    child: FilledButton(
      onPressed: allowed && _canSchedule ? _schedule : null,
      child: const Text('Schedule Meeting'),
    ),
  ),
),
if (!allowed) const Padding(
  padding: EdgeInsets.only(top: 8),
  child: Text("You don't have permission to schedule classes. Ask an admin to enable it."),
),
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Permissions in custom claims | Live Firestore read per privileged request | v1.1 decision (2026-12-11) | Instant revoke; one read per request |
| Scheduled cleanup jobs | Firestore TTL policies | GA (2023+) | No function, no cron; async ≤24 h |
| Offset pagination | Cursor (`startAfter`) pagination | long-standing | Stable, cheaper |
| Best-effort audit writes | Transactional co-write + post-commit side effects | v1.1 research | Exactly-once audit on retries |
| Client gating as the control | Server middleware + advisory UI | v1.0 architecture | Client untrusted |

**Deprecated/outdated:**
- Custom claims as an authority source for revocable permissions.
- `latest_version`-style open constraints (not relevant here; no packages added).

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | The Firestore emulator does not enforce TTL policies, so tests must assert `expire_at` instead of deletion | Pattern 4, Pitfall 6 | Tests could be waiting on behavior the emulator never performs |
| A2 | `fieldOverrides` entry `{collectionGroup, fieldPath, indexes: []}` is the correct index-exemption syntax | Pattern 4 | TTL field stays indexed (hotspot/perf), or deploy rejects the config |
| A3 | Composite-index matching for equality filters + `orderBy(created_at desc)` follows one index per filter combination | Pattern 4, Pitfall 8 | Missing indexes fail only live; the emulator will not catch it |
| A4 | `startAfter(timestamp, docId)` works with `orderBy('created_at','desc')` without an extra explicit documentId orderBy/index | Pattern 4, Pitfall 7 | Pagination could skip/duplicate ties; validate in the emulator |
| A5 | No existing role/doc divergence in this project (fresh data), so the TOKEN_STALE rollout is low-risk | Pattern 5 | Existing role-changed users would be locked out until reconciled |
| A6 | `count()` aggregation is not available inside a transaction, so the last-admin guard reads the admin query via `tx.get(query)` | Pattern 5 | Guard implementation would need a different approach |
| A7 | Flutter `Semantics(enabled: false)` composed with a disabled Material button exposes the intended accessibility state | Pattern 6 | Widget semantics test may need a different composition |
| A8 | Gating the `ongoing` (start) transition is in scope for `scheduleClasses` | Open Questions | A revoked teacher could still start a meeting, or an in-class teacher could be unable to end one |

## Open Questions

1. **Exact gate set for `scheduleClasses`** (RESOLVED)
   - What we know: UI-SPEC disables "Schedule Meeting"; dialog copy says "scheduling and starting live classes".
   - What's unclear: whether `PATCH /teacher/meetings/:id/status` → `ongoing` is gated, and whether `ended` must always be allowed.
   - Recommendation: gate create + start; never gate end. Reuse the schedule copy on the Start control or confirm with the user.
   - **Resolution:** 06-CONTEXT.md [Gate set]: `scheduleClasses` gates meeting create and the `ongoing` start transition; `ended` is never gated; joining stays open (A-08).

2. **Audit coverage breadth in Phase 6** (RESOLVED)
   - What we know: AUDT-01 says "every privileged admin action"; later phases add more actions.
   - What's unclear: whether existing v1.0 admin mutations (user create/patch/delete, class create/patch/delete, product assign) must be instrumented now.
   - Recommendation: instrument them now (retrofitting is the known risk) and centralize action codes; if scope must shrink, at minimum cover permission changes, role changes, and user delete.
   - **Resolution:** 06-CONTEXT.md [Audit breadth]: every existing admin route mutation is instrumented this phase, and later phases add their own actions through the same service (06-02 task 1).

3. **Audit filter/index strategy** (RESOLVED)
   - What we know: the emulator ignores indexes; each equality filter + `created_at desc` needs a composite index.
   - What's unclear: whether the UI permits combining actor/action/target and how many indexes the team accepts.
   - Recommendation: start with three single-filter indexes + cursor pagination; add combination indexes only if the UI allows combinations, and unit-test the index coverage.
   - **Resolution:** 06-CONTEXT.md [Audit filters]: actor/action/target/date-range filters with `startAfter` cursor pagination; composite indexes are declared in `firestore.indexes.json` and unit-tested. Every accepted filter shape (including `actor_label+created_at` for an email actor) is enumerated in the shared `AUDIT_FILTER_SHAPES` constant and index-checked (06-02 task 3).

4. **Cursor encoding** (RESOLVED)
   - What we know: duplicate `created_at` values are possible under batch writes.
   - What's unclear: whether `startAfter(ts, docId)` needs an explicit documentId orderBy/index.
   - Recommendation: encode `created_at` + document id; validate in the emulator with tied timestamps; fallback is resolving the last document with one get.
   - **Resolution:** the cursor is base64url of `millis:docId`, used with `startAfter(Timestamp, docId)` over `orderBy('created_at','desc')`; ties break on document id and a test with two entries sharing a timestamp proves no skip or duplicate (A-04; 06-02 task 3).

5. **`TOKEN_STALE` client handling** (RESOLVED)
   - What we know: the client only handles `tokenRefreshRequired` in 200 responses today.
   - What's unclear: whether a 401 `TOKEN_STALE` should auto-call `refreshRole` or show "sign in again".
   - Recommendation: auto force-refresh once, then show a fixed message if it persists; add a widget test.
   - **Resolution:** 06-CONTEXT.md [TOKEN_STALE]: force one `getIdToken(true)` refresh and retry once; if still stale show the fixed client message (06-03 task 1).

6. **Actor display and filter semantics in the audit UI** (RESOLVED)
   - What we know: audit stores `actor_uid`; the UI shows and filters by "Actor".
   - What's unclear: whether to resolve uid → email/name at read time or denormalize a label at write time.
   - Recommendation: resolve in the admin API projection with bounded reads; accept uid or email in the filter.
   - **Resolution:** 06-CONTEXT.md [Actor label]: `actor_label` (email) is denormalized at write time with no joins; the filter accepts a uid (`actor_uid`) or an exact email (`actor_label`) (06-02 task 3).

7. **Permission-change notification** (RESOLVED)
   - What we know: not required by PERM-01..04; v1.1 research mentions an optional `permissions-changed` FCM kind.
   - Recommendation: skip in Phase 6; the caller provider refresh on resume covers the UX. Record as deferred.
   - **Resolution:** skipped in Phase 6 (no new FCM kind); the caller provider invalidates on resume and after a 403 (06-03 task 1). Deferred to a later phase.

8. **Where the TTL policy and role-reconciliation steps are documented** (RESOLVED)
   - What we know: `gcloud` is absent here; no real credentials exist.
   - Recommendation: add a short operator section to `docs/BUILD.md` (or the project's setup doc) with the exact `gcloud` command and a dry-run reconciliation query for `users.role` vs claim.
   - **Resolution:** `docs/BUILD.md` gains an "Audit retention (operator)" section with the exact gcloud TTL command and the asynchronous-deletion caveat (06-01 task 3); index deploy is documented operator work (A-09).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Flutter SDK | Client UI + tests | ✓ | 3.50.1 (`/home/oncehuman/flutter-350/bin/flutter`) | — |
| Node.js | Functions + tests | ✓ | 26.10.0 host; `functions/package.json` pins `node: 24` | Existing `node_modules`; use the pinned runtime semantics |
| Java (Firestore emulator) | Rules/integration tests | ✓ | OpenJDK 27 | — |
| firebase-tools | Emulator suite | ✓ via npx | 15.37.0 | — |
| Firestore/Auth/Functions emulators | Integration + rules tests | ✓ | bundled with firebase-tools | — |
| Functions `node_modules` | Unit/integration tests | ✓ | pre-installed | `npm --prefix functions install` |
| gcloud CLI | Creating the real TTL policy | ✗ | — | Document the command; assert `expire_at` in tests |
| Real Firebase project credentials | Live deploy/verification | ✗ | — | Emulator-only; document operator steps |

**Missing dependencies with no fallback:**
- Real project access for TTL policy creation and live index deployment — must be delivered as documented setup steps, not executed.

**Missing dependencies with fallback:**
- gcloud → config file changes (`firestore.indexes.json`) plus docs; emulator tests.

## Project Constraints (from AGENTS.md)

| Directive | Implication for Phase 6 |
|-----------|--------------------------|
| Single Flutter codebase for all 6 targets; Riverpod + Material 3 | No new package; use Material widgets and Riverpod providers |
| Free-tier-only infrastructure; Blaze with $0 budget alert | TTL instead of scheduled functions; bounded audit reads; no paid search/analytics |
| RBAC enforced by custom claims, Firestore Rules, and every Cloud Function | Phase 6 adds the fresh-read layer; rules stay fail-closed |
| Exam access/timing/grading server-enforced; client never authoritative | Permission checks live in middleware; UI is advisory |
| No video recording/storage | Audit must never store room secrets or media |
| Fresh Firebase project; no real credentials here | Placeholders + docs + emulator tests only |
| Desktop FCM unsupported; fallback must be real | Not in Phase 6 scope (no new notification kinds) |
| GSD workflow enforcement before file-changing tools | Implementation must run through the GSD phase workflow |

## Security Domain

> `security_enforcement` is enabled in `.planning/config.json` (`security_asvs_level: 1`).

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes (existing) | Firebase ID token via `authenticate`; no new auth mechanism |
| V3 Session Management | yes | Token staleness handling (`TOKEN_STALE`), forced refresh, no permission caching |
| V4 Access Control | yes | `requireRole` mount guards + `authorizePrivileged` fresh read + `requirePermission` + admin-only audit route; least privilege (admin bypass is the only exception) |
| V5 Input Validation | yes | Validate permission patch keys/booleans, target role, audit filter params (`limit`, dates, action whitelist, string lengths) |
| V6 Cryptography | no | No new crypto; do not hand-roll hashing. Optional tamper-evident hash chain is out of scope (deferred) |

### Known Threat Patterns for this stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Teacher self-grants a permission via rules or a PATCH whitelist | Elevation of privilege | Server-only field; owner rule limited to `fcm_tokens`; adversarial rules test |
| Demoted admin keeps admin power through a stale token | Elevation of privilege | Fresh role read + `TOKEN_STALE` + client forced refresh |
| Last admin removed (API, direct client delete, or race) | Denial of service | Transactional count guard on every removal path; close the client delete rule |
| Audit log read by non-admin / IDOR on audit params | Information disclosure | Admin mount guard; rules deny all; param validation |
| Audit forged, edited, or deleted by a client | Tampering / Repudiation | Rules deny write; no update/delete code path |
| Secrets/answer keys/PII in audit summaries | Information disclosure | Per-action summary whitelist + unit tests |
| Duplicate audit/push on transaction retry | Repudiation / Integrity | Audit inside transaction, side effects post-commit |
| Filter injection / unbounded query | Denial of service | Whitelisted field names, bounded `limit`, typed parsing |
| Raw server error/message rendered in UI | Information disclosure | Fixed client copy keyed by status code |
| Permission revoked but action still possible via UI-only path | Elevation of privilege | Server middleware is the control; UI advisory |

## Sources

### Primary (HIGH confidence)
- This repository, read this session: `functions/src/middleware.js`, `functions/app.js`, `functions/src/routes/{admin,auth,teacher}Routes.js`, `functions/src/services/{claimsService,firestoreService}.js`, `firestore.rules`, `firestore.indexes.json`, `functions/package.json`, `app/pubspec.yaml`, `app/lib/core/api/{api_client,api_providers}.dart`, `app/lib/core/auth/{auth_providers,token_refresh_hook}.dart`, `app/lib/features/admin/{users_screen,overview_screen}.dart`, `app/lib/features/teacher/{meetings_screen,exam_builder_screen}.dart`, `app/lib/core/routing/{app_router,section_provider}.dart`, `app/lib/core/theme/app_theme.dart`, `scripts/rules-harness/package.json`, `scripts/test-firestore-rules.test.js`, `functions/test/{adminRoutes,claimsService}.test.js`, `functions/test/integration/{rbac,admin}.integration.test.js`.
- Phase inputs read this session: `.planning/phases/06-permission-model-audit-foundation/06-CONTEXT.md`, `06-UI-SPEC.md`, `.planning/ROADMAP.md`, `.planning/REQUIREMENTS.md`, `.planning/research/v1.1-{SUMMARY,STACK,ARCHITECTURE,PITFALLS}.md`, `.planning/config.json`.
- Environment probes this session: Flutter 3.50.1, Node v26.10.0, OpenJDK 27, firebase-tools 15.37.0 via npx, `gcloud` absent, `functions/node_modules` present.

### Secondary (MEDIUM confidence)
- Firestore TTL policy behavior (async deletion ≤24 h, one field per collection group, timestamp type, index exemption, delete costs) — [CITED: firebase.google.com/docs/firestore/ttl], fetched this session.
- `orderBy`/`limit` and where+orderBy contracts — [CITED: firebase.google.com/docs/firestore/query-data/order-limit-data], fetched this session.
- Express 5 async error forwarding and error-handler ordering — [CITED: expressjs.com/en/guide/error-handling.html], fetched this session.
- v1.1 research conclusions (claims staleness, transactional audit, default-blocked migration) — `.planning/research/v1.1-*.md`.

### Tertiary (LOW confidence)
- Emulator TTL enforcement (A1), index-exemption JSON syntax (A2), composite-index matching (A3), cursor tie-breaking (A4) — marked `[ASSUMED]`; validate in the available emulator during implementation.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — no new packages; versions read from `functions/package.json` and `app/pubspec.yaml`.
- Architecture: HIGH for the integration design (grounded in the v1.0 source); MEDIUM for index/cursor details (Firebase docs + assumptions to validate).
- Pitfalls: HIGH for codebase-grounded pitfalls (role-doc divergence, rules delete bypass); MEDIUM for platform behavior (TTL, indexes).

**Research date:** 2026-12-12
**Valid until:** 2027-01-11 (30 days; Firebase platform details should be re-checked before deployment)
