---
phase: 01-project-structure-firebase-foundation
reviewed: 2026-11-24T10:42:56Z
depth: standard
files_reviewed: 29
files_reviewed_list:
  - functions/package.json
  - functions/index.js
  - functions/test/scaffold.test.js
  - functions/.gitignore
  - functions/package-lock.json
  - firebase.json
  - .firebaserc
  - firestore.indexes.json
  - .env.example
  - .gitignore
  - firestore.rules
  - scripts/test-firestore-rules.test.js
  - scripts/setClaims.js
  - scripts/test-setClaims.test.js
  - docs/SETUP.md
  - docs/BILLING.md
  - app/pubspec.yaml
  - app/lib/main.dart
  - app/lib/firebase_options.dart
  - app/analysis_options.yaml
  - app/test/smoke_test.dart
  - app/android/app/build.gradle
  - app/ios/Runner/Info.plist
  - app/web/index.html
  - app/web/manifest.json
  - app/web/firebase-messaging-sw.js
  - app/linux/CMakeLists.txt
  - app/windows/CMakeLists.txt
  - app/macos/Runner/Info.plist
findings:
  critical: 1
  warning: 2
  info: 4
  total: 7
  necessity: 0
status: issues_found
---

# Phase 1: Code Review Report

**Reviewed:** 2026-11-24T10:42:56Z
**Depth:** standard
**Files Reviewed:** 29
**Status:** issues_found

## Summary

Reviewed all 29 Phase 1 source files (Functions skeleton, Firebase config, Firestore rules, claims bootstrap + tests, billing/setup docs, and the six-target Flutter scaffold). The four focus areas from the task largely hold up: no real credentials or populated secrets exist anywhere (`.env.example` is empty, `firebase_options.dart` is all `PLACEHOLDER_*`, `.firebaserc` uses the non-production `demo-educonnect` alias, and `setClaims.js` uses ADC only); the billing doc is honest that a budget alert is not a cap and the Cloud Run cap is Preview/delayed; the rules are fail-closed with no catch-all and deny all exam reads (answer-key protection); and the role-immutability guard is present. The claims merge is correct and non-mutating.

