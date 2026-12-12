# Phase 7: Admin-on-Behalf Actions - Research

**Researched:** 2026-12-12
**Domain:** Action-context authorization (actor vs. subject) + transactional audit attribution on an existing Firebase Gen 2 Express backend + Flutter admin UI (EduConnect v1.1)
**Confidence:** HIGH for codebase-grounded findings (v1.0/v1.1 source read this session); MEDIUM for Firebase/Express/Flutter platform behavior (official docs); no new dependencies.

## Summary

Phase 7 is an integration phase, not a new subsystem. Phase 6 already shipped the three pieces an on-behalf action needs: a fresh-read caller context (`authorizePrivileged`), an admin bypass in `requirePermission`, and an append-only audit service whose entry schema already has an `on_behalf_of` field. What is missing is the **action context** that separates *who pressed the button* (the admin actor) from *whose authority is exercised* (the target teacher), plus the audit call sites for the meeting/exam mutations, plus the read projection that actually shows `on_behalf_of` to the admin.

Four planning-critical findings came out of reading the shipped code:

1. **`on_behalf_of` is written but never read.** `buildEntry` stores it (`functions/src/services/auditService.js:182`), but `projectEntry` omits it from the admin API projection, and the Flutter `AuditEntry` model has no field for it. BHLF-04 would be unverifiable from the UI until the projection, the Dart model, the row display, the semantics label, and the `PROJECTION_KEYS` test constant are extended together.
2. **New audit actions fail at runtime unless three files change together.** `buildEntry` validates the action against `AUDIT_ACTION_CODES` and the summary keys against `SUMMARY_KEYS` (`auditService.js:124-144`). Adding `meeting.create` to `auditActions.js` alone throws `INVALID_AUDIT_ACTION`; adding it without a `SUMMARY_KEYS` row throws `UNSAFE_AUDIT_SUMMARY`. The Dart mirror `AuditActionCodes` (`app/lib/features/admin/admin_read_providers.dart:87-111`) must follow or the filter dropdown silently lacks the new codes.
3. **Attribution must be derived from the subject for status actions, and owner-validated for create actions.** For meeting status / exam publish / exam close the target teacher is already stored on the subject (`teacher_id`); trusting a body value would let one teacher's action be attributed to another. For create actions the body names the target, so the server must require `class.teacher_id === target teacher`; otherwise the meeting/exam is owned by a teacher who does not own its class (split-brain), the exact failure the roadmap goal ("the teacher's ownership stays coherent") forbids.
4. **Closing a published exam in Phase 7 can destroy in-progress attempts.** `saveDraft`, `getExamForStudent` and `submitExam` all reject any status other than `published` (`examService.js:199,229,287`). Continuity is Phase 8. Until then, close must be restricted to exams outside their active window (or Phase 7 must pull the minimal `closed`-acceptance forward); this is the one scope decision the planner must make explicitly.

**Primary recommendation:** Add one `resolveActionContext` helper and admin-only `/api/admin/on-behalf/*` mutation routes; pass the context into the existing meeting/exam services; co-write one whitelisted audit entry inside the same Firestore transaction (claim state first, notify after commit); write ownership to the target teacher and derive `on_behalf_of` from the subject for status actions; extend the audit projection and the Flutter acting-as/audit UI. Add no package and no new collection.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- [Ownership] Admin is the actor, the selected teacher is the target: created meetings/exams carry `teacher_id` = target teacher; audit records `actor_uid` = admin and `on_behalf_of` = teacher. **Reversibility:** costly — persisted ownership fields; user-approved.
- [Permission bypass] Q: "Does the target teacher's permission flags gate admin actions?" → Selected: "No — admin bypasses; the action is audited as on-behalf" (reversible: one middleware condition).
- [UI selection] Q: "How does admin choose the teacher?" → Selected: "A teacher picker in the meeting/exam forms plus a persistent 'Acting as <teacher>' indicator" (reversible: UI only).
- [Results scope] Q: "What does BHLF-03 show?" → Selected: "Read-only results across all teachers, filterable by class/exam" (reversible: UI/route projection).
- [Exam close] Q: "What does 'close an exam' mean here?" → Selected: "Set the exam to closed status using the lifecycle introduced for continuity (draft → published → closed); detailed attempt handling lands in Phase 8" (reversible: status enum).
- [Audit action] Q: "Audit shape?" → Selected: "`meeting.create`, `meeting.status`, `exam.create`, `exam.publish`, `exam.close` entries with `on_behalf_of` and no extra PII" (reversible: constants).

### the agent's Discretion

Internal file layout, form widget decomposition, and test organization.

