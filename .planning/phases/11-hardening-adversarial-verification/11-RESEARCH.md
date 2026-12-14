# Phase 11: Hardening & Adversarial Verification - Research

**Researched:** 2026-12-14
**Domain:** Release-gate verification of the shipped v1.1 admin control plane — adversarial emulator scenarios, forced transaction-retry idempotency proofs, free-tier quota estimate, full-suite run
**Confidence:** MEDIUM

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Decided autonomously
- [Harness] Q: "How are adversarial scenarios executed?" → Selected: "Extend the tracked credential-free emulator harness in scripts/ with one scenario file per suite, one file per fresh emulator run" (reversible: test organization).
- [Retry proof] Q: "How is exactly-one push/audit proven?" → Selected: "Fake-Firestore forced-retry hooks at the transaction seam plus emulator repeat-call assertions" (reversible: test seam).
- [Quota estimate] Q: "What gets documented?" → Selected: "Per-operation Firestore reads/writes, FCM sends, and a worked example at 100 users / 10 teachers / 1 admin, mapped against the documented Spark/Blaze free quota" (reversible: documentation).
- [UI contract] Q: "What UI surface does this phase own?" → Selected: "None added; documentation surfaces only (quota estimate in BUILD/TEST docs)" (reversible: docs).

### the agent's Discretion

Scenario decomposition, test file layout, and documentation structure.

### Deferred Ideas (OUT OF SCOPE)

None — this is the release gate.
</user_constraints>

<phase_requirements>
## Phase Requirements

Phase 11 has no new requirements; it is the release gate re-verifying all 20 v1.1 requirements [VERIFIED: .planning/ROADMAP.md:113]:

> "**Requirements**: None directly (release gate re-verifying all 20 v1.1 requirements)"

| ID | Description | Research Support |
|----|-------------|------------------|
| PERM-01 | Admin can allow or block each teacher's class scheduling (default blocked; every existing teacher is blocked at rollout) | Fresh-read `authorizePrivileged` + `requirePermission('scheduleClasses')` on teacher meeting create/start [VERIFIED: functions/src/routes/teacherRoutes.js:39,55-71]; existing emulator proof `functions/test/integration/permissions.integration.test.js:140,182` |
| PERM-02 | Admin can allow or block each teacher's exam creation and publishing (default blocked) | `requirePermission('createExams')` on exam create/publish [VERIFIED: functions/src/routes/teacherRoutes.js:91,106-118]; existing proof `permissions.integration.test.js:237` |
| PERM-03 | A blocked teacher sees the affected actions disabled with accessible labels, and the server rejects them regardless of the client | Server 403 `PERMISSION_REQUIRED` [VERIFIED: functions/src/middleware.js:119-125, quoted below]; UI labels are Phases 6–10 surfaces, unchanged here |
| PERM-04 | Admin sees every teacher's current permission state in one place | `GET /admin/teachers` projection [VERIFIED: functions/src/routes/adminRoutes.js:652-670] |
| BHLF-01 | Admin can schedule or end a meeting for any teacher | `resolveActionContext` + ownership-to-subject [VERIFIED: functions/src/middleware.js:153-206; functions/src/services/meetingService.js:125-134] |
| BHLF-02 | Admin can create, publish or close an exam for any teacher's class | Same action-context shape [VERIFIED: functions/src/services/examService.js:601-612] |
| BHLF-03 | Admin can view all submissions and results | `listSubmissions` owner/admin scoped [VERIFIED: functions/src/services/examService.js:911-925] |
| BHLF-04 | Every on-behalf action records the admin actor and the target teacher in the audit log | `onBehalfOf` co-written in claim transactions [VERIFIED: functions/src/services/examService.js:646-661; functions/src/services/meetingService.js:169-184] |
| CLAS-01 | Admin can reassign a class's teacher | `reassignClass` claim + bounded drain [VERIFIED: functions/src/services/classService.js:244-319] |
| CLAS-02 | Admin can add or remove students from a class | Delta-only PATCH, `add_student_ids`/`remove_student_ids` [VERIFIED: functions/src/routes/adminRoutes.js:62-66,383-424] |
| CLAS-03 | Admin can archive/delete a class; its meetings are cancelled, its exams closed, and existing submissions and results are preserved | Archive claim + cascade [VERIFIED: functions/src/routes/adminRoutes.js:449-474] |
| CANC-01 | Admin can cancel any meeting; a cancelled meeting no longer releases the Jitsi room secret | `MEETING_CANCELLED` 409 after membership gate [VERIFIED: functions/src/services/meetingService.js:231-236, quoted below]; existing proof `meeting-join.integration.test.js:181` |
| CANC-02 | Admin can unpublish/close any exam; attempts already started can finish and be graded | Attempt-first gates [VERIFIED: functions/src/services/examService.js:276-293,407-437] |
| CANC-03 | Revoking a permission blocks future scheduling/creation, unpublishes not-started exams, and leaves in-progress attempts finishable | Revoke cascade true→false only [VERIFIED: functions/src/services/permissionService.js:276-278] |
| ANNC-01 | Admin can send a plain-text announcement to one user, one class, or all users | Audiences `['all', 'class', 'user']` [VERIFIED: functions/src/constants/announcements.js:10] |
| ANNC-02 | Announcements deliver as push and as a desktop-fallback event | Topic / `notifyUids` / `notifyUser` post-commit [VERIFIED: functions/src/services/announcementService.js:200-213]; per-kind whitelists in notificationService |
| ANNC-03 | Announcements are rate-limited and recorded in the audit log | `{ max: 5, windowMs: 60000 }` [VERIFIED: functions/src/constants/announcements.js:20]; audit summary `{audience, recipient_count}` [VERIFIED: functions/src/services/auditService.js:99-101] |
| AUDT-01 | Every privileged admin action records actor, action, target, summary, outcome, and server timestamp | `buildEntry` fixed schema [VERIFIED: functions/src/services/auditService.js:194-212] |
| AUDT-02 | Admin can browse a paginated, filterable audit log | `listAudit` cursor pagination [VERIFIED: functions/src/services/auditService.js:364-416] — **but see Pitfall 7 (IN-01 page-2 cursor defect)** |
| AUDT-03 | Audit entries are server-written only, client-immutable, free of secrets or answer keys, and expire after 180 days | Rules deny-all [VERIFIED: firestore.rules:127-131]; `RETENTION_MS = 180 * 24 * 60 * 60 * 1000` [VERIFIED: functions/src/services/auditService.js:19] |
</phase_requirements>

## Summary

Phase 11 adds no product behavior [VERIFIED: .planning/phases/11-hardening-adversarial-verification/11-CONTEXT.md:9]:

> "No new product features; any defect found is fixed minimally with regression tests."

The shipped control plane already implements every mechanism the five roadmap success criteria assert: fresh per-request profile reads with a fail-closed stale-token check, default-deny permission gates, attempt-backed exam continuity, a terminal cancelled-meeting state that withdraws the room secret, deny-all audit rules with a summary whitelist, server-resolved announcement audiences with a fixed-window rate limit, and last-admin guards in both the delete and role-change transactions. Much of the proof also already exists as named tests in the 17 emulator integration files and the rules harness. Phase 11's real work is therefore (1) a coverage map from each ROADMAP criterion to its existing proof, (2) the missing adversarial variants — self-grant through the `users` rule, non-starter read of a closed exam, outsider-on-cancelled-meeting status leak, same-token revoke denial, emulator repeat-call exactly-once counts — (3) forced-retry proofs consolidated at the fake-Firestore transaction seam, (4) a per-operation quota estimate at the locked 100/10/1 scale, and (5) a full-suite run recorded honestly in `docs/TEST-RESULTS.md`. Two known defects sit directly on paths this phase will probe: audit-log page-2 cursor paging (IN-01) and crafted-cursor timestamps surfacing as 500 instead of 422 (IN-03); the planner must decide inclusion up front (see Open Questions).

