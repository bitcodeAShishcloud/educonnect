---
phase: 01-project-structure-firebase-foundation
verified: 2026-11-24T10:55:10Z
status: human_needed
score: 10/11 must-haves verified
covered_files:
  - .env.example
  - .firebaserc
  - .gitignore
  - .planning/phases/01-project-structure-firebase-foundation/01-01-PLAN.md
  - .planning/phases/01-project-structure-firebase-foundation/01-01-SUMMARY.md
  - .planning/phases/01-project-structure-firebase-foundation/01-02-PLAN.md
  - .planning/phases/01-project-structure-firebase-foundation/01-02-SUMMARY.md
  - .planning/phases/01-project-structure-firebase-foundation/01-03-PLAN.md
  - .planning/phases/01-project-structure-firebase-foundation/01-03-SUMMARY.md
  - .planning/phases/01-project-structure-firebase-foundation/01-04-PLAN.md
  - .planning/phases/01-project-structure-firebase-foundation/01-04-SUMMARY.md
  - app/analysis_options.yaml
  - app/android/app/build.gradle
  - app/ios/Runner/Info.plist
  - app/lib/firebase_options.dart
  - app/lib/main.dart
  - app/linux/CMakeLists.txt
  - app/macos/Runner/Info.plist
  - app/pubspec.yaml
  - app/test/smoke_test.dart
  - app/web/firebase-messaging-sw.js
  - app/web/index.html
  - app/web/manifest.json
  - app/windows/CMakeLists.txt
  - docs/BILLING.md
  - docs/SETUP.md
  - firebase.json
  - firestore.indexes.json
  - firestore.rules
  - functions/.gitignore
  - functions/.npmrc
  - functions/index.js
  - functions/package-lock.json
  - functions/package.json
  - functions/test/scaffold.test.js
  - scripts/setClaims.js
  - scripts/test-firestore-rules.test.js
  - scripts/test-setClaims.test.js
covered_digest: "v4:sha256:ad0b856729f011e7be1152e42e4a48a4e43051f2a9a10dd82d4d92424e27f452"
behavior_unverified: 1
overrides_applied: 0
behavior_unverified_items:
  - truth: "A student cannot read exam documents, cannot self-promote their role, and cannot write another student's submission (fail-closed authorization properties of the rules draft)"
    test: "Load firestore.rules in the Firebase emulator and attempt: (1) a student reading an /exams/{examId} doc; (2) a student updating their own /users/{uid} with role='admin'; (3) a signed-in user issuing an update on another student's /submissions/{submissionId} that sets student_id to their own UID."
    expected: "All three writes/reads are denied: exam reads return permission-denied, role self-promotion is rejected by roleUnchanged(), and the cross-user submission update is rejected by ownsSubmission(resource) plus the unchanged-student_id check."
    why_human: "The node:test guard proves the rules source contains the correct patterns, but it does not exercise Firestore's runtime rule evaluation. The CR-01 takeover fix (REVIEW-FIX.md) was a logic change whose author explicitly advised emulator verification before Phase 5; syntax/structure checks cannot prove runtime authorization semantics."
human_verification:
  - test: "On a machine with Flutter 3.50 / Dart 3.14 and platform SDKs installed, run `cd app && flutter pub get && flutter analyze && flutter test`, then `flutter build web`, `flutter build apk`, `flutter build ios`, `flutter build linux`, `flutter build windows`, and `flutter build macos`."
    expected: "All six targets resolve and compile; no analyzer errors; the smoke test passes. On a host without Xcode/iOS SDK, record iOS as CI-only rather than failed. Confirm `npm --prefix functions install` is clean under Node 24 with engine-strict=true."
    why_human: "Flutter, Dart, platform SDKs and a Node 24 toolchain with registry access are absent in this environment; source assertions cannot prove native builds, pub resolution, or a clean lockfile install."
  - test: "With firebase-tools 15.37.0 installed, run `firebase emulators:start --only auth,functions,firestore --project demo-educonnect` and confirm firestore.rules loads/compiles and that role claims propagate as intended."
    expected: "The emulator starts on ports 9099/5001/8080, the rules file compiles without syntax errors, and a claim written by scripts/setClaims.js is readable as request.auth.token.role."
    why_human: "firebase-tools, the emulator and real credentials are absent here; the plan deliberately defers emulator validation to Phase 2/5."
  - test: "Exercise the CR-01 submission-takeover scenario in the Firestore emulator: attempt to update another student's submission by rewriting student_id to the caller's UID."
    expected: "The update is denied — ownership is checked against the existing document and student_id must remain unchanged."
    why_human: "Source-level assertions cannot prove runtime authorization semantics; REVIEW-FIX.md flags this fix as requiring human verification before Phase 5 finalization."
  - test: "Follow docs/SETUP.md against a real Firebase project: create the project, add a Web app, enable Email/Password Auth, generate a VAPID key pair, prepare a service-account JSON outside the repo, and configure Blaze budget alerts plus the smallest-positive Cloud Run functions spend cap."
    expected: "Each console step succeeds with only placeholder config committed; no real ID, key, service account or private key is tracked. The operator confirms the accepted console minimum cap and the documented delayed-enforcement window."
    why_human: "Real Firebase credentials, a billing account and console access are deliberately absent; console acceptance of the cap and the Preview enforcement window cannot be verified by automation."