### Deferred Ideas (OUT OF SCOPE)
Exam attempt continuity, class overrides, announcements (later phases).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| BHLF-01 | Admin can schedule or end a meeting for any teacher | `createMeeting`/`setStatus` made context-aware; `/admin/on-behalf/meetings` routes; meeting list admin branch already exists (`meetingService.js:181-194`); acting-as picker + banner |
| BHLF-02 | Admin can create, publish or close an exam for any teacher's class | `createExam`/`publishExam` made context-aware + new `closeExam`; owner-validated target; `closed` lifecycle value; audit `exam.create/publish/close` |
| BHLF-03 | Admin can view all submissions and results | Backend already complete: admin branches of `listTeacherExams` (`examService.js:117-130`) and `listSubmissions` (`examService.js:486-500`); `/teacher` mount allows admin (`functions/app.js`); remaining work is an admin results UI with class/exam filters |
| BHLF-04 | Every on-behalf action records the admin actor and the target teacher in the audit log | `buildEntry({actor, onBehalfOf})` already writes both; Phase 7 adds the five action codes + `SUMMARY_KEYS`, the audit call sites, and the `on_behalf_of` read projection/UI |
</phase_requirements>

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Target-teacher selection | Browser / Client (Flutter) | API / Backend | The picker is UX; the server re-validates the target is an existing teacher. |
| Target validation / action context | API / Backend | — | `resolveActionContext` reads `users/{teacherId}` and decides `override`; client cannot name an actor or permission. |
| Permission bypass for admin | API / Backend | — | `requirePermission` already returns `next()` for `role === 'admin'` (`middleware.js:120`); on-behalf routes under `/admin` do not consult the target's flags at all. |
| Ownership write (`teacher_id`) | API / Backend | Database / Storage | Services write `teacher_id = ctx.teacherUid`; the admin uid is never an ownership value. |
| On-behalf audit entry | API / Backend | Database / Storage | `auditService` co-writes inside the mutation transaction; `audit_logs` is client-denied. |
| Meeting/exam status transitions | API / Backend | Database / Storage | Domain services own the claim + terminal state; no client path exists (`firestore.rules` deny-all). |
| Results viewing | API / Backend | Browser / Client | Existing admin branches serve all exams/submissions; the client only renders and filters. |
| Acting-as indicator | Browser / Client (Flutter) | — | Persistent UI state (`actingAsProvider`); no authority. |
| Audit attribution display | Browser / Client (Flutter) | API / Backend | Server projects `on_behalf_of`; the audit screen formats it. |

## Standard Stack

### Core (existing only — nothing is added)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| express | 5.3.0 | Route app + middleware chain | Already the single server [VERIFIED: functions/package.json:15]. Express 5 forwards rejected promises from async middleware to `next(err)` [CITED: expressjs.com/en/5x/guide/error-handling/]. |
| firebase-admin | 14.5.1 | Firestore transactions, Admin SDK writes | Existing privileged-write path [VERIFIED: functions/package.json:16]. |
| firebase-functions | 7.4.0 | Gen 2 `onRequest(app)` | Existing deployment unit [VERIFIED: functions/package.json:17]. |
| firebase-tools (via npx) | 15.37.0 | Emulator suite + rules harness | Verified on this machine this session. |
| Flutter SDK | 3.50.1 | Client UI | `/home/oncehuman/flutter-350/bin/flutter` reports `Flutter 3.50.1` this session. |
| flutter_riverpod | 3.5.0 | Acting-as / caller state | Existing state pattern [VERIFIED: app/pubspec.yaml:21]. |
| cloud_firestore | 7.2.0 | Rules-gated direct reads (teacher roster only) | Existing dependency [VERIFIED: app/pubspec.yaml:24]. |
| http | 1.6.0 | `ApiClient` transport | Existing single HTTP path [VERIFIED: app/pubspec.yaml:29]. |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| Material 3 `DropdownMenu<T>` | bundled | Searchable single-select teacher picker (`enableFilter: true`, keyboard traversal) | Acting-as picker [CITED: api.flutter.dev/flutter/material/DropdownMenu-class.html] |
| Material 3 `SearchAnchor` / `SearchAnchor.bar` | bundled | Alternative picker when the view should open as a full search route | Only if the teacher list outgrows a dropdown |
| Material 3 `Banner` / `MaterialBanner`, `TabBar`, `SegmentedButton`, `Chip` | bundled | Persistent acting-as strip, section switches, status chips | All on-behalf surfaces |
| Existing `ErrorBanner` / `AppTheme` / `AdminToolTile` | repo | Error and navigation presentation | Reuse; no parallel widgets |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Dedicated admin on-behalf screens using API reads | Repointing `teacherUidProvider` and reusing the teacher screens | **Rejected:** the teacher roster reads `classes` directly, and `firestore.rules:49-50` allows only the class teacher or enrolled students — an admin acting as a teacher would be denied. Direct-read screens cannot be reused under acting-as. |
| `teacher_id` in the request body (validated) | New `on_behalf_of` header/claim | A body target is the established pattern (`api_client.dart` forbids `uid`/`role` but not `teacher_id` [VERIFIED: api_client.dart:32-40]); headers would bypass the one JSON contract. |
| New `/admin/on-behalf/*` routes | Extending `/teacher/*` so admin passes `teacher_id` | Teacher routes are also the teacher's own surface; adding admin-only semantics there widens the blast radius and complicates `requirePermission`. Admin routes keep the guard explicit. |
| Deriving `on_behalf_of` from the subject for status actions | Trusting the picker's `teacher_id` | A stale picker could attribute A's action to B. Subject-derived attribution is always truthful. |
| Display-only `on_behalf_of` | New audit filter + composite index | Filtering is not required by BHLF-04 and would add `AUDIT_FILTER_SHAPES`, an index and the index-coverage test. Defer. |

**Installation:**
```bash
# None. Phase 7 adds no npm and no Flutter package.
```

## Package Legitimacy Audit

No external packages are installed in this phase. The package legitimacy gate is not applicable: Phase 7 adds only in-repo modules (middleware, routes, services, constants), Firestore document fields, and Material widgets already bundled with Flutter 3.50.1. All existing dependency pins remain unchanged.