**Primary recommendation:** Plan Phase 11 as one coverage-map + gap-fill proof phase: reuse the existing emulator integration files and fake-retry harnesses wherever a named proof already exists, add one new hardening integration file (fresh emulator session) plus targeted rules-harness checks for the gaps named in the scenario matrix below, prove exactly-once twice (forced retry in unit fakes, repeat-call in the emulator counted via Admin-SDK reads of `audit_logs`/`notification_events`), and close with the quota estimate and a full-suite run recorded in place in `docs/TEST-RESULTS.md`.

## Project Constraints (from AGENTS.md)

- Tech stack [VERIFIED: AGENTS.md:13]: "Flutter (single codebase, all 6 targets) + Riverpod + Material 3; Node.js Firebase Cloud Functions (Gen 2) with Express-style routing; Firebase Auth, Firestore, FCM; Jitsi Meet via `jitsi_meet_flutter_sdk`."
- Infrastructure cost [VERIFIED: AGENTS.md:14]: "Free-tier-only — no paid services. Cloud Functions Gen 2 requires the Blaze (pay-as-you-go) plan with a billing account; decision is to enable Blaze with a $0 budget alert and stay inside the free monthly quota. This must be documented honestly in Phase 1."
- Security [VERIFIED: AGENTS.md:15]: "Custom-claims RBAC verified in Firestore Rules AND in every Cloud Function. Exam access, timing, and grading must be server-enforced; the client is never authoritative. Room names must be generated server-side and hard to guess."
- Privacy/data [VERIFIED: AGENTS.md:16]: "No video recording or storage anywhere server-side."
- Firebase environment [VERIFIED: AGENTS.md:17]: "Fresh project. Phase 1 delivers setup steps, placeholder config, VAPID key generation steps, service-account JSON handling guidance, and a custom-claims setup script; no real credentials are available in this environment."
- Desktop limitations [VERIFIED: AGENTS.md:18]: "Desktop platforms cannot receive native FCM; fallback must be real (Firestore listeners + local notifications) and the limitation documented."
- GSD workflow enforcement (AGENTS.md:191-199): do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Authentication / token verification | API / Backend (Functions `authenticate`) | Firebase Auth emulator (test seed) | Identity comes only from the verified ID token [VERIFIED: functions/src/middleware.js:29-37] |
| Role + permission freshness (revoke/demote) | API / Backend (`authorizePrivileged` fresh profile read) | Firestore `users/{uid}` document | "every privileged request re-reads the profile instead of trusting the token" [VERIFIED: functions/src/middleware.js:59-62] |
| Permission gates on teacher mutations | API / Backend (`requirePermission`) | Browser/Client (advisory disabled labels only) | Default-deny `=== true` check server-side [VERIFIED: functions/src/middleware.js:120-124] |
| Firestore direct-access denial (audit, attempts, exams, submissions) | Database / Storage (Security Rules) | API / Backend (sole read/write projections) | Deny-all matches are the contract the rules harness asserts [VERIFIED: firestore.rules:54-131] |
| Exam continuity after close/cancel | API / Backend (attempt record = authorization fact) | Database (`exam_attempts`, Admin-SDK-only) | Live attempt skips release/enrollment/window gates [VERIFIED: functions/src/services/examService.js:407-413] |
| Cancelled-meeting secret withdrawal | API / Backend (`getJoinInfo` status gate) | Database (`meetings.status`) | Membership 403 precedes cancelled 409 so outsiders learn no status [VERIFIED: functions/src/services/meetingService.js:227-236] |
| Audit immutability | Database (rules `allow read, write: if false`) | API / Backend (only writer/reader via `auditService`) | [VERIFIED: firestore.rules:129-131; functions/src/services/auditService.js:3-6] |
| Announcement audience isolation | Database (rules recipient match) + API (server-resolved recipients) | CDN/Static — none | Rules: `audience == 'all' \|\| uid in recipient_uids` [VERIFIED: firestore.rules:115-118] |
| Exactly-once side effects under retry | API / Backend (claim transaction, post-commit winner-only notify) | Database (transaction conflict retry) | State+audit inside tx; FCM after commit [VERIFIED: functions/src/services/auditService.js:215-248] |
| Free-tier quota estimation | Documentation (BUILD/BILLING docs) | Database / API usage counters (inputs, not runtime tiers) | Estimate is a doc surface per locked UI decision |

## Standard Stack

No new packages. Phase 11 is verification-only over the shipped stack; installing anything would contradict the "no new product behavior" boundary [VERIFIED: 11-CONTEXT.md:9, quoted above].

### Core (existing, verified in-repo)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `firebase-functions` + `firebase-admin` | `7.4.0` / `14.5.1` [VERIFIED: functions/package.json:16-17] | Gen 2 Express app, Admin SDK transactions, Auth/Firestore emulator access | The deployed backend under test |
| `express` + `cors` | `5.3.0` / `2.8.6` [VERIFIED: functions/package.json:14-15] | Route assembly exercised by integration scenarios | One `onRequest(app)` deployment |
| `@firebase/rules-unit-testing` | `6.0.0` [VERIFIED: scripts/rules-harness/package.json:9-11] | Credential-free adversarial rules harness (`initializeTestEnvironment`, `assertFails`, `assertSucceeds`) | Tracked harness in `scripts/` per locked decision |
| `firebase-tools` (via `npx`) | `15.37.0` pinned in docs [VERIFIED: docs/BUILD.md:18] | `emulators:exec` sessions, one file per fresh session | Only emulator runner used in this repo |
| Node.js test runner (`node --test`) | host `v26.10.0` [VERIFIED: shell probe 2026-12-14] vs `engines.node = "24"` [VERIFIED: functions/package.json:5-7] | All Functions unit + integration tests | Existing suite command `node --test test/*.test.js` [VERIFIED: functions/package.json:10] |
| Flutter test / analyze | Flutter `3.50.1` [VERIFIED: shell probe 2026-12-14] | Full-suite Flutter run (309/309 baseline) | Release gate criterion 5 |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| Fake-Firestore retry seam | in-repo test pattern (no package) | Force a transaction-callback retry and assert exactly one audit row / one push | Unit-level forced-retry proofs (see Code Examples) |
| Injectable provider seams (`__set*Provider`) | in-repo | Replace Firestore/clock/notifier/Auth readers in tests without credentials | Every new unit scenario; production defaults resolve lazily |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Existing per-file fake-Firestore pattern | A shared fake-fixture module | The codebase already duplicates the small fake per file (permission-route, adminRoutes, exam-close, meeting-cancel, on-behalf-*); following that pattern keeps Phase 11 diffs minimal. A shared module is a refactor — out of scope for a release gate. |
| Emulator repeat-call assertions via Admin-SDK counts | Asserting live FCM delivery | No credentials exist here; FCM sends are timeout-bounded and logged. Firestore event/audit document counts are the observable exactly-once surface in this environment. |
| New quota doc (`docs/QUOTA.md`) | Section in `docs/BILLING.md` or `docs/BUILD.md` | Planner's discretion per 11-UI-SPEC; exactly one canonical home, cross-linked — never duplicated. |

**Installation:**
```bash
# none — no new packages in Phase 11
```

## Package Legitimacy Audit

No external packages are installed by this phase. The table is therefore empty; the planner must not add installs without re-running the legitimacy gate.

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| — none — | — | — | — | — | — | No installs in Phase 11 |

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

## Architecture Patterns

### System Architecture Diagram

