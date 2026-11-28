---
phase: 02-cloud-functions-backend-contract
reviewed: 2026-11-25T01:55:30Z
depth: standard
files_reviewed: 13
files_reviewed_list:
  - functions/app.js
  - functions/src/routes/adminRoutes.js
  - functions/src/routes/meetingRoutes.js
  - functions/src/routes/teacherRoutes.js
  - functions/src/services/examService.js
  - functions/src/services/firestoreService.js
  - functions/src/services/meetingService.js
  - functions/src/services/notificationService.js
  - functions/test/firestoreService.test.js
  - functions/test/integration/admin.integration.test.js
  - functions/test/integration/exam-teacher.integration.test.js
  - functions/test/integration/meeting-join.integration.test.js
  - functions/test/integration/notification.integration.test.js
findings:
  critical: 1
  warning: 5
  info: 3
  total: 9
  necessity: 0
status: issues_found
---

# Phase 2: Code Review Report

**Reviewed:** 2026-11-25T01:55:30Z
**Depth:** standard
**Files Reviewed:** 13
**Status:** issues_found

## Summary

Reviewed the Phase 2 Cloud Functions backend: the single Express assembly, all four route groups in scope, the four services, and the five unit/integration test files. Cross-referenced `src/middleware.js`, `src/config/firebase.js`, `src/utils/time.js`, `src/utils/roomName.js`, `src/services/claimsService.js`, the out-of-scope-but-called routers (`authRoutes`, `studentRoutes`, `examRoutes`), `index.js`, `package.json`, `firestore.rules`, and `firestore.indexes.json` to verify call chains and contracts.

The strong parts hold up: `verifyIdToken` + mount-time `requireRole` is present on every privileged group, the meeting join path does per-class ownership/membership checks, the student exam projection is a strict field-by-field whitelist with no answer key, grading uses server-held answers and server time with a deterministic-id transaction for idempotency, room names come from `randomBytes(18)`, and all Admin SDK access uses modular subpaths with no credentials committed. Necessity reference was read; no necessity findings qualified (the defensive branches all sit on real trust boundaries), so `necessity: 0`.

Nine defects were found. One is a persistent authorization gap (DELETE user does not revoke Auth access). The most consequential remaining ones are a missing published-status gate on submission, a composite index the production Firestore does not have, and a non-atomic publish that can double-notify.

## Narrative Findings (AI reviewer)

All findings below are from direct source review of the files listed in the frontmatter, with claims verified against the called modules and configuration files noted above. No structural-findings block and no external-reviewer evidence were supplied for this phase.

## Critical Issues

### CR-01: DELETE user removes the Firestore doc but leaves the Auth account and role claims intact

**File:** `functions/src/routes/adminRoutes.js:125-136`
**Issue:** The delete handler calls only `deleteDocument('users', req.params.uid)`. It never calls the Admin SDK `getAuth().deleteUser(uid)`, so the target's Firebase Auth account, password, and custom `role` claim survive. Authorization everywhere reads the role from the *verified ID token* (`src/middleware.js:29-30`), and no endpoint checks that a `users` doc exists (`getJoinInfo`, `createExam`, `createMeeting`, `submitExam`, `getExamForStudent` all key off token uid/role plus class membership). Consequence: an admin "deletes" a compromised user, the user keeps full API access for the life of the current token and can simply sign in again to mint fresh role-bearing tokens. The integration test at `functions/test/integration/admin.integration.test.js:229-240` only asserts the Firestore doc is gone, so it cannot catch this. This is a persistent authorization gap with no client-side mitigation.
**Fix:** Revoke the Auth account as part of the same operation, and fail closed if revocation fails. Prefer revoking Auth first (an orphan doc is safer than a live credential):

```js
// firestoreService.js — add a service-level helper so the handler stays thin
async function deleteAuthUser(uid) {
  await getAuth().deleteUser(uid); // throws auth/user-not-found if already gone
}

// adminRoutes.js
await deleteAuthUser(req.params.uid);
await deleteDocument('users', req.params.uid);
res.status(200).json({ uid: req.params.uid, deleted: true });
```

Wrap the sequence so a Firestore failure after Auth deletion does not return a misleading success, and extend the integration test to assert `getAuth().getUser(uid)` rejects with `auth/user-not-found` after DELETE.

## Warnings

### WR-01: `submitExam` never checks `exam.status === 'published'`