## Architecture Patterns

### System Architecture Diagram

```
Admin Flutter UI (untrusted)
  OnBehalfScreen [teacher picker + persistent "Acting as <teacher>" banner]
  ResultsScreen  [class/exam filters, read-only]
      │  Bearer admin ID token; body carries teacher_id (target only)
      ▼
authenticate ── verifyIdToken ──► req.user = {uid, role}
      ▼
app.use('/admin', requireRole(['admin']), authorizePrivileged)
      ▼
resolveActionContext(req, teacher_id)
  ├─ role teacher: teacherUid = caller.uid, override = false
  └─ role admin:   read users/{teacher_id}; must exist and be a teacher
                   → {actorUid: admin, actorRole: 'admin', teacherUid, override: true}
      ▼
admin on-behalf route
  ├─ meetingService.createMeeting(ctx, body)   → class.teacher_id must equal ctx.teacherUid
  ├─ meetingService.setStatus(meetingId, s, ctx) → claim → audit(meeting.status) → notify
  ├─ examService.createExam(ctx, body)          → class.teacher_id must equal ctx.teacherUid
  ├─ examService.publishExam(examId, ctx)       → claim → audit(exam.publish) → notify
  └─ examService.closeExam(examId, ctx)         → claim → audit(exam.close) → no student push
      ▼
Firestore transaction  { domain write + audit_logs entry(on_behalf_of = ctx.teacherUid) }
      ▼
post-commit only: notificationService (FCM + notification_events)
      ▼
JSON response (no room secret in lists, no answer key)
```

### Recommended Project Structure

```
functions/src/
├── middleware.js                 # + resolveActionContext (+ injectable target reader)
├── constants/
│   ├── auditActions.js           # + MEETING_CREATE/STATUS, EXAM_CREATE/PUBLISH/CLOSE
│   └── examStatus.js             # (optional) canonical draft/published/closed
├── routes/
│   └── adminRoutes.js            # + /on-behalf/meetings, /on-behalf/exams, results helpers
├── services/
│   ├── auditService.js           # + SUMMARY_KEYS rows + projectEntry(on_behalf_of)
│   ├── meetingService.js         # ctx-aware create/status; claim + audit; post-commit notify
│   └── examService.js            # ctx-aware create/publish; new closeExam; audit claims
app/lib/
├── features/admin/
│   ├── on_behalf_screen.dart     # picker + banner + meetings/exams/results tabs
│   ├── acting_as_provider.dart   # selected TeacherPermission (in-memory)
│   └── admin_read_providers.dart # + AuditActionCodes entries + AuditEntry.onBehalfOf
└── shared/widgets/              # ActingAsBanner (or local to features/admin)
```

### Pattern 1: Action context (actor ≠ subject)

**What:** Services receive an immutable `{actorUid, actorRole, teacherUid, override}` instead of a bare uid.
**When to use:** Every mutating meeting/exam route an admin can perform on behalf, and the teacher's own routes (built with `override: false`).
**Why:** `createMeeting` and `createExam` compare the passed uid to `class.teacher_id` (`meetingService.js:95-97`, `examService.js:426-428`). Passing the admin uid fails; passing an unchecked body id turns the admin token into an impersonation primitive.

```js
// functions/src/middleware.js (add alongside authorizePrivileged/requirePermission)
let targetProfileReader = null;
function __setTargetProfileReader(reader) { targetProfileReader = reader; }
function __resetTargetProfileReader() { targetProfileReader = null; }

function defaultTargetProfileReader(uid) {
  const { getDocument } = require('./services/firestoreService');
  return getDocument('users', uid);
}

async function resolveActionContext(req, requestedTeacherId) {
  const caller = req.caller;
  if (!caller) throw new ApiError('FORBIDDEN', 403, 'caller context missing');

  if (caller.role === 'teacher') {
    if (requestedTeacherId && requestedTeacherId !== caller.uid) {
      throw new ApiError('FORBIDDEN', 403, 'teachers may only act as themselves');
    }
    return { actorUid: caller.uid, actorRole: 'teacher', teacherUid: caller.uid, override: false };
  }
  if (caller.role !== 'admin') {
    throw new ApiError('FORBIDDEN', 403, 'insufficient role');
  }
  if (typeof requestedTeacherId !== 'string' || requestedTeacherId.length === 0) {
    throw new ApiError('INVALID_TEACHER_ID', 422, 'teacher_id is required for on-behalf actions');
  }
  const reader = targetProfileReader ?? defaultTargetProfileReader;
  const target = await reader(requestedTeacherId);
  if (!target || target.role !== 'teacher') {
    throw new ApiError('INVALID_TEACHER_ID', 422, 'target is not a teacher');
  }
  // Admin bypasses the TARGET's permission flags (they are never read here);
  // the action is attributed in the audit log instead.
  return { actorUid: caller.uid, actorRole: 'admin', teacherUid: requestedTeacherId, override: true };
}
```

### Pattern 2: The target must own the subject (coherence invariant)

**What:** For create actions, require `class.teacher_id === ctx.teacherUid`. For subject actions, derive the subject owner and reject a mismatching body target.
**When to use:** Every on-behalf mutation.
**Why:** Otherwise the created exam/meeting is owned by a teacher who does not own its class, or an action on T's exam is audited as U's. The roadmap goal explicitly requires coherent ownership.