---

# Phase 1: Project Structure & Firebase Foundation Verification Report

**Phase Goal:** A developer has a ready scaffold and an honest, reproducible setup contract before any feature code is written.
**Verified:** 2026-11-24T10:55:10Z
**Status:** human_needed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
| - | ----- | ------ | -------- |
| 1 | A checkout contains a single Flutter project with source files and canonical marker files for all six targets (SC1, plan 02 T1) | ✓ VERIFIED | `app/` exists with `pubspec.yaml`, `lib/main.dart`, `lib/firebase_options.dart`, `analysis_options.yaml`, `test/smoke_test.dart` and non-empty markers in all six of `android/`, `ios/`, `web/`, `linux/`, `windows/`, `macos/`. Manifest JSON parses; `minSdkVersion 26`/`compileSdkVersion 36`, `standalone`, inert SW (`PLACEHOLDER`, no `importScripts`) and desktop `educonnect` markers all confirmed. |
| 2 | Dart dependencies pinned to registry-verified versions with a documented re-resolve path (SC1, plan 02 T2) | ✓ VERIFIED | `app/pubspec.yaml` declares `sdk: '>=3.14.0 <4.0.0'` and exact pins (riverpod 3.5.0, firebase_core 5.2.0, firebase_auth 7.1.0, cloud_firestore 7.2.0, firebase_messaging 17.1.0, flutter_local_notifications 23.0.3, jitsi 13.3.4, webview_flutter 4.14.1). No `latest_version`; `url_launcher: any` removed per REVIEW-FIX WR-02; re-resolve header records 2026-11-22. |
| 3 | Gen 2 Functions skeleton pinned to a valid Node runtime with region pin, `maxInstances` 5 and 256 MiB guardrails (SC1, plan 01 T4) | ✓ VERIFIED | `functions/index.js` exports `api = onRequest({ region: 'us-central1', maxInstances: 5, memory: '256MiB' }, app)` with `cors({origin:true})` + `express.json()` and zero routes; `node --check` exits 0; `npm --prefix functions test` = 5 pass / 0 fail. **Deviation:** runtime is pinned to **Node 24**, not the plan's literal "Node 22"; see "Plan Deviations" below — justified by REVIEW-FIX WR-01 and explicitly permitted by the project stack. |
| 4 | A fresh checkout can prove the Functions skeleton and guardrails with Node alone, no toolchain/credentials (plan 01 T1) | ✓ VERIFIED | `node --check functions/index.js` exits 0; `npm --prefix functions test` runs on stock Node v26.10.0 with no Firebase packages required — 5 `node:test` cases pass (pins, engine/npmrc, no `latest_version`, guardrails, no routes). |
| 5 | Root Firebase CLI descriptor binds rules, indexes, functions and emulators to placeholder-only config (plan 01 T2) | ✓ VERIFIED | `firebase.json` assertion passes: `firestore.rules`, `firestore.indexes.json`, `functions[0].source = functions`, emulator ports 9099/5001/8080/4000. `.firebaserc` = exactly one alias `demo-educonnect`. `.env.example` has only empty keys; `.gitignore` excludes `.env`/service accounts and re-includes `.env.example`. |
| 6 | Setup guide enables project/Auth/VAPID/service-account/claims steps with placeholder-only config, no real credentials (SC2, plan 04 T1) | ✓ VERIFIED | `docs/SETUP.md` contains all 10 required setup-step strings (Email/Password, VAPID, GOOGLE_APPLICATION_CREDENTIALS, exact `setClaims.js` invocation, `flutter create --platforms=...`, `flutter pub add`, `flutterfire configure`, emulator command, `demo-educonnect`, `PLACEHOLDER`) and a placeholder-only warning. Actual console execution is an external-service human item below. |
| 7 | Firestore rules draft mirrors all five specified collections with role derived only from the token claim (SC3, plan 03 T1) | ✓ VERIFIED | `firestore.rules` declares `rules_version = '2'` with `users`, `classes`, `meetings`, `exams`, `submissions` matches; helpers `signedIn`/`roleIs`/`isOwner`/`roleUnchanged`/`ownsSubmission` read role solely from `request.auth.token.role`. `node --test scripts/test-firestore-rules.test.js` = 6 pass / 0 fail. No catch-all, no unconditional allow. |
| 8 | Fail-closed authorization: student cannot read exams, self-promote role, or write another student's submission (plan 03 T2) | ⚠️ PRESENT_BEHAVIOR_UNVERIFIED | Rules source and the split-update CR-01 fix are present and wired (owner check on existing `resource` + pinned `student_id`; source guard passes). No emulator test exercises the runtime authorization invariant; see `behavior_unverified_items` and Human Verification section. |
| 9 | Claims script merges existing claims, validates role, uses ADC, and is testable without Firebase packages (plan 03 T3) | ✓ VERIFIED | `scripts/setClaims.js` exports `validateRole`/`mergeClaims`/`setClaim`, requires firebase-admin lazily inside `setClaim`, uses `applicationDefault()`, spread-merges claims, and embeds no secret/UID. `node --check` exits 0; `node --test scripts/test-setClaims.test.js` = 5 pass / 0 fail. |
| 10 | Honest Blaze note with mandatory guardrails and a recorded spend-cap decision (SC4, plan 04 T2/T3) | ✓ VERIFIED | `docs/BILLING.md` contains all required strings (`budget alert is NOT a spend cap`, Cloud Run cap governs Functions, `not a hard cap`, `disabling billing`, `maxInstances: 5`, `256 MiB`, `emulator-first`, `50K reads`, verbatim `smallest-positive-cap`). `01-04-DECISION.md` records the decision and preserved caveats. `functions/.npmrc` sets `engine-strict=true`. |
| 11 | No real credentials/private keys/populated `.env` tracked; SUS npm packages human-gated before install (plan 01 T3 + prohibitions) | ✓ VERIFIED | `git ls-files` credential scan found no `AIza…` API keys or `PRIVATE KEY` bodies; no `.env` tracked; `.env.example` empty; `firebase_options.dart` all `PLACEHOLDER_*` with `demo-educonnect`. Package-legitimacy blocking-human gate recorded as approved in `01-04-SUMMARY.md`; exact pins + `functions/package-lock.json` present; required comment/review fixes committed. |