```
Adversary client (curl / hostile SDK calls / forged body fields)
  |
  v
authenticate  ── verifyIdToken only; body identity never consulted
  |
  +--> requireRole([...])            mount-time guard (admin / teacher mounts)
  |      |
  |      v
  |   authorizePrivileged ── fresh users/{uid} read per request ──┐
  |      |  profile.role !== token role  -> 401 TOKEN_STALE        |
  |      |  profile missing              -> 403 FORBIDDEN          |
  |      v                                                         |
  |   requirePermission / resolveActionContext                     |
  |      |  default-deny (=== true only); admin bypass documented |
  |      |  teacher body uid != caller -> 403; admin target re-read|
  |      v                                                         |
  |   Service transaction: claim state transition + audit co-write |
  |      |  (callback may retry; commit exactly once)              |
  |      v                                                         |
  |   Post-commit, claim winner ONLY: FCM notify / desktop event   |
  |                                                                |
  +--> /auth/me : deliberately NO stale check (recovery read) <----+
  +--> /student, /exams, /meetings/join : NO authorizePrivileged;
       service-level enrollment/attempt/membership gates instead

Direct Firestore SDK path (parallel):
  client ──> firestore.rules ──> deny-all collections (audit_logs,
               exam_attempts, exams, meetings, submissions, rate_limits)
             recipient-scoped reads only (announcements, notification_events)
```

### Recommended Project Structure

```
functions/test/integration/
└── hardening.integration.test.js   # NEW (name at planner discretion): same-token
                                    # revoke denial, demoted-admin privileged denial,
                                    # started-after-close submit vs non-starter 404,
                                    # outsider-on-cancelled 403, emulator repeat-call
                                    # exactly-once counts — own emulators:exec session
scripts/test-firestore-rules.adversarial.test.js
                                    # EXTEND in place: users self-grant (permissions
                                    # field) check + any remaining rules gaps
functions/test/*.test.js            # EXTEND only where a forced-retry seam or
                                    # hostile-input case is missing; reuse fakes
docs/TEST-RESULTS.md                # UPDATE in place: result table + adversarial
                                    # register + full-suite counts (no append-only log)
docs/BILLING.md or docs/BUILD.md    # ONE canonical quota-estimate home, cross-linked
```

### Pattern 1: Fresh-read caller context (the revoke/demote mechanism under test)

**What:** `authorizePrivileged` re-reads `users/{uid}` on every privileged request and fails closed on role divergence. There is deliberately no module-scope cache [VERIFIED: functions/src/middleware.js:59-62]:

> "The token carries only the role claim. Permissions are revocable and live in users/{uid}, so every privileged request re-reads the profile instead of trusting the token or any cached value. A module-scope cache is forbidden: a warm Cloud Run instance would keep a revoked permission alive."

**When to use:** Every Phase 11 scenario for ROADMAP criterion 1 must assert against a privileged mount (`/admin/*`, `/teacher/*` mutations). Verbatim discrete values the scenarios assert [VERIFIED: functions/src/middleware.js:97-99]:

> "if (profile.role !== req.user.role) { throw new ApiError('TOKEN_STALE', 401, 'role changed; refresh the token'); }"

and the default-deny permission gate [VERIFIED: functions/src/middleware.js:120-124]:

> "if (req.caller?.role === 'admin') return next(); // the one documented bypass"
> "if (req.caller?.permissions?.[name] === true) return next();"
> "return next(new ApiError('PERMISSION_REQUIRED', 403, `missing permission: ${name}`));"

Canonical permission keys are exactly two values [VERIFIED: functions/src/constants/permissions.js:8]:

> "const PERMISSION_KEYS = Object.freeze(['scheduleClasses', 'createExams']);"

**Scope warning (quote-driven):** `TOKEN_STALE` exists only where `authorizePrivileged` is mounted [VERIFIED: functions/app.js:36,42-47,69] — `/admin`, `/teacher`, `/announcements`, and the claims route. `GET /auth/me` deliberately never raises it [VERIFIED: functions/src/routes/authRoutes.js:36-39]:

> "A read, not a privileged action: it must still answer when the document role diverges from the token (the client needs the fresh state to recover), so it never raises TOKEN_STALE."

Student/exam/meeting-join routes have no `authorizePrivileged` [VERIFIED: functions/app.js:53-63]. A Phase 11 demoted-admin scenario must therefore assert: privileged mount → `401 TOKEN_STALE` with the pre-demotion token; `/auth/me` → 200 recovery read. It must not claim universal rejection.

### Pattern 2: Claim transaction + post-commit winner-only side effects (the retry mechanism under test)

**What:** State transition and audit row co-write inside one transaction; FCM/desktop notification runs after commit only for the claim winner. The audited-transaction helper states the contract [VERIFIED: functions/src/services/auditService.js:227-232]:

> "Because Firestore retries the callback on contention but commits once, the audit row is exactly-once. Auth/claims/FCM side effects stay outside the callback and after commit."

`recordWithin` is the co-write primitive [VERIFIED: functions/src/services/auditService.js:215-217]:

> "Co-write inside the caller's Firestore transaction: the transaction body is retried on contention but commits exactly once, so the audit row is exactly-once. External side effects (FCM, Auth) stay outside the callback."

**When to use:** Forced-retry proofs (unit fakes) and repeat-call proofs (emulator) for: permission update/cascade, meeting cancel, exam publish/close/unpublish, class archive/reassign, announcement send. Repeat calls are designed no-ops returning the same shape with no second audit/push — e.g. cancelled-meeting repeat [VERIFIED: functions/src/services/meetingService.js:474-477]:

> "if (meeting.status === 'cancelled') { return { claimed: false, classId: meeting.class_id }; }"

Outer transaction state is overwritten per attempt, never appended [VERIFIED: functions/src/services/permissionService.js:249-255]:

> "State collected inside the retried callback: overwritten on every attempt (never appended), so a retry cannot double-push or double-continue."

### Pattern 3: Attempt-as-authorization for exam continuity

**What:** A live `exam_attempts` record inside its server-computed deadline is the mid-exam authorization fact; release status, enrollment, and window gates apply only with no live attempt. Submit path [VERIFIED: functions/src/services/examService.js:407-413]:

> "// A recorded attempt inside its deadline survives a close: it is the mid-exam authorization fact and skips the release/enrollment/window gates below."
> "const liveAttempt = attemptSnap.exists && now <= toMillis(attemptSnap.data().deadline);"

Attempt deadline = start + duration + 60s grace [VERIFIED: functions/src/services/examService.js:62-65]:

> "// The attempt deadline mirrors isWithinWindow's locked 60s grace: an attempt started at `now` ends at now + duration + grace."
> "const ATTEMPT_GRACE_MILLIS = 60_000;"

**Scenario consequence:** ROADMAP criterion 2 ("cannot read a closed exam") is only true for a student **without** a live attempt. The resume path returns the exam to a live-attempt holder even after close [VERIFIED: functions/src/services/examService.js:319-328]:

> "const attemptSnap = await db.collection('exam_attempts').doc(attemptIdFor(examId, uid)).get();"
> "if (attemptSnap.exists && now <= toMillis(attemptSnap.data().deadline)) { return projectExam(exam); }"

Non-starters on a non-published exam get `NOT_FOUND` 404 [VERIFIED: functions/src/services/examService.js:330-332]. Phase 11 must test both halves separately; a blanket "closed exam unreadable" assertion contradicts shipped behavior.

### Pattern 4: Membership before status (cancelled-meeting join denial)

**What:** `getJoinInfo` checks class membership first (403 for outsiders), then the cancelled gate (409, no room fields), then the archive gate [VERIFIED: functions/src/services/meetingService.js:227-243]. Verbatim [VERIFIED: functions/src/services/meetingService.js:234-236]:

> "if (meeting.status === 'cancelled') { throw new ApiError('MEETING_CANCELLED', 409, 'this live class was cancelled'); }"

Phase 8 resolved scope: only `cancelled` is gated; `ended` meetings still release join info. Do not assert an ended-meeting denial in Phase 11.

### Pattern 5: Rules harness in scripts/ (direct-SDK adversary)

**What:** `@firebase/rules-unit-testing` contexts with role claims from `authenticatedContext`, seeded via `withSecurityRulesDisabled`, project `demo-educonnect` [VERIFIED: scripts/test-firestore-rules.adversarial.test.js:16-33]. The harness header states the credential-free contract [VERIFIED: scripts/test-firestore-rules.adversarial.test.js:1-5]:

