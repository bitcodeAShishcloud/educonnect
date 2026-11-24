---
phase: 01-project-structure-firebase-foundation
verified: 2026-11-24T16:25:38Z
status: passed
score: 11/11 must-haves verified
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
  - docs/EMULATOR-VALIDATION.md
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
covered_digest: "v4:sha256:81319c6c3b1062b590b488fb6c7977dcdebcf0ba8bb9818cf8dd7ab13c79cc65"
behavior_unverified: 0
overrides_applied: 0
re_verification:
  previous_status: human_needed
  previous_score: 10/11
  gaps_closed:
    - "Truth 8 — fail-closed runtime authorization semantics: upgraded from PRESENT_BEHAVIOR_UNVERIFIED to VERIFIED by 8/8 Firestore emulator checks, independently re-run by the verifier (exit 0); UAT items 2 and 3 are [passed]"
  gaps_remaining: []
  regressions: []
deferred:
  - truth: "Six-target Flutter build matrix and clean Node 24 install (UAT item 1 — toolchain/registry blocked in this environment)"
    addressed_in: "Phase 5"
    evidence: "PLAT-01: one Flutter codebase builds and runs on Web, Android, iOS, Linux, Windows and macOS; PLAT-05: per-platform build/run instructions. Plan 01-02 recorded this verify as MISSING / CI-only, not as a Phase 1 deliverable."
---

# Phase 1: Project Structure & Firebase Foundation Verification Report

