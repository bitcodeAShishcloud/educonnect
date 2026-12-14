# Phase 11: Hardening & Adversarial Verification - Research

**Researched:** 2026-12-14
**Domain:** Cross-phase adversarial verification of the shipped v1.1 admin control plane (Firestore rules + Cloud Functions HTTP API + Flutter client), forced transaction-retry idempotency proofs, free-tier quota estimation, full-suite release gate
**Confidence:** HIGH for in-repo surfaces (all source files read this session); MEDIUM for external quota figures (fetched live today from Firebase pricing); LOW only where explicitly tagged `[ASSUMED]`

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- [Harness] Q: "How are adversarial scenarios executed?" → Selected: "Extend the tracked credential-free emulator harness in scripts/ with one scenario file per suite, one file per fresh emulator run" (reversible: test organization).
- [Retry proof] Q: "How is exactly-one push/audit proven?" → Selected: "Fake-Firestore forced-retry hooks at the transaction seam plus emulator repeat-call assertions" (reversible: test seam).
- [Quota estimate] Q: "What gets documented?" → Selected: "Per-operation Firestore reads/writes, FCM sends, and a worked example at 100 users / 10 teachers / 1 admin, mapped against the documented Spark/Blaze free quota" (reversible: documentation).
- [UI contract] Q: "What UI surface does this phase own?" → Selected: "None added; documentation surfaces only (quota estimate in BUILD/TEST docs)" (reversible: docs).

### the agent's Discretion
Scenario decomposition, test file layout, and documentation structure.

### Deferred Ideas (OUT OF SCOPE)
None — this is the release gate.

</user_constraints>

## Project Constraints (from AGENTS.md)

- **Tech stack**: Flutter (single codebase, all 6 targets) + Riverpod + Material 3; Node.js Firebase Cloud Functions (Gen 2) with Express-style routing; Firebase Auth, Firestore, FCM; Jitsi Meet via `jitsi_meet_flutter_sdk`. [VERIFIED: AGENTS.md:13]
- **Infrastructure cost**: Free-tier-only — no paid services. Cloud Functions Gen 2 requires the Blaze (pay-as-you-go) plan with a billing account; decision is to enable Blaze with a $0 budget alert and stay inside the free monthly quota. This must be documented honestly in Phase 1. [VERIFIED: AGENTS.md:14]
- **Security**: Custom-claims RBAC verified in Firestore Rules AND in every Cloud Function. Exam access, timing, and grading must be server-enforced; the client is never authoritative. Room names must be generated server-side and hard to guess. [VERIFIED: AGENTS.md:15]
- **Privacy/data**: No video recording or storage anywhere server-side. [VERIFIED: AGENTS.md:16]
- **Firebase environment**: Fresh project. Phase 1 delivers setup steps, placeholder config, VAPID key generation steps, service-account JSON handling guidance, and a custom-claims setup script; no real credentials are available in this environment. [VERIFIED: AGENTS.md:17]
- **Desktop limitations**: Desktop platforms cannot receive native FCM; fallback must be real (Firestore listeners + local notifications) and the limitation documented. [VERIFIED: AGENTS.md:18]
- **Billing honesty (hard rule for Phase 11 docs)**: "Blaze has **no hard spend cap by default**" and "A budget alert is NOT a spend cap" — quote `docs/BILLING.md` verbatim, never soften. [VERIFIED: docs/BILLING.md:8-15]
- **Never-treat-as-green rule**: "Report only what was actually built and tested here… Record every command run and its result; do not mark a gated target green." [VERIFIED: docs/BUILD.md:183-185]

<phase_requirements>
## Phase Requirements

Phase 11 has **no new requirements** — it is the release gate re-verifying all 20 v1.1 requirements [VERIFIED: .planning/REQUIREMENTS.md:107]: "Phase 11 is the release gate re-verifying all 20." Each requirement below maps to the existing proof surface Phase 11 must re-run or extend into a named adversarial scenario.

| ID | Description | Research Support |
|----|-------------|------------------|
| PERM-01 | Admin can allow/block each teacher's class scheduling (default blocked) | `permissionService.setPermissions` is the sole writer of `users.permissions` [VERIFIED: functions/src/services/permissionService.js:3-5]; emulator proof exists in `permissions.integration.test.js` (grant→admitted, revoke→403) — Phase 11 crit-1 scenario re-proves on the very next request |
| PERM-02 | Admin can allow/block each teacher's exam creation and publishing (default blocked) | Same writer; exam gating asserted at `permissions.integration.test.js:237-273` [VERIFIED: read this session] |
| PERM-03 | Blocked teacher sees actions disabled; server rejects regardless of client | `requirePermission` default-deny `[VERIFIED: functions/src/middleware.js:119-124]` + `PERMISSION_REQUIRED` 403; UI gating is advisory only |
| PERM-04 | Admin sees every teacher's permission state in one place | `GET /admin/teachers` projection [VERIFIED: functions/src/routes/adminRoutes.js:649-670]; quota row = one `role == teacher` query |
| BHLF-01 | Admin can schedule/end a meeting for any teacher | `resolveActionContext` actor/subject split [VERIFIED: middleware.js:153-206]; ownership written to subject [VERIFIED: meetingService.js:128-129] |
| BHLF-02 | Admin can create/publish/close an exam for any teacher's class | Same context; `createExam`/`publishExam`/`closeExam` in examService.js:562-823 |
| BHLF-03 | Admin can view all submissions and results | `listSubmissions` + `assertTeacherOwner` admin branch [VERIFIED: examService.js:533-545, 911-925] |
| BHLF-04 | Every on-behalf action records admin actor + target teacher in audit | `onBehalfOf` on every admin co-write, e.g. meeting create [VERIFIED: meetingService.js:169-183]; summary allow-list excludes room names |
| CLAS-01 | Admin can reassign a class's teacher | `reassignClass` claim+drain [VERIFIED: classService.js:244-473]; repeat call = idempotent no-op (emulator repeat-call target) |
| CLAS-02 | Admin can add/remove students from a class | Delta-only PATCH, `add_student_ids`/`remove_student_ids` [VERIFIED: adminRoutes.js:57-66, 362-429]; raw `student_ids` replacement refused 422 |
| CLAS-03 | Admin can archive/delete a class; meetings cancelled, exams closed, submissions preserved | `archiveClass` additive `archived_at` marker, nothing deleted [VERIFIED: classService.js:482-668] |
| CANC-01 | Admin can cancel any meeting; cancelled meeting releases no Jitsi secret | `cancelMeeting` terminal transition [VERIFIED: meetingService.js:437-529]; join gate `MEETING_CANCELLED` 409 after membership check [VERIFIED: meetingService.js:231-236] |
| CANC-02 | Admin can unpublish/close any exam; started attempts finish and grade | Attempt-first authorization: `exam_attempts/{examId_uid}` deadline snapshot [VERIFIED: examService.js:56-114]; submit path lines 407-437 |
| CANC-03 | Revoking permission blocks future scheduling/creation, unpublishes not-started exams, leaves in-progress attempts finishable | Revoke cascade true→false only [VERIFIED: permissionService.js:276-278]; no-attempt→draft, has-attempt→closed (lines 178-193) |
| ANNC-01 | Admin can send plain-text announcement to one user / one class / all users | `sendAnnouncement` server-resolved audiences [VERIFIED: announcementService.js:145-194, 236-347] |
| ANNC-02 | Announcements deliver as push + desktop-fallback event | `deliverAnnouncement` post-commit [VERIFIED: announcementService.js:200-213]; per-kind whitelists [VERIFIED: notificationService.js:149-186] |
| ANNC-03 | Announcements rate-limited and audit-logged | Fixed window refuse 6th [VERIFIED: announcementService.js:221-234]; `announcement.send` summary exactly `{audience, recipient_count}` [VERIFIED: auditService.js:101] |
| AUDT-01 | Every privileged admin action records actor, action, target, summary, outcome, server timestamp | `buildEntry` fixed schema [VERIFIED: auditService.js:169-213]; `created_at: FieldValue.serverTimestamp()` line 208 |
| AUDT-02 | Admin can browse a paginated, filterable audit log | `listAudit` limit+1 cursor paging [VERIFIED: auditService.js:364-416] — **but see IN-01/IN-03 defects below; Phase 11 must probe page 2 and crafted cursors** |
| AUDT-03 | Audit entries server-written only, client-immutable, secret-free, expire after 180 days | Rules deny-all [VERIFIED: firestore.rules:127-131]; scalar-only summary allow-list [VERIFIED: auditService.js:69-102, 147-167]; TTL field + index exemption [VERIFIED: firestore.indexes.json:146-152] |