**File:** `functions/src/services/examService.js:140-162`
**Issue:** The read path explicitly hides drafts (`exam.status !== 'published'` → 404 at lines 107-110), but the write/grade path reads the exam inside the transaction and validates existence, enrollment, and the time window — then grades and writes a submission without ever checking status. Any enrolled student who learns a draft exam's ID can submit answers and receive a server-computed grade (and a saved `submissions` doc) before the teacher publishes, and a draft that is later revised will have stale graded submissions. This contradicts the stated "publish is the release gate" contract and the "no draft existence disclosure before publish" hardening. The hostile-body integration tests (`exam-submit.integration.test.js`) all seed `status: 'published'`, so the gap is untested.
**Fix:** Enforce status inside the transaction, using the same opaque 404 as the read path so draft existence is not disclosed:

```js
const exam = examSnap.data();
if (exam.status !== 'published') {
  throw new ApiError('NOT_FOUND', 404, 'exam not found');
}
// then enrollment + isWithinWindow checks...
```

Add an integration case seeding a draft exam and asserting a 422/404 with zero submissions written.

### WR-02: `listSubmissions` issues a composite query with no corresponding index; it fails in production

**File:** `functions/src/services/examService.js:339-343`
**Issue:** `collection('submissions').where('exam_id','==',examId).orderBy('submitted_at','desc')` combines an equality filter on one field with an ordering on another, which requires a composite Firestore index. `firestore.indexes.json` contains `"indexes": []`, so the deployed query will fail with `FAILED_PRECONDITION: The query requires an index` and the submissions endpoint will return 500 for every teacher. The emulator auto-creates indexes on the fly, which is why `exam-teacher.integration.test.js:228-269` passes — a classic emulator-only false positive.
**Fix:** Declare and deploy the index:

```json
{
  "indexes": [
    {
      "collectionGroup": "submissions",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "exam_id", "order": "ASCENDING" },
        { "fieldPath": "submitted_at", "order": "DESCENDING" }
      ]
    }
  ],
  "fieldOverrides": []
}
```

Verify against a deployed (non-emulator) project or via `firebase firestore:indexes` before shipping.

### WR-03: Publish is read-then-write-then-notify, so concurrent double-publish sends two pushes

**File:** `functions/src/services/examService.js:303-327`
**Issue:** `publishExam` does `ref.get()` → `if (status === 'published') return` → `ref.update({status:'published'})` → `notify()`. The check and the update are not atomic. Two concurrent publish requests (a double click, or a retried HTTP request) can both read `draft`, both update, and both call the notifier. The comment at lines 301-302 claims "Re-publishing is a no-op so a double click cannot send the class two pushes" — that is only true for *sequential* re-publish, not concurrent delivery. Firestore `update()` has no field-value precondition, so both writes succeed. The notification is the externally visible side effect and cannot be recalled.
**Fix:** Make the status claim atomic and notify only the caller that won the claim:

```js
const claimed = await db.runTransaction(async (tx) => {
  const fresh = await tx.get(ref);
  if (!fresh.exists) throw new ApiError('NOT_FOUND', 404, 'exam not found');
  if (fresh.data().status === 'published') return false;
  tx.update(ref, { status: 'published' });
  return true;
});
if (!claimed) return { exam_id: examId, status: 'published' };
// notify only after the transaction commits
```

Keep the notification outside the transaction (as the code correctly does today); only the claim needs to be transactional.

### WR-04: Admin PATCH of `email` changes Firestore but not Firebase Auth

**File:** `functions/src/routes/adminRoutes.js:30-35,95-123`
**Issue:** `email` is in `MUTABLE_USER_FIELDS`, so `PATCH /admin/users/:uid` writes a new email to the Firestore `users` doc via `updateDocument`. The corresponding Firebase Auth account is never updated (`getAuth().updateUser` is absent everywhere). The result is two authoritative-looking emails that diverge: the user still signs in with the old Auth email while admin reads and any future email-based lookup see the new one. `createAuthUser` originally sets both to the same value (lines 58-62), so the drift is introduced solely by PATCH. The test at `admin.integration.test.js:190-203` asserts only the Firestore side and therefore blesses the inconsistency.
**Fix:** Pick one owner for email. Either mirror the write:

```js
// add updateAuthUser(uid, { email }) to firestoreService
if (patch.email !== undefined) {
  await updateAuthUser(req.params.uid, { email: patch.email });
}
await updateDocument('users', req.params.uid, patch);
```