**Score:** 10/11 truths verified (1 present, behavior-unverified)
**Behavior-unverified:** 1 — fail-closed runtime authorization semantics of the rules draft (truth 8).

### Plan Deviations (transparent, non-blocking)

- **Runtime Node 22 → Node 24 (REVIEW-FIX WR-01, commit `b2b3118`).** The plan literally required `"node": "22"`, but the resolved `firebase-admin` 14.5.1 dependency tree (`@firebase/database` 1.1.6 / `database-compat` 2.1.8) declares `node >= 24.12.0`. The reviewed fix aligned `functions/package.json`, the lockfile root, `functions/.npmrc` and `docs/SETUP.md` on Node 24, which `.planning/research/STACK.md` and `AGENTS.md` explicitly permit for Gen 2. The intent of the must-have (a pinned, valid Gen 2 runtime plus region/concurrency/memory guardrails) is satisfied and improved; only the literal version differs. If strict plan-literal conformance is required, add a VERIFICATION.md override for the "Node 22" must-have rather than reverting the fix.
- **`url_launcher: any` removed (REVIEW-FIX WR-02, commit `2c70d97`)** — deferred to Phase 4 with an exact pin, honoring the exact-pin policy. No Phase 1 Dart code imports it.
- **CR-01 submission `update` rule split (REVIEW-FIX, commit `c9d8458`)** — kept owner check on the existing document and pinned `student_id`. This strengthens the must-have; runtime proof is the behavior-unverified item above.

No `TBD`, `FIXME` or `XXX` debt markers in any phase file. The eight `TODO Phase 2` / `TODO Phase 5` markers in `firestore.rules` are explicitly plan-mandated forward references, not unresolved debt. All 15 commit hashes cited in the four summaries resolve to real commits.

### Deferred Items

No failed truth was found, so there are no gaps to defer. Informationally, the toolchain build matrix and adversarial emulator test that remain unverified here are explicitly scheduled later in the milestone: PLAT-01 (Phase 5: six-target build/run) and PLAT-04 (Phase 5: finalized rules + adversarial emulator tests). They are retained as human-verification items above, not treated as gaps.