</phase_requirements>

## Summary

Phase 11 is a **verification-only release gate**: no new product behavior may be added (locked in CONTEXT.md: "No new product features; any defect found is fixed minimally with regression tests"). The codebase already contains most of the machinery the roadmap's five success criteria need — a credential-free rules harness with 86 runtime checks [VERIFIED: .planning/phases/11-hardening-adversarial-verification/11-CONTEXT.md:32], 17 per-suite emulator integration files under `functions/test/integration/`, six named forced-transaction-retry unit tests, and a claim-transaction pattern (state claimed inside the transaction, audit co-written in the same commit, FCM only after commit) repeated consistently across permission, exam, meeting, class, and announcement services. Phase 11's real work is therefore (a) consolidating the per-phase proofs into **named cross-phase adversarial scenarios** — one per roadmap criterion, each runnable in its own fresh emulator session; (b) closing the **forced-retry gaps** where a claim transition has no retry proof yet (publish, archive/reassign claim, announcement duplicate path); (c) dispositioning two **known live defects** found by Phase 10 verification — the audit cursor-pair bug (IN-01) and the oversized-cursor 500 (IN-03) — which an adversarial audit-browse scenario will expose; and (d) writing the free-tier quota estimate and re-recording the full suite in `docs/TEST-RESULTS.md`, whose checked-in content is still the stale Phase 5 baseline.

The most important planning fact: **several roadmap criteria are already proven per-phase but not yet as cross-phase adversarial sequences in a single session** (e.g. revoke→next-request denial exists in `permissions.integration.test.js`, submit-after-close in `on-behalf-exams.integration.test.js:193` and `class-overrides.integration.test.js:668`, cancelled-join denial in `meeting-join.integration.test.js:181`). The planner should decompose by criterion and either (i) add one consolidated adversarial integration file that replays the full attack sequences end-to-end, or (ii) extend the existing per-suite files — CONTEXT.md leaves layout to the agent's discretion. What is **not** discretionary: one file per fresh `emulators:exec` session (shared-state count assertions are a documented failure mode), credential-free `demo-educonnect` only, and every criterion mapping to a named, runnable command recorded with exit code in TEST-RESULTS.md.

**Primary recommendation:** Three coarse plans — (1) cross-phase adversarial emulator scenarios for criteria 1–3 plus rules-harness additions, including the audit-cursor probes that surface IN-01/IN-03 for minimal fix; (2) forced-retry gap-fill at the fake-Firestore seam plus emulator repeat-call assertions for criterion 4; (3) quota-estimate documentation + full-suite run + TEST-RESULTS/adversarial-register recording for criterion 5.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Revoked-teacher denial (next request) | API / Backend (Functions middleware) | Firestore rules | Permissions live in `users/{uid}` and are re-read per request by `authorizePrivileged` [VERIFIED: middleware.js:90-111]; rules never see the flags (Admin-SDK-only writes), so freshness is a server-read property, proven over HTTP |
| Demoted-admin stale token rejection | API / Backend | Auth (claim issuance) | `TOKEN_STALE` fires when document role ≠ token role claim [VERIFIED: middleware.js:97-100]; the claim itself only changes on re-auth in emulator |
| Exam continuity (submit after close) | API / Backend + Database | — | Attempt record is server-written Firestore state read by examService on every gate [VERIFIED: examService.js:319-328, 407-413] |
| Cancelled-meeting join denial | API / Backend | Database / Storage (rules deny-all) | Room secret released only by `getJoinInfo` after membership + status gates [VERIFIED: meetingService.js:208-254]; clients can never read `meetings` directly [VERIFIED: firestore.rules:54-61] |
| Audit immutability | Database / Storage (Firestore rules) | API / Backend | Rules are deny-all for every context [VERIFIED: firestore.rules:127-131]; the API projection is the sole read path [VERIFIED: auditService.js:3-6] |
| Announcement audience isolation | Database / Storage (rules) | API / Backend | Recipient-scoped read rule [VERIFIED: firestore.rules:115-118]; audience resolved server-side [VERIFIED: announcementService.js:145-194] |
| Last-admin removal rejection | API / Backend | Database / Storage | Admin count read inside the delete/demote transaction [VERIFIED: adminRoutes.js:255-261; authRoutes.js:95-101]; rules deny all client deletes [VERIFIED: firestore.rules:38-40] |
| Forced-retry exactly-once | API / Backend (transaction seam) | Database / Storage | Claim-in-transaction + post-commit side effects [VERIFIED: auditService.js:215-248]; fake-Firestore retry hook reproduces callback re-run |
| Quota estimate + test recording | Documentation (docs/BUILD.md, docs/BILLING.md, docs/TEST-RESULTS.md) | — | Locked: "documentation surfaces only" [VERIFIED: 11-CONTEXT.md:20] |

## Standard Stack

No new libraries. Phase 11 extends the pinned, already-shipped stack. Versions below are verbatim from checked-in manifests read this session.

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `firebase-functions` | `7.4.0` [VERIFIED: functions/package.json:17] | Gen 2 `onRequest(app)` hosting | Locked deployment boundary; single `api` function [VERIFIED: functions/index.js:26-28] |
| `firebase-admin` | `14.5.1` [VERIFIED: functions/package.json:16] | Admin SDK: Auth claims, Firestore transactions, FCM multicast/topic | Only server write path; bypasses rules by design |
| `express` / `cors` | `5.3.0` / `2.8.6` [VERIFIED: functions/package.json:14-15] | Express-style routing inside the one function | Mount-time `requireRole(['admin'])` guard is structural [VERIFIED: adminRoutes.js:3-7] |
| `@firebase/rules-unit-testing` | `6.0.0` [VERIFIED: scripts/rules-harness/package.json devDependencies] | Credential-free adversarial rules harness (`authenticatedContext`, `assertFails`/`assertSucceeds`, `withSecurityRulesDisabled` seeding) | Already the tracked harness in `scripts/test-firestore-rules.adversarial.test.js:10-14` |
| `firebase-tools` | `15.37.0` via `npx --yes firebase-tools@15.37.0` | Emulator suite (`auth,functions,firestore`) | Probed this session: `npx --yes firebase-tools@15.37.0 --version` → `15.37.0` |
| Node.js `node:test` runner | built-in | Unit + integration tests (no Jest/Vitest in this repo) | `functions/package.json:10`: `"test": "node --test test/*.test.js"` [VERIFIED] |
| Flutter SDK | `3.50.1` (Dart bundled) | Flutter suite (`analyze`, `test`) | Probed: `/home/oncehuman/flutter-350/bin/flutter --version` → `Flutter 3.50.1` |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| Fake Firestore (in-repo) | n/a — per-test-file doubles | Forced transaction-retry via `setRetryHook` | Unit-level retry proof; copy the established fake shape (see Code Examples), do not invent a new harness |
| Auth emulator REST (`identitytoolkit.googleapis.com/v1`) | emulator | Create users with role claims, mint stale-claim tokens | Integration scenarios [VERIFIED: permissions.integration.test.js:14-51] |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Extending tracked harness (`scripts/` + `functions/test/integration/`) | New test framework (Jest/Vitest, Playwright) | Rejected by locked decision + AGENTS.md free-tier constraint; new framework adds install/legitimacy surface for zero proof gain |
| Fake-Firestore forced retry | True concurrent transactions in emulator | Emulator cannot force transaction interleaving — documented residual [VERIFIED: 10-VERIFICATION.md:62-64]. Locked approach is fake retry + emulator repeat-call; record true-concurrency as a documented limitation, not a pass |

