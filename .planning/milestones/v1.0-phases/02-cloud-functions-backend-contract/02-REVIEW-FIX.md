---
phase: 02-cloud-functions-backend-contract
fixed_at: 2026-11-25T02:11:45Z
review_path: /home/oncehuman/Ashish/teaching_app/.planning/phases/02-cloud-functions-backend-contract/02-REVIEW.md
iteration: 1
findings_in_scope: 6
fixed: 6
skipped: 0
status: all_fixed
---

# Phase 02: Code Review Fix Report

**Fixed at:** 2026-11-25T02:11:45Z
**Source review:** `/home/oncehuman/Ashish/teaching_app/.planning/phases/02-cloud-functions-backend-contract/02-REVIEW.md`
**Iteration:** 1

**Summary:**
- Findings in scope: 6 (CR-01, WR-01..WR-05; `fix_scope: critical_warning`)
- Fixed: 6
- Skipped: 0
- Out of scope: IN-01, IN-02, IN-03 (Info tier excluded by `critical_warning`) — left as-is in REVIEW.md.

**Verification gates (run after every fix, main checkout — no isolated worktree was used per `SEQUENTIAL=true`):**
- Unit suite: `npm --prefix functions test` — 23/23 pass (21 at baseline, grew with 2 new unit cases).
- Emulator integration suites: `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/*.test.js"` — 47/47 pass (46 at baseline, grew with 1 new integration case).
- Tier 1 (re-read each edited section) and Tier 2 (`node -c` on every edited `.js`, JSON parse on `firestore.indexes.json`) passed for all six fixes. All commits used normal `git commit` through `gsd query commit` with hooks enabled — no `--no-verify`.

## Fixed Issues

### CR-01: DELETE user removes the Firestore doc but leaves the Auth account and role claims intact

**Files modified:** `functions/src/services/firestoreService.js`, `functions/src/routes/adminRoutes.js`, `functions/test/integration/admin.integration.test.js`
**Commit:** `e824a09`
**Applied fix:** Added `deleteAuthUser(uid)` to the shared Admin SDK service and call it in the DELETE handler *before* `deleteDocument`, so the credential is revoked first and any failure propagates through `next(err)` instead of returning a misleading success. The integration test now asserts `getAuth().getUser(uid)` rejects with `auth/user-not-found` after DELETE.
**Status:** fixed: requires human verification — logic/authorization change; behavior is covered by the emulator assertion, but confirm the "Auth-first, fail-closed" ordering is the intended policy before phase verification.

### WR-01: `submitExam` never checks `exam.status === 'published'`

**Files modified:** `functions/src/services/examService.js`, `functions/test/examService.test.js`, `functions/test/integration/exam-submit.integration.test.js`
**Commit:** `f9f5098`
**Applied fix:** Inside the submission transaction, after reading the exam and before the enrollment/window checks, a non-published exam now throws the same opaque `NOT_FOUND` 404 as the read path, so a draft is indistinguishable from a missing exam and no submission is written. Added both a unit case and an emulator case with `status: 'draft'` asserting 404 and zero submissions.
**Status:** fixed: requires human verification — new authorization condition; confirm 404 (not 422) is the intended opaque response for draft submission attempts.

### WR-02: `listSubmissions` issues a composite query with no corresponding index

**Files modified:** `firestore.indexes.json`
**Commit:** `126379e`
**Applied fix:** Declared the `submissions` composite index (`exam_id ASCENDING`, `submitted_at DESCENDING`, `queryScope: COLLECTION`) matching the `listSubmissions` query; JSON parses cleanly and all emulator suites still pass.
**Status:** fixed: requires human verification — the emulator auto-creates indexes, so local gates cannot prove the production query succeeds. Confirm via `firebase firestore:indexes` / a deployed (non-emulator) project before shipping.

### WR-03: Publish is read-then-write-then-notify, so concurrent double-publish sends two pushes

**Files modified:** `functions/src/services/examService.js`, `functions/test/examService.test.js`
**Commit:** `10a6205`
**Applied fix:** Replaced the non-atomic read/update with `db.runTransaction(...)`: the fresh-snapshot ownership check and draft→published claim happen in one transaction, returning `{ claimed, classId }`. Only the winning caller notifies, and only after the transaction commits. Added a unit test proving a single status-write and a single notification across two publish calls; the existing emulator test still proves the notifier runs post-commit and a repeat publish is a no-op.
**Status:** fixed: requires human verification — concurrency semantics are not fully reproducible in the emulator; confirm with a deployed-project double-publish smoke test.

### WR-04: Admin PATCH of `email` changes Firestore but not Firebase Auth

**Files modified:** `functions/src/services/firestoreService.js`, `functions/src/routes/adminRoutes.js`, `functions/test/integration/admin.integration.test.js`
**Commit:** `5798904`
**Applied fix:** Added `updateAuthUser(uid, fields)` to the service and made the PATCH handler mirror `patch.email` to Auth before the Firestore write; non-string or empty emails are rejected with 422 before any write. The integration test now checks the Auth email matches the persisted email and that invalid email types are rejected.
**Status:** fixed: requires human verification — two-store consistency change; confirm Auth-first ordering is acceptable on a duplicate-email failure (Firestore stays untouched).

### WR-05: Two of the three dead-token codes never match Admin SDK errors, and a real dead-token code is missed

**Files modified:** `functions/src/services/notificationService.js`, `functions/test/notificationService.test.js`
**Commit:** `3b99090`
**Applied fix:** `DEAD_TOKEN_CODES` now contains only the two real `firebase-admin` 14 codes (`messaging/registration-token-not-registered`, `messaging/invalid-registration-token`) and `isDeadTokenError` uses exact `includes` matching instead of substring matching. Unit cases assert the invalid-registration-token case is pruned while `messaging/quota-exceeded` and `messaging/invalid-argument` are not.
**Status:** fixed: requires human verification — confirm the SDK code set is complete for the deployed `firebase-admin` version if more dead-token codes are added upstream.

## Skipped Issues

None — all in-scope findings were applied and committed.

---

_Fixed: 2026-11-25T02:11:45Z_
_Fixer: the agent (gsd-code-fixer)_
_Iteration: 1_
