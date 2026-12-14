# Phase 8: Exam Continuity & Cancel/Unpublish - Research

**Researched:** 2026-12-12
**Domain:** Server-authoritative lifecycle transitions (meeting cancel, exam close/unpublish, attempt continuity, permission-revoke cascade) in the existing Flutter + Firebase Gen 2 Express backend
**Confidence:** HIGH for integration points (every claim below is grounded in this repo's source, read this session); MEDIUM for the one ambiguous locked formula (attempt deadline) and for Firebase quota details

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### User-resolved
- [Meeting status] Q: "How is a canceled meeting represented?" → Selected: "Add `cancelled` to the meeting status enum; join route refuses it with clear copy." **Reversibility:** costly — persisted status consumed by client and server; user-approved.
- [Attempt authority] Q: "How is an in-progress attempt proven?" → Selected: "Server-written `exam_attempts/{examId_uid}` with `started_at` and a deadline snapshot; a closed exam still accepts submission from a recorded attempt." **Reversibility:** costly — new collection and rules; user-approved.
- [Revoke cascade] Q: "What happens to scheduled meetings on revoke?" → Selected: "Cancel scheduled meetings; a class already ongoing is not force-ended." **Reversibility:** costly — mutates many documents; user-approved.

#### Decided autonomously
- [Attempt creation] Q: "When is an attempt recorded?" → Selected: "On the first successful student exam fetch inside the window (transactional upsert, idempotent by examId_uid)" (reversible: one write path).
- [Closed acceptance] Q: "How does a closed exam accept submissions?" → Selected: "A submission is accepted when an attempt exists and now <= attempt deadline (start+duration+60s server time), even if the exam is closed; marks are still computed server-side" (reversible: one predicate).
- [Cancel push] Q: "Do students get notified of a cancellation?" → Selected: "Yes, one `meeting-cancelled` notification kind to the class via the existing service" (reversible: one trigger).
- [Revoke implementation] Q: "Where does the cascade run?" → Selected: "Inside the permission PATCH transaction plus bounded follow-up batches for meetings/exams, with one audit entry summarizing counts" (reversible: service internals).
- [Join gate] Q: "What does the join route return for a cancelled meeting?" → Selected: "409 MEETING_CANCELLED with no room name or join URL" (reversible: one response).
- [Rules] Q: "Client access to attempt records?" → Selected: "Admin-SDK only; students reach their attempt through the exam API, never direct reads" (reversible: rules block).

### the agent's Discretion

Internal file layout, batching size, test organization, and exact copy strings (within approved UI-SPEC tokens for the small banners).

### Deferred Ideas (OUT OF SCOPE)

Re-publish a closed exam and rich exam types remain future requirements.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| CANC-01 | Admin can cancel any meeting; a cancelled meeting no longer releases the Jitsi room secret | `cancelled` status + terminal-transition rules, a shared cancel primitive, the join status gate placed after membership, a `meeting-cancelled` push that carries no room secret, and every status consumer updated (server whitelist, client kind list, chip label, Join CTA) |
| CANC-02 | Admin can unpublish/close any exam; attempts already started can finish and be graded | `exam_attempts/{examId_uid}` written on first in-window fetch, an attempt-first authorization predicate in `saveDraft`/`submitExam`, removal of the `EXAM_WINDOW_ACTIVE` refusal in `closeExam`, and a provably-safe `unpublish` (draft) predicate |
| CANC-03 | Revoking a permission blocks future scheduling/creation, unpublishes not-started exams, and leaves in-progress attempts finishable | A true→false-triggered cascade inside the permission transaction (bounded, audited once with counts), attempt-aware exam decisions (no attempts → draft; attempts → close), and post-commit cancel notifications |
</phase_requirements>

## Summary

Phase 8 is not a new subsystem. It is a set of **lifecycle continuations on top of primitives that already exist**: the claim-in-transaction + post-commit-notify pattern from `publishExam`/`setStatus`, the audited-transaction helper, the on-behalf action context, the permission transaction, and the Admin-SDK-only rules posture. The phase's correctness problem is narrower and sharper than "add cancel": it is deciding **which single fact authorizes a student mid-attempt** after an admin takes the exam away. The locked answer is a server-written attempt record with a deadline snapshot; the research below turns that into a concrete schema, an authorization predicate that preserves every existing behavior, and the exact compatibility hazards to plan around.

Three findings drive the plan:

1. **The attempt record must be write-once.** It is created on the first successful in-window fetch and never re-stamped; re-stamping `started_at`/`deadline` on every reconnect would silently extend the attempt forever. The locked deadline formula `(start+duration+60s)` is read here as the existing exam-window deadline (`start_time + duration_minutes*60000 + 60000`), not `attempt.started_at + duration`, because the latter would accept answers after the exam window and contradict the milestone's stated out-of-scope ("Accepting late answers after unpublish").
2. **Cancel is a status transition with a different side effect, not another `LOCKED_STATUSES` value.** The teacher PATCH path notifies with `roomName`/`joinUrl` [VERIFIED: functions/src/services/meetingService.js:357-367]; a cancellation push must never carry the room secret. Keep `LOCKED_STATUSES` intact (its emulator tests assert `cancelled` is rejected there [VERIFIED: functions/test/integration/meeting-join.integration.test.js:211,331]) and add a dedicated `cancelMeeting` primitive shared by the admin route, the revoke cascade, and Phase 9's class delete.
3. **Closing an exam mid-window is now safe and therefore must be allowed.** `closeExam` currently refuses while `isWithinWindow` holds with `EXAM_WINDOW_ACTIVE` [VERIFIED: functions/src/services/examService.js:637-643]. With attempt records, attempt holders are protected by their deadline, and everyone else is exactly who closing is supposed to stop. That refusal (and its two unit tests) is the deliberate behavior change of this phase.

**Primary recommendation:** implement one shared attempt-aware predicate in `examService` (`hasLiveAttempt`), one shared cancel primitive in `meetingService`, and one cascade routine behind `permissionService`; write all state changes with `FieldValue.serverTimestamp()` inside the existing audited transactions, and keep every FCM send after commit. Extend the four mirrors that fail silently if forgotten: the server event-kind whitelist, the client event-kind list, the client status-chip switch, and the Dart audit-action mirror.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Attempt creation, deadline snapshot, attempt-aware submit/draft | API / Backend (`examService` + Firestore) | Database (Firestore) | The client is untrusted; the attempt is an authorization fact and must be server-written. Rules make the collection Admin-SDK-only. |
| Meeting cancel state + join gate | API / Backend (`meetingService`) | Database (Firestore) | Status is server-owned; the room secret is released only by `getJoinInfo`, so the gate must live there. |
| Exam close/unpublish and revoke cascade | API / Backend (`examService`, `permissionService`) | Database (Firestore) | Soft transitions and audit co-writes are transactional server concerns. |
| Permission revoke trigger | API / Backend (`permissionService`) | Audit (Firestore) | Only the permission transaction knows the true→false transition. |
| Cancellation push / desktop fallback | API / Backend (`notificationService` → FCM) | Client (display) | The server resolves recipients; the client only renders whitelisted kinds. |
| Cancelled/closed display, Join CTA suppression, banner copy | Browser / Client (Flutter) | — | Purely presentational; never decides authority. |
| Attempt record access control | Database / Storage (`firestore.rules`) | API / Backend | Rules deny all client access; students reach attempts only through the exam API. |

## Standard Stack

No new package is required for this phase. Everything extends code the project already owns.

### Core

| Library / Module | Version (in repo) | Purpose | Why Standard |
|------------------|-------------------|---------|--------------|
| Express (inside Functions) | 5.3.0 [VERIFIED: functions/package.json] | Route group for the new admin cancel/close/unpublish endpoints | The single Gen 2 Express app is the locked backend shape. |
| firebase-admin | 14.5.1 [VERIFIED: functions/package.json] | Firestore transactions, `FieldValue.serverTimestamp()`, FCM | Already the only Admin SDK in use. |
| firebase-functions | 7.4.0 [VERIFIED: functions/package.json] | Gen 2 runtime | Unchanged. |
| `auditService` / `permissionService` / `meetingService` / `examService` / `notificationService` | repo source | Shared primitives to extend | See Patterns 1–4. |
| Flutter + flutter_riverpod | Flutter 3.50.1, Riverpod 3 (app/pubspec.yaml) | Client banners, chips, Join CTA suppression | No new widget or package needed; Material 3 built-ins cover the UI. |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `firestore.rules` (rules language) | v2 | Deny-all match for `exam_attempts` | Always; the collection is Admin-SDK-only. |
| Firestore emulator harness (`npx firebase-tools@15.37.0 emulators:exec`) | 15.37.0 | Integration proof for start → close → submit, join-after-cancel, revoke cascade | One integration file per fresh emulator session (docs/TEST-RESULTS.md). |
| Node built-in test runner | Node 26 host (`engines.node: 24`) | Unit tests with injected fake Firestore | `node --test functions/test/*.test.js` |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `exam_attempts` records | Draft-existence check (`exam_drafts/{examId_uid}`) | The draft exists only after the first autosave, so a student who opened the exam but has not answered yet would lose the attempt. An explicit attempt is written before questions are returned and also carries the deadline snapshot. |
| `closed` exam status | Reverting to `draft` on "unpublish" | `draft` makes `submitExam`/`saveDraft` 404 (see Pitfall 1); re-publish becomes possible on an exam with attempts. Draft only when provably safe (no attempts, and preferably before start). |
| Dedicated `cancelled` status | Reusing `ended` + a `cancelled_at` marker | `ended` is also used for a normal class end and the client chip would say "ended"; the user explicitly chose the `cancelled` enum value. A marker alone avoids touching the enum but hides the state from existing projections. |

**Installation:**

```bash
# No new packages. Existing suites:
node --test functions/test/*.test.js
cd app && /home/oncehuman/flutter-350/bin/flutter test
```

**Version verification:** no package is added, so no registry lookup is needed. Runtime pins are unchanged: `functions/package.json` `engines.node` is `24` [VERIFIED: functions/package.json]; the host runs Node 26.10.0, which the Functions emulator tolerates with a warning (docs/TEST-RESULTS.md). Flutter is not on PATH; the installed binary is `/home/oncehuman/flutter-350/bin/flutter` [VERIFIED: filesystem probe].

## Package Legitimacy Audit

This phase installs no external package. The audit is not applicable.

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| — (none) | — | — | — | — | — | No install step |

**Packages removed due to [SLOP] verdict:** none.
**Packages flagged as suspicious [SUS]:** none.

## Architecture Patterns

### System Architecture Diagram

```
 Admin (Flutter on-behalf screen)                    Student (Flutter)
   │ cancel meeting / close-unpublish exam              │ fetch exam · autosave · submit · join
   │ revoke permission (permissions screen)             │
   ▼                                                    ▼
 ┌──────────────────────────── functions/app.js (one Express app) ───────────────────────────┐
 │ authenticate (Bearer ID token)                                                             │
 │   ├─ /admin  requireRole(['admin']) → authorizePrivileged                                  │
 │   │     ├─ POST /on-behalf/meetings/:id/cancel ───────► meetingService.cancelMeeting(ctx)   │
 │   │     ├─ POST /on-behalf/exams/:id/close|unpublish ─► examService.closeExam/unpublishExam │
 │   │     └─ PATCH /teachers/:uid/permissions ──────────► permissionService.setPermissions    │
 │   │                                                        └─ bounded revoke cascade       │
 │   ├─ /student  getExamForStudent ──► attempt upsert (write-once, deadline snapshot)         │
 │   ├─ /exams    saveDraft / submitExam ──► attempt-first predicate, else legacy window gate  │
 │   └─ /meetings/:id/join ──► getJoinInfo ──► membership ──► status gate (409 MEETING_CANCELLED) │
 └───────────────────────────────────┬────────────────────────────────────────────────────────┘
                                     │ Admin SDK
                                     ▼
 Firestore: meetings(+cancelled) · exams(+closed) · exam_attempts (deny-all) ·
            submissions · exam_drafts · users.permissions · audit_logs
                                     │ post-commit only
                                     ▼
 FCM notifyClass / notifyUser ──► devices
        └─► notification_events (desktop fallback, kind whitelist)
```

### Recommended Project Structure

Additions only; existing layout preserved.

```
functions/src/
├── services/
│   ├── examService.js          # + createAttemptForStudent, hasLiveAttempt, closeExam mid-window,
│   │                           #   unpublishExam, attempt-first saveDraft/submitExam
│   ├── meetingService.js       # + cancelMeeting, join status gate, MEETING_STATUSES
│   └── permissionService.js    # + revoke cascade (true→false), counts audit
├── constants/
│   ├── auditActions.js         # + MEETING_CANCEL, EXAM_UNPUBLISH (names decided by planner)
│   └── ...                     # existing
├── routes/
│   ├── adminRoutes.js          # + cancel meeting, unpublish exam routes
│   └── ...
└── ...

functions/test/
├── exam-attempt-continuity.test.js   # NEW (unit)
├── meeting-cancel.test.js           # NEW (unit/route)
├── permission-revoke-cascade.test.js # NEW (unit)
└── integration/
    └── exam-continuity.integration.test.js # NEW (emulator: start → close → submit)

app/lib/
├── features/student/meeting_screen.dart     # + MEETING_CANCELLED phase/copy
├── features/student/home_screen.dart        # + hide Join for cancelled
├── features/teacher/meetings_screen.dart    # + statusChipLabel('cancelled')
├── features/admin/on_behalf_screen.dart     # + Cancel meeting action
├── features/admin/admin_read_providers.dart # + new audit action codes
└── core/notifications/local_platform.dart   # + meeting-cancelled kind + copy
```

### Pattern 1: Attempt-record continuity (write-once, attempt-first authorization)

**What:** On the first successful student fetch inside the window, upsert `exam_attempts/{examId_uid}` with the server start time and a deadline snapshot. `saveDraft`/`submitExam` authorize on that record first; when it is absent they fall back to the pre-existing `published` + enrollment + window path unchanged.

**When to use:** Every student exam read/save/submit path.

**Why:** The exam's `status` is an admin-controlled release flag. Once it can be revoked mid-attempt, it cannot also be the student's authorization fact. The attempt is written by the server from the verified uid, so it is unforgeable; rules keep it unreadable by clients.

**Proposed schema** (`exam_attempts/{examId_uid}`):

| Field | Value | Notes |
|-------|-------|-------|
| `attempt_id` | `${examId}_${uid}` | Same deterministic id as the document id. |
| `exam_id` | exam id | For the revoke cascade's `where('exam_id','==',id).limit(1)` check. |
| `student_id` | verified uid | Never from the body. |
| `started_at` | `FieldValue.serverTimestamp()` | Written once; never updated. |
| `deadline` | `Timestamp.fromMillis(start_time + duration*60000 + 60000)` | Snapshot of the exam-window deadline (see Assumption A1). |
| `class_id` (optional) | exam's class | Cheap snapshot for Phase 9 membership/removal decisions. |

**Authorization predicate (conceptual):**

```
if (attempt exists && now <= attempt.deadline) -> allow save/submit
else -> legacy path: exam.status === 'published' && enrolled && isWithinWindow(now)
```

**Key implementation notes:**
- Use the injected `nowProvider` in `getExamForStudent`; today it calls `nowMillis()` directly [VERIFIED: functions/src/services/examService.js:244], which makes attempt-deadline tests awkward.
- Create the attempt only when `isWithinWindow(now, start, duration)` holds. The fetch currently checks only `now < start_time`; preserving that behavior while not recording a born-expired attempt is the least disruptive option.
- The attempt upsert must not re-check exam status inside a retried transaction; otherwise a close racing the fetch could abort the write. Authorize first, then `get`+`set` (write-once).
- Do not update `started_at`/`deadline` on later fetches, reconnects, or autosaves.

### Pattern 2: One shared soft-transition primitive per aggregate

**What:** `cancelMeeting(meetingId, ctx, { audit, notify })` and the exam equivalents own the state transition. The admin route, the revoke cascade, and Phase 9's class delete all call the primitive with side-effect options rather than re-implementing `status = ...`.

**When to use:** Any multi-caller transition.

**Why:** Three re-implementations of "cancel" will drift on idempotency, audit, and secret redaction. The existing code already centralizes exam grading for the same reason.

**Shape (meeting):**

```js
// transaction
const snap = await tx.get(ref);
if (!snap.exists) throw new ApiError('NOT_FOUND', 404, 'meeting not found');
const meeting = snap.data();
// ownership: ctx.override ? ctx.teacherUid === meeting.teacher_id : ctx.teacherUid === meeting.teacher_id
if (meeting.status === 'cancelled') return { claimed: false };
if (meeting.status === 'ended') throw new ApiError('INVALID_STATUS', 409, 'an ended meeting cannot be cancelled');
tx.update(ref, { status: 'cancelled', cancelled_at: FieldValue.serverTimestamp() });
if (audit) recordWithin(tx, db, buildEntry({ action: AUDIT_ACTIONS.MEETING_CANCEL, ... }));
return { claimed: true, classId: meeting.class_id };
// after commit, for the claim winner only:
//   notifyClass(classId, { kind: 'meeting-cancelled', classId, meetingId })
```

**Exam side:** `closeExam` becomes the always-allowed terminal transition (idempotent repeat = 200, no second audit). `unpublishExam` sets `status: 'draft'` only when provably safe (no attempts, and ideally `now < start_time`), otherwise 409 pointing to close. Both are audited once per actual transition.

### Pattern 3: Revoke cascade (true→false only, bounded, side effects after commit)

**What:** Inside the existing permission transaction, detect `before[flag] === true && after[flag] === false`, read the affected meetings/exams (bounded), apply the shared transitions, and co-write one audit entry summarizing counts. Notifications run after commit.

**When to use:** `PATCH /api/admin/teachers/:uid/permissions` only.

**Why:** Revoking must be immediate (fresh-read authority) and must not break in-progress attempts. Re-running the cascade on every PATCH (even `false → false`) would spam pushes and audit rows.

**Concrete recommendations:**
- `scheduleClasses` revoked → cancel meetings with `teacher_id == uid && status == 'scheduled'` only. An `ongoing` meeting is not force-ended (locked decision).
- `createExams` revoked → for each `published` exam owned by the teacher: if no `exam_attempts` document exists for it → `draft` (true unpublish); if attempts exist → `closed` (no new starts, recorded attempts finish inside their deadline). Leave already-`closed`/`draft` exams untouched.
- Read queries inside the transaction are supported by the Admin SDK and hold pessimistic locks [VERIFIED: functions/node_modules/@google-cloud/firestore/types/firestore.d.ts:809-821]. Counts are therefore known before the audit write.
- Bound the number of documents handled per transaction (e.g. ≤200 combined) so writes stay under the 500 cap [CITED: firebase.google.com/docs/reference/js/firestore#runtransaction_6f03ec4]. If truncated, either return 409 `CASCADE_TOO_LARGE` (simplest, atomic) or continue in idempotent follow-up batches and return counts (matches the locked wording, but the summary audit can then only record the first batch's counts accurately). Decide in planning; both are safe-direction (over-restrictive) failures.
- Push notifications for cascaded cancels go through `notifyClass` after commit, one per cancelled meeting, using the `meeting-cancelled` payload.

### Pattern 4: Join gate before secret release, after membership

**What:** In `getJoinInfo`, once the caller is proven a member/owner, reject terminal states before building the join response.

```js
if (meeting.status === 'cancelled') {
  throw new ApiError('MEETING_CANCELLED', 409, 'this live class was cancelled');
}
```

**When to use:** Every join for every role.

**Why:** `getJoinInfo` currently never inspects status and returns `jitsi_room_name` + `join_url` [VERIFIED: functions/src/services/meetingService.js:179-210]. Checking membership first avoids disclosing a meeting's status (or existence) to outsiders; the 409 is only for callers who already passed the 403 gate. The requirement names `cancelled`; gating `ended` too is a reasonable hardening but a scope decision (Open Question 6).

### Anti-Patterns to Avoid

- **Reverting a published exam to `draft` while attempts exist:** `saveDraft`/`submitExam` 404 on non-published exams [VERIFIED: functions/src/services/examService.js:204,234,292]; in-flight students lose autosave and submit.
- **Extending the attempt deadline on reconnect:** a merge-write with a fresh timestamp makes the exam never end.
- **Adding `cancelled` to `LOCKED_STATUSES`:** the teacher PATCH would then notify `meeting-status` with `roomName`/`joinUrl` [VERIFIED: functions/src/services/meetingService.js:357-367] and would let any owning teacher cancel through a route whose payload semantics are "update", not "cancel".
- **Sending FCM or writing the summary audit inside a retried transaction callback:** the transaction re-runs on contention; side effects duplicate (Pitfall 10 of v1.1-PITFALLS).
- **Cascade on every PATCH:** trigger only on true→false.
- **Forgetting one of the four mirrors:** server `EVENT_KIND_WHITELIST`, client `knownDesktopEventKinds`, `statusChipLabel`, Dart `AuditActionCodes`. Each fails silently (unknown kind dropped, cancelled chip labeled "scheduled", audit filter missing an action).

### Test seams and suites (project convention)

`workflow.nyquist_validation` is false in `.planning/config.json`, so no formal Validation Architecture section is produced; the project's existing test conventions still apply:

- Unit tests inject a fake Firestore and clock through `__setFirestoreProvider` / `__setNowProvider` / `__setNotifierProvider` [VERIFIED: functions/src/services/examService.js:30-46].
- The existing fakes are document-only. Attempt tests need `exam_attempts` docs in the fake; cascade tests need `where().get()` query support (or the emulator). Extend the shared fake pattern rather than mocking the service.
- Integration tests run one file per fresh emulator session (`npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test <file>"`), per docs/TEST-RESULTS.md.
- Rules tests live in `scripts/test-firestore-rules*.test.js` and assert match blocks structurally.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Exactly-once audit for a transition | A separate "audit after" call | `recordWithin(transaction, ...)` inside the claim transaction [VERIFIED: functions/src/services/auditService.js:200-207] | Retried callbacks would duplicate the row |
| Push fan-out and desktop fallback | A new FCM sender | `notificationService.notifyClass` / `notifyUser` [VERIFIED: functions/src/services/notificationService.js:174-215] | Token pruning, 500-chunking, recipient resolution and the desktop event are already centralized |
| On-behalf attribution | Passing the admin uid into teacher services | `resolveActionContext` + `ctx.teacherUid` ownership [VERIFIED: functions/src/middleware.js:153-206] | Prevents confused-deputy ownership |
| Permission read | Claims or a module cache | `authorizePrivileged` fresh read [VERIFIED: functions/src/middleware.js:90-111] | Revocation is immediate |
| Server clock / deadline math | `Date.now()` in handlers | `nowMillis` / `isWithinWindow` [VERIFIED: functions/src/utils/time.js:27-37]; injectable `nowProvider` in examService | Client clocks are untrusted; grace stays server-side |
| Timestamps | Client times | `FieldValue.serverTimestamp()` | Sorting and authority |
| Student exam projection | Spreading the exam doc | `projectExam` / `projectExamMetadata` [VERIFIED: functions/src/services/examService.js:82-116] | Never leaks `correct_option_index` |

**Key insight:** in this codebase every "new lifecycle action" is a variation of claim-in-transaction + audit co-write + post-commit notify. Building new plumbing instead of reusing it is how the duplicate-push and secret-leak classes of bug reappear.

## Runtime State Inventory

> This phase changes persisted state models rather than renaming strings, so the inventory below records the migration surface explicitly.

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| Stored data | No `exam_attempts` documents exist yet; existing `exams` have no `closed_at`; existing `meetings` have no `cancelled` value. Attempts are created lazily on the next student fetch; no backfill is needed because the legacy predicate remains the fallback. | None (code only); optionally document the lazy migration |
| Live service config | None — no external service embeds meeting/exam status. Jitsi public rooms are stateless from our side (a cancel cannot eject participants). | None; document the Jitsi limitation |
| OS-registered state | None. | None |
| Secrets/env vars | None. `jitsi_room_name` is a bearer capability stored in the meeting document, not an env var; cancel must stop releasing it but cannot revoke it from clients that already received it. | None; document |
| Build artifacts | None. No package or generated artifact carries a status enum. | None |
| Client mirrors of server enums | `statusChipLabel` [VERIFIED: app/lib/features/teacher/meetings_screen.dart:91-99], `knownDesktopEventKinds` [VERIFIED: app/lib/core/notifications/local_platform.dart:32-37], `AuditActionCodes` [VERIFIED: app/lib/features/admin/admin_read_providers.dart:87-104] | Code edits in the same change as the server enum |

**Nothing found in a category:** OS-registered state and build artifacts have no entries; secrets/env vars have no entries beyond the room capability noted above.

## Common Pitfalls

### Pitfall 1: Unpublish/close breaks the attempts it exists to protect
**What goes wrong:** `saveDraft` and `submitExam` reject any exam whose status is not `published` [VERIFIED: functions/src/services/examService.js:204,292]; a close without attempt-first authorization turns every in-flight student into a 404.
**Why it happens:** `status` has been both release flag and interaction gate since v1.0.
**How to avoid:** Land the attempt record and the attempt-first predicate in the same plan as the close change; never `status: 'draft'` when attempts exist; test start → close → submit = 200 with a grade.
**Warning signs:** Submissions stop while drafts exist; a close handler touches `status` before the predicate exists.

### Pitfall 2: Attempt deadline drifts
**What goes wrong:** Re-writing `started_at`/`deadline` on each fetch or autosave extends the exam indefinitely; or computing `deadline = started_at + duration` lets a late starter submit after the exam window.
**Why it happens:** A "merge the attempt" upsert is the obvious way to make it idempotent.
**How to avoid:** Write-once (`if exists return`), snapshot the exam-window deadline, and test that a second fetch preserves the original deadline.
**Warning signs:** Two fetches produce two different deadlines; a student starts `duration` minutes before window end and still has `duration` left.

### Pitfall 3: Cancelled meeting leaks the room secret
**What goes wrong:** The cancel path reuses `setStatus`, whose notification includes `roomName` and `joinUrl` [VERIFIED: functions/src/services/meetingService.js:357-367]; or the join gate runs after the response is built; or the desktop `meeting-status` copy renders a join URL for the new kind.
**Why it happens:** The cancel is implemented as "one more status".
**How to avoid:** Dedicated payload `{kind:'meeting-cancelled', classId, meetingId}` with no room fields; gate in `getJoinInfo` before returning; add a client copy branch that never builds a URL from the payload.
**Warning signs:** A cancellation push contains `joinUrl`; a cancelled meeting still shows Join; the client kind is missing and the event silently disappears.

### Pitfall 4: Status consumers fall through
**What goes wrong:** `statusChipLabel` defaults unknown statuses to "scheduled" [VERIFIED: app/lib/features/teacher/meetings_screen.dart:91-99], so a cancelled meeting looks scheduled; `setStatus` can move a meeting out of `cancelled` back to `ongoing` because no terminal check exists [VERIFIED: functions/src/services/meetingService.js:327-336].
**Why it happens:** The enum gained a value while the switches kept their default branch.
**How to avoid:** Add the explicit case, reject transitions from `cancelled`, and keep `LOCKED_STATUSES` as the teacher-settable list (documented as distinct from the schema enum).
**Warning signs:** A cancelled meeting renders "scheduled"; PATCH `ongoing` succeeds after cancel.

### Pitfall 5: Cascade fires on every permission PATCH
**What goes wrong:** `{createExams:false}` sent twice cancels/notifies twice; or a grant (`false→true`) triggers a cascade.
**Why it happens:** The handler reacts to the patch value instead of the transition.
**How to avoid:** Compare `before`/`after` inside the transaction; only true→false; idempotent primitives (`already cancelled` = no-op) as a second line of defense.
**Warning signs:** Duplicate pushes after a repeated revoke; a grant cancels a meeting.

### Pitfall 6: Side effects inside the retried permission transaction
**What goes wrong:** FCM sends or best-effort audit writes inside the callback duplicate on contention.
**Why it happens:** The transaction is the natural place to "do it all atomically".
**How to avoid:** Transaction = state + summary audit only; notify after commit for the winner; deterministic per-meeting claim (`status === 'cancelled'` check) for idempotency.
**Warning signs:** Two pushes for one admin click; two audit rows with the same action.

### Pitfall 7: Blind unpublish sets draft on an exam with attempts
**What goes wrong:** The revoke cascade or admin unpublish reverts to draft while a student is mid-attempt → autosave and submit 404.
**Why it happens:** "Unpublish" is implemented as `status='draft'` without an attempt check.
**How to avoid:** Query `exam_attempts where exam_id == id limit 1`; draft only when absent; otherwise close.
**Warning signs:** A closed/draft exam has attempt documents.

### Pitfall 8: Attempt write races the close
**What goes wrong:** A fetch authorizes, the admin closes, then the attempt transaction re-reads the exam and aborts → student has questions but no attempt.
**Why it happens:** Status is re-checked inside the retried transaction.
**How to avoid:** Authorize before the attempt transaction; the attempt write itself is status-free and write-once.
**Warning signs:** Students report a closed exam they were already answering.

### Pitfall 9: Reconnect after close bricks the attempt UI
**What goes wrong:** `ExamAttemptScreen` calls `load()` on app resume [VERIFIED: app/lib/features/student/exam_attempt_screen.dart:449-457]; if the exam is closed, the fetch 404s and the phase becomes `forbidden`, hiding the submit button even though the attempt and answers are still valid.
**Why it happens:** The client treats any fetch failure as terminal.
**How to avoid:** Choose deliberately: (a) allow `getExamForStudent` to return the same sanitized projection to an attempt holder within deadline (resume), or (b) keep the 404 and make the client keep its `ready` state when a reconnect fetch fails while an attempt is in memory. Document the choice.
**Warning signs:** A student who backgrounds the app during a close cannot submit.

### Pitfall 10: Missing index / missing test mirror
**What goes wrong:** The cascade queries work in the emulator (which serves any query) but fail in production for lack of a composite index; or a new audit action is rejected by `SUMMARY_KEYS` [VERIFIED: functions/src/services/auditService.js:69-84] at runtime.
**Why it happens:** Emulator leniency + whitelist fail-closed design.
**How to avoid:** Add composite indexes for `meetings(teacher_id, status)` and `exams(teacher_id, status)` if the queries use both equality filters and no index merge is guaranteed; add the new action to both `auditActions.js` and the Dart mirror; extend `SUMMARY_KEYS` in the same change.

## Code Examples

### Attempt upsert (write-once, server deadline)

```js
// Source: design derived from functions/src/services/examService.js getExamForStudent
// and the locked 08-CONTEXT decision. Values: statuses from PROJECT.md:64-65.
const attemptRef = db.collection('exam_attempts').doc(`${examId}_${uid}`);
const deadlineMillis =
  toMillis(exam.start_time) + exam.duration_minutes * 60_000 + 60_000; // isWithinWindow grace
await db.runTransaction(async (tx) => {
  const snap = await tx.get(attemptRef);
  if (snap.exists) return; // first start wins; never re-stamp
  tx.set(attemptRef, {
    attempt_id: attemptRef.id,
    exam_id: examId,
    student_id: uid,
    class_id: exam.class_id,
    started_at: FieldValue.serverTimestamp(),
    deadline: Timestamp.fromMillis(deadlineMillis),
  });
});
```

### Attempt-first submit predicate

```js
// Source: existing gate shape in functions/src/services/examService.js:285-304
const attemptSnap = await transaction.get(attemptRef);
const liveAttempt =
  attemptSnap.exists && now <= toMillis(attemptSnap.data().deadline);
if (!liveAttempt) {
  if (exam.status !== 'published') throw new ApiError('NOT_FOUND', 404, 'exam not found');
  const classSnap = await transaction.get(db.collection('classes').doc(exam.class_id));
  if (!(classSnap.data()?.student_ids ?? []).includes(uid)) {
    throw new ApiError('FORBIDDEN', 403, 'not enrolled in this exam');
  }
  if (!isWithinWindow(now, toMillis(exam.start_time), exam.duration_minutes)) {
    throw new ApiError('OUTSIDE_WINDOW', 422, 'Outside exam window');
  }
}
// grading below is unchanged: marks come only from the server-held questions
```

### Join gate

```js
// Source: functions/src/services/meetingService.js getJoinInfo (membership block ends ~line 200)
if (meeting.status === 'cancelled') {
  throw new ApiError('MEETING_CANCELLED', 409, 'this live class was cancelled');
}
```

### Rules block

```
// firestore.rules, alongside the other Admin-SDK-only collections
match /exam_attempts/{attemptId} {
  // Attempt authority is server-written; a student reaches their attempt only
  // through the exam API, never a direct read (locked 08-CONTEXT decision).
  allow read, write: if false;
}
```

### Notification payload and whitelists

```js
// Server: add 'meeting-cancelled' to EVENT_KIND_WHITELIST
// [VERIFIED: functions/src/services/notificationService.js:85-90]
notifyClass(classId, { kind: 'meeting-cancelled', classId, meetingId });
// No roomName, no joinUrl: EVENT_FIELD_WHITELIST copies only supplied strings.

// Client: add to knownDesktopEventKinds and a copy branch
// [VERIFIED: app/lib/core/notifications/local_platform.dart:32-74]
case 'meeting-cancelled':
  return (title: 'Live class cancelled', body: 'Your live class was cancelled.');
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Exam window (`start_time` + duration + grace) is the only student authorization fact | Attempt record (server start + deadline snapshot) authorizes an already-started student; window still gates new starts | This phase | Closing an exam mid-attempt becomes safe |
| `closeExam` refuses while the window is active (`EXAM_WINDOW_ACTIVE`) | Close is always allowed; attempt holders finish inside their deadline | This phase | Two Phase 7 unit tests are intentionally updated |
| Meeting status is `scheduled|ongoing|ended`; join ignores status | Add `cancelled`; join returns 409 `MEETING_CANCELLED` without the room secret | This phase | Cancellation actually blocks new joins |
| Permission revoke changes flags only | Revoke also cascades cancellations/unpublishes with one summary audit | This phase | Revocation stops future activity without breaking attempts |

**Deprecated/outdated:**
- "Unpublish = status draft" for any exam: valid only for exams with no attempts.
- Treating the teacher PATCH status list as the full meeting status enum.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | The locked deadline formula `(start+duration+60s)` means the exam-window deadline (`exam.start_time + duration + grace`), not `attempt.started_at + duration + grace` | Pattern 1, Pitfall 2 | A per-attempt deadline would let a student who starts late submit after the exam window, contradicting "no late answers" |
| A2 | On `createExams` revoke, exams with recorded attempts are closed (not left published) so no new starts occur; exams without attempts revert to draft | Pattern 3 | If left published, other students can still start a revoked teacher's exam |
| A3 | `meeting-cancelled` is delivered to the class's students via `notifyClass` (the existing fan-out), not to the teacher | Pattern 2 | Teacher misses the notice; low impact |
| A4 | No resume-after-refresh for a closed exam is acceptable unless the planner adds it | Pitfall 9, Open Question 1 | A student who reconnects after close cannot submit despite a recorded attempt |
| A5 | The explicit admin cancel action targets a selected owning teacher through `resolveActionContext`, matching the Phase 7 on-behalf pattern | Pattern 2 | A direct `/admin/meetings/:id/cancel` route without a teacher target would need a different audit attribution |

## Open Questions

1. **Resume semantics after close.** What we know: submit/draft accept attempt holders; `getExamForStudent` 404s on closed [VERIFIED: functions/src/services/examService.js:234]. What's unclear: whether a reconnect/refresh must resume. Recommendation: either allow the sanitized read for an attempt holder inside the deadline (smallest UX-safe change) or explicitly document the limitation and harden the client to keep its in-memory attempt on reconnect 404. Decide with the user because it changes the locked "new starts blocked" boundary. (RESOLVED: an attempt holder may re-read the sanitized questions and autosave until the attempt deadline; no new attempts start after close — 08-CONTEXT [Resume after close], A-08-02.)
2. **Deadline interpretation.** Confirm A1 with the user; it is the one place the locked formula is ambiguous. (RESOLVED: `attempt.started_at + exam.duration_minutes*60000 + 60000` from the server clock, user-confirmed — 08-CONTEXT [A1 Deadline], A-08-01; the window-snapshot reading of Assumption A1 is not adopted.)
3. **Cancel scope.** Does "cancel any meeting" include `ongoing` for the explicit admin action (revoke explicitly does not)? Recommendation: allow cancel for `scheduled` and `ongoing`; reject `ended`. Confirm. (RESOLVED: no force-end; cancel applies to scheduled meetings only, ongoing and ended are refused 409 — 08-CONTEXT [Ongoing meeting cancel], A-08-07.)
4. **Unpublish route.** Does the admin need a separate "unpublish" (draft) action, or is `close` sufficient for CANC-02 with draft used only by the revoke cascade? Recommendation: expose close always; expose unpublish only when no attempts exist. (RESOLVED: close is always allowed; unpublish is exposed and refused with 409 EXAM_HAS_ATTEMPTS while any attempt exists; the revoke cascade drafts no-attempt exams and closes attempted ones — 08-CONTEXT [Close surface], A-08-04, A-08-13.)
5. **Where the cascade summary audit lives.** Extend `permission.update`'s summary with counts, or add a `permission.cascade` action? Recommendation: extend the existing entry when the cascade fits one transaction; otherwise document a second post-commit entry. (RESOLVED: one `permission.cascade` entry with scalar counts beside the existing `permission.update` entry in the transaction — 08-CONTEXT [Cascade audit], A-08-15.)
6. **Gate `ended` meetings too?** `getJoinInfo` currently releases the room secret for `ended` as well [VERIFIED: functions/src/services/meetingService.js:179-210]. Recommendation: consider `MEETING_ENDED` as hardening, but keep Phase 8 scoped to `cancelled` unless the user wants it. (RESOLVED: Phase 8 gates only `cancelled`; `ended` is out of scope — 08-CONTEXT [Join gate], A-08-09.)
7. **Client banner for a mid-attempt close.** How does the attempt screen learn the exam was closed (add a `closed` flag to the save/submit response, or no banner)? Recommendation: no banner needed for correctness; if a banner is wanted, return an additive `exam_closed` boolean from save/submit. (RESOLVED: no banner; resume-until-deadline keeps the attempt usable after close and no client flag is added — 08-CONTEXT [Resume after close], A-08-02.)

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | Functions + tests | ✓ | 26.10.0 host (engine pin 24) | Emulator warns but runs; deploy should use Node 24 [CITED: functions/package.json engines] |
| Java | Firestore emulator | ✓ | OpenJDK 27 | — |
| Flutter | Client tests/build | ✓ (not on PATH) | 3.50.1 at `/home/oncehuman/flutter-350/bin/flutter` | Invoke by absolute path |
| firebase-tools | Emulator harness | ✓ via npx | 15.37.0 pinned in docs | `npx --yes firebase-tools@15.37.0` |
| Firebase project credentials | Live deploy | ✗ | — | Emulator only (`demo-educonnect`); no live work is possible here |
| knowledge graph | Context step | ✗ | — | No `.planning/graphs` directory; skipped |

**Missing dependencies with no fallback:** none for emulator-based development.
**Missing dependencies with fallback:** Flutter (absolute path), firebase-tools (npx), live credentials (emulator suite).

## Security Domain

`security_enforcement` is enabled (`.planning/config.json`), ASVS level 1.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes | Firebase ID token via `authenticate`; no new auth mechanism |
| V3 Session Management | no | No session state added |
| V4 Access Control | yes | Mount-time `requireRole(['admin'])` on `/admin` [VERIFIED: functions/app.js:35]; `resolveActionContext` for on-behalf; attempt reads derive uid from the token |
| V5 Input Validation | yes | Closed status enums; ids validated; `teacher_id` target validated against `users.role == 'teacher'`; patch validated by `validatePatch` [VERIFIED: functions/src/services/permissionService.js:24-45] |
| V6 Cryptography | no | No new cryptography; room names remain server-generated; nothing hand-rolled |

### Known Threat Patterns for this stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Cancelled meeting still releases the room capability | Information disclosure | Status gate in `getJoinInfo` before building the response; no room fields in the cancel push or desktop event |
| Forged attempt record (student writes `exam_attempts`) | Tampering / Elevation | Rules deny all client access; doc id and contents derived from the verified uid |
| Attempt IDOR (`exam_attempts/{otherExam_otherUid}`) | Information disclosure | No direct client read path; the API always uses `req.user.uid` |
| Deadline tampering | Tampering | Deadline is a server-side snapshot; the client sends no time |
| Revoke cascade as an admin-only privilege | Elevation | Route inside the admin mount; target validated; audit entry with actor |
| Unpublish used to bypass the exam window | Tampering | Draft only when no attempts; attempt deadline never exceeds the window snapshot |
| Stale/demoted admin token | Spoofing | `authorizePrivileged` fresh read rejects `TOKEN_STALE` [VERIFIED: functions/src/middleware.js:90-111] |
| Audit tampering or secret leakage | Repudiation / Info disclosure | Server-only writes; per-action summary whitelist [VERIFIED: functions/src/services/auditService.js:69-84]; no room names or answer keys |

## Sources

### Primary (HIGH confidence)
- This repository, read this session: `functions/src/services/{examService,meetingService,permissionService,auditService,notificationService,firestoreService}.js`; `functions/src/routes/{adminRoutes,studentRoutes,meetingRoutes,teacherRoutes,examRoutes}.js`; `functions/src/middleware.js`; `functions/src/utils/time.js`; `functions/src/constants/auditActions.js`; `functions/app.js`; `firestore.rules`; `firestore.indexes.json`; `functions/package.json`; `app/lib/features/student/{exam_attempt_screen,meeting_screen,home_screen}.dart`; `app/lib/features/teacher/meetings_screen.dart`; `app/lib/features/admin/{on_behalf_screen,admin_read_providers}.dart`; `app/lib/core/notifications/local_platform.dart`; `functions/test/{exam-close,examService}.test.js`; `functions/test/integration/{meeting-join,exam-submit}.integration.test.js`; `.planning/PROJECT.md`; `.planning/phases/08-exam-continuity-cancel-unpublish/08-CONTEXT.md`.
- `.planning/research/{v1.1-SUMMARY,v1.1-ARCHITECTURE,v1.1-PITFALLS,v1.1-STACK}.md` (prior milestone research).
- Installed dependency types: `functions/node_modules/@google-cloud/firestore/types/firestore.d.ts:809-821` (transaction `get(query)` holds pessimistic locks).

### Secondary (MEDIUM confidence)
- Firestore transactions and batched writes / 500-write limit — firebase.google.com/docs/firestore/manage-data/transactions; firebase.google.com/docs/reference/js/firestore#runtransaction_6f03ec4 (fetched 2026-12-12).
- Firestore quotas and limits (10 MiB request, 270 s transaction) — docs.cloud.google.com/firestore/quotas (fetched 2026-12-12).

### Tertiary (LOW confidence)
- Stack Overflow discussion of transaction queries and the 500-document participation limit (2024) — corroborated above by the installed type definitions.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - no new package; versions read from `functions/package.json` and the local toolchain.
- Architecture: HIGH - every integration point was read in this repo; only the deadline interpretation (A1) is MEDIUM because the locked formula is ambiguous.
- Pitfalls: HIGH for codebase-grounded hazards (status gates, whitelists, mirrors); MEDIUM for emulator-vs-production index behavior.

**Research date:** 2026-12-12
**Valid until:** 30 days (internal codebase stable; re-check if `examService`/`meetingService` change before planning)