> "// Credential-free adversarial Firestore rules harness (PLAT-04). Runs only against the local emulator with the demo-educonnect project alias. // No credential path, no live project, no real Firebase config is read here."

Existing coverage is deep: audit deny-all for four contexts (read/create/update/delete each) [VERIFIED: scripts/test-firestore-rules.adversarial.test.js:168-184], attempt deny-all [VERIFIED: :186-208], announcement isolation + rate-limit deny-all [VERIFIED: :210-252]. **Known gap:** no check attempts a `users/{self}` update carrying a `permissions` field (only a `role` promotion attempt exists at :147-148). The rule under test allows exactly one affected key [VERIFIED: firestore.rules:34-37]:

> "allow update: if isOwner(uid) && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['fcm_tokens']) && roleUnchanged();"

### Pattern 6: One integration file per fresh emulator session

**What:** Each `functions/test/integration/*.test.js` file runs in its own `emulators:exec` session; shared sessions inflate count assertions [VERIFIED: docs/TEST-RESULTS.md:46]:

> "Running several integration files in one emulator session lets one file's writes inflate another file's count assertion (`notification-events.integration.test.js` previously observed `actual: 4, expected: 1` when the suite shared state). Every integration file must be invoked in its own session; do not summarise a multi-file shared-state run as green."

Integration seeding pattern: Auth-emulator REST `signUp` → `setCustomUserClaims(uid, { role })` → `signInWithPassword` for a claim-bearing token [VERIFIED: functions/test/integration/permissions.integration.test.js:34-51]. Reuse this verbatim in any new hardening file; never read real credentials (project is `demo-educonnect`).

### Anti-Patterns to Avoid

- **Re-signing-in after revoke/demote in a scenario:** mints a fresh token carrying the new role/flags and masks the very staleness being proven. Reuse the pre-change token; `getIdToken(true)` is forbidden inside criterion-1 scenarios.
- **Asserting FCM delivery in the emulator:** no credentials; sends are timeout-bounded (`SEND_TIMEOUT_MS = 5000` [VERIFIED: functions/src/services/notificationService.js:21]) and failures are logged by design. Assert `audit_logs` / `notification_events` document counts via the Admin SDK instead.
- **Blanket closed-exam denial:** contradicts the live-attempt resume path (Pattern 3). Split starter vs non-starter.
- **Asserting ended-meeting join denial:** out of shipped scope (Pattern 4).
- **One mega-file sharing seeded state across criteria:** repeats the count-inflation failure (Pattern 6). One file per fresh session; unique UIDs/ids per test within the file.
- **Documenting a failing scenario as a known limitation without a fix decision:** CONTEXT requires minimal fixes with regression tests for defects found [VERIFIED: 11-CONTEXT.md:48]:

> "Failures found during hardening are fixed with regression tests, not documented away."

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Audited mutations | Custom audit-write glue per route | `runAuditedTransaction` / `recordWithin` [VERIFIED: functions/src/services/auditService.js:218-248] | Exactly-once under callback retry is already proven at this seam |
| Transaction-retry simulation | Real-backend contention rigs | Per-file fake Firestore `setRetryHook` discarding attempt 1 [VERIFIED: functions/test/permission-route.test.js:159-191] | Existing fakes in 8+ test files; emulator cannot force interleavings (recorded residual in Phases 8–10 verifications) |
| Role/permission test identities | Client-minted tokens with body roles | Auth-emulator seed helper [VERIFIED: functions/test/integration/permissions.integration.test.js:34-51] | Claims must come from `setCustomUserClaims` or the scenario proves nothing |
| Rules assertions | Hand-rolled REST calls to the Firestore emulator | `@firebase/rules-unit-testing` `assertFails`/`assertSucceeds` [VERIFIED: scripts/test-firestore-rules.adversarial.test.js:10-14] | Tracked harness already seeds every collection |
| Push counting | Live FCM or mocked HTTP | Count `notification_events` + `audit_logs` docs via Admin SDK; inject fake senders via `__setNotifierProvider` seams | FCM is credential-free here by design [VERIFIED: functions/src/services/notificationService.js:3-6] |
| Quota numbers | Invented per-operation guesses | Count reads/writes from the service code paths in §Quota Inputs below, multiply by stated volume assumptions | Estimate must show inputs; UI-SPEC forbids bare totals and invented figures |
| Cursor codec | New pagination scheme | Existing base64url `<millis>:<docId>` codecs [VERIFIED: functions/src/services/auditService.js:314-334] | IN-01/IN-03 fixes mirror these, not replace them |

**Key insight:** Every mechanism Phase 11 must prove already has a test seam deliberately built for it (`__setFirestoreProvider`, `__setNowProvider`, `__setNotifierProvider`, `__setCallerProfileReader`, `setRetryHook`). The phase's leverage is exercising those seams adversarially and cross-phase, not building new infrastructure.

## Common Pitfalls

### Pitfall 1: Citing stale Phase 5 baselines from docs/TEST-RESULTS.md

**What goes wrong:** `docs/TEST-RESULTS.md` still carries Phase 5 numbers (Functions 56/56, Flutter 116/116, rules 16 checks) because it was last recorded 2026-11-28 [VERIFIED: docs/TEST-RESULTS.md:1-5]. Phase 10 close baselines are Functions 275/275, root Node 18/18, Flutter 309/309, adversarial harness 86 checks [VERIFIED: 11-CONTEXT.md:32-34]:

> "- Tracking adversarial harness (`scripts/test-firestore-rules.adversarial.test.js`, 86 checks), per-suite emulator integration files, fake-retry hooks in unit seams."
> "- Suites: Functions 275/275, root Node 18/18, Flutter 309/309 (baselines as of Phase 10 close)."

**How to avoid:** Phase 11 updates TEST-RESULTS.md **in place** with freshly run counts (per 11-UI-SPEC recording format); never copy the Phase 5 table forward as current evidence. Also stale: the old `/tmp/opencode/gsd-rules-test` NODE_PATH in TEST-RESULTS — the tracked home is `scripts/rules-harness/` [VERIFIED: scripts/rules-harness/package.json:6-8]:

> "\"test\": \"NODE_PATH=$PWD/node_modules npx --yes firebase-tools@15.37.0 emulators:exec --only firestore --project demo-educonnect -- \\\"node ../test-firestore-rules.adversarial.test.js\\\"\""

**Warning signs:** A plan task quoting "56 tests" or a `/tmp` harness path; TEST-RESULTS gaining an appended Phase 11 section below unchanged Phase 5 green rows.

### Pitfall 2: Shared emulator state inflating exactly-once counts

**What goes wrong:** Running multiple integration files (or repeat-call scenarios sharing seeded ids) in one session makes `audit_logs`/`notification_events` counts exceed 1 for reasons unrelated to idempotency — the exact failure recorded at [VERIFIED: docs/TEST-RESULTS.md:46, quoted in Pattern 6].

**How to avoid:** One file per fresh `emulators:exec` session (locked decision); inside a file, unique class/exam/announcement ids per scenario and count queries scoped by deterministic target ids (`target_id == ...`, `announcementId == ...`), never whole-collection counts.

**Warning signs:** "expected 1, actual 4" count failures that pass when the file is re-run alone.

### Pitfall 3: Overclaiming TOKEN_STALE universality

**What goes wrong:** Asserting a demoted admin is "rejected server-side" tout court. Only `authorizePrivileged` mounts reject stale role claims; `/auth/me` intentionally answers 200, and student/exam/join routes never run the fresh-read check (Pattern 1 scope warning). A scenario against the wrong mount either fails spuriously or proves the wrong property.

**How to avoid:** Criterion-1 scenarios target `/admin/*` (and optionally `/teacher/*` mutations) for the 401; assert `/auth/me` 200 separately as the documented recovery read [VERIFIED: functions/src/routes/authRoutes.js:36-39, quoted in Pattern 1].

**Warning signs:** Test expects 401 from `GET /api/auth/me`; verification copy claiming all routes reject stale tokens.