### Advisory (New Scope, Unevidenced)

Not applicable — initial verification (no prior VERIFICATION.md, no re-verification evidence gate).

### Required Artifacts

| Artifact | Expected | Status | Details |
| -------- | -------- | ------ | ------- |
| `functions/package.json`, `functions/index.js`, `functions/test/scaffold.test.js`, `functions/.gitignore` | Pinned Gen 2 skeleton + guardrails + toolchain-free tests | ✓ VERIFIED | Node 24 engine (deviation), exact pins, route-free `onRequest`, `.npmrc` engine-strict, 5 passing tests |
| `functions/package-lock.json` | Exact-pin lockfile from approved install | ✓ VERIFIED | Present; firebase-admin 14.5.1 pinned |
| `firebase.json`, `.firebaserc`, `firestore.indexes.json`, `.env.example`, `.gitignore` | CLI descriptor + placeholder config | ✓ VERIFIED | Shape/port/alias assertions pass; no real IDs |
| `app/pubspec.yaml`, `app/lib/main.dart`, `app/lib/firebase_options.dart`, `app/analysis_options.yaml`, `app/test/smoke_test.dart` | Flutter source spine, placeholder config | ✓ VERIFIED | Pins, `runApp`, `PLACEHOLDER_*`, importable smoke test |
| `app/{android,ios,web,linux,windows,macos}` markers | Six-target scaffold | ✓ VERIFIED | Non-empty markers; inert SW; standalone manifest |
| `firestore.rules`, `scripts/test-firestore-rules.test.js` | Fail-closed five-collection draft + guard | ✓ VERIFIED (source) | 6/6 tests; runtime behavior human-deferred |
| `scripts/setClaims.js`, `scripts/test-setClaims.test.js` | Merge-safe, role-validated, ADC-only bootstrap | ✓ VERIFIED | 5/5 tests; `node --check` clean |
| `docs/SETUP.md`, `docs/BILLING.md`, `01-04-DECISION.md` | Setup contract + blunt billing note + decision | ✓ VERIFIED | All required strings present |
| `01-USER-SETUP.md`, `01-SECURITY.md`, `01-REVIEW.md`, `01-REVIEW-FIX.md` | Human handoff / security / review artifacts | ✓ VERIFIED | Present; security `threats_open: 0`; review fixes applied |

### Key Link Verification

| From | To | Via | Status | Details |
| ---- | -- | --- | ------ | ------- |
| `firebase.json` | `functions/package.json` | `"source": "functions"` | ✓ WIRED | Confirmed |
| `firebase.json` | `firestore.rules` | `"rules": "firestore.rules"` | ✓ WIRED | Confirmed |
| `functions/package.json` | `functions/index.js` | `main = index.js`; test script | ✓ WIRED | Confirmed |
| `docs/SETUP.md` | `scripts/setClaims.js` | exact CLI invocation documented | ✓ WIRED | Confirmed |
| `docs/SETUP.md` | `app/pubspec.yaml` | `flutter create` / `flutter pub add` documented | ✓ WIRED | Confirmed |
| `docs/BILLING.md` | `functions/index.js` | `maxInstances`/256 MiB values match config | ✓ WIRED | Confirmed |
| `scripts/setClaims.js` | `firestore.rules` | shared `request.auth.token.role` claim | ✓ WIRED | Role claim written by Admin SDK, read by rules |
| `scripts/setClaims.js` | `.env.example` | `applicationDefault()` / `GOOGLE_APPLICATION_CREDENTIALS` | ✓ WIRED | No committed credential path |

### Data-Flow Trace (Level 4)

Phase 1 is scaffold/config only — it renders no dynamic user-facing data (the app entry point intentionally renders `SizedBox.shrink()`, and stubs are inert). Level 4 data-flow tracing does not apply to a static scaffold; no hardcoded-literal-as-data-source stub was found in a dynamic rendering path.

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Functions skeleton syntax valid with zero installed packages | `node --check functions/index.js` | exit 0 | ✓ PASS |
| Functions manifest/guardrails/no-routes assertions | `npm --prefix functions test` | 5 pass / 0 fail | ✓ PASS |
| Fail-closed rules structure + negative properties | `node --test scripts/test-firestore-rules.test.js` | 6 pass / 0 fail | ✓ PASS |
| Claims helper pure logic | `node --test scripts/test-setClaims.test.js` | 5 pass / 0 fail | ✓ PASS |
| Claims source syntax | `node --check scripts/setClaims.js` | exit 0 | ✓ PASS |
| CLI descriptor shape / demo alias / placeholders | `node -e` + shell assertions | all exit 0 | ✓ PASS |
| SETUP.md / BILLING.md required strings | `node -e` assertions | all exit 0 | ✓ PASS |
| Credential scan of tracked files | `git ls-files` + grep | no API keys / private keys / `.env` | ✓ PASS |
| Flutter/Dart six-target builds, emulator startup | — | SKIP (no Flutter/Dart/firebase-tools toolchain) | ? SKIP → human |