**Phase Goal:** A developer has a ready scaffold and an honest, reproducible setup contract before any feature code is written.
**Verified:** 2026-11-24T16:25:38Z
**Status:** passed
**Re-verification:** Yes — after new Firestore emulator evidence (previous status `human_needed`, 10/11)

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
| - | ----- | ------ | -------- |
| 1 | A checkout contains a single Flutter project with source files and canonical marker files for all six targets (SC1, plan 02 T1) | ✓ VERIFIED | `app/` exists with `pubspec.yaml`, `lib/main.dart`, `lib/firebase_options.dart`, `analysis_options.yaml`, `test/smoke_test.dart` and non-empty markers in all six of `android/`, `ios/`, `web/`, `linux/`, `windows/`, `macos/`. Manifest JSON parses; `minSdkVersion 26`/`compileSdkVersion 36`, `standalone`, inert SW (`PLACEHOLDER`, no `importScripts`) and desktop `educonnect` markers confirmed. |
| 2 | Dart dependencies pinned to registry-verified versions with a documented re-resolve path (SC1, plan 02 T2) | ✓ VERIFIED | `app/pubspec.yaml` declares `sdk: '>=3.14.0 <4.0.0'` and exact pins (riverpod 3.5.0, firebase_core 5.2.0, firebase_auth 7.1.0, cloud_firestore 7.2.0, firebase_messaging 17.1.0, flutter_local_notifications 23.0.3, jitsi 13.3.4, webview_flutter 4.14.1). No `latest_version`; `url_launcher: any` removed per REVIEW-FIX WR-02; re-resolve header records 2026-11-22. |
| 3 | Gen 2 Functions skeleton pinned to a valid Node runtime with region pin, `maxInstances` 5 and 256 MiB guardrails (SC1, plan 01 T4) | ✓ VERIFIED | `functions/index.js` exports `api = onRequest({ region: 'us-central1', maxInstances: 5, memory: '256MiB' }, app)` with `cors({origin:true})` + `express.json()` and zero routes; `node --check` exits 0; `npm --prefix functions test` = 5 pass / 0 fail. **Deviation:** runtime is pinned to **Node 24**, not the plan's literal "Node 22"; justified by REVIEW-FIX WR-01 (resolved `firebase-admin` 14.5.1 dependency tree requires Node ≥24.12) and explicitly permitted by `AGENTS.md`/`STACK.md` for Gen 2. Intent of the must-have (valid pinned runtime + guardrails) is satisfied. |
| 4 | A fresh checkout can prove the Functions skeleton and guardrails with Node alone, no toolchain/credentials (plan 01 T1) | ✓ VERIFIED | Re-run this pass: `node --check functions/index.js` exits 0; `npm --prefix functions test` = 5 pass / 0 fail on stock Node with no Firebase packages required. |
| 5 | Root Firebase CLI descriptor binds rules, indexes, functions and emulators to placeholder-only config (plan 01 T2) | ✓ VERIFIED | `firebase.json` assertion passes: `firestore.rules`, `firestore.indexes.json`, `functions[0].source = functions`, emulator ports 9099/5001/8080/4000. `.firebaserc` = exactly one alias `demo-educonnect`. `.env.example` has only empty keys; `.gitignore` excludes `.env`/service accounts and re-includes `.env.example`. |
| 6 | Setup guide enables project/Auth/VAPID/service-account/claims steps with placeholder-only config, no real credentials (SC2, plan 04 T1) | ✓ VERIFIED | `docs/SETUP.md` contains all 10 required setup-step strings (Email/Password, VAPID, GOOGLE_APPLICATION_CREDENTIALS, exact `setClaims.js` invocation, `flutter create --platforms=...`, `flutter pub add`, `flutterfire configure`, emulator command, `demo-educonnect`, `PLACEHOLDER`) and a placeholder-only warning. SC2 requires that a developer *can follow* the guide "with no real credentials required" — i.e. the contract, not live console execution. |
| 7 | Firestore rules draft mirrors all five specified collections with role derived only from the token claim (SC3, plan 03 T1) | ✓ VERIFIED | `firestore.rules` declares `rules_version = '2'` with `users`, `classes`, `meetings`, `exams`, `submissions` matches; helpers `signedIn`/`roleIs`/`isOwner`/`roleUnchanged`/`ownsSubmission` read role solely from `request.auth.token.role`. Re-run this pass: `node --test scripts/test-firestore-rules.test.js` = 6 pass / 0 fail. No catch-all, no unconditional allow. |
| 8 | Fail-closed authorization: student cannot read exams, self-promote role, or write another student's submission (plan 03 T2) | ✓ VERIFIED | **Upgraded from PRESENT_BEHAVIOR_UNVERIFIED.** Independently re-ran the Firestore emulator probe (`firebase-tools@15.37.0 emulators:exec --only firestore --project demo-educonnect`) against the committed `firestore.rules`: 8/8 checks passed, script exit 0 — exam read denied, role self-promotion denied at L31, CR-01 submission takeover and cross-student update denied at L58, teacher claim create permitted, owner submission create/read permitted. Recorded in `docs/EMULATOR-VALIDATION.md`. |
| 9 | Claims script merges existing claims, validates role, uses ADC, and is testable without Firebase packages (plan 03 T3) | ✓ VERIFIED | `scripts/setClaims.js` exports `validateRole`/`mergeClaims`/`setClaim`, requires firebase-admin lazily inside `setClaim`, uses `applicationDefault()`, spread-merges claims, and embeds no secret/UID. Re-run this pass: `node --check` exits 0; `node --test scripts/test-setClaims.test.js` = 5 pass / 0 fail. |
| 10 | Honest Blaze note with mandatory guardrails and a recorded spend-cap decision (SC4, plan 04 T2/T3) | ✓ VERIFIED | `docs/BILLING.md` contains all required strings (`budget alert is NOT a spend cap`, Cloud Run cap governs Functions, `not a hard cap`, `disabling billing`, `maxInstances: 5`, `256 MiB`, `emulator-first`, `50K reads`, verbatim `smallest-positive-cap`). `01-04-DECISION.md` records the decision and preserved caveats. `functions/.npmrc` sets `engine-strict=true`. |
| 11 | No real credentials/private keys/populated `.env` tracked; SUS npm packages human-gated before install (plan 01 T3 + prohibitions) | ✓ VERIFIED | `git ls-files` credential scan found no `AIza…` API keys or `PRIVATE KEY` bodies; no `.env` tracked; `.env.example` empty; `firebase_options.dart` all `PLACEHOLDER_*` with `demo-educonnect`. Package-legitimacy blocking-human gate recorded as approved in `01-04-SUMMARY.md`; exact pins + `functions/package-lock.json` present; required review fixes committed. |

**Score:** 11/11 truths verified
**Behavior-unverified:** 0 (the prior behavior-unverified truth is now runtime-proven by emulator evidence)

### Re-verification Outcome