or remove `email` from `MUTABLE_USER_FIELDS` so it is immutable via this route and email changes go through the Auth-side flow. Also validate `patch.email` is a string before writing.

### WR-05: Two of the three dead-token codes never match Admin SDK errors, and a real dead-token code is missed

**File:** `functions/src/services/notificationService.js:12-16,39-44`
**Issue:** `DEAD_TOKEN_CODES` contains `'UNREGISTERED'` and `'INVALID_ARGUMENT'` (uppercase/underscore), and `isDeadTokenError` matches them by substring of `error.code`. Verified against the installed SDK (`firebase-admin/lib/messaging/error.js:283-290`): `FirebaseMessagingError.code` is always `messaging/<lowercase-hyphen>`, e.g. `messaging/registration-token-not-registered`, `messaging/invalid-registration-token`, `messaging/invalid-argument`. Neither uppercase literal can ever appear in `error.code`, so those two entries are inert. More importantly, `messaging/invalid-registration-token` — a genuinely dead/malformed token — is never pruned, so it is re-sent on every future fan-out and burns FCM quota. The substring match for `INVALID_ARGUMENT` would also be over-broad if it ever matched: FCM v1 `messaging/invalid-argument` is a message-shape error, not a dead device. Only the exact `messaging/registration-token-not-registered` case works (and only because it is listed verbatim).
**Fix:** Use the actual SDK codes with exact matching:

```js
const DEAD_TOKEN_CODES = Object.freeze([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

function isDeadTokenError(error) {
  const code = typeof error?.code === 'string' ? error.code : '';
  return DEAD_TOKEN_CODES.includes(code);
}
```

Add a unit case asserting `messaging/invalid-registration-token` is pruned and `messaging/quota-exceeded` / `messaging/invalid-argument` are not.

## Info

### IN-01: The injected clock seam is bypassed by the exam read path and by `serverTime`

**File:** `functions/src/services/examService.js:93,118`
**Issue:** `submitExam` correctly uses `nowProvider()` (line 138), but `projectExam` uses `nowMillis()` directly for `serverTime` (line 93) and `getExamForStudent` uses `nowMillis()` directly for the start gate (line 118), even though both modules import the same helper. `__setNowProvider()` therefore cannot control those two paths. Production behavior is identical (both resolve to server time), but the seam is incomplete: the student read path and its returned `serverTime` cannot be unit-tested with a fixed clock, and a future change that swaps `nowProvider` for a different authority will silently leave these two paths behind.
**Fix:** Call `nowProvider()` in both places, so there is a single authoritative clock for the whole module.

### IN-02: A missing/invalid `examId` in the submit body produces a 500 instead of a 422

**File:** `functions/src/routes/examRoutes.js:21`, `functions/src/services/examService.js:135-137`
**Issue:** The route forwards `body.examId ?? body.exam_id` without validation. With an empty or non-object body, `examId` is `undefined`; `submitExam` builds the deterministic ID as `` `${examId}_${uid}` `` and calls `db.collection('exams').doc(undefined)`, which throws a Firestore TypeError. Since it is not an `ApiError`, `errorHandler` maps it to `500 INTERNAL` (`src/middleware.js:56-61`). A client validation error should not surface as a server error.
**Fix:** Validate at the route boundary (import `ApiError` from `../middleware`):

```js
if (typeof examId !== 'string' || examId.length === 0) {
  throw new ApiError('INVALID_EXAM_ID', 422, 'examId is required');
}
```

### IN-03: Admin user creation can leave an orphaned Auth account on partial failure

**File:** `functions/src/routes/adminRoutes.js:58-62`
**Issue:** `createAuthUser(email)` → `setRole(uid, role)` → `createUserDocument(uid, email, role)` is a three-step sequence with no compensation. If `setRole` or `createUserDocument` fails (Firestore/Auth outage), the Auth account remains: it can sign in with the password the admin chose, but has no role claim (so it is locked out of RBAC) and no `users` doc (so it is invisible to admin listing and cannot be cleaned up through the UI). This is an edge case, not a live exploit, but it accumulates unreachable accounts.
**Fix:** Wrap the post-create steps in a try/catch that calls `getAuth().deleteUser(uid)` on failure (ignoring `auth/user-not-found`), and surface the original error. Alternatively, create the Firestore doc first and treat the Auth account as the final commit step.

---

_Reviewed: 2026-11-25T01:55:30Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