```js
// createMeeting / createExam inside the transaction
const classDoc = classSnap.data();
if (classDoc?.teacher_id !== ctx.teacherUid) {
  throw new ApiError('CLASS_TEACHER_MISMATCH', 409,
    'the selected teacher does not own this class');
}
// meeting/ exam document
{ ...fields, teacher_id: ctx.teacherUid }   // never ctx.actorUid

// status/publish/close: owner comes from the subject
const owner = exam.teacher_id;
if (ctx.teacherUid !== owner) {
  throw new ApiError('TARGET_MISMATCH', 409, 'the selected teacher does not own this exam');
}
const onBehalfOf = ctx.actorRole === 'admin' ? owner : null;
```

### Pattern 3: Claim state → audit → notify (exactly-once)

**What:** Inside one transaction: read the subject, validate, compute the transition; if it changes, write the new state and the audit entry; return `claimed`. After commit, only the winner notifies.
**When to use:** `meeting.status`, `exam.publish`, `exam.close` (and any future transition).
**Why:** Firestore retries the transaction callback on contention but commits once, so a co-written audit row is exactly-once [CITED: firebase.google.com/docs/firestore/manage-data/transactions]. FCM must stay outside the retried callback. `publishExam` already implements this shape (`examService.js:450-482`); `setStatus` does not and re-notifies on every call (`meetingService.js:256-266`), which Phase 7 should fix while adding audit.

```js
const claim = await firestore.runTransaction(async (tx) => {
  const snap = await tx.get(ref);
  if (!snap.exists) throw new ApiError('NOT_FOUND', 404, 'exam not found');
  const exam = snap.data();
  if (ctx.teacherUid !== exam.teacher_id) throw new ApiError('TARGET_MISMATCH', 409, '...');
  if (exam.status === 'closed') return { claimed: false, classId: exam.class_id };
  if (exam.status !== 'published') throw new ApiError('INVALID_STATUS', 409, 'only a published exam can be closed');
  // Phase 7 guard until Phase 8 continuity:
  if (isWithinWindow(nowMillis(), toMillis(exam.start_time), exam.duration_minutes)) {
    throw new ApiError('EXAM_WINDOW_ACTIVE', 409, 'exam is in progress; continuity is required to close it');
  }
  tx.update(ref, { status: 'closed', closed_at: FieldValue.serverTimestamp() });
  recordWithin(tx, firestore, buildEntry({
    actor: actorFrom(ctx),
    action: AUDIT_ACTIONS.EXAM_CLOSE,
    targetType: 'exam',
    targetId: examId,
    summary: { status: 'closed' },
    outcome: 'success',
    onBehalfOf: onBehalfOf(ctx, exam.teacher_id),
  }));
  return { claimed: true, classId: exam.class_id };
});
// post-commit: no student push on close (they may be mid-attempt); optional admin UI refresh
```

### Pattern 4: Audit attribution must survive the read projection

**What:** Add `on_behalf_of` to `projectEntry`, the Dart `AuditEntry`, the row text and the accessibility label.
**When to use:** Phase 7 is the first phase that writes a non-null `on_behalf_of`, so this is the first time it matters.
**Why:** Today the field exists only in Firestore; neither the API nor the app can show it (see Pitfall 1).

```js
// auditService.projectEntry — add one field
on_behalf_of: data.on_behalf_of ?? null,
```
```dart
// admin_read_providers.AuditEntry
final String? onBehalfOf;
// ... fromJson: onBehalfOf: text(json['on_behalf_of'])
// semanticsLabel: '... ${onBehalfOf == null ? '' : 'on behalf of $onBehalfOf, '}...'
```

### Anti-Patterns to Avoid

- **Passing `req.user.uid` into a teacher service from an admin route:** ownership checks fail, or the subject is owned by an admin. Always build the context.
- **Trusting `teacher_id` from the body for status/publish/close:** derive it from the subject and reject a mismatch.
- **Repointing `teacherUidProvider` to the target teacher to reuse teacher screens:** direct `classes` reads are rules-gated to the actual teacher/students (`firestore.rules:49-50`) and will be denied for the admin.
- **Auditing after the mutation (`await mutation(); await audit()`):** a crash loses the entry and a retry duplicates it. Co-write inside the transaction.
- **Adding an audit action without `SUMMARY_KEYS`:** `buildEntry` throws before anything is written (`auditService.js:124-144`).
- **Closing an exam while its window is active:** `saveDraft`/`submitExam` 404 on any non-`published` status today (`examService.js:199,287`), silently voiding in-progress attempts.
- **Gating admin controls on `callerProvider.canScheduleClasses`:** admins carry no teacher permission flags, so the control renders disabled even though the server bypasses.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Teacher picker | A custom searchable list | Material 3 `DropdownMenu(enableFilter: true)` or `SearchAnchor` | Keyboard traversal, filtering and focus handling are built in [CITED: api.flutter.dev/flutter/material/DropdownMenu-class.html] |
| Audit storage/validation | A second log collection or ad-hoc `console.log` | Existing `auditService.buildEntry` + `recordWithin` | Schema, per-action whitelist, expiry and deny-all rules already exist |
| Teacher list for the picker | A new endpoint | Existing `GET /api/admin/teachers` (`adminRoutes.js:538-556`) via `teacherPermissionsProvider` | Already returns uid/email/name/permissions sorted by email |
| Results discovery | A new submissions scan | Existing admin branches of `/teacher/exams` and `/teacher/exams/:id/submissions` | Admin already passes both mounts and ownership checks |
| Class list for the forms | Direct Firestore reads | `GET /api/admin/classes` (`adminRoutes.js:333-339`) | Rules deny an admin acting-as direct class reads |
| Stale-token retry | A second refresh/retry mechanism | `withStaleTokenRetry` (`caller_provider.dart:32-54`) | One bounded refresh+retry contract already wired into every write flow |
| Idempotent transition | New locking scheme | The claim pattern in `publishExam` (`examService.js:454-472`) | Proven in this codebase; transaction retries commit once |
| Status chips / banners | New design-system widgets | Existing `Chip`, `MaterialBanner`/`Banner`, `AppTheme`, `AdminToolTile` | Phase 6 UI contract fixes the palette/typography; no new tokens |