**Installation:** None. No new packages in Phase 11. A fresh checkout installs only the already-declared harness dev dependency (`scripts/rules-harness/package.json`: `@firebase/rules-unit-testing 6.0.0`); this environment resolves it via `NODE_PATH` from `scripts/rules-harness` (see Environment Availability).

## Package Legitimacy Audit

Phase 11 installs **no external packages**. The single test-only dependency already declared in the repo was verified this session:

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| `@firebase/rules-unit-testing@6.0.0` | npm | published 2026-10-07 | 2,053,692/wk | github.com/firebase/firebase-js-sdk | OK | Approved (already declared in `scripts/rules-harness/package.json`; `gsd_run query package-legitimacy check` returned `verdict: OK`, `postinstall: null`) |

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

If execution needs any package beyond the pinned manifests above, the planner must add a `checkpoint:human-verify` task before installing it and re-run the legitimacy gate. Registry existence alone (`npm view @firebase/rules-unit-testing@6.0.0 version` → `6.0.0`, probed this session) is not treated as verification — the seam verdict above is.

## Architecture Patterns

### System Architecture Diagram

```text
                    ADVERSARIAL SCENARIO (one file, fresh emulator session)
                                   │
     create users ──► Auth emulator (role claims)        seed profiles/classes/attempts
     (signUp+setCustomUserClaims+signIn)                  via Admin SDK (rules bypassed)
                                   │
                                   ▼
              HTTP calls with Bearer token (stale claim / revoked flag / wrong role)
                                   │
                                   ▼
   ┌───────────────── Functions emulator: api (Express) ─────────────────┐
   │ authenticate → requireRole → authorizePrivileged (fresh users read) │
   │   → requirePermission / resolveActionContext → service transaction  │
   │        ├─ claim state + co-write ONE audit row (same commit)        │
   │        └─ side effects AFTER commit only (injected fake notifier)   │
   └──────────────────────────────────┬──────────────────────────────────┘
                                      ▼
                    Firestore emulator (demo-educonnect)
              rules enforced for CLIENT contexts (rules harness)
              Admin SDK bypasses rules for server writes
                                      │
        ┌─────────────────────────────┼─────────────────────────────┐
        ▼                             ▼                             ▼
  assert HTTP status/code    assert documents (counts,     assert NO secret field
  (403 PERMISSION_REQUIRED,  exactly-one audit/event,      (no jitsi_room_name /
   401 TOKEN_STALE, 409      no orphan, grade preserved)     correct_option_index
   LAST_ADMIN/MEETING_                                      in any payload)
   CANCELLED, 429)
```

Trace for criterion 1 (revoked teacher): admin PATCHes permissions (transaction commits user update + `permission.update` audit) → teacher's **next** HTTP request hits `authorizePrivileged`, re-reads `users/{uid}` (middleware.js:93), sees `scheduleClasses !== true`, `requirePermission` returns typed 403 — no token refresh involved because flags are never in the claim.

Trace for criterion 4 (forced retry): fake Firestore `runTransaction` discards attempt-1 writes and re-runs the callback (see Code Examples); the service's outer state is **overwritten, never appended** per attempt [VERIFIED: permissionService.js:249-256], and the notifier runs only after the winning commit — assert notifier call count == 1 and `audit_logs` count == 1.

### Recommended Project Structure
```text
functions/test/integration/
└── adversarial-hardening.integration.test.js   # NEW: cross-phase sequences, crit 1-3 (+ audit-page-2 probe)
functions/test/
├── permission-revoke-cascade.test.js           # existing: forced-retry exemplar (line 391)
├── meeting-cancel.test.js                      # existing: forced-retry (line 404)
├── exam-close.test.js                          # existing: forced-retry (line 397)
├── on-behalf-meetings.test.js / on-behalf-exams.test.js  # existing: forced-retry (lines 409/406)
└── audit-query.test.js                         # existing: cursor fake — extend orderBy handling if IN-01 fixed
scripts/
├── test-firestore-rules.adversarial.test.js    # EXTEND: teacher self-grant via users update; permissions-field combo
└── rules-harness/package.json                  # unchanged (NODE_PATH source)
functions/src/services/
├── auditService.js                             # MINIMAL FIX ONLY IF probe reddens: IN-01 docId orderBy + IN-03 millis cap
└── announcementService.js                      # MINIMAL FIX ONLY IF probe reddens: IN-03 millis cap (cursor decode shared shape)
docs/
├── BUILD.md (or BILLING.md cross-link)         # quota estimate: one canonical home per 11-UI-SPEC
└── TEST-RESULTS.md                             # REPLACE stale Phase 5 baseline in place + adversarial register
```

### Pattern 1: Fresh-read authorization (the revocation mechanism under test)
**What:** Role comes from the verified token; permissions and current role are re-read from `users/{uid}` on every privileged request. No module-scope cache.
**When to use:** Every adversarial denial scenario must exercise this seam, not the Flutter UI gate.
**Example:**
```js
// Source: functions/src/middleware.js:90-111 (read this session)
async function authorizePrivileged(req, _res, next) {
  try {
    const reader = callerProfileReader ?? defaultCallerProfileReader;
    const profile = await reader(req.user.uid);
    if (!profile) {
      throw new ApiError('FORBIDDEN', 403, 'caller profile missing');
    }
    if (profile.role !== req.user.role) {
      // A demoted admin keeps the admin claim until token expiry: fail closed.
      throw new ApiError('TOKEN_STALE', 401, 'role changed; refresh the token');
    }
```

