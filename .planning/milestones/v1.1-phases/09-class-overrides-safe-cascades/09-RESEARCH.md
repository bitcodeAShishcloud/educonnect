# Phase 9: Class Overrides & Safe Cascades - Research

**Researched:** 2026-12-13
**Domain:** Admin class overrides (teacher reassignment, student membership edits, class archive/delete cascade) on the shipped Flutter 3.50 + Firebase Gen 2 Express backend
**Confidence:** HIGH (codebase-grounded; every current-state claim below was read from source this session)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

- [Reassign effect] Q: "What happens to the old teacher's items on reassignment?" → Selected: "Old teacher's scheduled meetings cancel and unpublished exams transfer to the new teacher; in-progress attempts stay finishable; old teacher loses all access to the class." **Reversibility:** costly — mutates many documents; user-approved.
- [Student removal] Q: "What happens to a removed student's in-progress attempt?" → Selected: "A recorded attempt may still finish and be graded until its deadline; no new access is granted." **Reversibility:** costly — enrollment semantics; user-approved.
- [Class delete] (from milestone definition) Archive, never hard-delete results: meetings cancelled, exams closed, submissions/results preserved.

### Decided autonomously

- [Reassign policy] Q: "Who can be the new teacher?" → Selected: "Any user with role teacher (validated server-side); audited with before/after" (reversible: one validation).
- [Membership edits] Q: "How are students added/removed?" → Selected: "Single transaction rewrites `student_ids`; in-progress attempts are never corrupted because authorization uses the recorded attempt" (reversible: one service).
- [Cascade idempotency] Q: "How is repeat delete safe?" → Selected: "Claim-style transaction: first caller claims the class archive, follow-up passes drain bounded batches; exactly one audit entry and one notification set" (reversible: service internals).
- [Closed class] Q: "What happens when an archived class is touched?" → Selected: "Archived classes are read-only for members; meeting/exam creation is refused server-side" (reversible: guards).

### the agent's Discretion

Internal file layout, batching, and test organization within the above constraints.

### Deferred Ideas (OUT OF SCOPE)

Hard delete of results (explicitly out of scope), per-class permissions (future).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| CLAS-01 | Admin can reassign a class's teacher | New `classService.reassignClass`: validate new teacher (`role === 'teacher'`, same check shape as `resolveActionContext` in `functions/src/middleware.js:193-195`), claim transaction flips `classes.teacher_id` with before/after audit, bounded drain cancels the class's `scheduled` meetings and transfers unpublished exams' `teacher_id`; post-commit notify old/new teacher. Old-teacher access loss is automatic via class-scoped checks (`getJoinInfo`, create ownership, roster query). |
| CLAS-02 | Admin can add or remove students from a class | Remove-capable rewrite of `patchClassInTransaction` (`functions/src/services/firestoreService.js:165-196`): explicit add/remove ops computed inside one re-reading transaction. No attempt corruption: Phase 8 attempt-first authorization in `getExamForStudent`/`saveDraft`/`submitExam` already skips enrollment when a live attempt exists (`functions/src/services/examService.js:276-289, 398-418`). |
| CLAS-03 | Admin can archive/delete a class; meetings cancelled, exams closed, submissions/results preserved | Replace hard-delete `DELETE /api/admin/classes/:classId` (`functions/src/routes/adminRoutes.js:399-424`) with claim-style archive: winner flips `archived_at`, drain passes cancel `scheduled` meetings + close `published` exams using the Phase 8 primitives' transition shapes; submissions/drafts/attempts never touched. Repeat calls are idempotent no-ops (exactly one audit claim entry, one notification set). |
</phase_requirements>

## Summary

Phase 9 adds the last destructive admin powers on top of foundations that already shipped: Phase 6's fresh-read authorization + transactional audit, Phase 7's actor/subject action context, and Phase 8's `cancelled`/`closed` soft transitions with server-written `exam_attempts`. **No new package, tier, or dependency is needed** — everything extends files that exist today. The work is three service operations (`reassignClass`, membership add/remove, `archiveClass`) plus their routes, audit codes, two new notification kinds, two composite indexes, archived-class guards in meeting/exam creation, and Flutter changes in `classes_screen.dart` (plus `archived` display in roster/student-home reads).