### Pitfall 4: Revoke scenario that refreshes the token or re-seeds permissions

**What goes wrong:** If the scenario signs the teacher in again after revocation, or the fixture re-writes `users.permissions`, the "very next request" property is unproven — the fresh read is bypassed by construction. Existing grant-direction proof already relies on same-token continuity [VERIFIED: functions/test/integration/permissions.integration.test.js:140]:

> "test('an ungranted teacher is blocked on meeting create and admitted after an admin grant', async () => {"

**How to avoid:** Mint the teacher token once (granted), confirm a mutation succeeds, revoke via `PATCH /admin/teachers/:uid/permissions`, then immediately (same token, no refresh) assert mutations → 403 with code `PERMISSION_REQUIRED` [VERIFIED: functions/src/middleware.js:123, quoted in Pattern 1]. Include the asymmetric gates: starting a meeting (`ongoing`) is permission-gated but ending is never gated [VERIFIED: functions/src/routes/teacherRoutes.js:53-60]:

> "// Starting (ongoing) is gated by scheduleClasses; ending is never gated so a revoked teacher can always end a live class."
> "if (req.body?.status !== 'ongoing') return next();"

Canonical permission keys for request bodies [VERIFIED: functions/src/constants/permissions.js:8, quoted in Pattern 1] are `scheduleClasses` and `createExams` — a scenario using any other spelling proves a 422, not a revoke.

### Pitfall 5: Started-after-close vs cannot-read-a-closed-exam conflation

**What goes wrong:** One scenario asserts both "starter submits after close" and "nobody can read the closed exam". The starter's resume/read is explicitly allowed (Pattern 3); the denial applies to non-starters and to new starts. Draft-status exams are additionally indistinguishable from missing ones (`NOT_FOUND`) for non-attempt-holders [VERIFIED: functions/src/services/examService.js:414-419].

**How to avoid:** Three named assertions: (a) live-attempt student submits after admin close → 200 with server grade; (b) live-attempt student may still fetch/resume inside deadline; (c) enrolled non-starter GET on closed exam → 404 `NOT_FOUND`, and submit without attempt → 404 with nothing written. Also cover the unpublish guard: exam with attempts cannot return to draft [VERIFIED: functions/src/services/examService.js:857-873] — error code `EXAM_HAS_ATTEMPTS`, 409.

**Warning signs:** A single "closed exam" test containing contradictory expectations; draft exam probed with an expecting-403 assertion (expected shape is 404).

### Pitfall 6: Confusing forced retry with repeat call — proving only one seam

**What goes wrong:** Criterion 4 needs both locked proofs [VERIFIED: 11-CONTEXT.md:18]:

> "- [Retry proof] Q: \"How is exactly-one push/audit proven?\" → Selected: \"Fake-Firestore forced-retry hooks at the transaction seam plus emulator repeat-call assertions\" (reversible: test seam)."

The fake proves callback-retry safety (attempt-1 writes discarded, callback re-run [VERIFIED: functions/test/permission-route.test.js:162-164]:

> "// Emulate Firestore's callback retry: the first attempt's writes are discarded and the callback runs again against current state."

The emulator repeat-call proves sequential idempotency (second publish/cancel/archive/send is a no-op). Neither substitutes for the other. True concurrent contention cannot be forced in either seam — that residual is documented in Phases 8–10 verifications and must be recorded as such, not chased.

**Warning signs:** Verification copy claiming "concurrent calls tested" from sequential repeats; exactly-once asserted on HTTP status alone without document counts.

**Existing forced-retry coverage to reuse, not duplicate:** permission-route, adminRoutes, admin-audit, exam-close, meeting-cancel, on-behalf-exams, on-behalf-meetings, permission-revoke-cascade unit tests already inject `setRetryHook`. The planner's first task is a seam inventory; new forced-retry tests only where coverage is missing (e.g. class archive claim winner, announcement `request_ids` key — the latter's fake models read-conflict retry already [VERIFIED: functions/test/announcement-service.test.js:593, via grep]).

### Pitfall 7: IN-01 — audit-log page-2 cursor paging is broken against the real SDK

**What goes wrong:** `listAudit` uses a single `orderBy('created_at','desc')` with a two-value cursor [VERIFIED: functions/src/services/auditService.js:392-402]:

> "query = query.orderBy('created_at', 'desc');"
> "query = query.startAfter(Timestamp.fromMillis(millis), docId);"

The Admin SDK rejects two cursor values against one orderBy ("Too many cursor values specified"), so audit "load more" fails on page 2 — recorded as deferred IN-01 [VERIFIED: .planning/phases/10-broadcast-announcements/10-REVIEW.md:151-157]:

> "#### IN-01: Audit-log cursor paging remains broken (pre-existing, already deferred)"
> "**Fix:** Mirror `listAnnouncements`: when a cursor is present add `.orderBy(FieldPath.documentId(), 'desc')` before `startAfter`."

The announcement history already contains the correct shape [VERIFIED: functions/src/services/announcementService.js:479-484]:

> "// startAfter carries two cursor values (created_at, document id), so the document-id tie-breaker must be an explicit orderBy"
> "query = query.orderBy(FieldPath.documentId(), 'desc').startAfter(Timestamp.fromMillis(millis), docId);"

**How to avoid:** Decide inclusion **before** writing scenarios (Open Question 1). If the AUDT-02 paging scenario seeds more audit entries than one page, it will fail until the one-line mirror fix lands. Unit fakes do not model SDK cursor validation, which is why 275/275 unit tests pass over this defect.

**Warning signs:** Audit browse scenario that only ever fetches page 1 being cited as AUDT-02 proof; "Too many cursor values specified" in emulator logs.

### Pitfall 8: IN-03 — crafted cursors surface as 500, not 422

**What goes wrong:** Both cursor decoders accept 1–15 digit millis without range-checking against the Firestore maximum [VERIFIED: functions/src/services/auditService.js:324-334; functions/src/services/announcementService.js:402-412]. A hostile cursor above `253402300799999` millis throws when the query is serialized → 500 `INTERNAL` instead of the intended 422 `INVALID_CURSOR` [VERIFIED: .planning/phases/10-broadcast-announcements/10-REVIEW.md:167-173]:

> "#### IN-03: Cursor timestamps are not range-checked, so a crafted cursor can surface as a 500"
> "**Fix:** Reject `millis > 253402300799999` in the decoder (or wrap `startAfter` and throw `INVALID_CURSOR` on a timestamp error)."

**How to avoid:** A hardening phase that probes hostile input should include malformed-cursor cases (non-base64url, oversized millis, garbage docId) against both paged endpoints — admin-only surface, low risk, minimal decoder fix. Planner decision in Open Question 2.

**Warning signs:** Adversarial register claiming input-validation coverage while no malformed-cursor case exists; 500s in emulator output treated as pass/fail noise.

### Pitfall 9: Quota estimate presented as measurement, or guardrails presented as a cap

**What goes wrong:** The worked example silently assumes daily volumes, or the estimate text implies spend cannot occur. Both corrupt the operator truth this project has maintained since Phase 1. The no-cost quota retained on Blaze [VERIFIED: AGENTS.md:149]:

> "**No-cost quota retained on Blaze (per project, current 2026-11-22):** Functions 2M invocations/month, 400K GB-seconds, 200K CPU-seconds, 5 GB egress; Cloud Build 120 min/day; Artifact Registry 500 MB; Firestore 50K reads + 20K writes + 20K deletes **per day** (resets ~midnight PT, does not roll over), 1 GiB stored; Auth 50K MAU (email/password); FCM free; Hosting 10 GB storage / 360 MB/day transfer."

And the billing truth that must accompany any figure [VERIFIED: docs/BILLING.md:42-45]:

> "6. **No-cost quota cycles differ.** Functions quotas reset **monthly**; Firestore quotas reset **daily** at `50K reads` / 20K writes / 20K deletes per day (they do not roll over). The main Firestore read-cost driver is realtime listeners plus security-rule `get()` lookups, which bill a read even on denial — paginate and cache rather than listening to whole collections."