The single prior evidence gap is closed. `docs/EMULATOR-VALIDATION.md` recorded 8/8 emulated Firestore checks, including runtime proof of the CR-01 submission-takeover fix and role-claim behavior; the verifier reproduced the full run independently (see Probe Execution). No previous truth regressed — all automated suites were re-run green, and git history since the prior `verified:` timestamp contains only the two evidence/UAT commits (`8463ce3`, `78da363`), with no implementation changes.

### Deferred Items

Items not yet met, but explicitly outside Phase 1's goal and scheduled later in the milestone (informational — not actionable Phase 1 gaps).

| # | Item | Addressed In | Evidence |
| - | ---- | ------------ | -------- |
| 1 | Six-target Flutter build matrix and clean Node 24 install (UAT item 1) | Phase 5 | PLAT-01 (one codebase builds/runs on all six targets) and PLAT-05 (per-platform build/run docs). Plan 01-02 recorded the build verify as `MISSING` / CI-only; toolchains and registry access are absent here. |

### Advisory (New Scope, Unevidenced)

None — no new-scope blockers were raised. This is a re-verification; the convergence evidence gate was applied and found no carry-forward gaps and no regressions (no implementation file changed since the prior report).

### Decision Coverage

No trackable decisions in CONTEXT.md (gate `skipped: true`, `total: 0`, `honored: 0`). Non-blocking.

### Required Artifacts

| Artifact | Expected | Status | Details |
| -------- | -------- | ------ | ------- |
| `functions/package.json`, `functions/index.js`, `functions/test/scaffold.test.js`, `functions/.gitignore` | Pinned Gen 2 skeleton + guardrails + toolchain-free tests | ✓ VERIFIED | Node 24 engine (documented deviation), exact pins, route-free `onRequest`, `.npmrc` engine-strict, 5 passing tests |
| `functions/package-lock.json` | Exact-pin lockfile from approved install | ✓ VERIFIED | Present; firebase-admin 14.5.1 pinned |
| `firebase.json`, `.firebaserc`, `firestore.indexes.json`, `.env.example`, `.gitignore` | CLI descriptor + placeholder config | ✓ VERIFIED | Shape/port/alias assertions pass; no real IDs |
| `app/pubspec.yaml`, `app/lib/main.dart`, `app/lib/firebase_options.dart`, `app/analysis_options.yaml`, `app/test/smoke_test.dart` | Flutter source spine, placeholder config | ✓ VERIFIED | Pins, `runApp`, `PLACEHOLDER_*`, importable smoke test |
| `app/{android,ios,web,linux,windows,macos}` markers | Six-target scaffold | ✓ VERIFIED | Non-empty markers; inert SW; standalone manifest |
| `firestore.rules`, `scripts/test-firestore-rules.test.js` | Fail-closed five-collection draft + guard + runtime proof | ✓ VERIFIED | 6/6 source tests plus 8/8 emulator checks |
| `scripts/setClaims.js`, `scripts/test-setClaims.test.js` | Merge-safe, role-validated, ADC-only bootstrap | ✓ VERIFIED | 5/5 tests; `node --check` clean; claim behavior observed in emulator |
| `docs/SETUP.md`, `docs/BILLING.md`, `01-04-DECISION.md` | Setup contract + blunt billing note + decision | ✓ VERIFIED | All required strings present |
| `docs/EMULATOR-VALIDATION.md` | Runtime evidence for rules/claims/CR-01 | ✓ VERIFIED | 8/8 recorded and independently reproduced |
| `01-USER-SETUP.md`, `01-SECURITY.md`, `01-REVIEW.md`, `01-REVIEW-FIX.md` | Human handoff / security / review artifacts | ✓ VERIFIED | Present; security `threats_open: 0`; review fixes applied |

### Key Link Verification