The single most important readiness fact: **student removal mid-exam is already safe**. Phase 8 made the recorded attempt — not live `class.student_ids` — the authorization fact for resume/autosave/submit, so a removed student with a live attempt finishes and grades until the recorded deadline, and a removed student without one gets no new access. The planner does not need a new attempt mechanism; it needs to (a) make membership removal *possible* (today's patch is union-only and can never remove anyone) and (b) not regress the attempt-first gates.

The two genuinely new designs are the **reassignment cascade** (cancel the class's scheduled meetings, transfer unpublished exams, cut the old teacher off — mostly automatic once `classes.teacher_id` flips, because every meeting/exam authority check keys off the class document or the exam's stored `teacher_id`) and the **archive cascade** (claim transaction + bounded drain passes copying `permissionService`'s revoke-cascade shape from Phase 8). Both must respect the codebase's hard rules: all transaction reads before any write, audit co-written in the claim transaction, notifications only post-commit for the claim winner, per-document status guards inside the write phase.

**Primary recommendation:** New `functions/src/services/classService.js` owning all three operations (mirroring `permissionService.js` structure: injectable notifier, `CASCADE_LIMIT = 50`, bounded follow-up passes, secret-free post-commit pushes); rewrite `patchClassInTransaction` to explicit add/remove ops and route membership edits through dedicated endpoints; archive via an `archived_at` marker claimed in one transaction. Add composite indexes `meetings(class_id,status)` and `exams(class_id,status)` — the emulator will not complain, production will.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Teacher reassignment transaction (class flip + before/after audit) | API / Backend (Cloud Functions service) | — | Authority decision; must be atomic with its audit row and validated against live `users/{uid}` role |
| Reassignment cascade drain (cancel scheduled meetings, transfer exam ownership) | API / Backend | Database / Storage (Firestore queries by `class_id`) | Bounded multi-document transition; mirrors Phase 8 revoke cascade |
| Student add/remove (`student_ids` rewrite) | API / Backend | — | Single re-reading transaction; client sends intent (ids to add/remove), never a final array to blindly replace |
| Class archive claim + cascade drain | API / Backend | Database / Storage | Claim-style exactly-once semantics; drain passes reuse Phase 8 transition shapes |
| Archived-class mutation refusal | API / Backend | Browser / Client (disabled controls = convenience only) | Server is authoritative; Flutter hides/disables from the class projection |
| Member read of archived class (roster, student home, results) | Browser / Client (direct Firestore reads under rules) + API (results projections) | — | Rules already scope class reads by membership; archived docs stay readable. Results stay server-projected (`listSubmissions`) |
| Notifications for cascades | API / Backend (`notificationService`) | Browser / Client (desktop `notification_events` listener) | Post-commit only, claim-winner only; new kinds need the four whitelist mirrors extended in lockstep |
| Audit entries for overrides | API / Backend (`auditService`, inside claim transaction) | — | Append-only, whitelisted summaries; client never reads `audit_logs` directly |

## Standard Stack

No new libraries. Phase 9 extends the pinned stack exactly as shipped in Phases 6–8.

### Core (existing, do not change)

| Library | Version | Purpose in this phase | Why standard here |
|---------|---------|----------------------|-------------------|
| firebase-admin | `14.5.1` `[VERIFIED: functions/package.json:16]` | All reads/writes: claim transactions, drain queries, audit co-writes | Sole writer of privileged data; bypasses rules by design |
| firebase-functions | `7.4.0` `[VERIFIED: functions/package.json:17]` | Gen 2 Express hosting (`onRequest(app)`) | Locked platform; no new hosting |
| express | `5.3.0` `[VERIFIED: functions/package.json:15]` | New admin routes under `/api/admin` | Existing mount already applies `requireRole(['admin'])` + `authorizePrivileged` structurally |
| Flutter SDK | `3.50.1` (host binary at `~/flutter-350/bin/flutter`; **not** on PATH — `~/flutter` is 3.47.2) | `classes_screen.dart` rework, roster/student-home archived display | Locked single-codebase stack |
| flutter_riverpod | `3.5.0` `[VERIFIED: app/pubspec.yaml]` | Existing admin providers (`adminTeacherChoicesProvider`, etc.) — reuse, do not add state libs | Locked |

### Supporting (existing)

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `functions/src/services/permissionService.js` (own code) | Phase 8 shipped | The cascade template to copy: `readCascade`/`applyCascade` split, `CASCADE_LIMIT`, continuation passes, post-commit secret-free pushes | Copy the *shape* for class cascades; do not refactor it (out of scope) |
| `functions/src/services/meetingService.js` `cancelMeeting` | Phase 8 shipped | Transition shape for cancelled meetings (`status:'cancelled'` + `cancelled_at`) | Cascade writes the guarded transition directly (the primitive opens its own transaction and cannot be nested — same reason `permissionService` writes directly, `permissionService.js:11-22`) |
| `functions/src/services/examService.js` `closeExam` | Phase 8 shipped | Transition shape for closed exams (`status:'closed'` + `closed_at`) | Same direct-write rationale inside cascade transactions |
| `notificationService.notifyClass` / `notifyUser` | shipped | Post-commit fan-out to students / single teacher | Reassignment must notify old+new teacher via `notifyUser`; archive notifies students via `notifyClass` |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| New `classService.js` | Growing `firestoreService.js` | `firestoreService` is deliberately generic doc helpers with an injectable provider; cascade logic (queries by `class_id`, notifier seam, drain loop) belongs in a domain service exactly as `permissionService` was kept separate in Phase 8. Recommend new service. |
| `archived_at` marker field | `status: 'archived'` enum on classes | Classes have **no status field today** — locked schema is `class_id`, `batch_name`, `teacher_id`, `student_ids`, `created_at` `[VERIFIED: functions/src/services/firestoreService.js:129-138]`. An additive marker keeps every existing reader working (unknown fields are ignored by `TeacherClass.fromJson`, `AdminClass.fromJson`, rules). A status enum forces touching every class consumer for no gain. Recommend marker. |
| Explicit add/remove ops in the membership transaction | Full-array replace (`student_ids` = client-sent final list) | Full replace inside the transaction still loses concurrent additions when the client computed its list from a stale roster (the exact race `patchClassInTransaction` was built to prevent, `firestoreService.js:158-164`). Explicit deltas are race-safe by construction. Recommend deltas. |
| Claim transaction + drain passes | One unbounded transaction/batch for the whole cascade | Firestore transactions/batches cap at 500 writes `[CITED: firebase.google.com/docs/firestore/manage-data/transactions]` and transactions must read before writing. A class can exceed one pass. The Phase 8 bounded-pass pattern is proven in this repo; reuse it. |
| New notification kinds (`class-archived`, `teacher-reassigned`) `[ASSUMED: proposed names]` | Reusing `meeting-cancelled` for everything | Meeting cancellations inside cascades *should* reuse `meeting-cancelled` (zero mirror changes). But an archive with zero scheduled meetings would notify nobody, and teachers are never in `notifyClass`'s audience (students only, `notificationService.js:245-267`). Two small new kinds, extended through all four mirrors, are the honest design. Planner may simplify — see Open Questions. |

**Installation:**

```bash
# None. Phase 9 installs no packages (npm or pub).
```

## Package Legitimacy Audit

Phase 9 installs **no external packages** — all work extends in-repo services and pinned dependencies verified in Phases 1–8. No legitimacy check was required and none was run; the planner must not add packages for this phase without running the Package Legitimacy Gate first.

## Architecture Patterns

### System Architecture Diagram

```
Admin (Flutter classes_screen)
   │  intent only: target class_id, new teacher_id, add/remove student ids
   ▼  HTTPS + ID token
authenticate → requireRole(['admin']) → authorizePrivileged (fresh users/{uid} read)
   │
   ▼  adminRoutes handlers (thin)
 ┌─────────────────────────────────────────────────────────────────────────┐
 │ classService (NEW)                                                      │
 │                                                                         │
 │  reassignClass(actor, classId, newTeacherId)                            │
 │    tx1 CLAIM: read class + new-teacher user (role==='teacher' else 422) │
 │             write classes.teacher_id + audit class.reassign(before/after)│
 │    drain passes (≤50/pass): class's scheduled meetings → cancelled;     │
 │             unpublished exams → teacher_id = newTeacher                 │
 │    post-commit: meeting-cancelled pushes (per meeting);                 │
 │             notifyUser(old teacher), notifyUser(new teacher)            │
 │                                                                         │
 │  setClassStudents(actor, classId, {add, remove})                        │
 │    tx: re-read class → student_ids = (existing − remove) ∪ add, deduped │
 │        + audit (ids/counts only). No exam/attempt documents touched.    │
 │                                                                         │
 │  archiveClass(actor, classId)                                           │
 │    tx1 CLAIM: read class → if archived_at set: claimed:false (no-op)    │
 │             else write archived_at/by + audit class.archive (exactly 1) │
 │    drain passes (≤50/pass): scheduled meetings → cancelled;             │
 │             published exams → closed (+closed_at)                       │
 │    post-commit (winner only): meeting-cancelled per meeting;            │
 │             class-archived notifyClass(students) + notifyUser(teacher)  │
 └─────────────────────────────────────────────────────────────────────────┘
   │
   ▼  Admin SDK writes (rules bypassed; rules still gate client reads)
Firestore: classes(+archived_at) · meetings · exams · audit_logs · notification_events
   │
   ├─► guards on every later write: createMeeting/createExam txs read the class
   │     → archived_at present ⇒ 409 CLASS_ARCHIVED (proposed code)
   ├─► attempt-first exam paths unchanged: live attempt ⇒ resume/save/submit
   │     until recorded deadline, regardless of membership or exam status
   └─► FCM + notification_events (desktop listeners) — post-commit only
```

### Recommended Project Structure

```
functions/src/
├── services/
│   ├── classService.js          # NEW: reassignClass, setClassStudents (or via rewritten
│   │                            #      patchClassInTransaction), archiveClass,
│   │                            #      shared bounded drain helper
│   ├── firestoreService.js      # EDIT: patchClassInTransaction → remove-capable
│   │                            #      (explicit add/remove; teacher_id handling removed
│   │                            #      or routed to reassignClass — planner decides split)
│   ├── permissionService.js     # UNCHANGED (pattern source only)
│   ├── meetingService.js        # EDIT: archived-class guard in createMeeting tx
│   ├── examService.js           # EDIT: archived-class guard in createExam tx (+publish —
│   │                            #      see Pattern 4)
│   ├── auditService.js          # EDIT: SUMMARY_KEYS rows for new class actions
│   └── notificationService.js   # EDIT: two new kinds in EVENT_KIND_WHITELIST,
│                                #      EVENT_FIELDS_BY_KIND, FCM_FIELDS_BY_KIND
├── constants/
│   └── auditActions.js          # EDIT: CLASS_REASSIGN, CLASS_ARCHIVE, CLASS_CASCADE
└── routes/
    └── adminRoutes.js           # EDIT: reassign/students/archive routes;
                                 #      DELETE /classes/:id becomes archive (or new
                                 #      POST .../archive — see Open Questions)

firestore.indexes.json           # EDIT: + meetings(class_id,status), exams(class_id,status)

app/lib/
├── features/admin/
│   ├── classes_screen.dart      # EDIT: delta-based assign, archive dialog/copy,
│   │                            #      archived chip + disabled controls, AdminClass.archivedAt
│   └── admin_read_providers.dart# EDIT: AuditActionCodes += new class codes (mirror)
├── features/teacher/roster_screen.dart  # EDIT: archived display (chip/read-only)
├── features/student/home_screen.dart    # EDIT: archived display
└── core/notifications/local_platform.dart # EDIT: knownDesktopEventKinds += new kinds
                                           #      + copy branches (never read joinUrl)
```

### Pattern 1: Claim transaction + bounded drain (copy Phase 8's revoke cascade exactly)

**What:** The first transaction claims the irreversible state change and co-writes the single audit entry. Follow-up transactions drain bounded batches (50 docs/pass) with the same status filters + explicit per-document status re-checks. Notifications run post-commit per pass, winner-only.

**When to use:** `archiveClass` (claim = `archived_at` flip) and the meeting/exam half of `reassignClass` (claim = `teacher_id` flip).

**Why:** Firestore retries transaction callbacks on contention, so anything inside the callback must be state-only and re-derivable (the retry overwrites outer accumulators, never appends). Audit-in-transaction is exactly-once; push-after-commit is winner-only. Phase 8 proved this shape under forced truncation (1000+ docs) in `permissionService.js:242-373`.

Key constants to mirror `[VERIFIED: functions/src/services/permissionService.js:42-50]`:

```js
// Documents transitioned per collection per transaction pass.
const CASCADE_LIMIT = 50;
// Safety bound on post-commit follow-up passes after the permission
// transaction (WR-03). Normal completion is draining to truncated=false;
const MAX_CASCADE_PASSES = 1000;
```

And the transition shapes the drain writes (from the shipped cascades):

```js
// meetings: scheduled → cancelled (permissionService.js:163-166)
transaction.update(firestore.collection('meetings').doc(doc.id), {
  status: 'cancelled',
  cancelled_at: FieldValue.serverTimestamp(),
});
// exams with attempts → closed (permissionService.js:188-191)
transaction.update(firestore.collection('exams').doc(entry.id), {
  status: 'closed',
  closed_at: FieldValue.serverTimestamp(),
});
```

**Planner note:** factor the drain loop (read `LIMIT+1` → guard → write → push → repeat until `truncated === false`, zero-progress escalation log) once inside `classService.js` with per-operation read/write callbacks, rather than copy-pasting `permissionService` twice. The two class cascades differ only in their filters and write payloads.

### Pattern 2: Remove-capable membership transaction (the `patchClassInTransaction` rewrite)

**What:** Today removal is impossible. Verbatim current behavior `[VERIFIED: functions/src/services/firestoreService.js:182-185]`:

```js
    if (Object.prototype.hasOwnProperty.call(patch, 'student_ids')) {
      const existing = Array.isArray(current.student_ids) ? current.student_ids : [];
      merged.student_ids = [...new Set([...existing, ...patch.student_ids])];
    }
```

The union silently keeps anyone the admin tried to remove — CONTEXT's "needs a remove-capable rewrite" is this line.

**When to use:** `setClassStudents` — `student_ids' = (existing − remove_ids) ∪ add_ids`, deduped, computed from the transaction's fresh read on every retry (concurrent adds/removes by two admins both survive; the same add issued twice is idempotent).

**Example shape (proposed — new field names are `[ASSUMED: planner confirms wire names]`, semantics are the recommendation):**

```js
// Desired semantics inside the transaction, after re-reading the class:
const remove = new Set(patch.remove_student_ids ?? []);
const kept = existing.filter((id) => !remove.has(id));
merged.student_ids = [...new Set([...kept, ...(patch.add_student_ids ?? [])])];
```

**Rules for the rewrite:**
- Keep `batch_name` behavior unchanged; it is the only other field the generic patch owns.
- Remove `teacher_id` from the generic patch (or route it to `reassignClass`): a bare `teacher_id` flip without the cascade would split ownership (meetings/exams keep the old teacher). The dedicated reassign route is the only teacher-change path.
- Refuse membership edits on archived classes with the same 409 the create guards use (Pattern 4) — archived = read-only, full stop.
- Validate added student ids? Current create/patch validate only that ids are non-empty strings (`adminRoutes.js:308-310, 379-383`). CONTEXT locks validation only for the new teacher. Recommend validating added students exist with `role === 'student'` (422 otherwise) for symmetry with the teacher check — flagged as a decision in Open Questions because it tightens existing behavior.
- Audit summary: ids and/or counts only — never emails. Propose `summary: { students_added: n, students_removed: m }` (scalars fit `assertSafeSummary`, `auditService.js:136-156`) under a new or extended class action (Pattern 5).

### Pattern 3: Reassignment — flip first, then drain; access loss is automatic

**What:** One claim transaction: re-read class (404 if missing; 409 if archived), re-read `users/{newTeacherId}` (`role !== 'teacher'` ⇒ 422 `INVALID_TEACHER_ID` — the same validation `resolveActionContext` already performs, `middleware.js:193-195`), write `classes.teacher_id` + audit entry carrying before/after (CONTEXT-locked). Then drain dedicated to this class: its `scheduled` meetings → `cancelled`; its unpublished exams → `teacher_id = newTeacherId`.

**Why old-teacher access loss needs no extra code (verify, don't re-implement):**
- `getJoinInfo` ownership keys off `classDoc.teacher_id` (`meetingService.js:215-216`) — the old teacher immediately fails the join check for *every* meeting of the class, including an ongoing one.
- `createMeeting`/`createExam` compare `classDoc.teacher_id` to the subject (`meetingService.js:150-159`, `examService.js:609-618`) — the old teacher can create nothing new in the class.
- Teacher lists filter by stored `teacher_id` (`meetingService.js:269`, `examService.js:191`; roster provider filters `teacher_id == uid`, `roster_screen.dart:63`) — transferred exams vanish from the old teacher's lists and appear in the new teacher's; scheduled meetings are cancelled docs either way.
- `assertTeacherOwner` (`examService.js:514-526`) keys off `exam.teacher_id` — which is exactly why the transfer drain must flip unpublished exams: without it the new teacher gets `TARGET_MISMATCH`/403 on the class's own draft exams while the old teacher keeps results access. **This is the split-brain the drain exists to prevent.**

**Ongoing meetings:** never force-ended (Phase 8 locked rule, `meetingService.js:465-472`: ongoing ⇒ 409 on cancel). The drain selects `status == 'scheduled'` only. An ongoing meeting keeps its stored `teacher_id` (old teacher) but join authority follows the class flip above, so the new teacher can join/end it and the old teacher cannot. Document this in UI copy; do not rewrite ongoing meetings' `teacher_id` (their audit attribution `onBehalfOf: meeting.teacher_id` refers to who conducted them).

**Published exams on reassign:** see Open Question 1 — the locked wording says *unpublished* exams transfer. The recommendation below transfers draft **and** published-but-not-closed exams' `teacher_id` (attempt records don't reference the teacher, so continuity is unaffected), because leaving published exams with the old teacher contradicts "old teacher loses all access to the class." Planner must resolve explicitly.

### Pattern 4: Archived-class guards (read-only enforcement points)

`archived_at` present on the class doc ⇒ refuse, server-side, with one typed error (proposed `CLASS_ARCHIVED` 409 `[ASSUMED: new code]`):

| Write path | Class read already present? | Guard |
|---|---|---|
| `createMeeting` tx (`meetingService.js:140-159`) | Yes | Throw after the exists check, before the meeting write |
| `createExam` tx (`examService.js:599-618`) | Yes | Same |
| `publishExam` tx (`examService.js:663-698`) | **No** — reads exam only | Add class read inside the tx (shared-read conflict also closes the reassign race). Recommend guarding publish too: a draft left behind by archive must not go live in a dead class |
| `setClassStudents` tx | Yes (its own read) | Refuse |
| `reassignClass` claim tx | Yes | Refuse (reassigning an archived class is meaningless; results stay readable by owner+admin regardless) |
| `archiveClass` repeat | Yes | Idempotent 200 no-op (Pattern 1) — **not** an error |
| `setStatus` (start ongoing) | n/a | No new guard needed: cascade cancelled every `scheduled` meeting; starting requires `status === 'scheduled'` semantics via the cancelled-terminal guard (`meetingService.js:357-360`). Ending an ongoing meeting in an archived class stays allowed (real-world cleanup) |

Reads are untouched: rules class-read (`firestore.rules:49-50`) matches members regardless of `archived_at`, preserving CONTEXT's "read-only for members." Student exam/meeting lists need no archived filtering — cancelled meetings still list (with the shipped `cancelled` chip) and closed exams drop out of `listStudentExams` automatically (status filter, `examService.js:219-224`).

### Pattern 5: Audit codes, summaries, and the four mirrors

**Current class audit surface** `[VERIFIED: functions/src/constants/auditActions.js:14-16]`:

```js
  CLASS_CREATE: 'class.create',
  CLASS_UPDATE: 'class.update',
  CLASS_DELETE: 'class.delete',
```

with summary allow-lists `[VERIFIED: functions/src/services/auditService.js:80-82]`:

```js
  [AUDIT_ACTIONS.CLASS_CREATE]: Object.freeze(['class_id']),
  [AUDIT_ACTIONS.CLASS_UPDATE]: Object.freeze(['fields']),
  [AUDIT_ACTIONS.CLASS_DELETE]: Object.freeze(['class_id']),
```

`assertSafeSummary` fails closed on any unlisted key (`auditService.js:144-148`), and values must be scalars (string/number/boolean/null) except `permission.update`'s special `changed` map. Before/after teacher uids are two scalar strings — they fit *without* a nested-map exception if keyed flatly.

**Recommended additions `[ASSUMED: proposed codes/keys — planner confirms]`** (all values aligned to the CONTEXT locks):

| Action (proposed) | Target | Summary keys (all scalar) | Written where |
|---|---|---|---|
| `class.reassign` | class | `from_teacher_id`, `to_teacher_id` (CONTEXT: "audited with before/after") | Claim tx, exactly once |
| `class.students` *(or extend `class.update`)* | class | `students_added`, `students_removed` (counts) | Membership tx |
| `class.archive` | class | `class_id` (mirror existing `class.delete` shape) | Archive claim tx, exactly once (CONTEXT lock) |
| `class.cascade` | class | `meetings_cancelled`, `exams_closed`, `exams_transferred` (counts; per-pass entries mirror `permission.cascade`, `auditService.js:71-75`) | Each drain pass that transitioned >0 docs |

Keep `class.delete` in the enum forever (historical entries must stay filterable — `listAudit` rejects unknown action filters, `auditService.js:365-368`), but stop emitting it once archive replaces hard delete. No new composite index is needed: the existing `audit_logs(action, created_at)` and `(action, target_id, created_at)` indexes (`firestore.indexes.json:35-50, 77-85`) cover filtering by the new codes.

**Mirrors planner must update in the same change (Phase 8 precedent):**
1. `functions/src/constants/auditActions.js` — codes.
2. `functions/src/services/auditService.js` — `SUMMARY_KEYS` rows.
3. `app/lib/features/admin/admin_read_providers.dart` — `AuditActionCodes` Dart mirror (currently 17 codes, `admin_read_providers.dart:87-127`); add the new codes in the same order.
4. `functions/src/services/notificationService.js` — new kinds in **three** places: `EVENT_KIND_WHITELIST` (`:85-93`), `EVENT_FIELDS_BY_KIND` (`:102-108`), `FCM_FIELDS_BY_KIND` (`:113-133`). Forgetting the desktop whitelist means push arrives but desktop silently drops (fail-closed by design, `persistDesktopEvent` `:168-170`).
5. `app/lib/core/notifications/local_platform.dart` — `knownDesktopEventKinds` (`:32-38`, verbatim below) + a `desktopEventCopyFor` branch per kind. The cancelled-copy branch convention applies: never read `joinUrl`/room secrets in cascade copy.

```dart
const Set<String> knownDesktopEventKinds = <String>{
  'product-assigned',
  'meeting-created',
  'meeting-status',
  'meeting-cancelled',
  'exam-published',
};
```

[VERIFIED: app/lib/core/notifications/local_platform.dart:32-38]

Proposed new kinds `[ASSUMED: names]` — `teacher-reassigned` `{kind, classId}` to old+new teacher via `notifyUser`; `class-archived` `{kind, classId}` to students via `notifyClass` + teacher via `notifyUser`. Meeting cancellations inside both cascades reuse the existing secret-free `meeting-cancelled` payload `{kind, classId, meetingId}` (`meetingService.js:506-512`).

### Pattern 6: Attempt-first authorization already protects removal (do not touch)

Phase 8's gates are the reason CLAS-02 needs no exam-service changes. Verbatim shape in `submitExam` `[VERIFIED: functions/src/services/examService.js:398-418]`:

```js
    const attemptSnap = await transaction.get(attemptRef);
    const liveAttempt =
      attemptSnap.exists && now <= toMillis(attemptSnap.data().deadline);
    if (!liveAttempt) {
      // Publish is the release gate. A draft is reported exactly like a
      // missing exam so its existence is not disclosed to an enrolled
      // student (WR-01).
      if (exam.status !== 'published') {
        throw new ApiError('NOT_FOUND', 404, 'exam not found');
      }
      const classSnap = await transaction.get(db.collection('classes').doc(exam.class_id));
      const studentIds = classSnap.exists ? classSnap.data()?.student_ids ?? [] : [];
      if (!studentIds.includes(uid)) {
        throw new ApiError('FORBIDDEN', 403, 'not enrolled in this exam');
      }
```

The same attempt-first shape exists in `saveDraft` (`examService.js:276-289`) and `getExamForStudent` (`:318-324`). Consequences the planner can rely on:
- Removed student **with** live attempt: resume + autosave + submit all pass until `attempt.deadline` (recorded `started_at + duration + 60s`, `examService.js:71-73`). Deadline never extends on refetch (write-once upsert, `:85-114`).
- Removed student **without** attempt: every path falls through to status/enrollment gates ⇒ 403/404 exactly as CONTEXT requires ("no new access").
- Archived class: attempts still finish (deadline-gated, class doc still exists); new starts blocked because cascade closed the exam. Draft exams in an archived class stay draft and unreadable (404), publish refused by Pattern 4 guard.
- Removed student's historical submissions remain readable by exam owner/admin via `listSubmissions` (`examService.js:873-887`, ownership by `exam.teacher_id` only) — CONTEXT specifics satisfied automatically.
- One benign race to document, not fix: `saveDraft` is not transactional, so a removal landing between its checks and its write can persist one draft for a now-removed student. Drafts are never a grading authority (submit re-checks in-transaction), so this is harmless.

### Anti-Patterns to Avoid

- **Bare `teacher_id` flip via generic PATCH:** splits ownership (draft exams/meetings keep old teacher; new teacher gets `TARGET_MISMATCH` everywhere). Reassignment must go through `reassignClass`'s claim+cascade only.
- **Full-array `student_ids` replace from the client:** loses concurrent adds computed from a stale roster. Deltas computed against the transaction's fresh read are the race-safe semantics.
- **Unbounded cascade loop in one transaction:** >500 writes fails; also violates read-before-write. Bounded passes with `LIMIT+1` truncation detection, per Phase 8.
- **Side effects inside the transaction callback:** FCM or extra audit writes inside `runTransaction` duplicate under retry. State + claim audit inside; pushes after commit, winner-only; push failures logged, never thrown (WR-02 pattern, `meetingService.js:62-72`).
- **Hard-deleting the class doc (or exams/submissions) on archive:** destroys the membership record results-reads and attempt-deadline checks depend on, and reopens `class_id` reuse. Archive = marker + soft transitions only.
- **Clearing `student_ids`/`teacher_id` on archive:** members must keep read-only access (CONTEXT) and results must stay attributable. The cascade touches meetings/exams only.
- **Trusting body ids for validation:** new-teacher and (if adopted) added-student validation reads `users/{uid}` server-side; a body `role` is never consulted (T-02-17 convention).
- **New audit summary keys without `SUMMARY_KEYS` rows / new codes without mirror updates:** first fails closed at write time (500), the others fail silently in filters/desktop. All mirrors move in the same task.
- **Force-ending ongoing meetings in cascades:** locked Phase 8 rule; drain filters `status == 'scheduled'` only. PITFALL: `cancelMeeting` *throws* 409 on ongoing (`meetingService.js:465-472`) — cascades must filter, never call-and-catch per meeting.
- **Rewriting `teacher_id` on ongoing/ended meetings or closed exams during reassign:** historical attribution (`on_behalf_of`, results ownership for closed exams) would change retroactively. Transfer scope is live items only (Open Question 1 pins the exact set).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Bounded multi-collection cascade drain | Ad-hoc loops/`for` over query results in request handlers | Copy `permissionService.js` `readCascade`/`applyCascade` + continuation loop (`:106-145, 152-216, 320-370`) into `classService` | Already proven under 1000+-doc truncation, zero-progress escalation, and per-pass push isolation; re-deriving it reintroduces the WR-02/WR-03 bugs Phase 8 fixed |
| Meeting cancellation transition | New status strings or per-call-site `update({status: ...})` | The Phase 8 shape: `status:'cancelled'` + `cancelled_at` serverTimestamp, guarded by `status === 'scheduled'` filter + explicit re-check (`permissionService.js:160-172`) | `cancelMeeting` primitive can't nest transactions; the direct-write shape is the established equivalent. `LOCKED_STATUSES` stays teacher-settable-only `[VERIFIED: functions/src/services/meetingService.js:25-28]`: `Object.freeze(['scheduled', 'ongoing', 'ended'])` plus server-owned `'cancelled'` in `MEETING_STATUSES` |
| Exam close transition | `status:'draft'` revert or exam deletion | `status:'closed'` + `closed_at` (attempts finish by deadline) | Draft makes live attempts 404 (Pitfall 1); deletion destroys results (CLAS-03 lock) |
| Exactly-once audit for cascades | `await mutate(); await audit();` after the fact | `recordWithin` inside the claim transaction (`auditService.js:207-214`) | Transaction commits exactly once under retry; after-the-fact audit is lost on crash and duplicated on client retry |
| Fan-out to class/teacher | Hand-rolled token collection or new push path | `notifyClass` (students) / `notifyUser` (single resolved uid) via `notificationService` | One chunking (500), dead-token pruning, and whitelist discipline already enforced; `notifyUser` uid always server-resolved, never from body (`notificationService.js:275-286`) |
| Teacher existence/role validation on reassign | Schema checks on the request body | Fresh `users/{newTeacherId}` read, `role === 'teacher'` else 422 — same shape as `resolveActionContext` (`middleware.js:186-195`) | Body-supplied role/existence is untrusted; fresh read is the codebase's authorization idiom |
| Serving class lists to Flutter | New client queries on archived classes | Existing reads: admin screen via `GET admin/classes`; teacher roster + student home via rules-gated direct queries filtered by `teacher_id`/`student_ids` | Archived docs remain readable by members under current rules (`firestore.rules:49-51`, verbatim in Pitfalls); only rendering changes (chip/disabled) |

**Key insight:** Phase 8 already built every primitive this phase needs — claim transactions, bounded drains, soft transitions, attempt-first authorization, post-commit secret-free pushes, transactional audit. Phase 9 is composition, not invention. Any task that invents a new mechanism (new locking scheme, new retry loop, client-side authority) should be sent back.

## Runtime State Inventory

> This phase changes stored-data semantics (new `archived_at` marker, `teacher_id` mutations on transfer, `student_ids` remove capability). No rename is involved; the inventory below covers what persists across the change.

| Category | Items Found | Action Required |
|----------|-------------|----------------|
| Stored data | Existing `classes` docs gain optional `archived_at`/`archived_by` `[ASSUMED: proposed field names]` — additive, absent = active; no migration/backfill needed. Existing `meetings`/`exams` docs are untouched until an admin acts. **No real production data exists in this environment** (fresh/demo project, emulator fixtures only) | Code only: readers treat missing marker as active (all current `fromJson` parsers ignore unknown fields) |
| Live service config | None — no external service holds class state (Jitsi rooms are bearer names, not config) | None |
| OS-registered state | None | None |
| Secrets/env vars | None touched | None |
| Build artifacts / installed packages | None; no new packages. Note: `firestore.indexes.json` gains two composites that must be **deployed** (`firebase deploy --only firestore:indexes`) or production cascade queries fail — the emulator serves any query and will not catch this | Deploy step in plan verification (operator action; document, cannot run here — no credentials by design) |

**Explicitly checked, nothing found:** no stored `status` field on classes anywhere in `functions/src` or `app/lib` (grep for `archived`/`deleted_at`/`is_archived` returns only CONTEXT.md and unrelated copy) — the marker-field design has a clean slate.

## Common Pitfalls

### Pitfall 1: Union-only patch makes "remove student" a silent no-op (the bug this phase exists to fix)

**What goes wrong:** The current transaction unions `student_ids` (`firestoreService.js:184`, quoted in Pattern 2), so an admin who edits the roster in `classes_screen.dart` and removes a uid sees them reappear after reload. CONTEXT locks the fix ("remove-capable rewrite"), but a lazy implementation keeps `student_ids` as the wire field and computes membership client-side — reintroducing the lost-update race the transaction exists to prevent (`firestoreService.js:158-164`).

**Why it happens:** The Flutter screen already sends the full desired list (`classes_screen.dart:212-215`: `{'teacher_id': teacher, 'student_ids': students}` parsed from the comma field). The path of least resistance is server-side full replace — which passes single-admin tests and fails the concurrent-add case.

**How to avoid:** Explicit `add_student_ids`/`remove_student_ids` deltas `[ASSUMED: wire names]` computed server-side against the fresh read; Flutter diffs displayed roster vs edited text (parsing helpers `_parseUids`/`_studentsController` already exist, `classes_screen.dart:56-60, 197-202`). Test: two concurrent patches adding different students ⇒ both present; remove-then-readd ⇒ present once.

**Warning signs:** Any task whose acceptance test is only sequential single-admin edits; `student_ids` still accepted as an authoritative full list.

### Pitfall 2: Reassignment without the transfer drain splits ownership permanently

**What goes wrong:** Flip `classes.teacher_id` only, and the class's draft/published exams keep `teacher_id = oldTeacher`: the new teacher's publish/close/results calls hit `TARGET_MISMATCH`/403 (`examService.js:532-537`), the old teacher keeps results access via `assertTeacherOwner` (`:514-526`), and notifications attribute to the wrong teacher. Scheduled meetings keep working for the old teacher's `setStatus` (meeting `teacher_id` check, `meetingService.js:349-355`) even though the class changed hands.

**Why it happens:** Every authority check reads a *stored* owner field; there are three of them (class, meeting, exam) and flipping one is the easy 10%.

**How to avoid:** The Pattern 3 drain is part of the same locked operation: cancel class's scheduled meetings, transfer live exams' `teacher_id`. Emulator test: reassign ⇒ old teacher 403 on publish/results/join immediately; new teacher publishes a transferred draft and creates meetings/exams.

**Warning signs:** Reassign test asserts only `classes.teacher_id` changed; no assertion on exam/meeting documents or old-teacher denial.

### Pitfall 3: Non-idempotent archive cascade duplicates audit rows and pushes

**What goes wrong:** Today's DELETE hard-deletes the doc and writes one `class.delete` row (`adminRoutes.js:399-424`). A naive cascade (delete marker inside the drain loop, notify before commit, audit per pass without a claim) double-writes the audit entry and re-pushes `meeting-cancelled` on retry/repeat — CONTEXT locks "exactly one audit entry and one notification set."

**Why it happens:** The claim must be a *state flip read inside the transaction* (`archived_at` absent ⇒ claim; present ⇒ no-op return). Anything weaker lets two concurrent deletes both believe they won.

**How to avoid:** Pattern 1 verbatim: winner-only claim entry in the claim tx; per-pass `class.cascade` count entries (Phase 8 `permission.cascade` precedent — these are summaries, not duplicate claims); pushes post-commit per pass from outer variables overwritten per attempt. Tests: delete twice (sequential + concurrent) ⇒ one `class.archive` entry, each meeting cancelled once, `meeting-cancelled` pushes equal cancelled count, zero orphan queries (`meetings`/`exams` by `class_id` all terminal).

**Warning signs:** `notify` or per-pass audit inside `runTransaction`; archive handler reads class outside a transaction to decide "already archived."

### Pitfall 4: Cascade queries by `class_id` work in the emulator and fail in production

**What goes wrong:** There is **no `class_id` composite index today** — the only meeting/exam composites are `teacher_id+status` `[VERIFIED: firestore.indexes.json:96-111]`. Queries filtering `class_id == X AND status == 'scheduled'` need `meetings(class_id,status)` and `exams(class_id,status)` composites in production; the Firestore emulator serves the query without the index, so every emulator test stays green while the deployed query throws `FAILED_PRECONDITION`.

**Why it happens:** Emulator permissiveness; single-field queries used elsewhere (`where('class_id','in',chunk)`, `meetingService.js:300`) need no composite and set a misleading precedent.

**How to avoid:** Add both composites to `firestore.indexes.json` in the same plan that adds the queries; add a unit assertion that the file contains the two entries (mirrors the existing audit index-coverage test philosophy, `auditService.js:26-30`). Planner: `firestore.indexes.json` edit is a required task, not a follow-up.

**Warning signs:** Cascade plan tasks touch only `functions/src/**`; no indexes file in the diff.

### Pitfall 5: Archived class still readable — and still joinable — unless guards land on every write path

**What goes wrong:** Archive flips the marker and cascades, but `createMeeting`/`createExam` only check class existence + teacher match (`meetingService.js:143-159`, `examService.js:602-618`) — without the new guard, the teacher (or an admin on-behalf) keeps creating meetings/exams in an archived class forever. `publishExam` doesn't read the class at all, so a pre-archive draft can still go live.

**Why it happens:** The guard's natural home (creation transactions) already reads the class, which makes it a two-line addition per site — easy to miss exactly because nothing looks broken.

**How to avoid:** Pattern 4 table as a checklist in the plan: createMeeting, createExam, publishExam, membership edit, reassign — each with an emulator assertion (archived ⇒ 409, zero writes, zero audit rows for the refused attempt beyond the archive claim itself).

**Warning signs:** Guard added in routes instead of service transactions (routes can't close the race — a concurrent archive landing after the route check still creates); client-only disabling in Flutter.

### Pitfall 6: Rules already allow admin-token class writes — archive is a server-guard property, not a rules property

**What goes wrong:** Current rules: `allow read: if request.auth.uid == resource.data.teacher_id || request.auth.uid in resource.data.student_ids; allow write: if roleIs('admin')` `[VERIFIED: firestore.rules:49-51]`. An admin-role client token can write an archived class doc directly via the client SDK, bypassing every server guard. This is pre-existing posture for *all* class writes (the admin UI uses the API, but rules don't enforce that).

**Why it happens:** v1.0 design choice: Admin SDK is the intended writer, rules are the backstop for members.

**How to avoid:** Do **not** attempt a rules-only fix in this phase (a rules `archived_at == null` condition on admin writes would break the Admin SDK? No — Admin SDK bypasses rules entirely, so it wouldn't break services; but it also can't be the primary mechanism and risks locking operators out of legitimate fixes). Recommend: keep rules unchanged in Phase 9; document the limitation; Phase 11 (hardening) owns the adversarial review of this surface. The server guards are the control; the API is the only shipped write path.

**Warning signs:** Plan tasks editing `firestore.rules` classes block without a threat argument; or claiming archive is "enforced by rules."

### Pitfall 7: `notifyClass` only reaches students — reassign/archive teacher notification needs `notifyUser`

**What goes wrong:** `notifyClass` resolves `class.student_ids` → tokens (`notificationService.js:245-267`); teachers get nothing. A reassign that only calls `notifyClass` never tells the old teacher they lost the class or the new teacher they gained it. Conversely, notifying the *class* about a reassignment spams students with an internal admin action.

**How to avoid:** Reassign: `notifyUser(oldTeacher)` + `notifyUser(newTeacher)` (uids from the claim transaction's before/after — server-resolved, never body). Archive: `notifyClass` (students, `class-archived`) + `notifyUser(teacher)`. Meeting cancellations ride the existing per-meeting `meeting-cancelled` pushes. All post-commit, failures logged not thrown.

**Warning signs:** Reassign handler with a single `notifyClass` call; notification tasks that don't name the audience per kind.

### Pitfall 8: Flutter roster/student reads surface archived classes as fully active

**What goes wrong:** Teacher roster reads classes directly and filters by `teacher_id` (`roster_screen.dart:61-68, 97`); student home queries `student_ids array-contains uid` (`home_screen.dart:141-154`). Neither parser knows `archived_at` — after archive, the class card looks normal, the teacher taps through to meeting/exam creation and eats a raw 409, and `classes_screen.dart`'s `_assign` happily PATCHes an archived class.

**How to avoid:** Phase 9 UI tasks: `AdminClass.archivedAt` (`classes_screen.dart:62-86` parser), archived chip + disabled Assign/Delete + new dialog copy ("Archive class … meetings will be cancelled, exams closed; results stay readable"); roster/student-home archived chip (read-only display per CONTEXT). Server 409s remain the authority; UI is presentation.

**Warning signs:** Flutter diff touches only `classes_screen.dart`; roster/student parsers unchanged.

## Code Examples

Verified patterns from the shipped codebase (copy these shapes; new identifiers are marked):

### Claim-with-audit transaction (the archive/reassign claim)

```js
// Source: functions/src/routes/adminRoutes.js:313-337 (class create) +
// functions/src/services/auditService.js:207-214 (recordWithin).
// Shape for archiveClass's claim pass (field names proposed):
await db().runTransaction(async (transaction) => {
  const ref = db().collection('classes').doc(classId);
  const snap = await transaction.get(ref);
  if (!snap.exists) throw new ApiError('NOT_FOUND', 404, 'class not found');
  const current = snap.data() ?? {};
  if (current.archived_at) return { claimed: false }; // idempotent repeat
  transaction.update(ref, {
    archived_at: FieldValue.serverTimestamp(),
    archived_by: actor.uid, // [ASSUMED: proposed field]
  });
  recordWithin(transaction, firestore, buildEntry({
    actor, action: AUDIT_ACTIONS.CLASS_ARCHIVE, // [ASSUMED: proposed code]
    targetType: 'class', targetId: classId,
    summary: { class_id: classId }, outcome: 'success',
  }));
  return { claimed: true };
});
```

### Bounded drain pass (read-before-write, LIMIT+1 truncation)

```js
// Source: functions/src/services/permissionService.js:106-145 — adapt filters
// from teacher_id to class_id; keep the read-all-then-write discipline:
//   meetings: where('class_id','==',classId).where('status','==','scheduled')
//   exams:    where('class_id','==',classId).where('status','==','published')
//             (+ per-exam attempt existence read for close-vs-transfer choice
//              on reassign; archive closes published exams unconditionally)
// Writes keep the explicit status re-check per document
// (permissionService.js:160, 175), then one class.cascade summary entry.
```

### Validate the new teacher server-side (mirror existing code)

```js
// Source: functions/src/middleware.js:186-195 — same fresh-read shape,
// applied to the reassign target inside the claim transaction:
const target = await transaction.get(db().collection('users').doc(newTeacherId));
if (!target.exists) throw new ApiError('TARGET_NOT_FOUND', 404, 'teacher not found');
if (target.data().role !== 'teacher') {
  throw new ApiError('INVALID_TEACHER_ID', 422, 'target is not a teacher');
}
```

### Archived guard in creation transactions

```js
// Insert after the class-exists check in createMeeting
// (meetingService.js:143-146) and createExam (examService.js:602-605):
if (classDoc.archived_at) {
  throw new ApiError('CLASS_ARCHIVED', 409, 'this class is archived'); // [ASSUMED: code]
}
```

### Rules posture (unchanged — verify, don't edit)

```
// Source: firestore.rules:49-51 [VERIFIED]
allow read: if request.auth.uid == resource.data.teacher_id
               || request.auth.uid in resource.data.student_ids;
allow write: if roleIs('admin');
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Hard-delete class doc on DELETE, orphans remain | Archive marker + soft cascade (cancel/close, preserve results) | This phase (CONTEXT lock) | `DELETE` semantics change; `class.delete` audit code retired from emission but kept in enum |
| Union-only membership patch (removal impossible) | Explicit add/remove deltas in one re-reading transaction | This phase | Flutter must send deltas; raw `student_ids` full-list semantics deprecated |
| Enrollment re-checked live on every exam op | Recorded attempt is the mid-exam authorization fact | Phase 8 (shipped) | Removal/archive cannot corrupt in-flight attempts; Phase 9 relies on this, changes nothing |
| One-shot cascade loops | Claim tx + bounded drain passes + post-commit winner pushes | Phase 8 (shipped, `permissionService`) | Copy verbatim; do not re-derive |
| Teacher ownership split across class/meeting/exam `teacher_id` fields | Reassignment drain aligns live items to the new class owner | This phase | New invariant: after reassign completes, no live meeting/exam of the class names the old teacher (ongoing meetings excepted — see Pattern 3) |

**Deprecated/outdated:**
- `firestoreService.deleteClass` (bare doc delete, `firestoreService.js:154-156`): superseded by archive; planner decides whether to delete the helper or leave it unused (recommend deleting to prevent accidental reuse — verify no other callers: only exports, no route calls it today).
- Raw `student_ids` union patch semantics: deprecated by the remove-capable rewrite.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | New audit codes `class.reassign`, `class.archive`, `class.cascade` (and flat summary keys `from_teacher_id`/`to_teacher_id`, `students_added`/`students_removed`, cascade counts) fit `assertSafeSummary` scalar rules | Architecture Patterns, Pattern 5 | Low — shape is verified against `auditService.js:105-156`; only the *names* are proposed. Planner confirms names; mechanics unchanged |
| A2 | New notification kinds `teacher-reassigned` / `class-archived` with `{kind, classId}` fields, added to all four mirrors | Pattern 5, Pitfall 7 | Medium — if planner instead reuses `meeting-cancelled` only, archive-with-zero-meetings notifies nobody and teachers are never notified on reassign. Names are free; the two-audience requirement is not |
| A3 | `archived_at` / `archived_by` field names on the class doc | Patterns 1/4 | Low — additive marker semantics verified safe for all current parsers/rules; names are planner-confirmable |
| A4 | Error code `CLASS_ARCHIVED` (409) for refused mutations on archived classes | Pattern 4 | Low — new typed code is consistent with `MEETING_CANCELLED`/`EXAM_HAS_ATTEMPTS` precedent; name is planner-confirmable |
| A5 | Wire names `add_student_ids` / `remove_student_ids` for membership deltas | Pattern 2 | Low — semantics (delta-against-fresh-read) are the recommendation; names planner-confirmable |
| A6 | Validating added students exist with `role === 'student'` (422 otherwise) | Pattern 2, Open Questions | Medium — tightens current behavior (no existence validation today). If planner rejects it, membership edits accept arbitrary uid strings as today; CONTEXT does not lock this either way |
| A7 | Firestore composite indexes `meetings(class_id,status)` + `exams(class_id,status)` are required in production for the cascade filters | Pitfall 4 | Low — standard Firestore behavior `[CITED: firebase.google.com/docs/firestore/query-data/indexing]`; emulator cannot confirm. Cost of adding unneeded indexes is negligible at this scale |
| A8 | Transaction/batch 500-write ceiling `[CITED: firebase.google.com/docs/firestore/manage-data/transactions]` (note: Google has been relaxing transaction limits — the bounded-pass design is safe under either regime) | Patterns 1, Anti-Patterns | Low — design does not depend on the exact ceiling |

## Open Questions

1. **Reassignment transfer scope for published exams (planner MUST resolve explicitly).**
   - What we know: CONTEXT locks "unpublished exams transfer to the new teacher." Draft exams are unpublished by definition. Published exams sit between: attempts may exist, and `teacher_id` drives publish/close/results authority (`examService.js:532-537, 514-526`).
   - What's unclear: Whether "unpublished" means strictly `status === 'draft'`, or loosely "not closed." Strict reading leaves published exams owned by the old teacher — contradicting the same lock's "old teacher loses all access to the class" (results stay readable by the old teacher; new teacher gets 403/`TARGET_MISMATCH` on the class's own live exams).
   - Recommendation: Transfer `teacher_id` on **draft and published** exams (everything not `closed`); leave `closed` exams' historical ownership untouched. Attempt continuity is unaffected (attempt records carry no teacher). Surface this as an explicit planner decision with the strict-reading consequence stated — blast radius is high and the lock text is ambiguous.

2. **Archive of draft exams: leave `draft` or move to `closed`?**
   - What we know: `closeExam` accepts only `published → closed` (`examService.js:756-768`). Drafts are invisible to students (404) and, with the Pattern 4 publish guard, can never go live in an archived class.
   - Recommendation: Leave drafts as `draft` (no new transition, no attempt risk — drafts have no attempts by `unpublishExam`'s invariant). Admin results/list views keep showing them as drafts of an archived class. Planner confirms.

3. **Route shapes: replace DELETE, or add POST archive/reassign/students actions?**
   - What we know: Flutter already calls `DELETE admin/classes/:id` (`classes_screen.dart:253`) and `PATCH admin/classes/:id` with `{teacher_id, student_ids}` (`:212-215`). Phase 7 precedent: dedicated action routes (`POST /on-behalf/meetings/:id/cancel`).
   - Recommendation: `POST /api/admin/classes/:classId/reassign` `{teacher_id}`, `POST /api/admin/classes/:classId/archive`, and membership via extended `PATCH` with add/remove fields (or `POST .../students` — planner's call). Retire the DELETE handler's hard-delete body; either remove the route or alias it to archive. Response shapes must include cascade counts for the UI confirmation copy.

4. **Validate added student ids (exist + role student)?**
   - Recommendation: Yes (422 `INVALID_STUDENT_ID` `[ASSUMED: code]`), symmetric with the locked teacher validation and fail-closed ethos. Flagged because it tightens today's behavior; emulator fixtures seed real users so tests are unaffected. Planner/user confirms.

5. **Ongoing meetings at archive/reassign time — UI copy and expectations.**
   - What we know: Cascades never force-end ongoing meetings (Phase 8 lock). At archive, an ongoing meeting in the class remains joinable by members until ended; at reassign, join authority follows the new class teacher.
   - Recommendation: Document in dialog copy ("A class already in session is not ended automatically") and assert in tests that ongoing meetings are untouched by drains. No code beyond the status filter.

6. **`class.delete` audit code: retire emission, keep enum.**
   - Recommendation: Keep the code (historical filterability), stop emitting it. If the planner prefers emitting `class.delete` for archives instead of a new `class.archive`, that also works — but a distinct code makes Phase 11 quota/audit proofs cleaner. Planner decides; mirrors must match either way.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Flutter SDK | `flutter test` (admin classes screen, roster, student home) | ✓ **off-PATH trap:** `~/flutter/bin/flutter` is 3.47.2; correct binary is `~/flutter-350/bin/flutter` | 3.50.1 `[VERIFIED: ~/flutter-350/bin/flutter --version]` | None needed — use full path or fix PATH in-session. Planner must pin the path in task commands |
| Dart | (via Flutter) | ✓ (bundled) | 3.13.2 on the 3.47.2 install; 3.50.1 install bundles its own | Use `~/flutter-350` consistently |
| Node.js (host) | `node --test` unit suites | ✓ | v26.10.0; functions pin `node:24` with `engine-strict=true` (`.npmrc`) — existing `node_modules` runs unit tests; a fresh `npm install` on Node 26 may trip the strict engine check | Do not reinstall deps mid-phase; if install is needed, expect to use a Node 24 runtime or accept the engine mismatch explicitly (known environment fact per orchestrator brief) |
| firebase-tools (emulator) | Integration suites (`npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect`) | ✓ via npx (not on PATH, not a dependency — matches prior phases) | 15.37.0 (pinned in test headers) | None needed |
| Java (Firestore emulator) | Emulator harness | ✓ | OpenJDK 27 | — |
| Real Firebase credentials / live project | Production index deploy, live push proof | ✗ by design | — | Emulator + fake notifier only (all prior phases); index deploy documented as operator step |

**Missing dependencies with no fallback:** none blocking execution. The Flutter PATH trap is the one real footgun — a task running `flutter test` against `~/flutter` (3.47.2 / Dart 3.13.2) will fail `pub get` against `sdk: '>=3.14.0'` (`app/pubspec.yaml`) with a confusing version error.

**Missing dependencies with fallback:** real credentials (fallback: emulator harness, as designed in Phase 1).

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | Yes | `authenticate` (verified ID token) → `requireRole(['admin'])` → `authorizePrivileged` fresh profile read on the admin mount (`middleware.js:22-111`); class override routes inherit all three structurally |
| V3 Session Management | No new surface | Token staleness handled by existing `TOKEN_STALE` fail-closed on role mismatch; reassign/archive do not mint tokens |
| V4 Access Control | **Yes — core of this phase** | Server-side only: new-teacher role validation, archived guards in service transactions, ownership checks unchanged; client-disabling is presentation only |
| V5 Input Validation | Yes | Whitelist route fields (`CLASS_MUTABLE_FIELDS` pattern, `adminRoutes.js:57`); validate id arrays are string arrays; never accept actor/role/status/recipient lists from body |
| V6 Cryptography | No | No new crypto; Jitsi room names remain server-generated (`generateJitsiRoomName`), never copied into audit summaries or new-kind payloads |

### Known Threat Patterns for Firebase Admin SDK class overrides

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Teacher self-reassignment / escalation via class PATCH | Elevation of privilege | Reassign route lives only on the admin-mounted router (`requireRole(['admin'])` applied before handlers, `adminRoutes.js:3-13`); generic PATCH loses `teacher_id`; adversarial test: teacher token ⇒ 403 |
| Removed student retains exam access indefinitely | Information disclosure / Tam tampering | Attempt-first gates are deadline-bounded (`examService.js:71-73, 398-418`); without an attempt, enrollment re-check in every path; emulator test: remove ⇒ fetch 404/403, submit 403 |
| Old teacher retains results/join after reassign | Information disclosure | Transfer drain flips live exams; class-keyed join/create checks fail closed for old teacher; test asserts denial on the very next request |
| Audit summary leaks (emails of students, room names, answer keys) | Information disclosure | `SUMMARY_KEYS` scalar allow-list enforced fail-closed (`auditService.js:136-156`); summaries carry uids/counts only; exact-key assertions in tests (Phase 7 precedent) |
| Duplicate pushes/audit rows via retry or double-click | Denial of service (quota) / Repudiation confusion | Claim transactions + post-commit winner-only notify; forced-retry tests assert exactly-once (Phase 8 harness) |
| Direct client-SDK admin write bypassing archive guards | Tampering | Pre-existing rules posture (`firestore.rules:51`); documented limitation, Phase 11 hardening owns review — do not claim rules enforce archive (Pitfall 6) |
| Cascade over unbounded class burns invocation/quota | Denial of service | Bounded passes (50/tx), zero-progress escalation log, `maxInstances` guardrails from Phase 1; class sizes at this scale are tens of docs |

## Sources

### Primary (HIGH confidence)

- `functions/src/services/firestoreService.js` — `buildClassDoc` schema (`:129-138`), union-only `patchClassInTransaction` (`:165-196`), bare `deleteClass` (`:154-156`)
- `functions/src/services/meetingService.js` — `LOCKED_STATUSES`/`MEETING_STATUSES` (`:25-28`), create ownership tx (`:140-179`), join gate + `MEETING_CANCELLED` (`:202-241`), `cancelMeeting` ongoing refusal (`:465-475`), secret-free cancel payload (`:502-513`)
- `functions/src/services/examService.js` — attempt records + deadline (`:56-114`), attempt-first `saveDraft`/`getExamForStudent`/`submitExam` (`:257-449`), `assertTeacherOwner`/`ownerCheck` (`:514-537`), create/publish/close/unpublish txs (`:543-853`)
- `functions/src/services/permissionService.js` — revoke cascade template: `CASCADE_LIMIT`/`MAX_CASCADE_PASSES` (`:42-50`), `readCascade`/`applyCascade` (`:106-216`), continuation loop (`:320-370`)
- `functions/src/services/auditService.js` — `SUMMARY_KEYS` (`:69-91`), `assertSafeSummary` fail-closed scalars (`:136-156`), `recordWithin` (`:207-214`), filter validation (`:353-373`)
- `functions/src/services/notificationService.js` — kind whitelists (`:73-133`), `persistDesktopEvent` fail-closed drop (`:164-191`), `notifyClass` students-only (`:245-267`), `notifyUser` (`:275-286`)
- `functions/src/middleware.js` — `authorizePrivileged` (`:90-111`), `resolveActionContext` target validation (`:153-206`)
- `functions/src/constants/auditActions.js` (`:7-25`), `functions/src/routes/adminRoutes.js` (class CRUD `:295-424`, on-behalf precedent `:587-680`), `teacherRoutes.js`, `studentRoutes.js`, `examRoutes.js`
- `firestore.rules` (`:43-52` classes, `:93-99` exam_attempts deny-all), `firestore.indexes.json` (`:96-111` teacher composites; absence of `class_id` composites verified by full read)
- `app/lib/features/admin/classes_screen.dart` (full read), `admin_read_providers.dart` (`AuditActionCodes` mirror `:87-127`), `roster_screen.dart`, `student/home_screen.dart`, `core/notifications/local_platform.dart` (`:32-38`)
- `.planning/phases/09-class-overrides-safe-cascades/09-CONTEXT.md`, `08-.../08-CONTEXT.md`, `ROADMAP.md` Phase 9, `REQUIREMENTS.md` CLAS-01..03, `research/v1.1-{SUMMARY,ARCHITECTURE,PITFALLS}.md` (Pitfalls 6/7 are this phase's founding risks), `PROJECT.md` locked schema (`:61-66`)
- Host probes this session: `~/flutter-350/bin/flutter --version` (3.50.1), `node --version` (v26.10.0), `java -version` (OpenJDK 27), `functions/.npmrc` engine-strict pin

### Secondary (MEDIUM confidence)

- Firestore transactions/batched writes limits and read-before-write rule — firebase.google.com/docs/firestore/manage-data/transactions
- Firestore composite index requirements for multi-field equality filters — firebase.google.com/docs/firestore/query-data/indexing

### Tertiary (LOW confidence)

- None relied upon. Community patterns from v1.1 research (transaction-retry idempotency) are already embodied in shipped Phase 8 code and were re-verified against source rather than cited fresh.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — zero new dependencies; every version read from `functions/package.json` / `app/pubspec.yaml` this session
- Architecture: HIGH — grounded in full reads of all five services, admin routes, rules, indexes, and the three Flutter surfaces; cascade composition copies shipped Phase 8 mechanisms verbatim
- Pitfalls: HIGH for codebase-grounded items (union patch, split ownership, missing indexes, whitelist mirrors — all verified by direct read/grep this session); MEDIUM for production index/transaction-limit behavior (official docs, emulator cannot confirm)

**Research date:** 2026-12-13
**Valid until:** 30 days (stable pinned stack; re-verify only if Phases 6–8 code changes underneath)