**How to avoid:** Follow the 11-UI-SPEC quota structure: status line ("Estimate, not a measurement…") before any number, no-hard-cap caveat cross-linked to `docs/BILLING.md`, per-operation table with a stated counting rule, worked example at 100/10/1 with inputs shown per total, binding-constraint section, guardrails recap. Daily/monthly volume assumptions are labeled assumptions (see Assumptions Log), never presented as observed usage [ASSUMED].

**Warning signs:** Bare totals without inputs; "$0 budget" described as protection; Firestore quota stated monthly or Functions quota stated daily.

### Pitfall 10: Host/runtime mismatches misread as failures

**What goes wrong:** The emulator logs `Your requested "node" version "24" doesn't match your global version "26"` — expected here, recorded since Phase 5 [VERIFIED: docs/TEST-RESULTS.md:47]:

> "The Functions emulator logged `Your requested \"node\" version \"24\" doesn't match your global version \"26\". Using node@26 from host` — the test ran on the host Node version, and no deploy or install was attempted."

Likewise `MetadataLookupWarning` (no ADC credentials) is expected credential-free noise, and a hung-FCM guard exists precisely because emulator sends can block [VERIFIED: functions/src/services/notificationService.js:16-21]:

> "// A hung FCM call must never hold an HTTP response until the function timeout: delivery is post-commit and best-effort, so the real sender is bounded"
> "const SEND_TIMEOUT_MS = 5000;"

Deployed guardrails to quote in the quota doc (not re-derive) [VERIFIED: functions/index.js:26-29]:

> "exports.api = onRequest({ region: 'us-central1', maxInstances: 5, memory: '256MiB', timeoutSeconds: 60 }, app);"

**How to avoid:** Do not "fix" the node pin, chase ADC warnings, or extend timeouts. Record warnings as expected environment noise in TEST-RESULTS, as prior phases did.

**Warning signs:** A task proposing `engines.node` changes or credential setup to make emulator logs clean.

## Code Examples

Verified patterns from the shipped code (quote-verbatim values only):

### Forced transaction retry at the fake-Firestore seam

Source: [VERIFIED: functions/test/permission-route.test.js:159-191]

```js
async runTransaction(updateFunction) {
  calls.push({ kind: 'runTransaction' });
  let result;
  // Emulate Firestore's callback retry: the first attempt's writes are
  // discarded and the callback runs again against current state.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const pending = [];
    const tx = { /* get/set/update record into pending[] */ };
    result = await updateFunction(tx);
    if (attempt === 0 && retryHook) {
      const hook = retryHook;
      retryHook = null;
      hook();
      continue;
    }
    for (const commit of pending) commit();
    break;
  }
  return result;
}
```

Assert after commit: exactly one `audit_logs` document for the action and exactly one notifier invocation (fake counters), with a second identical request returning the idempotent no-op shape.

### Emulator repeat-call exactly-once assertion (new hardening file shape)

Pattern sources: seed helper [VERIFIED: functions/test/integration/permissions.integration.test.js:34-51], one-session-per-file rule [VERIFIED: docs/TEST-RESULTS.md:46, quoted in Pattern 6].

```js
// 1. Seed via Auth emulator REST + setCustomUserClaims (role only), sign in once.
// 2. Perform the privileged action TWICE with the same token (publish / cancel /
//    archive / announcement-with-request_id).
// 3. Assert via Admin SDK (getFirestore()):
//      audit_logs where action == '<code>' and target_id == '<id>'  -> exactly 1
//      notification_events where kind == '<kind>' and ...Id == '<id>' -> exactly 1
// 4. Assert both HTTP responses are the idempotent success shape.
```

Audit action codes are the frozen enum [VERIFIED: functions/src/constants/auditActions.js:7-30] — values reused verbatim in assertions must come from this list, e.g.:

> "PERMISSION_UPDATE: 'permission.update',
>  PERMISSION_CASCADE: 'permission.cascade',"
> "MEETING_CANCEL: 'meeting.cancel',"
> "EXAM_PUBLISH: 'exam.publish',"
> "EXAM_CLOSE: 'exam.close',"
> "ANNOUNCEMENT_SEND: 'announcement.send',"

### Rules-harness self-grant probe (gap to add)

Pattern source: harness contexts + seed [VERIFIED: scripts/test-firestore-rules.adversarial.test.js:28-33,45-114]. New check shape, against the rule quoted in Pattern 5:

```js
await check('teacher cannot self-grant permissions via users update', () =>
  assertFails(teacher.collection('users').doc('teacher-1')
    .update({ permissions: { scheduleClasses: true, createExams: true } })));
```

### Quota counting inputs (per-operation, from service code)

Counting rule to state in the estimate doc: per invocation at steady state; a transaction read of N documents bills N reads; `count()` aggregations bill as one aggregation query (not per-document reads) [ASSUMED — confirm wording against current Firebase pricing docs at plan time]; listeners bill a read per delivered update [VERIFIED: docs/BILLING.md:44-45, quoted in Pitfall 9].

| Operation | Firestore reads | Firestore writes | FCM sends | Evidence |
|-----------|-----------------|------------------|-----------|----------|
| Any privileged request (fresh caller check) | 1 (`users/{uid}`) | 0 | 0 | [VERIFIED: functions/src/middleware.js:76-81] lazy `getDocument('users', uid)` per request |
| Permission grant/revoke | 1 target + cascade queries (meetings/exams limit 51; 1 attempt probe per exam) | 1 user + 1 `permission.update` audit (+1 `permission.cascade`, +1 per cancelled meeting/unpublished/closed exam) | 1 `notifyClass` per cancelled meeting (post-commit) | [VERIFIED: functions/src/services/permissionService.js:106-145,242-318]; `CASCADE_LIMIT = 50` [VERIFIED: :43] |
| On-behalf meeting/exam create, publish, close, cancel | caller 1 + target 1 (admin) + tx reads (class/exam/meeting) | subject 1 + 1 audit (admin actions only) | 1 class fan-out for claim winners | [VERIFIED: functions/src/middleware.js:186-205; functions/src/services/meetingService.js:140-199; functions/src/services/examService.js:618-662,687-736] |
| Teacher list (permission state) | N teacher docs (one query, `role == 'teacher'`) | 0 | 0 | [VERIFIED: functions/src/routes/adminRoutes.js:654] |
| Announcement → one user | tx: request_id 0–1 + user 1 + rate_limits 1; delivery re-reads user 1 | announcement 1 + rate_limits 1 + audit 1 (+request_ids 1) + 1 event | 1 multicast (≤500 tokens) | [VERIFIED: functions/src/services/announcementService.js:256-347; functions/src/services/notificationService.js:451-462] |
| Announcement → one class | tx: class 1 + rate 1 (+request_id); delivery: 1 user read per recipient | as above + 1 event doc per ≤500-recipient slice | multicast chunks of 500 tokens | `MAX_EVENT_RECIPIENTS = 500`, `MAX_TOKENS = 500` [VERIFIED: functions/src/services/notificationService.js:11-15] |
| Announcement → everyone | 1 aggregation `count()` over `role in [student, teacher]`; **zero** per-user reads, `recipient_uids: []` stored | announcement 1 + rate 1 + audit 1 (+request_ids 1); **zero** event docs | 1 topic message, topic `announcements-all` [VERIFIED: functions/src/constants/announcements.js:14] | [VERIFIED: functions/src/services/announcementService.js:183-194,200-205] |
| Announcement estimate | all: 1 aggregation; class/user: 1 doc read; 0 writes (advisory, recomputed at send in-tx) | 0 | 0 | [VERIFIED: functions/src/services/announcementService.js:351-376] |
| Audit browse page | pageSize+1 docs (limit 1–100, default 25) | 0 | 0 | `DEFAULT_LIMIT = 25; MAX_LIMIT = 100` [VERIFIED: functions/src/services/auditService.js:20-21]; `query.limit(pageSize + 1)` [:405] |
| Last-admin delete/demote attempt | target 1 + full admin set read (in-tx query, not `count()`) | refusal: 1 best-effort failure audit; success: 1 update/delete + 1 audit | 0 | [VERIFIED: functions/src/routes/authRoutes.js:95-101,127-145; functions/src/routes/adminRoutes.js:255-301] |
| Exam draft autosave / submit | draft: exam+attempt(+class); submit tx: exam+submission+attempt(+class w/o live attempt) | draft 1; submit 1 (0 on idempotent replay) | 0 | [VERIFIED: functions/src/services/examService.js:257-302,375-467] |
| Meeting join info | meeting 1 + class 1 | 0 | 0 | [VERIFIED: functions/src/services/meetingService.js:208-254] |
| Class fan-out (`notifyClass`, generic) | 1 class + 1 per student user (N+1 reads) | 1 `notification_events` doc (whole recipient array in one doc) | chunks of 500 tokens | [VERIFIED: functions/src/services/notificationService.js:325-347] — scale note: a >500-student class still writes one event doc via this path (announcements slice at 500; this path does not) |
| Dashboard | 3 aggregation counts | 0 | 0 | [VERIFIED: functions/src/routes/adminRoutes.js:592-603] |