| From | To | Via | Status | Details |
| ---- | -- | --- | ------ | ------- |
| `firebase.json` | `functions/package.json` | `"source": "functions"` | ✓ WIRED | Confirmed |
| `firebase.json` | `firestore.rules` | `"rules": "firestore.rules"` | ✓ WIRED | Confirmed; emulator loaded the committed rules file directly |
| `functions/package.json` | `functions/index.js` | `main = index.js`; test script | ✓ WIRED | Confirmed |
| `docs/SETUP.md` | `scripts/setClaims.js` | exact CLI invocation documented | ✓ WIRED | Confirmed |
| `docs/SETUP.md` | `app/pubspec.yaml` | `flutter create` / `flutter pub add` documented | ✓ WIRED | Confirmed |
| `docs/BILLING.md` | `functions/index.js` | `maxInstances`/256 MiB values match config | ✓ WIRED | Confirmed |
| `scripts/setClaims.js` | `firestore.rules` | shared `request.auth.token.role` claim | ✓ WIRED | Emulator confirmed a token-supplied `role: 'teacher'` is honored and client role writes are denied |
| `scripts/setClaims.js` | `.env.example` | `applicationDefault()` / `GOOGLE_APPLICATION_CREDENTIALS` | ✓ WIRED | No committed credential path |

### Data-Flow Trace (Level 4)

Phase 1 is scaffold/config only — it renders no dynamic user-facing data (the app entry point intentionally renders `SizedBox.shrink()`, and stubs are inert). Level 4 data-flow tracing does not apply to a static scaffold; no hardcoded-literal-as-data-source stub was found in a dynamic rendering path. The one runtime data path that does exist — Firestore rule evaluation of `request.auth.token.role` — is now traced end-to-end via the emulator probe.

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Functions skeleton syntax valid with zero installed packages | `node --check functions/index.js` | exit 0 | ✓ PASS |
| Functions manifest/guardrails/no-routes assertions | `npm --prefix functions test` | 5 pass / 0 fail | ✓ PASS |
| Fail-closed rules structure + negative properties | `node --test scripts/test-firestore-rules.test.js` | 6 pass / 0 fail | ✓ PASS |
| Claims helper pure logic | `node --test scripts/test-setClaims.test.js` | 5 pass / 0 fail | ✓ PASS |
| Claims source syntax | `node --check scripts/setClaims.js` | exit 0 | ✓ PASS |
| CLI descriptor shape / demo alias / placeholders | `node -e` + shell assertions | previously all exit 0; no implementation changes since | ✓ PASS |
| SETUP.md / BILLING.md required strings | `node -e` assertions | previously all exit 0; no implementation changes since | ✓ PASS |
| Credential scan of tracked files | `git ls-files` + grep | no API keys / private keys / `.env` | ✓ PASS |
| Flutter/Dart six-target builds, clean Node 24 install | — | SKIP (no Flutter/Dart toolchain; host Node v26.10.0 vs engine-strict 24) | Deferred to Phase 5 / toolchain host |

### Probe Execution

| Probe | Command | Result | Status |
| ----- | ------- | ------ | ------ |
| Firestore rules / claims / CR-01 runtime probe | `source /etc/profile && npx --yes firebase-tools@15.37.0 emulators:exec --only firestore --project demo-educonnect -- "node /tmp/opencode/gsd-rules-test/test.js"` (run from repo root; test reads committed `firestore.rules`) | exit 0; 8/8 PASS; `ALL 8 EMULATOR RULE CHECKS PASSED`; `Script exited successfully (code 0)`; emulator shut down cleanly | ✓ PASS |

The probe uses `@firebase/rules-unit-testing` `assertFails`/`assertSucceeds` from an isolated scratch directory, so it exercises real Firestore runtime rule evaluation rather than re-deriving expected values from the system under test (no circular-test pattern). The CR-01 takeover attempts failed with `PERMISSION_DENIED ... at L58`, and role self-promotion failed at `L31`.

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| ----------- | ----------- | ----------- | ------ | -------- |
| PLAT-02 | 01, 02, 03, 04 | Firebase setup steps (project, Auth enable, rules draft, VAPID, service-account, claims script) delivered in Phase 1 | ✓ SATISFIED | `firestore.rules` (now runtime-proven), `scripts/setClaims.js`, placeholder `.env.example`/`firebase_options.dart`, `docs/SETUP.md` |
| PLAT-06 | 01, 04 | Gen 2 Functions on Blaze with real spend guardrails documented honestly | ✓ SATISFIED | `functions/index.js` guardrails, `docs/BILLING.md`, `01-04-DECISION.md`, `functions/.npmrc` |

Both phase-1 requirement IDs declared in PLAN frontmatter are accounted for and map cleanly to REQUIREMENTS.md (which marks both Complete). No orphaned requirements: REQUIREMENTS.md maps exactly PLAT-02 and PLAT-06 to Phase 1, and all four plans declare them.