**Key insight:** every mechanism Phase 7 needs already exists in the repo; the work is wiring the context through, adding audit call sites, and extending the projection/UI. A new abstraction (a separate "impersonation service", a new log collection, a new picker package) adds a second source of truth without adding authority.

## Common Pitfalls

### Pitfall 1: `on_behalf_of` is invisible to admins
**What goes wrong:** On-behalf entries are stored, but the audit API projection and the Flutter model drop the field; the admin can never verify BHLF-04.
**Why it happens:** `projectEntry` was written before any non-null `on_behalf_of` existed, and the Dart model mirrors only projected fields.
**How to avoid:** Extend `projectEntry` (`auditService.js:322-336`), `PROJECTION_KEYS` (`functions/test/audit-query.test.js:27-38`), `AuditEntry` (`admin_read_providers.dart:231-293`), the audit row and `semanticsLabel`, plus a widget test asserting the teacher uid is rendered.
**Warning signs:** An audit document in the emulator has `on_behalf_of`, but `GET /api/admin/audit` returns no such key.

### Pitfall 2: A new audit action throws at runtime
**What goes wrong:** `buildEntry` throws `INVALID_AUDIT_ACTION` or `UNSAFE_AUDIT_SUMMARY` on the first on-behalf action, turning a successful mutation into a 500 (or, inside a transaction, aborting it).
**Why it happens:** The action constant, the `SUMMARY_KEYS` row and the Dart mirror live in three places.
**How to avoid:** Change `auditActions.js`, `auditService.js` `SUMMARY_KEYS` and `admin_read_providers.AuditActionCodes` in one task; unit-test one entry per new action.
**Warning signs:** Unit tests construct the action string by hand instead of importing the constant.

### Pitfall 3: Ownership split-brain
**What goes wrong:** The created meeting/exam has `teacher_id` = the picked teacher, but its class belongs to another teacher. The class owner cannot publish/see it; the picked teacher cannot manage the class.
**Why it happens:** Admin override is implemented as "skip the class check" rather than "the target must own the class".
**How to avoid:** Enforce `class.teacher_id === ctx.teacherUid` for create; filter the class picker to the selected teacher's classes.
**Warning signs:** New documents whose `teacher_id` differs from `classes/{class_id}.teacher_id`.

### Pitfall 4: Attribution from the request body
**What goes wrong:** Admin picks T, then ends U's meeting; the audit claims T acted for U's meeting (or the reverse).
**Why it happens:** The picker value is convenient and the subject's owner is one read away.
**How to avoid:** Derive `on_behalf_of` from the subject for status actions; reject `teacher_id` mismatch with 409 `TARGET_MISMATCH`.
**Warning signs:** An audit entry whose `target_id` subject has a different `teacher_id` than `on_behalf_of`.

### Pitfall 5: Duplicate audit rows or pushes on retry
**What goes wrong:** A repeated PATCH re-notifies and writes a second audit row; a transaction retry duplicates FCM.
**Why it happens:** `setStatus` currently writes and notifies unconditionally (`meetingService.js:256-266`), and side effects placed inside the retried callback re-run.
**How to avoid:** Claim pattern (Pattern 3): audit only when the state changed, notify only for the winner. Test with a forced retry (the fake Firestore already emulates a callback re-run in `adminRoutes.test.js`).
**Warning signs:** Two `meeting.status` rows for one click; two pushes after a contention test.

### Pitfall 6: Admin UI disabled by teacher permission flags
**What goes wrong:** On-behalf controls render disabled because `callerProvider.value?.canScheduleClasses` is false for admins.
**Why it happens:** Existing teacher screens gate on flags without checking role (`meetings_screen.dart:403-404`, `exam_builder_screen.dart:751`).
**How to avoid:** In admin surfaces gate on `caller.role == 'admin' || canX`; never read the target teacher's flags. Widget-test an admin with an empty permission map.
**Warning signs:** An admin can call the route via curl but the button is disabled.

### Pitfall 7: Closing an exam voids in-progress attempts
**What goes wrong:** A student mid-attempt gets 404 on autosave/submit after close.
**Why it happens:** `closed` is a new non-`published` status and the student path gates on `published` exactly.
**How to avoid:** Phase 7: allow close only outside the active window (`isWithinWindow`, `utils/time.js:34-37`), or pull the minimal `closed` acceptance in `saveDraft`/`submitExam` forward. Phase 8 owns full continuity. Test: publish → start → close attempt expectations documented.
**Warning signs:** `submissions` stops growing while `exam_drafts` exist for a closed exam.