Rate-limit bound for broadcast volume math [VERIFIED: functions/src/constants/announcements.js:20, quoted in phase requirements]: `{ max: 5, windowMs: 60000 }` per admin — at most 5 sends/minute/admin regardless of audience.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Permissions in custom claims (staleness up to token expiry) | Permissions in Firestore `users.permissions`, fresh-read per privileged request | Phase 6 (v1.1) | Revoke/demote take effect on the very next privileged request; criteria 1 is testable deterministically |
| Unpublish by setting `status: 'draft'` unconditionally | Attempt check in-tx: zero attempts → draft; attempts exist → `closed` (finishable) | Phase 8 | Criterion 2's starter/non-starter split is the shipped contract |
| Meeting status enum as single lifecycle field | `cancelled` is a server-owned terminal value outside `LOCKED_STATUSES` | Phase 8 | Patch path can never set `cancelled`; join gate is the only secret-withdrawal point |
| Per-recipient announcement writes | Everyone = 1 count aggregation + 1 topic send + `recipient_uids: []` | Phase 10 | Broadcast quota is O(1) for the global audience; cost table must not model O(users) writes |
| Audit via unbounded appends | Fixed schema + summary allow-list + `expire_at` TTL (180 days) | Phase 6 | Immutability and no-secrets criteria are structural, proven by rules + whitelist tests |

**Deprecated/outdated:**
- Phase 5 test baselines in `docs/TEST-RESULTS.md` (56 Functions / 116 Flutter / 16 rules checks): superseded by Phase 10 close (275 / 309 / 86). Phase 11 replaces them in place.
- Scratch `/tmp` rules-harness NODE_PATH: superseded by tracked `scripts/rules-harness/` (Pitfall 1).

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Daily/monthly operation volumes at the 100 users / 10 teachers / 1 admin scale (permission changes, broadcasts, audit browses, exam submits per day) are planner-chosen modeling assumptions, to be stated explicitly in the estimate doc with inputs shown | Quota Inputs / Pitfall 9 | Totals mislead operators about headroom; mitigated by labeling every volume as assumed and showing arithmetic |
| A2 | Firestore `count()` aggregation queries bill as a single aggregation (index scan), not one read per matched document, for quota-estimate purposes | Quota Inputs | "Everyone" audience and dashboard rows understate reads if billing differs; estimate must flag this as the counting-rule assumption for the operator to verify in-console |
| A3 | Sequential emulator repeat-calls plus fake-forced retries adequately substitute for true concurrent-transaction contention, which neither seam can force | Pitfall 6 | A real-backend-only race (Phases 8–10 documented residuals) survives the gate; recorded as operator-UAT residual, consistent with prior phases |
| A4 | Desktop listener read volume (announcements `audience == 'all'` query, `notification_events` recipient queries) is excluded from per-operation server counts and noted qualitatively | Quota Inputs | Binding constraint may be listener reads at larger scales; worked example at 100 users keeps this immaterial, but the doc must name it |

## Open Questions

1. **Is the IN-01 audit page-2 cursor fix in Phase 11 scope?**
   - What we know: The defect is real, one-line, and sits on AUDT-02 which this release gate re-verifies (Pitfall 7). It was deferred as post-phase backlog in Phase 10.
   - What's unclear: Whether the planner treats a newly-exercised defect as "found during hardening" (fix minimally + regression, per CONTEXT) or honors the earlier deferral.
   - Recommendation: Include it. The Phase 11 AUDT-02 scenario should seed >1 page of audit entries and fetch page 2 via the returned cursor; land the mirror fix (explicit `FieldPath.documentId()` orderBy, matching `listAnnouncements`) with the emulator scenario as its regression test. Amendment to planning is cheap now, expensive after a red scenario.

2. **Is the IN-03 crafted-cursor fix in Phase 11 scope?**
   - What we know: Both decoders accept up to 15 digits unchecked; oversized millis → 500 instead of 422 (Pitfall 8). Admin-only surface.
   - What's unclear: Whether hostile-input probing extends to cursor forgery in this phase's scenario set.
   - Recommendation: Include two malformed-cursor probes (oversized millis, garbage payload) per paged endpoint with the minimal decoder range check (`millis > 253402300799999` → `INVALID_CURSOR` 422). It is the cheapest genuine adversarial-input proof available and matches the phase's mandate.

3. **Exact new-file decomposition for the hardening scenarios**
   - What we know: Locked decision is one scenario file per suite / fresh emulator run; most criteria already have named proofs in existing integration files (see scenario matrix in Pitfall 6 / Code Examples); the rules harness lives in `scripts/`.
   - What's unclear: Filename(s) and whether API-level gaps go in one new `hardening.integration.test.js` or two (auth-focused vs continuity-focused).
   - Recommendation: One new integration file for API-level gaps (same-token revoke, outsider-on-cancelled 403, non-starter closed-exam 404, emulator repeat-call counts), rules-gap checks appended to the existing `scripts/` harness, and a criterion→proof register in TEST-RESULTS pointing at pre-existing tests where reuse is intended. Planner confirms names at plan time.

4. **Canonical home for the quota estimate**
   - What we know: 11-UI-SPEC requires one home (BUILD cross-linked from BILLING, or a new `docs/QUOTA.md` linked from both); locked CONTEXT decision says "quota estimate in BUILD/TEST docs".
   - What's unclear: Final file.
   - Recommendation: `docs/BILLING.md` section (it owns cost truth and guardrails) with a pointer from `docs/BUILD.md` §7 — or BUILD if the planner prefers CONTEXT's literal wording. Exactly one home either way; TEST-RESULTS links to it.

5. **Residual true-concurrency contention**
   - What we know: Phases 8, 9, 10 verifications each defer true-backend transaction-contention proof to "Phase 11 adversarial hardening / operator UAT", while also recording that neither the unit fake nor the emulator can force the interleaving.
   - What's unclear: Nothing technical — only the recording form.
   - Recommendation: Phase 11 records forced-retry (fake) + repeat-call (emulator) greens per criterion and carries the true-contention residual forward explicitly as operator UAT in TEST-RESULTS, mirroring prior phases. Do not claim it proven.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Flutter SDK | Flutter analyze/test full-suite run | ✓ | 3.50.1 at `/home/oncehuman/flutter-350/bin/flutter` [VERIFIED: shell probe 2026-12-14] | — |