### Test Quality Audit

| Test File | Linked Req | Active | Skipped | Circular | Assertion Level | Verdict |
| --------- | ---------- | ------ | ------- | -------- | --------------- | ------- |
| `functions/test/scaffold.test.js` | PLAT-06 | 5 | 0 | No | Value/source | PASS |
| `scripts/test-firestore-rules.test.js` | PLAT-02 | 6 | 0 | No | Value/source + runtime (emulator) | PASS |
| `scripts/test-setClaims.test.js` | PLAT-02 | 5 | 0 | No | Behavioral (pure helpers) | PASS |
| `/tmp/opencode/gsd-rules-test/test.js` (emulator probe) | PLAT-02 | 8 | 0 | No | Behavioral (runtime authorization) | PASS |

Disabled tests on requirements: 0. Circular patterns: 0. Insufficient assertions: 0.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| `firestore.rules` | 29,31,36,41,42,47,49,59 | `TODO Phase 2/5` forward references | ℹ️ Info | Plan-mandated draft annotations for later phases; not unresolved debt; not blockers |
| `functions/index.js` | 18 | `cors({ origin: true })` wide-open CORS | ℹ️ Info | No routes in Phase 1; token-based RBAC is the auth boundary; conscious decision for Phase 2 (IN-03) |
| `app/android/app/build.gradle` | 13 | `compileSdkVersion 36` vs local-notifications floor 37 | ℹ️ Info | Placeholder regenerated by `flutter create`; reconcile on a toolchain host (IN-04) |

No blocker-severity anti-patterns; no `TBD`/`FIXME`/`XXX`. Intentional stubs (`SizedBox.shrink()`, `PLACEHOLDER_*`, empty index arrays, inert service worker) are plan-mandated deliverables, not stub failures.

### Human Verification Required

N/A — infrastructure/foundation phase: the deliverable is a scaffold plus a documented setup contract, with no user-facing UI, CLI output or external-service UX to test manually. All phase-goal acceptance criteria are verifiable programmatically (source assertions and the emulator probe) and are now verified. The one behavior-dependent truth that previously required human execution has been closed by an independently reproduced runtime probe, so it does not drive `human_needed`.

**Remaining items from `01-UAT.md` (recorded for completeness; not Phase 1 verification gates):**

1. **[passed]** Firebase emulator + rules/claims validation — UAT item 2. Closed by 8/8 emulator checks (`docs/EMULATOR-VALIDATION.md`, re-run by this verifier).
2. **[passed]** CR-01 submission-takeover scenario — UAT item 3. Closed by `PERMISSION_DENIED at L58` in the emulator.
3. **[pending → deferred to Phase 5]** Six-target Flutter build matrix + clean Node 24 install — UAT item 1. Requires Flutter 3.50/Dart 3.14, platform SDKs and a Node 24 host with registry access; none are present here. This is PLAT-01/PLAT-05 scope, not a Phase 1 must-have. Expected on a toolchain host: all six targets resolve/compile, no analyzer errors, smoke test passes (iOS may be CI-only without Xcode), and `npm --prefix functions install` is clean under Node 24.
4. **[pending → operator handoff]** Real Firebase console setup + billing cap — UAT item 4. Real credentials, billing account and console access are deliberately absent; `docs/SETUP.md`, `01-USER-SETUP.md` and `docs/BILLING.md` carry the handoff. Expected: each console step succeeds with only placeholder config committed, and the operator confirms the accepted console minimum cap and delayed-enforcement window.

Items 3 and 4 are operator/toolchain handoffs explicitly deferred by the plans, not unresolved Phase 1 gates; per infrastructure-phase scoping they do not force `human_needed`.

### Gaps Summary

**No gaps found.** All 11 must-haves are verified with passing evidence, artifacts exist and are wired, all key links connect, both phase requirements (PLAT-02, PLAT-06) are satisfied, all four roadmap success criteria hold, and no blocker anti-patterns were found. The sole prior behavior-unverified truth (runtime fail-closed authorization) is now proven by an independently reproduced 8/8 Firestore emulator probe. Phase goal achieved — ready to proceed.

---

_Verified: 2026-11-24T16:25:38Z_
_Verifier: the agent (gsd-verifier)_