### Probe Execution

No probes declared or implied for this scaffold/config phase; no `probe-*.sh` scripts found. Not applicable.

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| ----------- | ----------- | ----------- | ------ | -------- |
| PLAT-02 | 01, 02, 03, 04 | Firebase setup steps (project, Auth enable, rules draft, VAPID, service-account, claims script) delivered in Phase 1 | ✓ SATISFIED (code-level) | `firestore.rules`, `scripts/setClaims.js`, placeholder `.env.example`/`firebase_options.dart`, `docs/SETUP.md`; real console execution is a human item |
| PLAT-06 | 01, 04 | Gen 2 Functions on Blaze with real spend guardrails documented honestly | ✓ SATISFIED | `functions/index.js` guardrails, `docs/BILLING.md`, `01-04-DECISION.md`, `functions/.npmrc` |

Both phase-1 requirement IDs declared in PLAN frontmatter are accounted for and map cleanly to REQUIREMENTS.md (which marks both Complete). No orphaned requirements: REQUIREMENTS.md maps exactly PLAT-02 and PLAT-06 to Phase 1, and all four plans declare them.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| `firestore.rules` | 29,31,36,41,42,47,49,59 | `TODO Phase 2/5` forward references | ℹ️ Info | Plan-mandated draft annotations for later phases; not unresolved debt; not blockers |
| `functions/index.js` | 18 | `cors({ origin: true })` wide-open CORS | ℹ️ Info | No routes in Phase 1; token-based RBAC is the auth boundary; conscious decision for Phase 2 (IN-03) |
| `app/android/app/build.gradle` | 13 | `compileSdkVersion 36` vs local-notifications floor 37 | ℹ️ Info | Placeholder regenerated by `flutter create`; reconcile on a toolchain host (IN-04) |

No blocker-severity anti-patterns; no `TBD`/`FIXME`/`XXX`. Intentional stubs (`SizedBox.shrink()`, `PLACEHOLDER_*`, empty index arrays, inert service worker) are plan-mandated deliverables, not stub failures.

### Human Verification Required

1. **Six-target Flutter build matrix + clean install** — On a Flutter 3.50 / Dart 3.14 host, run `flutter pub get`, `flutter analyze`, `flutter test` and the six `flutter build` targets; also confirm `npm --prefix functions install` under Node 24.
   - Expected: all resolve/compile with no analyzer errors, smoke test passes, iOS CI-only without Xcode.
   - Why human: toolchains/SDKs/registry access absent here; source assertions cannot prove native builds.

2. **Firebase emulator + rules/claims validation** — Run `firebase emulators:start --only auth,functions,firestore --project demo-educonnect`; confirm rules compile and claims propagate.
   - Expected: emulator on 9099/5001/8080, rules load cleanly, claim readable as `request.auth.token.role`.
   - Why human: no emulator/credentials in this environment.

3. **CR-01 submission-takeover scenario** — In the emulator, attempt to update another student's submission by rewriting `student_id` to the caller's UID.
   - Expected: denied — ownership checked against existing document and `student_id` unchanged.
   - Why human: runtime authorization semantics are not provable from rules source; flagged by REVIEW-FIX before Phase 5.

4. **Real console setup + billing cap** — Follow `docs/SETUP.md` against a real project (project create, Auth, VAPID, service account, Blaze alerts and smallest-positive spend cap).
   - Expected: steps succeed with only placeholder config committed; operator confirms console minimum cap and delayed-enforcement window.
   - Why human: real credentials/billing/console access deliberately absent.

### Gaps Summary

No blocking gaps. All 10 automated truths are verified with passing, runnable evidence; artifacts exist, are substantive, and are wired. One truth (fail-closed runtime authorization) is present and wired but not behaviorally exercised, so it is recorded as behavior-unverified rather than failed. The remaining work needs a toolchain-equipped host and real Firebase/billing access, which the phase deliberately does not possess — surfaced as human verification items, not silent passes. Overall status is `human_needed` per the decision tree (any human-verification item outranks a clean automated score).

---

_Verified: 2026-11-24T10:55:10Z_
_Verifier: the agent (gsd-verifier)_