| Node.js (host) | Functions tests, emulator harness | ✓ (mismatch known) | host `v26.10.0` vs `engines.node = "24"` [VERIFIED: functions/package.json:5-7]; emulator substitutes host version with a warning [VERIFIED: docs/TEST-RESULTS.md:47] | None needed — recorded expected behavior (Pitfall 10) |
| Java (OpenJDK) | Firestore emulator | ✓ | `openjdk version "27"` [VERIFIED: shell probe 2026-12-14] | — |
| firebase-tools | `emulators:exec` sessions | ✓ via npx | `15.37.0` pinned [VERIFIED: docs/BUILD.md:18] | — |
| `functions/node_modules` (firebase-admin) | Integration/unit tests | ✓ | `"version": "14.5.1"` [VERIFIED: shell probe of functions/node_modules/firebase-admin/package.json] | `npm --prefix functions ci` if absent on a fresh checkout |
| Rules-harness deps (`scripts/rules-harness/node_modules`) | Adversarial rules harness | ✓ | `6.0.0` [VERIFIED: shell probe; matches scripts/rules-harness/package.json:10] | `npm --prefix scripts/rules-harness install` on fresh checkout |
| Real Firebase credentials / live FCM | — explicitly out of scope | ✗ (by design) | — | Emulator + injected fakes only; live delivery remains operator UAT |

**Missing dependencies with no fallback:** none for this phase's automated scope.

**Missing dependencies with fallback:** real credentials/FCM (fallback: emulator + Admin-SDK document counts — the established project pattern).

## Security Domain

`security_enforcement` is enabled (verified in `.planning/config.json` `workflow` block during research). ASVS level 1 per config.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes | `verifyIdToken` only; stale-role rejection via fresh profile read → `TOKEN_STALE` 401 [VERIFIED: functions/src/middleware.js:29-37,97-99] |
| V3 Session Management | partial | Stateless ID tokens; no server session to fixate — scenario duty is proving revocation without waiting for token expiry |
| V4 Access Control | yes | Mount-time `requireRole`, default-deny `requirePermission`, deny-all rules collections [VERIFIED: functions/app.js:36-69; firestore.rules:54-131] |
| V5 Input Validation | yes | Permission patch whitelist (`isPermissionKey` + boolean) [VERIFIED: functions/src/services/permissionService.js:79-100]; announcement field allow-list [VERIFIED: functions/src/services/announcementService.js:67-76]; cursor decoders (IN-03 gap) |
| V6 Cryptography | no (no hand-rolled crypto) | Room names from `generateJitsiRoomName()` server-side [VERIFIED: functions/src/services/meetingService.js:123-124]; request-id dedupe keys via base64url doc ids [VERIFIED: functions/src/services/announcementService.js:249-254] |
| V7 Error Handling | yes | Uniform `{error:{code,message}}` envelope; non-ApiError → generic 500 [VERIFIED: functions/src/middleware.js:208-214] |
| V8 Logging / Audit | yes | Append-only `audit_logs`, summary allow-list, `serverTimestamp()`, 180-day TTL field [VERIFIED: functions/src/services/auditService.js:19,67-102,194-212] |
| V9 Communications | partial | Emulator-local HTTP only in this phase; survey copy must not imply transport testing |
| V13 API Security | yes | Announcement rate limit 5/60s per admin [VERIFIED: functions/src/constants/announcements.js:20]; bounded audit/announcement page sizes |

### Known Threat Patterns for Firebase Gen 2 + Firestore Rules stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Stale-token privilege after demote/revoke | Elevation of Privilege | Fresh profile read + `TOKEN_STALE` fail-closed on privileged mounts (Pattern 1) |
| Permission self-grant via `users` document write | Elevation of Privilege / Tampering | Rules `affectedKeys().hasOnly(['fcm_tokens'])` [VERIFIED: firestore.rules:34-37]; `permissions` absent from `MUTABLE_USER_FIELDS` [VERIFIED: functions/src/routes/adminRoutes.js:68-74] — Phase 11 adds the missing rules-level probe |
| Confused deputy via body `teacher_id` widening | Elevation of Privilege | Teacher self-context rejects foreign uid (403); admin target re-read and role-checked [VERIFIED: functions/src/middleware.js:159-195] |
| Closed-exam / cancelled-meeting information disclosure | Information Disclosure | Non-starter 404 on non-published [VERIFIED: examService.js:330-332]; outsider 403 before cancelled 409, no room fields [VERIFIED: meetingService.js:227-236] |
| Audit tampering / secret leakage into audit | Tampering / Information Disclosure | Rules deny-all [VERIFIED: firestore.rules:129-131]; per-action scalar summary allow-list rejects unsafe summaries [VERIFIED: auditService.js:147-167]; announcement audit stores audience+count only, never body text [VERIFIED: auditService.js:99-101] |
| Duplicate push/audit under retry or double-submit | Repudiation / Denial of Service (quota) | Claim tx + post-commit winner-only notify; `request_ids` fixed key serializes concurrent announcement retries [VERIFIED: announcementService.js:241-254] |
| Broadcast quota exhaustion | Denial of Service | Rate limit 5/min/admin; everyone-audience is aggregation+topic (O(1) writes) [VERIFIED: announcements.js:20; announcementService.js:183-194] |
| Last-admin lockout (delete/demote/self-delete) | Denial of Service | In-tx admin-set read → `LAST_ADMIN` 409 in both paths + best-effort failure audit [VERIFIED: authRoutes.js:95-101,127-145; adminRoutes.js:255-301] |
| Crafted cursor / hostile pagination input | Tampering / Denial of Service | Decoder validation exists; range check missing (IN-03, Pitfall 8) |

## Sources

### Primary (HIGH confidence)
- In-repo source read this session: `functions/src/middleware.js`, `functions/src/services/{auditService,permissionService,examService,meetingService,notificationService,announcementService,classService}.js`, `functions/src/routes/{adminRoutes,authRoutes,teacherRoutes}.js`, `functions/src/constants/{permissions,announcements,auditActions}.js`, `functions/app.js`, `functions/index.js`, `firestore.rules`, `firestore.indexes.json` — every discrete value above is quoted beside its `[VERIFIED: path:lines]` tag.
- `scripts/test-firestore-rules.adversarial.test.js` (full read) and `functions/test/integration/*.test.js` test-name inventory via grep — existing-proof mapping.
- `.planning/phases/11-hardening-adversarial-verification/11-CONTEXT.md`, `11-UI-SPEC.md`; `.planning/ROADMAP.md` Phase 11; `.planning/REQUIREMENTS.md` (all 20 v1.1 requirements); `.planning/research/v1.1-PITFALLS.md`.
- `docs/TEST-RESULTS.md`, `docs/BUILD.md`, `docs/BILLING.md`; Phases 8–10 `*-VERIFICATION.md` deferred items and `10-REVIEW.md` IN-01/IN-03 (via grep/read this session).
- Environment probes via shell 2026-12-14: Flutter 3.50.1, Node v26.10.0, OpenJDK 27, installed `firebase-admin` 14.5.1, `@firebase/rules-unit-testing` 6.0.0, `gsd-tools query init.phase-op 11`, `.planning/config.json` (nyquist_validation false → Validation Architecture section omitted per protocol; security_enforcement true).

### Secondary (MEDIUM confidence)
- Quota figures as documented in-repo (`AGENTS.md` stack section, `docs/BILLING.md`) — operator-facing project truth, not re-verified against live pricing pages this session. The estimate doc must carry the "estimate, not a measurement" status line.

### Tertiary (LOW confidence)
- None relied upon. External web research was not needed: config disables all search providers, the phase installs nothing, and every mechanism under test is in-repo code.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - no installs; every version read from in-repo manifests and probed on disk this session.
- Architecture: HIGH - all five mechanisms traced in shipped source with verbatim quotes (fresh-read auth, claim transactions, attempt continuity, membership-before-status, deny-all rules).
- Pitfalls: HIGH for IN-01/IN-03 and stale-baseline traps (reproduced in prior-phase artifacts); MEDIUM for quota modeling (volumes are assumptions A1–A4).
- Overall: MEDIUM - verification design is fully grounded, but daily-volume assumptions and the IN-01/IN-03 inclusion decisions remain planner/user calls.

**Research date:** 2026-12-14
**Valid until:** 30 days (stable in-repo surface; re-run probes if Phases 12+ code lands first)