Adversarial tracing surfaced one real authorization bypass in the submission write rule (a signed-in user can overwrite another user's submission), a Node-runtime/engine mismatch between `package.json` and the resolved lockfile, and an open-ended `url_launcher: any` constraint that contradicts the project's own exact-pin policy. Smaller consistency items are listed as Info. The necessity reference was available and read; no necessity findings were provable from the repository, so `necessity: 0`.

## Narrative Findings (AI reviewer)

## Critical Issues

### CR-01: Submission `update` checks the post-image, allowing cross-user takeover

**File:** `firestore.rules:52-55`
**Issue:** `allow create, update: if ownsSubmission(request.resource);` uses `request.resource` (the document *after* the write) for both operations. For an `update`, `ownsSubmission()` therefore checks that the *new* document's `student_id` equals the caller's UID — it never checks the *existing* document (`resource`). Any signed-in user can take over another student's submission by issuing an update whose written data sets `student_id` to their own UID; the rule evaluates true and the write succeeds. This is an authorization bypass with data-loss/integrity impact (answer submissions are exactly the records that must remain owner-scoped), and it directly contradicts the stated "owner-scoped on write" intent. The read rule on line 53 correctly uses `resource`, so the write side is inconsistent. Note that `scripts/test-firestore-rules.test.js:67-72` *asserts the flawed combined rule is present*, so the existing guard test will not catch this. Although the file is labelled a Phase 1 draft, it must be corrected before the rules are finalized (Phase 5) or even exercised in emulator tests.
**Fix:** Split `create` from `update`, gate `update` on ownership of the existing document, and pin `student_id` to its original value:

```javascript
match /submissions/{submissionId} {
  allow read: if ownsSubmission(resource) || roleIs('admin') || roleIs('teacher');
  allow create: if ownsSubmission(request.resource);
  allow update: if ownsSubmission(resource)
                && request.resource.data.student_id == resource.data.student_id;
  allow delete: if false;
}
```

Update `scripts/test-firestore-rules.test.js:67-72` to require `ownsSubmission(resource)` on the update path and an unchanged-`student_id` condition, instead of asserting the current `create, update` combined form.

## Warnings

### WR-01: Deploy runtime pinned to Node 22 but lockfile resolves transitive deps requiring Node >= 24.12.0

**File:** `functions/package-lock.json:72-74`, `functions/package-lock.json:89-91`, `functions/package.json:6`
**Issue:** `functions/package.json` sets `"engines.node": "22"` and the docs/SETUP table pin Node 22 as the Functions runtime. But `firebase-admin` 14.5.1 depends on `@firebase/database-compat` `^2.1.4` (lockfile line 1076), which resolved to 2.1.8 and `@firebase/database` 1.1.6 — both declare `"engines": { "node": ">=24.12.0" }`. `npm install` on Node 22 will emit `EBADENGINE` warnings, and these modules are loaded when `firebase-admin` initializes (as `scripts/setClaims.js:28-29` does), so there is a real risk of runtime failure on the pinned runtime. The stack doc itself says Node 24 is valid for Gen 2 and longer-lived, so this is a resolvable inconsistency rather than an unavoidable constraint.
**Fix:** Pick one runtime and make every artifact agree. Recommended: move to Node 24 (Gen 2 only, `firebase-tools >= 14.26.0`) — change `engines.node` in `functions/package.json` to `"24"`, update the Node version in `docs/SETUP.md:22` and `docs/BILLING.md`, and re-run `npm install` under Node 24 to regenerate the lockfile cleanly. Alternatively stay on 22 but regenerate the lockfile with `@firebase/database*` versions whose engines allow 22. Add `"engine-strict=true"` in a `functions/.npmrc` so future mismatches fail fast instead of warning.

### WR-02: `url_launcher: any` violates the project's exact-pin policy and is non-reproducible

**File:** `app/pubspec.yaml:29-31`
**Issue:** `url_launcher: any` is an open-ended constraint. The same file (lines 8-9) states "Do not use an open-ended or guessed version constraint," and `docs/SETUP.md:107-108` repeats "do not hand-type stale pins or the literal `latest_version`." `any` resolves to whatever is latest at `pub get` time, so builds are not reproducible and a future release incompatible with Flutter 3.50 can be pulled in without any code change. The Phase 4 TODO comment does not justify shipping an unbounded constraint in the committed manifest.
**Fix:** Either omit the dependency until Phase 4 actually needs it, or pin the exact version resolved on a toolchain host:

```yaml
# after running `flutter pub add url_launcher` on a Flutter-equipped host, commit the resolved pin:
url_launcher: <exact-verified-version>
```

## Info

### IN-01: `cloud_firestore` pin deviates from the documented locked stack

**File:** `app/pubspec.yaml:24`
**Issue:** The implementation pins `cloud_firestore: 7.2.0`, while `AGENTS.md`/`STACK.md` lock `cloud_firestore 7.1.0` (and warn that FlutterFire packages cross-depend and should be upgraded as a set). The other FlutterFire pins match the stack (`firebase_core 5.2.0`, `firebase_auth 7.1.0`, `firebase_messaging 17.1.0`). The `jitsi_meet_flutter_sdk: 13.3.4` bump is explicitly anticipated by the stack doc; the Firestore bump is not explained. Without registry access here this cannot be proven incompatible, but the unexplained single-package drift risks cross-dependency skew.
**Fix:** Confirm 7.2.0 is a genuine 2026-11-22 registry-resolved version and that its platform-interface deps match the other FlutterFire pins; otherwise restore 7.1.0 and record any intentional upgrade in the stack doc.

### IN-02: Redundant double spread of claims in `setClaim`

**File:** `scripts/setClaims.js:34`
**Issue:** `mergeClaims(currentClaims, role)` already returns `{ ...currentClaims, role }`, so `setCustomUserClaims(uid, { ...currentClaims, ...merged })` spreads `currentClaims` twice. The result is correct but the duplication obscures the merge invariant (the whole point of the helper), and a future edit to `mergeClaims` could make the outer spread reintroduce an old claim.
**Fix:** Pass the helper result directly: `await admin.auth().setCustomUserClaims(uid, merged);`

### IN-03: Wide-open CORS default will be inherited by all Phase 2 routes

**File:** `functions/index.js:18`
**Issue:** `app.use(cors({ origin: true }))` reflects any request Origin. There are no routes in Phase 1, so nothing is exposed today, and token-based RBAC (not CORS) is the real auth boundary. Flagging only so the permissive default is a conscious decision when Phase 2 adds `requireRole` middleware and the claims endpoint.
**Fix:** Keep for now, but in Phase 2 replace `origin: true` with an explicit allowlist of the app's Hosting/VAPID origins (or confirm in a comment that authorization is entirely token-based and CORS is intentionally open).

### IN-04: Placeholder Android `compileSdkVersion 36` conflicts with documented local-notifications floor of 37

**File:** `app/android/app/build.gradle:13`
**Issue:** The scaffold sets `compileSdkVersion 36` (citing Flutter 3.50 defaults), but `STACK.md` states `flutter_local_notifications 23.0.3` — which `app/pubspec.yaml:26` pins — bumps the Android requirement to compileSdk 37 / AGP 9.1.1. If the developer follows `docs/SETUP.md` and regenerates with `flutter create` (yielding 36) and then adds the pinned local-notifications package, the Android build can fail on the SDK floor. The file is a placeholder that will be regenerated, which is why this is Info rather than a build-blocking defect.
**Fix:** When regenerating native config, set `compileSdkVersion 37` (or the version required by the resolved `flutter_local_notifications`) and verify with an Android build; reconcile the 36-vs-37 contradiction in `STACK.md`.

---

_Reviewed: 2026-11-24T10:42:56Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