### Pitfall 8: Test-seam mismatch between domain provider and audit writer
**What goes wrong:** `meetingService`/`examService` unit tests inject their own `firestoreProvider`, but `auditService.runAuditedTransaction` uses `firestoreService.db()`; the audit path reaches an unconfigured Admin SDK and the test hangs or throws.
**Why it happens:** Two independent injectable seams.
**How to avoid:** In domain services use the domain `firestoreProvider()` for both the transaction and `recordWithin(tx, firestore, entry)` (it accepts the handle), or set both providers in tests. Follow the existing `__set*Provider`/`__reset*` pattern.
**Warning signs:** A new unit test passes with the audit disabled and fails once the audit write is added.

### Pitfall 9: Admin lists cannot be filtered by teacher
**What goes wrong:** The on-behalf screen cannot group meetings/exams by the selected teacher because the metadata projections omit `teacher_id`.
**Why it happens:** The projections were built for owner-scoped teacher lists (`meetingService.js:169-177`, `examService.js:101-111`).
**How to avoid:** Add `teacher_id` to both metadata projections (non-secret) or add admin-scoped filtered list routes; update the Flutter models accordingly.
**Warning signs:** Every admin row shows the same teacher (or none).

### Pitfall 10: Secrets or PII in the audit summary
**What goes wrong:** A summary records the Jitsi room name, question text, an answer key, a token or a grade.
**Why it happens:** Logging the whole document is easiest.
**How to avoid:** Keep the per-action whitelist minimal: `meeting.create {class_id}`, `meeting.status {status}`, `exam.create {class_id}`, `exam.publish {status}`, `exam.close {status}`. `target_id` carries the subject id; `on_behalf_of` carries the teacher uid. `actor_label` (email) is the only PII and is pre-existing.
**Warning signs:** A `SUMMARY_KEYS` row containing `room`, `questions`, `answers`, `marks` or `token`.

### Pitfall 11: Dart constant drift
**What goes wrong:** The audit filter dropdown and any status chips lack the new codes/statuses.
**Why it happens:** Node and Dart constants are mirrored by hand.
**How to avoid:** Update `AuditActionCodes` (`admin_read_providers.dart:87-111`) in the same task; a Dart test asserts the new codes are in `AuditActionCodes.all`.
**Warning signs:** `grep meeting.create app/lib` returns nothing.

## Code Examples

### Building the on-behalf audit entry (meeting create)

```js
const { AUDIT_ACTIONS } = require('../constants/auditActions');
const { buildEntry, recordWithin } = require('./auditService');

function actorFrom(ctx) {
  // The fresh caller profile is the only actor source; never the request body.
  return { uid: ctx.actorUid, role: ctx.actorRole, email: ctx.actorEmail ?? null };
}

function onBehalfOf(ctx, subjectOwner) {
  return ctx.actorRole === 'admin' && ctx.actorUid !== subjectOwner ? subjectOwner : null;
}

// inside the meeting-create transaction
recordWithin(tx, firestore, buildEntry({
  actor: actorFrom(ctx),
  action: AUDIT_ACTIONS.MEETING_CREATE,
  targetType: 'meeting',
  targetId: meetingId,
  summary: { class_id: classId },          // no room name, no title
  outcome: 'success',
  onBehalfOf: onBehalfOf(ctx, classDoc.teacher_id),
}));
```

### Context-aware ownership checks

```js
// meetingService.createMeeting(ctx, input)
if (classSnap.data()?.teacher_id !== ctx.teacherUid) {
  throw new ApiError('CLASS_TEACHER_MISMATCH', 409, 'the selected teacher does not own this class');
}
// ... meeting.teacher_id = ctx.teacherUid

// examService.createExam(ctx, input) — same class check
// examService.publishExam / closeExam
assertTeacherOwner(exam, { uid: ctx.actorUid, role: ctx.actorRole }); // existing admin branch
if (ctx.teacherUid !== exam.teacher_id) throw new ApiError('TARGET_MISMATCH', 409, '...');
```

### Teacher route builds a self-context (no behavior change)

```js
// teacherRoutes.js
const ctx = await resolveActionContext(req, null); // teacher → self, override false
const meeting = await createMeeting(ctx, req.body ?? {});
```

### Flutter acting-as provider and banner

```dart
// features/admin/acting_as_provider.dart
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'admin_read_providers.dart' show TeacherPermission;

class ActingAsNotifier extends Notifier<TeacherPermission?> {
  @override
  TeacherPermission? build() => null;
  void select(TeacherPermission teacher) => state = teacher;
  void clear() => state = null;
}

final NotifierProvider<ActingAsNotifier, TeacherPermission?> actingAsProvider =
    NotifierProvider<ActingAsNotifier, TeacherPermission?>(ActingAsNotifier.new);

// Persistent indicator on every on-behalf surface
class ActingAsBanner extends ConsumerWidget {
  const ActingAsBanner({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final teacher = ref.watch(actingAsProvider);
    if (teacher == null) return const SizedBox.shrink();
    return Semantics(
      liveRegion: true,
      label: 'Acting as ${teacher.displayName}',
      child: MaterialBanner(
        backgroundColor: const Color(0xFFE8F0FE),
        leading: const Icon(Icons.supervisor_account_outlined),
        content: Text('Acting as ${teacher.displayName}'),
        actions: <Widget>[
          TextButton(
            onPressed: () => ref.read(actingAsProvider.notifier).clear(),
            child: const Text('Exit'),
          ),
        ],
      ),
    );
  }
}
```