### Pattern 2: Claim-in-transaction, side-effects-after-commit (the exactly-once mechanism)
**What:** The transaction flips state and co-writes the audit row via `recordWithin`; it returns a `claimed` boolean; only the winner runs push/audit-external effects after commit. Outer variables are overwritten on every callback attempt, never appended.
**When to use:** Every forced-retry proof asserts this pattern on a different service transitions (see Don't Hand-Roll / pitfalls).
**Example:**
```js
// Source: functions/src/services/auditService.js:227-248 (read this session)
async function runAuditedTransaction(work) {
  if (typeof work !== 'function') {
    throw auditError('INVALID_TRANSACTION_WORK', 'work must be a function');
  }
  const firestore = db();
  return firestore.runTransaction(async (transaction) => {
    const outcome = await work(transaction, firestore);
    const audit = outcome?.audit;
    const entries =
      audit === undefined || audit === null ? [] : Array.isArray(audit) ? audit : [audit];
    for (const entry of entries) {
      recordWithin(transaction, firestore, entry);
    }
    return outcome?.result;
  });
}
```

### Pattern 3: One integration file per fresh emulator session
**What:** Each integration file runs alone under `emulators:exec --only auth,functions,firestore --project demo-educonnect`. Shared sessions inflate count assertions (`actual: 4, expected: 1` observed historically).
**When to use:** Always. The adversarial register in TEST-RESULTS.md must name the exact per-file command.
**Example:**
```bash
npx --yes firebase-tools@15.37.0 emulators:exec \
  --only auth,functions,firestore --project demo-educonnect -- \
  "node --test functions/test/integration/adversarial-hardening.integration.test.js"
```
[VERIFIED: docs/TEST-RESULTS.md:24-47 documents this rule and the failure it prevents]

### Pattern 4: Attempt-holder vs non-holder exam reads (criterion-2 nuance)
**What:** `getExamForStudent` returns the exam to a live-attempt holder even after close (resume until deadline), but a non-holder gets `NOT_FOUND` for any non-`published` status [VERIFIED: functions/src/services/examService.js:319-332]. The roadmap phrase "cannot read a closed exam" must be asserted for the **non-holder**; the holder's resume is the intended continuity behavior, and conflating them produces a false-red scenario.

### Anti-Patterns to Avoid
- **Multi-file shared emulator session:** count assertions (`audit.size == 1`) silently inflate. One file per `emulators:exec` (Pattern 3).
- **Trusting the emulator to enforce composite indexes:** the emulator serves any query; production requires the declared index. The audit index-coverage unit test exists precisely because of this [VERIFIED: auditService.js:26-30 comment; audit-query.test.js:336-368]. A green emulator page-2 does **not** prove the cursor-pair query shape is production-valid (IN-01) — assert query construction in the unit fake too.
- **Counting pushes via live FCM:** always inject fake notifier/sender seams (`__setNotifierProvider`, `__setMessagingProvider`); emulator runs have no credentials and the metadata lookup can block [VERIFIED: notificationService.js:16-21].
- **Asserting "cannot read closed exam" against an attempt holder:** see Pattern 4 — false red.
- **Documenting a failing scenario instead of fixing it:** locked decision — "Failures found during hardening are fixed with regression tests, not documented away" [VERIFIED: 11-CONTEXT.md:48].

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Adversarial rules testing | Custom emulator bootstrap / new harness | `scripts/test-firestore-rules.adversarial.test.js` harness (`initializeTestEnvironment`, `withSecurityRulesDisabled` seeding, `assertFails`/`assertSucceeds`) [VERIFIED: scripts/test-firestore-rules.adversarial.test.js:19-47] | 86 checks already encode seeding, contexts, and pass counting; a new harness relearns the `NODE_PATH` + port-8080 wiring |
| Forced transaction retry | Real concurrency harness / sleeps / timing races | Fake-Firestore `setRetryHook` seam: attempt-1 writes discarded, callback re-run [VERIFIED: permission-revoke-cascade.test.js:161-205] | Deterministic, runs in the unit suite in milliseconds; true interleaving is unforceable in the emulator [VERIFIED: 10-VERIFICATION.md:62-64] |
| Audit cursor pagination | New cursor codec | Mirror the announcement pattern exactly: explicit `orderBy(FieldPath.documentId(), 'desc')` before `startAfter(ts, docId)` [VERIFIED: announcementService.js:479-484] | Already proven against the real SDK in `announcement.integration.test.js:257-278`; IN-01 is the same bug unfixed in audit |
| Quota numbers | Invented pricing/quota figures | Live Firebase pricing page + in-repo `docs/BILLING.md` | Quota figures fetched this session (see Standard Stack / Sources); invented numbers fail operator trust and the UI-SPEC copy contract |
| Permission/role fixtures | Hand-rolled JWTs | Auth emulator REST signUp → `setCustomUserClaims` → signIn [VERIFIED: permissions.integration.test.js:34-51] | Minting tokens by hand cannot reproduce stale-claim semantics (claim snapshot at issuance) |

**Key insight:** Every mechanism Phase 11 must prove already exists as a named seam in the shipped code (`__set*Provider` injectables, `recordWithin` co-writes, `claimed` booleans, `request_ids` key documents). The phase adds *assertions and sequences*, not machinery. Any plan task that proposes new test infrastructure beyond extending these seams contradicts the locked "extend the tracked harness" decision.

## Common Pitfalls

### Pitfall 1: Audit page-2 fails in production while emulator and unit fake stay green (IN-01)
**What goes wrong:** `listAudit` pairs `startAfter(Timestamp, docId)` with a single `orderBy('created_at','desc')`; the Firestore SDK rejects the pair ("Too many cursor values specified") on the second page. The Flutter audit screen consumes `next_cursor` [VERIFIED: app/lib/features/admin/admin_read_providers.dart:407-410], so "Load more" breaks for operators while page 1 works.
**Why it happens:** The unit fake records a single `state.order` and unconditionally accepts `startAfter` [VERIFIED: functions/test/audit-query.test.js:66-73, 108-117]; the emulator is lenient about cursor arity. Announcement history hit the identical bug and was fixed with an explicit document-id orderBy [VERIFIED: announcementService.js:479-484]; audit was deferred as pre-existing [VERIFIED: .planning/phases/10-broadcast-announcements/deferred-items.md:7].
**How to avoid:** Phase 11's audit-browse adversarial scenario must (a) page past page 1 through the real emulator API, and (b) assert query construction in the unit fake. Minimal fix mirrors announcements: add `.orderBy(FieldPath.documentId(), 'desc')` when a cursor is present, extend the fake to model two orderings + desc tie-break, and update the tied-timestamp expectation (currently `['b','c','a']` ascending-id [VERIFIED: audit-query.test.js:278-298] — desc document-id ordering changes tie order; the emulator announcement test is the ordering oracle).
**Warning signs:** Audit scenario only fetches page 1; fake `orderBy` still overwrites a single field; index-coverage test edited to silence a failure instead of extending the shape.

### Pitfall 2: Crafted oversized cursor returns 500 instead of typed 422 (IN-03)
**What goes wrong:** Both cursor decoders accept 1–15 digit millis with no range cap; `Timestamp.fromMillis(999999999999999)` throws a plain range error, which `errorHandler` surfaces as 500 INTERNAL [VERIFIED: middleware.js:208-214], breaking the typed-error contract every other validator honors.
**Why it happens:** Regex validates shape, not range. Reproduced by probe in Phase 10 verification [VERIFIED: 10-VERIFICATION.md:68-70] and re-probed this session:
```text
THROWS: Value for argument "seconds" must be within [-62135596800, 253402300799] inclusive, but was: 999999999999
max ok: 253402300799999
```
**How to avoid:** Adversarial scenario sends base64url of `999999999999999:<id>` to both `GET /admin/audit` and `GET /admin/announcements`; expect `422 INVALID_CURSOR`. Minimal fix: cap millis at `253402300799999` (the probed maximum above) in both decoders — `decodeCursor` [VERIFIED: auditService.js:324-334] and `decodeAnnouncementCursor` [VERIFIED: announcementService.js:402-412] — before any `Timestamp.fromMillis` call.
**Warning signs:** Scenario asserts only malformed-string cursors (`garbage`), never numeric-overflow cursors; fix applied to one decoder only.

### Pitfall 3: Emulator-green ≠ production-green (indexes, cursor arity, counts)
**What goes wrong:** Emulator serves queries without declared composite indexes and tolerates cursor shapes the real SDK rejects; a scenario can pass locally and fail in production on first operator use.
**Why it happens:** Emulator is a lenient double for query planning. The codebase already encodes the countermeasure for indexes (shape→index coverage test [VERIFIED: audit-query.test.js:336-368]) but not for cursor arity (Pitfall 1).
**How to avoid:** For every query shape a scenario exercises, pair the emulator assertion with either the declared-index check (`firestore.indexes.json`) or a fake-query-construction assertion. Never mark a criterion green on emulator evidence alone where the mechanism is SDK query validation.

### Pitfall 4: Shared emulator state poisons count assertions
**What goes wrong:** Running two integration files in one session lets file A's writes inflate file B's `audit_logs`/`notification_events` counts (`actual: 4, expected: 1`).
**Why it happens:** `emulators:exec` state persists for the session; files assert global collection counts.
**How to avoid:** One file per fresh `emulators:exec` [VERIFIED: docs/TEST-RESULTS.md:44-47]; if the new adversarial file needs cross-file-sized fixtures, seed unique ids (timestamp+random suffix pattern [VERIFIED: permissions.integration.test.js:34-36, 113-115]) and scope queries by `target_id`/unique class id.

### Pitfall 5: "Cannot read a closed exam" asserted against the wrong student
**What goes wrong:** Scenario expects 404 for the student who started the exam — but attempt holders intentionally resume until deadline [VERIFIED: examService.js:319-328]. False red tempts a behavior-breaking "fix".
**How to avoid:** Assert three distinct outcomes: holder resumes + submits + graded after close; non-holder GET closed exam → 404; non-holder submit → 404. Also assert saveDraft after deadline → `OUTSIDE_WINDOW` 422 for an expired attempt [VERIFIED: examService.js:276-279].

### Pitfall 6: Cancelled-meeting join asserted by status code only
**What goes wrong:** Scenario checks 409 but not payload secrecy; a regression leaking `jitsi_room_name`/`join_url` in the error body passes.
**Why it happens:** `getJoinInfo` deliberately orders membership (403 outsider) before status (409 member) so outsiders learn nothing [VERIFIED: meetingService.js:227-236]; the 409 must carry no room fields.
**How to avoid:** Assert error code `MEETING_CANCELLED` **and** absence of `jitsi_room_name` and `join_url` keys in the response body for both member and owner; assert outsider still gets 403 (no status disclosure). Existing oracle: `meeting-join.integration.test.js:181-193` ("no room fields").

### Pitfall 7: Forced-retry proof that only re-runs the callback without discarding writes
**What goes wrong:** A fake that commits attempt-1 writes then retries double-counts documents, producing false green for audit duplicates (second commit overwrites by id) or false red elsewhere.
**How to avoid:** Copy the established fake semantics exactly: pending writes buffered per attempt, discarded when `retryHook` fires, committed only on the final attempt [VERIFIED: permission-revoke-cascade.test.js:169-205]. Assert on **store contents + notifier calls**, not on the fake's call log.

### Pitfall 8: Claiming true-concurrency proof the emulator cannot deliver
**What goes wrong:** Plan promises "concurrent duplicate sends/deletes proven in emulator"; the interleaving cannot be forced, execution stalls or (worse) the scenario is quietly weakened to sequential calls and recorded as concurrency proof.
**Why it happens:** Firestore transaction conflict detection depends on server-side scheduling; neither fake nor emulator reproduces adversarial interleavings [VERIFIED: 10-VERIFICATION.md:62-64].
**How to avoid:** Locked seam only: fake forced-retry (callback re-run) + emulator **repeat-call** (sequential second call must be claimed-no-op: no second audit row, no second push, `duplicate: true` for announcements). Record the true-concurrency boundary honestly in TEST-RESULTS as a documented limitation with the code-level serialization argument (`request_ids/{base64url(request_id)}` key-document read [VERIFIED: announcementService.js:241-254]).

### Pitfall 9: Stale TEST-RESULTS baseline copied forward as current
**What goes wrong:** `docs/TEST-RESULTS.md` still records Phase 5 numbers (Functions 56, root Node 15, Flutter 116 [VERIFIED: docs/TEST-RESULTS.md:14-19]) while Phase 10 close baselines are Functions 275/275, Flutter 309/309, rules source 18/18, adversarial 86/86 [VERIFIED: 10-VERIFICATION.md:188-193]. Appending Phase 11 rows without replacing the baseline produces a self-contradictory release record.
**How to avoid:** Per 11-UI-SPEC, update the baseline sections **in place** (superseded counts replaced, not appended) and add the adversarial register + result table with exact commands and exit codes [VERIFIED: 11-UI-SPEC.md:137-150].

### Pitfall 10: Quota estimate presented as measurement or guarantee
**What goes wrong:** Per-operation counts × invented daily volumes presented as spend proof; or "$0 budget alert keeps us free" framing — both violate the billing honesty contract.
**How to avoid:** Status line verbatim ("Estimate, not a measurement…") before any number; counting rule stated once; every derived total shows inputs; no-hard-cap caveat cross-linked to `docs/BILLING.md` [VERIFIED: 11-UI-SPEC.md:105-133]. Volumes are explicit assumptions (see Assumptions Log A1), scale stated in the heading (100/10/1).

### Pitfall 11: Last-admin scenario that doesn't isolate the admin count
**What goes wrong:** Scenario seeds extra admins (fixtures from earlier tests in the same session), so LAST_ADMIN never fires — false green. The existing integration file documents the invariant: "exactly one admin exists at the start of each test" [VERIFIED: claims-last-admin.integration.test.js:8-10].
**How to avoid:** Fresh session per file (Pitfall 4) + assert the seeded admin count before demote/delete attempts; cover **both** removal paths (`POST /auth/claims` demote [VERIFIED: authRoutes.js:95-101] and `DELETE /admin/users/:uid` [VERIFIED: adminRoutes.js:255-261]) and assert the refused action leaves document + credential intact and writes only a best-effort `outcome: 'failure'` audit row.

## Code Examples

Verified patterns and discrete values. Every literal below appears verbatim in the quoted source read this session.

### Discrete values (verbatim quotes — planner/executor must use these spellings)

```js
// VERIFIED: functions/src/constants/permissions.js:8
const PERMISSION_KEYS = Object.freeze(['scheduleClasses', 'createExams']);
// VERIFIED: functions/src/middleware.js:11
const ALLOWED_ROLES = ['admin', 'teacher', 'student'];
// VERIFIED: functions/src/middleware.js:99
      throw new ApiError('TOKEN_STALE', 401, 'role changed; refresh the token');
// VERIFIED: functions/src/routes/authRoutes.js:99
              throw new ApiError('LAST_ADMIN', 409, 'cannot remove the last admin');
// VERIFIED: functions/src/routes/adminRoutes.js:259
            throw new ApiError('LAST_ADMIN', 409, 'cannot delete the last admin');
// VERIFIED: functions/src/services/meetingService.js:234-236
  if (meeting.status === 'cancelled') {
    throw new ApiError('MEETING_CANCELLED', 409, 'this live class was cancelled');
  }
// VERIFIED: functions/src/constants/announcements.js:20
const ANNOUNCEMENT_RATE_LIMIT = Object.freeze({ max: 5, windowMs: 60000 });
// VERIFIED: functions/src/services/auditService.js:19
const RETENTION_MS = 180 * 24 * 60 * 60 * 1000;
// VERIFIED: functions/src/services/notificationService.js:11-15
const MAX_TOKENS = 500;
const MAX_EVENT_RECIPIENTS = 500;
const MAX_TOPIC_TOKENS = 1000;
// VERIFIED: firestore.rules:129-131
    match /audit_logs/{eventId} {
      allow read, write: if false;
    }
// VERIFIED: functions/index.js:27
  { region: 'us-central1', maxInstances: 5, memory: '256MiB', timeoutSeconds: 60 },
```

Free-tier figures (fetched 2026-12-14): Firestore "Document reads 50K reads/day", "Document writes 20K writes/day", "Document deletes 20K deletes/day", "Stored data 1 GiB total"; Functions "Invocations No-cost up to 2M/month", "GB-seconds No-cost up to 400K/month", "CPU-seconds No-cost up to 200K/month", outbound 5 GB/month; Auth "Monthly active users 50K MAUs"; FCM "No-cost" [CITED: https://firebase.google.com/pricing]. These match the in-repo figures [VERIFIED: docs/BILLING.md:42-45; 11-UI-SPEC.md:118].

### Integration fixture pattern (auth emulator → claims → profile → API)

```js
// Source pattern: functions/test/integration/permissions.integration.test.js:13-51 (read this session)
const PROJECT_ID = 'demo-educonnect';
const FUNCTION_BASE =
  process.env.FUNCTIONS_BASE_URL ||
  `http://127.0.0.1:5001/${PROJECT_ID}/us-central1/api`;
// createUserWithRole: accounts:signUp -> getAuth().setCustomUserClaims(uid, { role })
//   -> accounts:signInWithPassword (token carries the claim snapshot)
// seedProfile writes users/{uid} via Admin SDK; seedClass writes classes/{id} likewise.
```

### Forced-retry fake (copy verbatim semantics; do not reinvent)

```js
// Source: functions/test/permission-revoke-cascade.test.js:161-205 (read this session)
    setRetryHook(fn) {
      retryHook = fn;
    },
// runTransaction: for attempt 0, buffer pending writes; if retryHook set,
// discard pending, clear hook, re-run updateFunction against current state;
// commit buffered writes only on the final attempt.
```

Existing forced-retry proofs to extend pattern-for-pattern (all `[VERIFIED]` by grep this session): permission revoke cascade exactly one entry + one push (`permission-revoke-cascade.test.js:391`), meeting cancel exactly one audit + one notification (`meeting-cancel.test.js:404`), exam close exactly one audit (`exam-close.test.js:397`), on-behalf meeting/exam exactly one audit (`on-behalf-meetings.test.js:409`, `on-behalf-exams.test.js:406`), class update exactly one audit (`admin-audit.test.js:468`). **Gaps to fill in Phase 11:** `publishExam` claim+push+audit retry; announcement duplicate/replay under forced retry (sequential + fake-concurrency already at `announcement-service.test.js:515, 586, 609`); archive/reassign claim under forced retry (repeat-call idempotency exists at `class-archive.test.js:743` — forced-retry fake proof is the missing half).

### IN-01 minimal fix shape (mirror announcements; audit only)

```js
// Source pattern: functions/src/services/announcementService.js:479-484 (read this session)
    // startAfter carries two cursor values (created_at, document id), so the
    // document-id tie-breaker must be an explicit orderBy: the implicit one is
    // not part of cursor validation and the SDK rejects the pair otherwise.
    query = query
      .orderBy(FieldPath.documentId(), 'desc')
      .startAfter(Timestamp.fromMillis(millis), docId);
```
Apply the same two-line shape in `listAudit` when a cursor is present (auditService.js:392-402 today has the single orderBy + pair startAfter), import `FieldPath` alongside `FieldValue, Timestamp` (auditService.js:13), and extend the audit-query fake to record an orderings array with desc document-id tie-breaking.

### IN-03 minimal fix shape (both cursor decoders)

```js
// Bound probed this session: Timestamp.fromMillis(253402300799999) succeeds;
// 999999999999999 throws the seconds-range error quoted in Pitfall 2.
if (millis > 253402300799999) {
  throw new ApiError('INVALID_CURSOR', 422, 'invalid cursor');
}
```
Insert after the existing regex match in `decodeCursor` (auditService.js:328-333) and `decodeAnnouncementCursor` (announcementService.js:406-411), before any `Timestamp.fromMillis` use.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Audit paging with implicit document-id cursor (`startAfter(ts, docId)` + single orderBy) | Explicit `orderBy(FieldPath.documentId(), 'desc')` before pair `startAfter` | Fixed for announcements Phase 10; audit deferred | Phase 11 applies the proven shape to audit (IN-01) |
| Permission flags in custom claims (stale ≤1h) | Flags in `users/{uid}`, fresh-read per privileged request | Phase 6 | Revocation is effective on the very next request — criterion 1 is provable deterministically, no token-expiry wait |
| Announcement fan-out via per-user event docs / giant recipient arrays | Single announcement doc + topic (all), ≤500-recipient slices (class/user) | Phase 10 | Quota table must count slices/events, not assume O(users) writes for `all` |
| `status` reuse for cancel/unpublish | Separate terminal markers + attempt snapshot | Phases 8–9 | Continuity scenarios assert attempt-first authorization, not status flips |

**Deprecated/outdated:**
- Phase 5 numbers in `docs/TEST-RESULTS.md` (56/15/116): superseded by Phase 10 baselines (275/309/18/86); Phase 11 replaces in place.
- "Teacher PATCH sets meeting to `cancelled`": never existed — `cancelled` is server-owned, absent from `LOCKED_STATUSES` [VERIFIED: meetingService.js:25-28].

## Coding Flow Decomposition (quota inputs derived from code)

Per-operation cost inputs for the Phase 11 quota table. All counts are Firestore document operations per HTTP invocation at steady state, derived from the cited code (not measured). The counting rule to state in the doc: *"Counts are per invocation at steady state, excluding security-rule `get()` lookups (this ruleset performs none — every rule reads `resource.data`/`request.auth` only [VERIFIED: firestore.rules:13-25]); listeners bill a read per delivered update."*

| Operation | Reads (source) | Writes (source) | FCM |
|---|---|---|---|
| Any privileged request (middleware) | 1× `users/{caller}` [VERIFIED: middleware.js:92-93] | 0 | 0 |
| Admin on-behalf (extra) | +1× `users/{target}` [VERIFIED: middleware.js:186-187] | 0 | 0 |
| Teachers list (PERM-04) | 1 query `role == teacher` (= #teachers docs) [VERIFIED: adminRoutes.js:654] | 0 | 0 |
| Permission grant/revoke (no cascade firing) | caller 1 + target-in-tx 1 (+ cascade probe queries only on true→false [VERIFIED: permissionService.js:110-141]: meetings ≤51, exams ≤51, attempts ≤1/exam) | user update 1 + `permission.update` audit 1 (+ `permission.cascade` 1 and per-doc transitions only when something transitions [VERIFIED: permissionService.js:196-213]) | 1 `notifyClass` per cancelled meeting (see fan-out row) |
| On-behalf meeting create / status / cancel | caller+target 2 + class-or-meeting-in-tx 1 | meeting write/update 1 + audit 1 (admin only) | `notifyClass`: class read 1 + 1 user read/student, 1 event write, multicast chunks of 500 [VERIFIED: notificationService.js:268-347] |
| Exam create / publish / close / unpublish | caller+target 2 + exam-in-tx 1 (+ class-in-tx for create/publish; + attempts probe ≤1 for unpublish [VERIFIED: examService.js:864-866]) | exam write/update 1 + audit 1 (admin) | publish only: `notifyClass` fan-out; close/unpublish: none [VERIFIED: examService.js:738-759, 771-891] |
| Class reassign / archive | claim reads (class + target user for reassign [VERIFIED: classService.js:265-286]); drain passes ≤51 meetings + ≤51 exams per pass [VERIFIED: classService.js:361-390, 569-595] | claim update 1 + audit 1; per-doc transitions; `class.cascade` 1 per productive pass | per cancelled meeting `notifyClass`; reassign +2 `notifyUser` (old/new teacher); archive +`notifyClass`+`notifyUser` winner-only [VERIFIED: classService.js:457-463, 553-558] |
| Announcement — user | tx: key-doc (if `request_id`) + `users/{uid}` + `rate_limits/{admin}` [VERIFIED: announcementService.js:256-286]; delivery `notifyUser` +1 user read | announcement 1 + rate-limit 1 + audit 1 (+ `request_ids` 1 if supplied [VERIFIED: announcementService.js:299-309]); event 1 | multicast to recipient tokens (≤500-chunk) |
| Announcement — class | tx: class 1 + rate-limit 1 (+key); delivery: 1 user read per resolved recipient [VERIFIED: notificationService.js:355-379] | announcement 1 (with `recipient_uids`) + audit 1 (+rate/key); events ⌈recipients/500⌉ | multicast chunks of 500 |
| Announcement — all | tx: 1 `count()` aggregation over `role in [student, teacher]` [VERIFIED: announcementService.js:188-193] — **not** N user reads (billing treatment: see A2) | announcement 1 + audit 1 (+rate/key); **0 event writes** | 1 topic send to `announcements-all` [VERIFIED: announcementService.js:203-205] |
| Announcement estimate | user/class: 1 read via resolver; all: 1 `count()` [VERIFIED: announcementService.js:354-376] | 0 | 0 |
| Audit browse page | query `limit+1` reads (default 25→26) [VERIFIED: auditService.js:404-405]; no joins (denormalized `actor_label`) | 0 | 0 |
| Announcement history page | query `limit+1` + ≤1 cached read per distinct creator/recipient/class on the page [VERIFIED: announcementService.js:425-471] | 0 | 0 |
| Dashboard | 3 `count()` aggregations [VERIFIED: adminRoutes.js:592-599] | 0 | 0 |

Worked-example arithmetic the executor must show (volumes are planner-locked assumptions, A1): at 100 users / 10 teachers / 1 admin, an `all` announcement resolves count 99 with **zero** user-document reads and zero event writes; a class announcement to 20 students + teacher costs ~22 reads / ~4 writes; one audit page costs 26 reads. Against 50K reads/day + 20K writes/day, the binding constraint at scale is **Firestore daily reads from desktop listeners + N+1 fan-out user reads** (every `notifyClass`/`notifyUids` re-reads each recipient document), not Functions invocations (2M/month headroom) — announcements are additionally capped at 5 sends/min/admin [VERIFIED: announcements.js:20], but meeting/exam fan-outs are not under that cap. `maxInstances: 5`, `256MiB`, region `us-central1` guardrails already set [VERIFIED: functions/index.js:27].

## Runtime State Inventory

Not a rename/refactor/migration phase — no stored-string renames. Skipped per template (greenfield verification phase). The one runtime-state fact the planner must respect: emulator sessions are disposable per file; no production state is touched (locked credential-free constraint).

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Worked-example daily volumes (e.g. counts of grants, announcements, classes/day at 100/10/1) are illustrative assumptions the planner locks in the plan; per-operation counts above are code-derived [VERIFIED] but totals scale linearly with chosen volumes | Coding Flow Decomposition | Low — totals are arithmetic on stated inputs; wrong volumes mislead capacity intuition, not correctness. Mitigate: show inputs beside every total |
| A2 | `count()` aggregation billing (index-entry based, not per-document reads) treated as "1 aggregation" in the table | Coding Flow Decomposition | Low at 100-user scale either way; quota doc must footnote the treatment rather than assert a precise billed-reads number for aggregations |
| A3 | New cross-phase scenarios live in one new file `functions/test/integration/adversarial-hardening.integration.test.js` (HTTP sequences) with rules-only additions in `scripts/` — layout is agent's discretion per CONTEXT.md:24, but CONTEXT.md:17 says "in scripts/" | Architecture Patterns | Medium — planner must reconcile: HTTP/emulator-API scenarios cannot run under the firestore-only rules harness (needs `auth,functions,firestore`); recommended split above follows existing repo convention (17 files in `functions/test/integration/`, rules harness firestore-only [VERIFIED: scripts/rules-harness/package.json test script]) |
| A4 | True concurrent-transaction interleaving cannot be forced in fake or emulator; Phase 11 proves callback-retry + sequential repeat-call and documents the boundary | Pitfall 8 | Low — matches Phase 10 verification residual [VERIFIED: 10-VERIFICATION.md:62-64]; risk is overclaiming, mitigated by honest recording |
| A5 | Quota estimate canonical home: BUILD.md section cross-linked from BILLING.md, or new `docs/QUOTA.md` linked from both — planner's choice, exactly one home | Architecture Patterns | Low — duplication is the only real risk; UI-SPEC forbids two copies [VERIFIED: 11-UI-SPEC.md:124] |

No other `[ASSUMED]` claims are load-bearing. Everything in User Constraints / Phase Requirements / Code Examples is quoted from files read this session.

## Open Questions

1. **Scenario file placement: `scripts/` vs `functions/test/integration/`?**
   - What we know: CONTEXT.md:17 locks "Extend the tracked credential-free emulator harness in scripts/ with one scenario file per suite, one file per fresh emulator run". The tracked harness in `scripts/` is firestore-only (`--only firestore`, port 8080, rules-unit-testing). HTTP adversarial sequences (revoked teacher, TOKEN_STALE, submit-after-close, last-admin) need auth+functions emulators and today live in `functions/test/integration/` (17 files).
   - What's unclear: whether "in scripts/" was meant literally for all scenarios or as shorthand for "the tracked credential-free harness".
   - Recommendation: split by layer — rules-only additions (teacher self-grant attempt via direct `users` update incl. `fcm_tokens`+`permissions` combo, which must fail `hasOnly(['fcm_tokens'])` [VERIFIED: firestore.rules:34-37]) go in `scripts/test-firestore-rules.adversarial.test.js`; HTTP sequences go in one new `functions/test/integration/` file. Planner records the reconciliation in the plan; either placement is reversible.

2. **Are IN-01/IN-03 in scope as minimal fixes, or defer again?**
   - What we know: IN-01 (audit page-2 SDK rejection) and IN-03 (oversized cursor → 500, both decoders) are reproduced defects against the AUDT-02 contract, probed this session (Pitfalls 1–2). CONTEXT.md:48: "Failures found during hardening are fixed with regression tests, not documented away" and the lock "defects fixed minimally with regression tests only".
   - What's unclear: nothing material — both fixes are behavior-restoring (typed 422 / working page 2), not new behavior.
   - Recommendation: **treat as in-scope expected findings.** Plan 11-01 writes the audit-browse adversarial scenario first (red on IN-01/IN-03), then applies the two minimal fixes above with regression tests (emulator page-2 + fake query-construction; oversized-cursor 422 at service and HTTP level for both audit and announcements). IN-02 (audience-mismatched keys silently ignored, admin-only, no authority crossing [VERIFIED: 10-VERIFICATION.md:217]) stays **documented-deferred**, not fixed — tightening it to 422 is a contract change beyond minimal defect repair.

3. **Does criterion 2's "cannot read a closed exam" include the attempt holder?**
   - What we know: shipped behavior intentionally lets holders resume until deadline [VERIFIED: examService.js:319-328]; roadmap wording is shorthand.
   - Recommendation: assert holder-resume + non-holder-404 (Pattern 4); record the interpretation in the adversarial register so verification doesn't relitigate it.

4. **Which forced-retry gaps are worth new fakes vs existing coverage?**
   - What we know: six named forced-retry unit tests exist (listed in Code Examples). Announcement serialization already has fake-concurrency tests [VERIFIED: announcement-service.test.js:586, 609].
   - Recommendation: fill only `publishExam` (push+audit exactly-once under retry — highest-value uncovered claim transition with an external side effect) and archive/reassign claim retries; rely on emulator repeat-call for sequential idempotency everywhere else. Planner confirms per-transition in plan tasks; do not duplicate the six existing proofs.

## Environment Availability

All probed this session (2026-12-14) unless noted.

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Flutter SDK | Flutter analyze/test suites | ✓ | 3.50.1 at `/home/oncehuman/flutter-350/bin/flutter` | — |
| Node.js (host) | Functions unit/integration, rules harness | ✓ | v26.10.0 (host) | Functions pin `engines.node = "24"` [VERIFIED: functions/package.json:5-7]; emulator warns and runs host Node [VERIFIED: docs/TEST-RESULTS.md:47]. Clean Node 24 install remains operator UAT — do not attempt `npm install` under `engine-strict` here |
| Java (OpenJDK) | Firestore emulator | ✓ | 27 | — |
| firebase-tools | All emulator runs | ✓ via npx | 15.37.0 (probed `--version`) | — |
| `@firebase/rules-unit-testing` | Rules adversarial harness | ✓ | 6.0.0 via `NODE_PATH` from `scripts/rules-harness` (declared in its package.json; local `node_modules` present) | Fresh checkout: `npm --prefix scripts/rules-harness install` (already-declared devDependency, legitimacy OK above) |
| `functions/node_modules` (firebase-admin 14.5.1) | Unit tests, Timestamp probe | ✓ present (probe executed against it) | 14.5.1 | — |
| Chrome / Lighthouse | PWA audit | ✗ | — | Operator UAT only; never report green [VERIFIED: docs/BUILD.md:142-148] |
| Android/iOS/Windows/macOS toolchains | Native builds | ✗ (by design) | — | Operator UAT section with exact commands; Flutter suite (analyze/test) still runs here |

**Missing dependencies with no fallback:** none blocking Phase 11 verification work.
**Missing dependencies with fallback:** Chrome/Lighthouse and native toolchains → operator UAT (documented, never green).

Validation Architecture section omitted: `workflow.nyquist_validation` is explicitly `false` [VERIFIED: .planning/config.json:25]. Test commands and suite map are in Architecture Patterns / Code Examples / Environment above; baselines to reproduce: Functions unit 275/275, Flutter 309/309, rules source 18/18, adversarial 86/86 [VERIFIED: 10-VERIFICATION.md:188-193].

## Security Domain

Security enforcement enabled (`security_enforcement: true`, ASVS level 1) [VERIFIED: .planning/config.json:50-52]. Phase 11 adds no new surface; it proves existing controls adversarially.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes | Verified ID token only (`verifyIdToken`, no SDK internals leaked) [VERIFIED: middleware.js:22-38]; role claim immutable by client (rules `roleUnchanged` [VERIFIED: firestore.rules:23-25]) |
| V3 Session Management | yes | Stateless tokens + fresh server-side role/permission re-read per privileged request; stale divergence → `TOKEN_STALE` 401 [VERIFIED: middleware.js:90-111]; `/auth/me` exempt by design so clients can recover [VERIFIED: authRoutes.js:36-50] |
| V4 Access Control | yes | Defense in depth: Firestore rules (deny-all sensitive collections) + mount-time `requireRole(['admin'])` + per-service ownership/`TARGET_MISMATCH` checks; admin bypasses only the *target teacher's* permission flags, never ownership validity [VERIFIED: middleware.js:197-205] |
| V5 Input Validation | yes | Field-by-field projections and allow-lists everywhere: audit summaries [VERIFIED: auditService.js:147-167], announcement body/fields [VERIFIED: announcementService.js:80-135], cursor/limit/date validators (IN-03 gap = Phase 11 fix target) |
| V6 Cryptography | no (no new crypto in Phase 11) | Room names server-generated [VERIFIED: meetingService.js:123-124]; never hand-roll; no Phase 11 change |

### Known Threat Patterns for Firebase (rules + Gen 2 Functions)

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Revoked permission honored from cached token/UI state | Elevation of privilege | Fresh `users/{uid}` read per privileged request; typed `PERMISSION_REQUIRED` 403 [VERIFIED: middleware.js:113-125] |
| Demoted admin wields stale admin claim | Elevation of privilege | Document-vs-claim role comparison → `TOKEN_STALE` fail-closed [VERIFIED: middleware.js:97-100] |
| Teacher self-grants `permissions` via direct Firestore write | Elevation of privilege | `users` update restricted to `hasOnly(['fcm_tokens'])` [VERIFIED: firestore.rules:34-37]; Phase 11 adds the explicit combo-attack check |
| Client tampers audit history | Tampering / Repudiation | Deny-all rules for every context incl. admin [VERIFIED: firestore.rules:129-131]; append-only service co-writes; secret-free allow-listed summaries |
| Non-recipient enumerates targeted announcements | Information disclosure | Recipient-scoped rule + query must carry the proving constraint [VERIFIED: firestore.rules:115-118]; harness asserts cross-recipient query denial [VERIFIED: adversarial.test.js:229-236] |
| Room secret leaks via cancelled-meeting join or push payload | Information disclosure | Join gate after membership [VERIFIED: meetingService.js:231-236]; per-kind FCM/event whitelists strip `joinUrl` for cancelled kind [VERIFIED: notificationService.js:149-186] |
| Exam answer key crosses to student | Information disclosure | Field-by-field `projectExam` drops `correct_option_index` [VERIFIED: examService.js:142-157]; `exams`/`submissions`/`exam_attempts` deny-all in rules |
| Double push / double audit under transaction retry | Tampering (integrity) | Claim-in-transaction + post-commit winner-only side effects (Pattern 2); forced-retry proofs |
| Removing the last admin (lockout) | Denial of service | In-transaction admin-count guard on demote and delete → 409 `LAST_ADMIN` [VERIFIED: authRoutes.js:95-101; adminRoutes.js:255-261] |
| Crafted cursor / limit abuse on admin list endpoints | Denial of service | Bounds + typed 422 (`INVALID_CURSOR`/`INVALID_QUERY`); numeric-overflow gap is IN-03 fix target |

## Sources

### Primary (HIGH confidence)
- In-repo source read this session (all `[VERIFIED: path:lines]` above): `functions/src/middleware.js`, `functions/src/services/{auditService,permissionService,examService,meetingService,notificationService,announcementService,classService,claimsService}.js`, `functions/src/routes/{adminRoutes,authRoutes}.js`, `functions/src/constants/{permissions,announcements,auditActions}.js`, `functions/index.js`, `functions/package.json`, `firestore.rules`, `firestore.indexes.json`
- Test surfaces read this session: `scripts/test-firestore-rules.adversarial.test.js`, `scripts/rules-harness/package.json`, `functions/test/{permission-revoke-cascade,audit-query}.test.js` (partial), `functions/test/integration/{permissions,claims-last-admin}.integration.test.js`
- Planning artifacts read this session: `11-CONTEXT.md`, `11-UI-SPEC.md`, `ROADMAP.md` (Phase 11 lines 110-121), `REQUIREMENTS.md` (all 20), `research/v1.1-PITFALLS.md`, `10-VERIFICATION.md`, `10/deferred-items.md`, `config.json`
- Live probes this session: `flutter --version` (3.50.1), `node --version` (v26.10.0), `java -version` (27), `npx firebase-tools@15.37.0 --version`, `gsd_run query package-legitimacy check` (@firebase/rules-unit-testing → OK), Timestamp range probe (Pitfall 2)
- `gsd_run query init.phase-op 11` → phase_dir/padded_phase/commit_docs confirmed; `graphify status` → disabled (no graph context)

### Secondary (MEDIUM confidence)
- Firebase pricing page fetched 2026-12-14 — free-quota figures [CITED: https://firebase.google.com/pricing]
- `docs/TEST-RESULTS.md`, `docs/BUILD.md`, `docs/BILLING.md`, `docs/EMULATOR-VALIDATION.md` (in-repo operational record; TEST-RESULTS numbers are Phase 5 vintage — see Pitfall 9)

### Tertiary (LOW confidence)
- None load-bearing. Evaluation-environment notes in older docs (e.g. clean Node 24 install) are treated as operator UAT, not evidence.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — pinned manifests read verbatim; sole test dependency legitimacy-checked (OK)
- Architecture: HIGH — every mechanism traced in shipped source with line citations; two defects (IN-01/IN-03) reproduced/probed this session
- Pitfalls: HIGH for IN-01/IN-03/emulator-session pitfalls (probed or documented in-repo); MEDIUM for quota aggregation billing treatment (A2)
- Capacity/quota totals: MEDIUM — per-operation counts code-derived; daily volumes explicitly assumed (A1)

**Research date:** 2026-12-14
**Valid until:** 2027-01-13 (30 days; quota figures should be re-fetched if execution slips past a Firebase pricing change)

**Validation Architecture note:** omitted per `workflow.nyquist_validation: false` [VERIFIED: .planning/config.json:25]; suite commands/baselines are recorded in Architecture Patterns and Environment Availability.