### Admin results read (existing routes, no new authority)

```dart
// Admin branch returns EVERY exam; class filtering is client-side.
final exams = await api.getJson('teacher/exams');
final rows  = await api.getJson('teacher/exams/$examId/submissions');
// Render the same four fields the teacher results screen reads
// (student_id, marks_obtained, submitted_at, auto_submitted).
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Service takes `teacherUid` and compares to `class.teacher_id` | Service takes an action context `{actorUid, actorRole, teacherUid, override}` | Phase 7 | One signature serves teacher self-service and admin on-behalf without widening ownership checks |
| Admin override = "skip the owner check" | Override changes *who may act*, never *what is valid*; target must own the subject | Phase 7 | No split-brain ownership |
| `on_behalf_of` stored but not projected | Projected to the admin audit UI | Phase 7 | BHLF-04 is observable |
| Status mutation + unconditional notify | Claim state, co-write audit, notify the winner | Phase 7 (publish already does) | Exactly-once audit/push |
| Exam lifecycle `draft → published` | `draft → published → closed` | Phase 7 (continuity in Phase 8) | Phase 8 builds on the value |

**Deprecated/outdated:**
- Passing a bare uid into `createMeeting`/`createExam` from any new route: every privileged route should build a context.
- Treating `req.user.role === 'admin'` as sufficient for on-behalf attribution without a target: the target is required and validated.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | The admin audit viewer should display `on_behalf_of` (not only store it) | Pitfalls 1, Pattern 4 | Extra small scope; BHLF-04 stays unverifiable if omitted |
| A2 | The selected teacher must own the class/subject in Phase 7 (cross-ownership waits for Phase 9) | Pattern 2, Pitfall 3 | Admin cannot create for an arbitrary class until reassignment exists; avoids split-brain |
| A3 | Closing an exam while its window is active is blocked until Phase 8 continuity | Pattern 3, Pitfall 7 | Emergency mid-exam close unavailable in Phase 7; alternative is pulling minimal `closed` acceptance forward |
| A4 | Only admin on-behalf mutations are audited in Phase 7; ordinary teacher self-actions keep their current behavior | Open Questions | If the planner prefers a complete trail, audit `on_behalf_of: null` for teacher actions too (more writes, more test churn) |
| A5 | `closed_by` is optional; if stored it records the actor, while `teacher_id` remains the ownership field | Open Questions | A strict reading of "never silently attribute to the admin" might prefer omitting it |
| A6 | Audit filters need not include `on_behalf_of` in this phase | Standard Stack / Open Questions | Admins cannot filter by target teacher; display still works |

## Open Questions (RESOLVED)

All five questions below are RESOLVED for Phase 7 planning (revision 2026-12-12); the plan set implements each resolution and 07-CONTEXT.md records the same decisions.

1. **Audit teacher self-actions too?**
   - What we know: Phase 6 audited privileged admin mutations; BHLF-04 requires on-behalf entries.
   - What's unclear: whether the same service path should write `on_behalf_of: null` entries for teacher self-service.
   - **RESOLVED:** audit only when `ctx.actorRole === 'admin'` in Phase 7 (tight scope, fewer writes); the helper already accepts a null attribution if a later phase widens it.

2. **Close semantics vs. in-progress attempts**
   - What we know: `closed` breaks `saveDraft`/`submitExam` today; Phase 8 owns continuity.
   - What's unclear: whether Phase 7 should block in-window close or accept `closed` in the student path now.
   - **RESOLVED:** block in-window close with 409 `EXAM_WINDOW_ACTIVE` in Phase 7 (07-02); Phase 8 relaxes it with attempt continuity. The restriction is documented in the UI copy.

3. **`closed_by` field**
   - What we know: `closed_at` is needed; `teacher_id` stays the owner.
   - What's unclear: whether storing the admin uid as `closed_by` reads as attributing ownership to the admin.
   - **RESOLVED:** store `closed_at` only (07-02), and rely on the audit entry for actor/target; add `closed_by` later only if a screen needs it.

4. **Reuse vs. new admin screens**
   - What we know: teacher screens gate on flags and some direct reads are rules-denied for admins.
   - What's unclear: how much of the meeting/exam form can be shared without destabilizing the 166-test Flutter suite.
   - **RESOLVED:** new admin screens plus shared composer widgets (`MeetingComposer`, `ExamComposer`) reused by the teacher screens, which must keep their exact keys (07-04).

5. **`on_behalf_of` audit filter**
   - What we know: filtering needs `AUDIT_FILTER_SHAPES`, a composite index and the index-coverage test.
   - **RESOLVED:** defer the filter; display-only satisfies BHLF-04 (07-03).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js (host) | Functions unit tests | ✓ | 26.10.0 | `functions/package.json` declares `"node": "24"` [VERIFIED: functions/package.json:6-8]; tests run on the host version, deploy uses the declared runtime |
| npm | Install/test | ✓ | 12.1.0 | — |
| Flutter SDK | App tests/build | ✓ | 3.50.1 (`/home/oncehuman/flutter-350/bin/flutter`) | — |
| firebase-tools | Emulator suite, rules harness | ✓ | 15.37.0 (via npx) | — |
| Java | Android builds (not this phase) | ✓ | OpenJDK 27 | — |
| gcloud CLI | TTL deployment (Phase 6 carry-over) | ✗ | — | Documented operator step in `docs/BUILD.md`; not needed for Phase 7 code |
| Real Firebase credentials | Live deploy | ✗ | — | Emulator suite on `demo-educonnect` |

**Missing dependencies with no fallback:** none blocking Phase 7.

**Missing dependencies with fallback:** gcloud (TTL deploy is deferred operator UAT); real credentials (emulator suite).

## Security Domain

`security_enforcement` is enabled (`security_asvs_level: 1`), so this phase re-states its controls even though it adds no new collection.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes | Firebase ID token via existing `authenticate`; no new credential path |
| V3 Session Management | yes | Token lifetime unchanged; `authorizePrivileged` re-reads the profile; the client's `withStaleTokenRetry` is the only refresh |
| V4 Access Control | yes | `requireRole(['admin'])` at mount; `resolveActionContext` validates the target; services enforce subject ownership; admin override never skips existence/role checks |
| V5 Input Validation | yes | Manual field-by-field validators returning typed `ApiError`s (existing style): `teacher_id` must be a string naming an existing teacher; status values come from server whitelists; no body field decides an actor, permission or status |
| V6 Cryptography | no | No new crypto. Room names stay server-generated (`utils/roomName.js`); no hand-rolled primitives |

### Known Threat Patterns for Flutter + Express + Firestore

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Confused deputy (admin token used as unchecked impersonation) | Elevation of Privilege | Explicit context; validate target role/existence; write ownership to the subject; audit both identities |
| Target spoofing via body `teacher_id` | Tampering | Derive the owner from the subject for status actions; reject mismatches with 409 |
| Silent attribution (admin action appears as the teacher's) | Repudiation | `actor_uid` from the fresh caller profile, `on_behalf_of` from the subject, both in the same audit entry |
| Split ownership (exam owned by non-owner of its class) | Tampering | `class.teacher_id === ctx.teacherUid` for create actions |
| Duplicate side effects on retry | Tampering / DoS | Claim inside the transaction; audit co-written; FCM post-commit only |
| Secret leakage through audit | Information Disclosure | Per-action summary whitelist; never room names, questions, keys, tokens or grades |
| In-progress exam destroyed by close | Denial of Service | Window guard in Phase 7; continuity in Phase 8 |
| Direct class read while acting as another teacher | Information Disclosure | Admin UIs use `/api/admin/classes`, never direct reads under the target uid |

## Sources

### Primary (HIGH confidence)
- This repository, read this session: `functions/src/middleware.js`, `functions/src/routes/{adminRoutes,teacherRoutes,authRoutes,meetingRoutes}.js`, `functions/src/services/{auditService,permissionService,meetingService,examService,notificationService,firestoreService}.js`, `functions/src/constants/{auditActions,permissions}.js`, `functions/src/utils/time.js`, `functions/app.js`, `functions/package.json`, `firestore.rules`, `firestore.indexes.json`, `app/pubspec.yaml`, `app/lib/core/api/api_client.dart`, `app/lib/core/permissions/{caller,caller_provider}.dart`, `app/lib/features/admin/{admin_read_providers,permissions_screen,classes_screen,overview_screen}.dart`, `app/lib/features/teacher/{meetings_screen,exam_builder_screen,results_screen,roster_screen}.dart`, `app/lib/features/dashboard/{admin_dashboard,teacher_dashboard}.dart`, `app/lib/core/routing/{app_router,section_provider}.dart`, `functions/test/{adminRoutes,audit-query,auditService,examService,authorize}.test.js`.
- `.planning/phases/07-admin-on-behalf-actions/07-CONTEXT.md`, `.planning/ROADMAP.md`, `.planning/REQUIREMENTS.md`, `.planning/research/{v1.1-SUMMARY,v1.1-ARCHITECTURE,v1.1-PITFALLS}.md`, `.planning/phases/06-permission-model-audit-foundation/{06-CONTEXT,06-RESEARCH,06-UI-SPEC}.md`.

### Secondary (MEDIUM confidence)
- Firestore transactions: the callback may run more than once under contention; writes commit atomically; keep external side effects out of the callback [CITED: firebase.google.com/docs/firestore/manage-data/transactions; firebase.google.com/docs/firestore/transaction-data-contention].
- Express 5 async middleware: rejected promises are forwarded to `next(err)`; middleware order is registration order [CITED: expressjs.com/en/5x/guide/error-handling/; expressjs.com/en/guide/writing-middleware/].
- Flutter Material 3 `DropdownMenu` and `SearchAnchor` APIs [CITED: api.flutter.dev/flutter/material/DropdownMenu-class.html; api.flutter.dev/flutter/material/SearchAnchor-class.html].

### Tertiary (LOW confidence)
- None used for a planning decision. No WebSearch-only claim is presented as fact.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — verified from `functions/package.json` and `app/pubspec.yaml`; no new package, so no six-target compatibility risk.
- Architecture: HIGH — grounded in the shipped middleware/routes/services and Phase 6 artifacts.
- Pitfalls: HIGH for the codebase-grounded ones (projection gap, summary whitelist, status gates, UI gating, test seams); MEDIUM for retry semantics (official docs + existing code pattern).

**Research date:** 2026-12-12
**Valid until:** 30 days (stable in-repo architecture; the Firebase/Flutter API facts are long-lived)
