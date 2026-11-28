# Phase 5: Rules Final, Build Docs & Tests - Research

**Researched:** 2026-11-28
**Domain:** Firestore Security Rules finalization / adversarial emulator testing / six-target Flutter build + delivery documentation
**Confidence:** MEDIUM (official Firebase/Flutter/Chrome docs cross-checked; all tool claims probed locally this session; no Context7 MCP available)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- [Teacher roster rules] Q: "Finalize the teacher roster-read TODO?" → Selected: "Teachers read only their assigned classes and their students under rules; all other sensitive collections stay Admin-SDK-only." **Reversibility:** costly — security contract; user-approved. Must be covered by adversarial emulator tests.
- [Build matrix] Q: "How to handle six targets with only Web/Linux tooling?" → Selected: "Document exact commands for all six; actually build Web and Linux here where possible; record Android/iOS/Windows/macOS as toolchain-gated UAT." **Reversibility:** cheap — docs and CI steps.

### Decided autonomously
- [Adversarial harness] Q: "Which harness for malicious-student tests?" → Selected: "Extend the existing `@firebase/rules-unit-testing` scratch harness used in Phase 1/4, with demo project and no credentials" — cheap to change: test-only.
- [PWA audit] Q: "How to audit the PWA?" → Selected: "Use `npx lighthouse` if a Chrome binary is available; otherwise document the audit as operator UAT with the exact command" — cheap to change: one command.
- [Test matrix] Q: "What counts as green here?" → Selected: "Node unit suite, Flutter analyze/test/web build, rules structural + adversarial emulator suites, and Linux desktop build if dependencies permit" — cheap to change: CI config.

### the agent's Discretion
Internal doc layout and test-file organization are at the agent's discretion within the locked security contract and build matrix.

### Deferred Ideas (OUT OF SCOPE)
Android/iOS/Windows/macOS builds and device-level Jitsi/push smoke tests remain operator UAT; native desktop push and notification center remain out of scope.

### Phase Boundary (verbatim from CONTEXT.md `<domain>`)
Finalize the Firestore security contract (including teacher roster reads), prove it with adversarial emulator tests, write per-platform build/run documentation with desktop minimum window size, and run the available test/build matrix (Web/Linux here; Android/iOS/Windows/macOS toolchain-gated UAT). No new product features.

### Specifics (verbatim)
Keep the no-hard-cap billing caveat visible in final docs. Desktop min window size must be explicit in build docs.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| PLAT-01 | One Flutter codebase builds and runs on Web (installable PWA), Android (APK/AAB), iOS, Linux desktop, Windows desktop, and macOS desktop | Six-target command table from official Flutter deployment docs; environment audit shows Web buildable here, Linux blocked on cmake/ninja, four targets toolchain-gated UAT; PWA installability blocked on missing icon binaries and placeholder SW SDK pin (see Common Pitfalls 5-6) |
| PLAT-04 | Finalized Firestore security rules and adversarial emulator tests | Teacher/student membership rule for `classes` derived from the real query paths; stale scratch harness proven to FAIL against current rules; official `rules-unit-testing` API and emulator:exec pattern; structural guard extension points |
| PLAT-05 | Per-platform build/run instructions, PWA install, and desktop minimum window size documented | Build/run command table, native min-window-size hooks (GTK verified, macOS/Windows flagged), PWA installability prerequisites and the Lighthouse deprecation caveat; honest no-hard-cap billing copy already in `docs/BILLING.md` must be preserved |
</phase_requirements>

## Summary

Phase 5 is a hardening-and-delivery phase, not a feature phase. The security work is narrow but high-stakes: replace the two remaining TODO reads in `firestore.rules` (the `users` teacher-roster TODO at line 28 and the `classes` membership TODO at line 40) with a role/ownership-scoped contract, then prove it with adversarial emulator tests. The current rules are already fail-closed for `meetings`, `exams`, `submissions`, `exam_drafts`, and `notification_events`, and the structural guard `scripts/test-firestore-rules.test.js` enforces that shape. The one thing that does **not** work today is the existing scratch harness: running it against the current rules fails at its second check (`PERMISSION_DENIED: false for 'create' @ L50`) because it still assumes client-writable `meetings` and `submissions`. Phase 5 must rewrite that harness, not reuse it. [VERIFIED: emulator:exec probe 2026-11-28]

The delivery work is documentation plus a test matrix. The local baseline is already green for `flutter analyze` (no issues), `flutter test` (116/116), `flutter build web --no-wasm-dry-run` (built in 123.8s), 13/13 root Node tests, and 56/56 Functions unit tests. The Functions integration suite is **not** green when all ten files share one emulator run — a recipient-count assertion sees 4 events instead of 1 — but the same file passes alone, so the docs must specify one integration file per fresh `emulators:exec` run. [VERIFIED: shell probes 2026-11-28]

Two "looks done but isn't" gaps must be documented, not papered over: the PWA icon binaries referenced by `manifest.json` are absent (only `README.md` is committed), and `firebase-messaging-sw.js` still carries `PLACEHOLDER_PINNED_SDK_VERSION` in both `importScripts` URLs. A Web build succeeds without either, so "build green" is not the same as "installable PWA". No Chrome binary exists here, so Lighthouse must be recorded as operator UAT — and Chrome itself has deprecated the Lighthouse PWA category. [CITED: https://developer.chrome.com/docs/lighthouse/pwa/installable-manifest]

**Primary recommendation:** Finalize `classes` reads as teacher/student membership, keep every sensitive collection Admin-SDK-only, rewrite the scratch harness with `assertFails` cases for all four locked attack scenarios, extend the structural guard, and write one honest `docs/BUILD.md` that lists all six commands, native min-window-size hooks, toolchain gates, and the PWA prerequisites — while leaving billing copy untouched.

## Project Constraints (from AGENTS.md)

Actionable directives extracted from `./AGENTS.md` (authority equal to locked decisions):

- **Tech stack (locked):** Flutter single codebase for Web/Android/iOS/Linux/Windows/macOS + Riverpod + Material 3; Node.js Firebase Cloud Functions Gen 2 with Express-style routing; Firebase Auth, Firestore, FCM; Jitsi via `jitsi_meet_flutter_sdk`. [VERIFIED: AGENTS.md; app/pubspec.yaml:18-31]
- **Infrastructure cost:** Free-tier only, no paid services. Gen 2 requires Blaze with a billing account; decision is Blaze + $0 budget alert, documented honestly. Must stay in Phase 1/5 docs. [VERIFIED: AGENTS.md; docs/BILLING.md:1-49]
- **Security:** Custom-claims RBAC verified in Firestore Rules **and** every Cloud Function. Exam access/timing/grading server-enforced; client never authoritative. Room names generated server-side and hard to guess. [VERIFIED: AGENTS.md; firestore.rules:8-9]
- **Privacy/data:** No video recording or storage anywhere server-side. [VERIFIED: AGENTS.md]
- **Firebase environment:** Fresh project. No real credentials in this environment — placeholder config, VAPID/service-account guidance, custom-claims script only. [VERIFIED: AGENTS.md; app/lib/firebase_options.dart:32-44]
- **Desktop limitations:** No native FCM on desktop; fallback must be real (Firestore listeners + local notifications) and documented. [VERIFIED: AGENTS.md; app/lib/core/notifications/local_platform.dart:118-133]
- **GSD workflow enforcement:** Before using Edit/Write or other file-changing tools, start work through a GSD command (`/gsd-fast`, `/gsd-quick`, `/gsd-debug`, `/gsd-execute-phase`). Do not make direct repo edits outside a GSD workflow unless explicitly asked to bypass. [VERIFIED: AGENTS.md]
- **Conventions/architecture:** "Not yet established — follow existing patterns found in the codebase." No project skills found. [VERIFIED: AGENTS.md]
- **Scope:** No new product UI this phase (from CONTEXT.md).

**Stack-pin drift warning:** AGENTS.md's embedded STACK.md lists Flutter 3.50.0 / `cloud_firestore` 7.1.0 / `jitsi_meet_flutter_sdk` 13.2.0 / Node 22, but the committed manifests are newer: `cloud_firestore: 7.2.0`, `jitsi_meet_flutter_sdk: 13.3.4` [VERIFIED: app/pubspec.yaml:22-28], Node `"24"` [VERIFIED: functions/package.json:5-7], toolchain Flutter 3.50.1 / Dart 3.14.0 [VERIFIED: shell probe 2026-11-28]. Treat the checked-in manifests and the live toolchain as source of truth; do not "fix" them back to the AGENTS.md table. [ASSUMED: this drift is unintentional; no user decision recorded]

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Teacher roster authorization (`classes` reads) | Database / Storage (Firestore Rules) | Browser / Client (query shape) | Rules own the allow/deny decision; the client query must mirror the rule because rules are not filters [CITED: https://firebase.google.com/docs/firestore/security/rules-query] |
| Answer-key / submission / room-name confidentiality | Database / Storage (deny-all rules) | API / Backend (Admin SDK projections) | Raw collections are deny-all; only a verified-token Cloud Function releases sanitized data or the join capability [VERIFIED: firestore.rules:44-73] |
| Adversarial rule proof | Database / Storage (Firestore emulator) | Build/test tooling (`@firebase/rules-unit-testing`) | Only the rules-testing library can mock auth/claims against the emulator [CITED: https://firebase.google.com/docs/firestore/security/test-rules-emulator] |
| Six-target build/run docs | CDN / Static + device targets | Build/test tooling | Commands and native runner edits are per-target; one Flutter codebase produces all outputs [CITED: Flutter deployment docs] |
| PWA installability proof | CDN / Static | Browser / Client | Manifest + controlling service worker + icon binaries are a browser contract, not a Dart build result [CITED: https://developer.chrome.com/docs/lighthouse/pwa/installable-manifest] |
| Blaze/no-hard-cap warning | Build/test tooling (docs) | — | Operator-facing cost truth; no code path owns it [VERIFIED: docs/BILLING.md:6-45] |

## Standard Stack

No new runtime dependency is required or recommended this phase. Everything below is already pinned in the repo or already installed in the scratch harness; use the exact commands, do not add packages.

### Core

| Library / tool | Version | Purpose | Why Standard |
|----------------|---------|---------|--------------|
| Flutter SDK | 3.50.1 / Dart 3.14.0 | Web + Linux builds here; six-target docs | Installed at `/home/oncehuman/flutter-350/bin/flutter`; Web build proven this session [VERIFIED: shell probe 2026-11-28] |
| `firebase-tools` | 15.37.0 | Firestore/Auth/Functions emulators, rules deploy docs | `npx --yes firebase-tools@15.37.0` confirmed working [VERIFIED: shell probe 2026-11-28]; pinned in docs/SETUP.md:23 |
| `@firebase/rules-unit-testing` | 6.0.0 | Mock role claims + `assertFails`/`assertSucceeds` | Official rules-testing library; already in `/tmp/opencode/gsd-rules-test` [VERIFIED: /tmp/opencode/gsd-rules-test/package.json:11-13; CITED: https://firebase.google.com/docs/firestore/security/test-rules-emulator] |
| Node.js built-in `node:test` | Node 26 host | Root + Functions unit tests | Already used by all committed test scripts [VERIFIED: functions/package.json:9-12; scripts/test-firestore-rules.test.js:5-8] |
| `lighthouse` (operator-only, optional) | 13.6.0 | Documented PWA audit command | `npx lighthouse` is the documented path, but no Chrome binary here → operator UAT [VERIFIED: npm view 2026-11-28; CITED: Chrome docs] |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `firestore.indexes.json` | committed | Composite index for `notification_events` (`recipient_uids` CONTAINS + `created_at` DESC) and `submissions` | Reference in build docs; no index change required for teacher roster reads (equality + array-contains queries use built-in indexes) [VERIFIED: firestore.indexes.json:1-20] [ASSUMED: no new composite index needed — verify in emulator] |
| Java runtime | OpenJDK 27 | Firestore emulator prerequisite | Present [VERIFIED: shell probe 2026-11-28] |
| Chrome / `google-chrome` | — | Lighthouse target | Missing — see Environment Availability [VERIFIED: shell probe 2026-11-28] |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Rewriting the scratch harness | Patch the three stale `assertSucceeds` checks only | Rejected: current rules deny all `meetings`/`submissions` writes and reads, so the harness must assert denial, not success. Partial patching leaves contradictory evidence [VERIFIED: emulator probe + firestore.rules:44-73] |
| Adding `window_manager` / `window_size` packages for min window size | Native runner edits | Rejected: new package triggers the legitimacy gate and adds a desktop dependency; native GTK/AppKit/Win32 hooks need no package [CITED: docs.gtk.org GTK3 geometry hints] |
| Enabling teacher reads of individual `users/{studentUid}` docs | Teacher reads the roster embedded in `classes.student_ids` | Recommended: the client never reads student user docs, and rules cannot express a query-join. If literal per-student doc reads are required, it needs a server-written `teacher_uid` field (schema change, out of scope) [ASSUMED — see A1] |
| Running all integration tests in one emulator session | One file per fresh `emulators:exec` | One-file-per-run is required: shared emulator state produced `actual: 4, expected: 1` in `notification-events.integration.test.js` [VERIFIED: emulator probes 2026-11-28] |

**Installation:** None. Do not run `flutter pub add`, `npm install`, or `npx lighthouse` in this environment. If operator later formalizes the harness into the repo, add `@firebase/rules-unit-testing` as a **dev** dependency with `npm install --save-dev @firebase/rules-unit-testing@6.0.0` after the package gate.

**Version verification (performed this session):**
```
npm view @firebase/rules-unit-testing version  → 6.0.0
npm view lighthouse version                    → 13.6.0
npm view @firebase/rules-unit-testing scripts.postinstall → (empty)
```
[VERIFIED: npm registry + shell probe 2026-11-28]

## Package Legitimacy Audit

Gate run via `gsd_run query package-legitimacy check --ecosystem npm @firebase/rules-unit-testing lighthouse` plus registry/postinstall probes. Both package names are named in official Firebase/Chrome documentation, so the provenance rule is satisfied. [CITED: https://firebase.google.com/docs/firestore/security/test-rules-emulator; CITED: https://developer.chrome.com/docs/lighthouse/pwa/installable-manifest]

| Package | Registry | Age / published | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----------------|-----------|-------------|---------|-------------|
| `@firebase/rules-unit-testing` | npm | published 2026-10-07 | 1,898,138/wk | github.com/firebase/firebase-js-sdk | OK | Approved (already installed in scratch harness) |
| `lighthouse` | npm | published 2026-10-27 | 7,914,272/wk | github.com/GoogleChrome/lighthouse | OK | Approved for operator UAT only — not run here (no Chrome) |

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none
**Suspicious postinstall scripts:** none (both `postinstall` null/empty) [VERIFIED: npm registry probe 2026-11-28]
**New installs required by this phase:** none

## Architecture Patterns

### System Architecture Diagram

```
Developer / CI
     |
     +--> scripts/test-firestore-rules.test.js  (source guard, no emulator)
     |          |
     |          v
     +--> firestore.rules  --loaded by--> Firestore Emulator (8080)
     |          ^                              |
     |          |                              +--> @firebase/rules-unit-testing
     |          |                                     (mock tokens: admin / teacher / student)
     |          |                                            |
     |          |                                            +--> assertSucceeds / assertFails
     |          |
     |          +--> firebase emulators:exec --project demo-educonnect
     |
     +--> app/ Flutter (one codebase)
     |          |-- Web   --> flutter build web   --> build/web (+ manifest + SW + icons)
     |          |-- Linux --> flutter build linux --> build/linux/x64/release/bundle
     |          |-- Android / iOS / Windows / macOS --> toolchain-gated operator UAT
     |
     +--> docs/BUILD.md  (per-target commands, min window size, PWA prerequisites,
                          emulator-first test matrix, no-hard-cap billing pointer)
```

### Recommended Project Structure

```
docs/
├── BUILD.md                 # NEW: six-target build/run + min window size + PWA checklist
├── SETUP.md                 # existing; keep placeholder/credential-free contract
└── BILLING.md               # existing; do NOT soften the no-hard-cap caveat
scripts/
├── test-firestore-rules.test.js   # EXTEND: assert teacher/student classes scoping
└── (adversarial harness lives in /tmp/opencode/gsd-rules-test per locked decision)
/tmp/opencode/gsd-rules-test/
└── test.js                  # REWRITE: deny-all semantics + teacher roster scenarios
```

### Pattern 1: Finalize the two rule TODOs with query-shaped conditions

**What:** Replace `allow read: if signedIn();` on `classes` with conditions that exactly match the two production queries, and resolve the `users` roster TODO by treating `classes.student_ids` as the roster projection. Keep `users`, `exam_drafts`, `notification_events`, `meetings`, `exams`, `submissions` unchanged in their deny/owner shape.

**When to use:** Now — every access path is known from Phases 2-4, and the structural guard proves the fail-closed baseline.

**Example:**

```rules
match /classes/{classId} {
  allow read: if signedIn()
                && (request.auth.uid == resource.data.teacher_id
                    || request.auth.uid in resource.data.student_ids);
  allow write: if roleIs('admin');
}
```

**Verbatim values used above — quoted from the source of truth:**

- `firestore.rules:13-25`: `"function signedIn() {"`, `"return request.auth != null;"`, `"function roleIs(name) {"`, `"return signedIn() && request.auth.token.role == name;"`, `"function isOwner(uid) {"`, `"return signedIn() && request.auth.uid == uid;"`, `"function roleUnchanged() {"`, `"return request.resource.data.role == resource.data.role;"` [VERIFIED: firestore.rules:13-25]
- `firestore.rules:39-42`: `"match /classes/{classId} {"`, `"allow read: if signedIn();                                   // TODO Phase 2: teacher_id/student_ids membership"`, `"allow write: if roleIs('admin');"` [VERIFIED: firestore.rules:39-42]
- `functions/src/services/firestoreService.js:110-118`: `"class_id: classId,"`, `"batch_name: batchName,"`, `"teacher_id: teacherId,"`, `"student_ids: studentIds,"`, `"created_at: FieldValue.serverTimestamp(),"` [VERIFIED: functions/src/services/firestoreService.js:110-118]
- Teacher query, `app/lib/features/teacher/roster_screen.dart:61-64`: `".collection('classes')"`, `".where('teacher_id', isEqualTo: uid)"`, `".get();"` [VERIFIED: app/lib/features/teacher/roster_screen.dart:61-64]
- Student query, `app/lib/features/student/home_screen.dart:138-141`: `".collection('classes')"`, `".where('student_ids', arrayContains: uid)"`, `".get();"` [VERIFIED: app/lib/features/student/home_screen.dart:138-141]

The `in` operator against a list field and the "rules are not filters" rule are documented; each query must carry the same constraint as the rule. [CITED: https://firebase.google.com/docs/firestore/security/rules-query] Exact `arrayContains ↔ in` acceptance is [ASSUMED] and must be proven by an emulator `assertSucceeds` test.

**Anti-pattern:** Adding a `match /{document=**}` catch-all or `allow read: if request.auth != null` to make the roster screen work. Official docs list both as insecure patterns. [CITED: https://firebase.google.com/docs/firestore/security/insecure-rules]

### Pattern 2: Adversarial rules harness (rewrite, not extend-in-place)

**What:** Keep `demo-educonnect`, `host: '127.0.0.1'`, `port: 8080`, and role claims from `authenticatedContext`; flip stale success assertions to denials and add teacher-roster scenarios. Setup writes that rules reject go through `withSecurityRulesDisabled`.

**When to use:** All rule changes land with a paired `assertFails` test; no deployment without it.

**Example skeleton (values quoted below):**

```javascript
const testEnv = await initializeTestEnvironment({
  projectId: 'demo-educonnect',
  firestore: { rules, host: '127.0.0.1', port: 8080 },
});
const admin   = testEnv.authenticatedContext('admin-1', { role: 'admin' }).firestore();
const teacher = testEnv.authenticatedContext('teacher-1', { role: 'teacher' }).firestore();
const student = testEnv.authenticatedContext('student-1', { role: 'student' }).firestore();
const other   = testEnv.authenticatedContext('student-2', { role: 'student' }).firestore();
```

**Verbatim values used above:** `/tmp/opencode/gsd-rules-test/test.js:5-13`: `"projectId: 'demo-educonnect'"`, `"firestore: { rules, host: '127.0.0.1', port: 8080 }"`, `"authenticatedContext('admin-1', { role: 'admin' })"`, `"authenticatedContext('teacher-1', { role: 'teacher' })"`, `"authenticatedContext('student-1', { role: 'student' })"`, `"authenticatedContext('student-2', { role: 'student' })"` [VERIFIED: /tmp/opencode/gsd-rules-test/test.js:5-13]. Port 8080 matches `"firestore": { "port": 8080 }` [VERIFIED: firebase.json:14-19]. New fixture IDs (e.g. a second teacher UID) are [ASSUMED] test data, not product values. API quoted from official docs: `initializeTestEnvironment`, `authenticatedContext`, `unauthenticatedContext`, `withSecurityRulesDisabled`, `assertFails`, `assertSucceeds`, `clearFirestore`, `cleanup` [CITED: https://firebase.google.com/docs/firestore/security/test-rules-emulator].

**Required test matrix (minimum):**

| Scenario | Expected | Current harness state |
|----------|----------|-----------------------|
| Student reads `exams/{id}` (answer key) | `assertFails` | Already present, passes [VERIFIED: emulator probe] |
| Teacher/student writes `meetings` or `submissions` | `assertFails` | **Stale — asserts success and fails today** [VERIFIED: emulator probe] |
| Student reads own or another `submissions` doc | `assertFails` (deny-all) | **Stale — asserts success** [VERIFIED: emulator probe] |
| Student promotes own `users/{uid}.role` | `assertFails` | Present, passes [VERIFIED: emulator probe] |
| Student reads other teacher's class / unfiltered `classes` list | `assertFails` | Missing — add |
| Teacher reads own class via `where('teacher_id', isEqualTo: uid)` | `assertSucceeds` | Missing — add |
| Student reads own class via `where('student_ids', arrayContains: uid)` | `assertSucceeds` | Missing — add |
| Student reads own `exam_drafts` doc, not another's | `assertSucceeds` / `assertFails` | Missing — add |
| Student reads `notification_events` naming another UID | `assertFails` | Missing — add |
| Unauthenticated reads `classes` | `assertFails` | Missing — add |

Run with:
```
npx --yes firebase-tools@15.37.0 emulators:exec --only firestore --project demo-educonnect -- "node /tmp/opencode/gsd-rules-test/test.js"
```
[VERIFIED: docs/EMULATOR-VALIDATION.md:9-14 and successful/failed emulator probes 2026-11-28]

### Pattern 3: Document every target, prove only what tooling permits

**What:** One table of exact build commands and output paths, with a per-target "prerequisite / here-or-UAT" column and native min-window-size steps. Never claim a target built when it did not.

**When to use:** `docs/BUILD.md` creation.

**Example (commands — quoted values below):**

```bash
flutter build web --release              # -> build/web
flutter build appbundle                  # -> build/app/outputs/bundle/release/app.aab
flutter build apk --split-per-abi        # -> build/app/outputs/flutter-apk/
flutter build ipa                        # -> build/ios/ipa ( macOS + Xcode )
flutter build linux --release            # -> build/linux/x64/release/bundle
flutter build windows --release
flutter build macos --release
```

**Verbatim values used above:** Flutter deployment docs state `flutter build web` → `/build/web`; `flutter build appbundle` → `[project]/build/app/outputs/bundle/release/app.aab`; `flutter build apk --split-per-abi`; `flutter build ipa` → `build/ios/ipa`; `flutter build linux --release` → `build/linux/x64/release/bundle/`; `flutter build windows`; `flutter build macos`. [CITED: https://docs.flutter.dev/deployment/web.md, /deployment/android.md, /deployment/ios.md, /deployment/linux.md (building), /deployment/windows.md, /deployment/macos.md] The local Web command `flutter build web --no-wasm-dry-run` and its `✓ Built build/web` result are [VERIFIED: shell probe 2026-11-28]. Platform folders are marker-only (no native runner sources), so `flutter create --platforms=web,android,ios,linux,windows,macos .` must be documented as a prerequisite [VERIFIED: docs/SETUP.md:93-105; directory probe 2026-11-28].

**Native minimum window size (Linux, verified API):**
```cpp
GdkGeometry hints;
hints.min_width  = 600;
hints.min_height = 480;
gtk_window_set_geometry_hints(GTK_WINDOW(window), nullptr, &hints, GDK_HINT_MIN_SIZE);
```
`gtk_window_set_geometry_hints` sets minimum/maximum resize hints; `GdkGeometry.min_width`/`min_height` and `GDK_HINT_MIN_SIZE` are official GTK3 API [CITED: https://docs.gtk.org/gtk3/method.Window.set_geometry_hints.html; CITED: https://docs.gtk.org/gdk3/struct.Geometry.html]. The concrete values `600` / `480` are [ASSUMED] — recommended to match `kCompactBreakpoint = 600` [VERIFIED: app/lib/core/routing/adaptive_shell.dart:38-42]. macOS (`macos/Runner/MainFlutterWindow.swift`, `NSWindow.minSize`) and Windows (`windows/runner/win32_window.cpp`, `WM_GETMINMAXINFO`) hooks are [ASSUMED] — verify the generated file names after `flutter create` before writing them into the doc.

### Anti-Patterns to Avoid

- **Reuse the stale harness as-is:** it asserts client writes to `meetings`/`submissions` that the shipped rules deny; it fails with `PERMISSION_DENIED @ L50` [VERIFIED: emulator probe 2026-11-28].
- **Loosen `classes` to `signedIn()` to keep the roster screen working:** that is exactly the insecure "any authenticated user" pattern [CITED: https://firebase.google.com/docs/firestore/security/insecure-rules].
- **Treat a passing Web build as PWA installability:** icons and the SW SDK pin are placeholders; build success does not prove installability [VERIFIED: app/web/icons/README.md; app/web/firebase-messaging-sw.js:10-11].
- **Run all integration tests in one emulator session:** shared state breaks count assertions; use one file per fresh `emulators:exec` [VERIFIED: emulator probes 2026-11-28].
- **Edit rules in the Firebase console:** `firestore.rules` is the single source of truth; a later CLI deploy overwrites console edits [VERIFIED: docs/SETUP.md:163-166].
- **Soften the billing text:** keep "budget alert is NOT a spend cap" and "no cap is instantaneous or hard" in final docs [VERIFIED: docs/BILLING.md:13-25].

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Mocking Firebase Auth tokens in rules tests | Custom JWT generator / hand-rolled auth stub | `@firebase/rules-unit-testing` `authenticatedContext(uid, { role })` | Only this library supports mocking auth for Rules evaluation [CITED: https://firebase.google.com/docs/firestore/security/test-rules-emulator] |
| Emulator lifecycle orchestration | Custom process manager / background servers | `firebase emulators:exec --only firestore ... -- "<test cmd>"` | Starts and shuts down cleanly; already used in Phase 1 evidence [VERIFIED: docs/EMULATOR-VALIDATION.md:9-14] |
| Proving rules are fail-closed by reading source alone | New static analyzer | `node --test scripts/test-firestore-rules.test.js` + emulator `assertFails` | Structural guard covers source shape; emulator covers evaluation semantics [VERIFIED: 13/13 root tests pass] |
| Desktop min window size via a new Flutter plugin | `window_manager` / `window_size` dependency | Native runner geometry hints (GTK verified) | No new package, no legitimacy gate, no runtime plugin surface |
| PWA installability by adding a manifest file | More config only | Manifest + controlling service worker + real icon binaries + browser check | Manifest is necessary but not sufficient [CITED: https://developer.chrome.com/docs/lighthouse/pwa/installable-manifest] |
| Six-target build matrix from memory | Guessed flag combinations | Official Flutter deployment pages per target | Avoid stale flags; e.g. `--web-content-hash` is 3.50+ only [CITED: https://docs.flutter.dev/deployment/web.md] |

**Key insight:** rules correctness is a two-layer proof — a source-level guard for shape and an emulator for evaluation. Neither substitutes for the other, and the existing harness currently fails the second layer.

## Common Pitfalls

### Pitfall 1: Stale adversarial harness (active failure)
**What goes wrong:** The scratch harness asserts `assertSucceeds` for teacher meeting creation and student submission creation/reads. Current rules say `allow read: if false; allow write: if false;` for both collections.
**Why it happens:** The harness was written against an earlier Phase 1 draft that had `ownsSubmission`-style client paths; Phase 2/4 moved all of those to Admin SDK.
**How to avoid:** Rewrite the harness around deny-all semantics; keep only the still-valid checks (exam denial, role immutability) and add the missing roster/ownership scenarios.
**Warning signs:** `PERMISSION_DENIED: false for 'create' @ L50` (exact observed output). [VERIFIED: emulator probe 2026-11-28]

### Pitfall 2: Rules are not filters
**What goes wrong:** Tightening `classes` to `request.auth.uid == resource.data.teacher_id || request.auth.uid in resource.data.student_ids` will make an unfiltered `collection('classes').get()` fail even for a valid teacher.
**Why it happens:** Rules evaluate the query's potential result set, not returned documents.
**How to avoid:** Keep the client queries exactly as shipped — `.where('teacher_id', isEqualTo: uid)` and `.where('student_ids', arrayContains: uid)` — and add an emulator test that proves both are allowed.
**Warning signs:** `PERMISSION_DENIED` on a list query that "looks correct" in the UI. [CITED: https://firebase.google.com/docs/firestore/security/rules-query; VERIFIED: query source lines above]

### Pitfall 3: Integration suite state bleed
**What goes wrong:** Running `node --test functions/test/integration/*.test.js` in one emulator session fails with `actual: 4, expected: 1` at `notification-events.integration.test.js:77`; `--test-concurrency=1` does not help because the files share emulator state sequentially too.
**Why it happens:** The emulator persists data between test files in one session; official docs warn about stateful emulator interference.
**How to avoid:** One `emulators:exec` invocation per integration file. The failing file passes alone (`1/1`, exit 0).
**Warning signs:** Count assertions drifting upward when the suite grows. [VERIFIED: emulator probes 2026-11-28; CITED: https://firebase.google.com/docs/firestore/security/test-rules-emulator]

### Pitfall 4: Toolchain gates are real, not documentation noise
**What goes wrong:** `flutter doctor` reports Android SDK missing, Chrome missing, CMake and ninja missing for Linux; only clang 22.1.8, pkg-config and GTK3 are present.
**Why it happens:** This environment never installed mobile/desktop SDKs.
**How to avoid:** Build Web here; mark Linux as "blocked unless cmake+ninja installed" (GTK3 and clang are present); record the other four as operator UAT with exact commands.
**Warning signs:** `flutter build linux` failing before compilation. [VERIFIED: flutter doctor -v probe 2026-11-28]

### Pitfall 5: PWA assets are placeholders
**What goes wrong:** `manifest.json` references `icons/192.png`, `icons/512.png`, `icons/maskable.png`, but `app/web/icons/` contains only `README.md`; `build/web/icons/` has the same. `index.html` also references `apple-touch-icon.png`.
**Why it happens:** Binary images were deliberately not committed; the README says to supply them before an installability audit.
**How to avoid:** Build docs must list the four binaries as operator prerequisites and state that deploy/installability is gated on them.
**Warning signs:** Lighthouse/DevTools "no suitable icon" or missing install prompt. [VERIFIED: app/web/icons/README.md; app/web/manifest.json:9-27; build/web directory probe]

### Pitfall 6: Unpinned web push service worker
**What goes wrong:** `firebase-messaging-sw.js` has `PLACEHOLDER_PINNED_SDK_VERSION` in both `importScripts` URLs and placeholder Firebase config values.
**Why it happens:** No authoritative version could be verified in earlier phases; the file documents the substitution steps.
**How to avoid:** Keep it explicit in `docs/BUILD.md`: source the version from FlutterFire's `firebase_sdk_version.dart`, replace in both URLs, serve over HTTPS, then do the push E2E. Do not claim web push works today.
**Warning signs:** `getToken()` failing silently or background notifications never arriving. [VERIFIED: app/web/firebase-messaging-sw.js:1-16]

### Pitfall 7: Lighthouse PWA audit is deprecated
**What goes wrong:** Chrome marks PWA testing in Lighthouse as deprecated and points to DevTools PWA tooling; installability still requires manifest properties but the audit alone is not authoritative.
**Why it happens:** Chrome changed its installability criteria.
**How to avoid:**honor the locked decision — no Chrome here, so document operator UAT with the exact `npx lighthouse` command **and** note the deprecation and DevTools alternative.
**Warning signs:** A green Lighthouse PWA score but no `beforeinstallprompt`. [CITED: https://developer.chrome.com/docs/lighthouse/pwa/installable-manifest]

### Pitfall 8: Node engine mismatch on this host
**What goes wrong:** `engines.node` is `"24"` with `engine-strict=true`, but the host is Node v26.10.0; a fresh install fails `EBADENGINE`. Existing `functions/node_modules` allows unit tests to run (56/56 passed).
**Why it happens:** Dependency floor (`@firebase/database` ≥24.12.0) and a strict npmrc.
**How to avoid:** Document unit tests as runnable with the existing install here; flag clean-install reproducibility as operator UAT on Node 24. Do not "fix" the pin to 26.
**Warning signs:** `npm --prefix functions install` failing with EBADENGINE. [VERIFIED: functions/package.json:5-7; functions/.npmrc; docs/EMULATOR-VALIDATION.md:36-40; shell probe]

## Code Examples

Verified patterns from official sources and the checked-in repo.

### Rules structural guard extension

`scripts/test-firestore-rules.test.js:77-85` already forbids unconditional allows, catch-all matches, and signed-in-only writes. Add assertions that the `classes` block no longer contains `allow read: if signedIn();` and that both `teacher_id` and `student_ids` appear in the read condition. Keep the exact four-space indentation discipline of `collectionBlock()` at lines 18-27 and the comment filtering at lines 14 and 91-96. [VERIFIED: scripts/test-firestore-rules.test.js:14-27, 77-85, 91-107]

### Test matrix commands — verified green baseline

```
node --test scripts/test-firestore-rules.test.js scripts/test-setClaims.test.js   # 13/13 pass
node --test functions/test/*.test.js                                              # 56/56 pass
cd app && flutter analyze                                                         # no issues
cd app && flutter test                                                            # 116/116 pass
cd app && flutter build web --no-wasm-dry-run                                     # ✓ Built build/web
```
[VERIFIED: shell probes 2026-11-28; commands derived from functions/package.json:9-12, docs/SETUP.md:107-118, docs/TOOLCHAIN-VALIDATION.md:9-14]

### Integration test command — one file per emulator run

```
npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/<one-file>.test.js"
```
Quoted values: `firebase-tools@15.37.0` [VERIFIED: docs/SETUP.md:22-23]; emulator set and port layout [VERIFIED: docs/SETUP.md:138-155; firebase.json:14-19]; project alias `demo-educonnect` [VERIFIED: .firebaserc:1-5]. The placeholder `<one-file>` is [ASSUMED] shell notation. Ten integration files exist [VERIFIED: directory probe].

### Billing copy to preserve verbatim

> "A budget alert is NOT a spend cap." and "No cap is instantaneous or hard. The only true stop is disabling billing." [VERIFIED: docs/BILLING.md:13-25]

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Client-writable `submissions` / `meetings` with owner checks | Admin-SDK-only collections; clients get sanitized projections via verified-token routes | Phase 2 (this project) | Scratch harness from Phase 1 is obsolete and must be rewritten [VERIFIED: firestore.rules:44-73] |
| Lighthouse PWA category as the installability gate | Chrome DevTools PWA tooling; Lighthouse PWA testing deprecated | Current Chrome docs | Document UAT with both, do not promise a green Lighthouse score [CITED: https://developer.chrome.com/docs/lighthouse/pwa/installable-manifest] |
| `flutter build web` without content hashing | `--web-content-hash` (Flutter 3.50+) | Flutter 3.50 | Optional here; note it requires an upgraded `index.html` bootstrap [CITED: https://docs.flutter.dev/deployment/web.md] |
| Node 22 default for Functions | Node 24 pin in `functions/package.json` (Gen 2) | This project, Phase 1→4 | Host Node 26 cannot clean-install; keep the pin [VERIFIED: functions/package.json:5-7] |
| Rules role lookups via `get()` on user docs | Token claim `request.auth.token.role` | Phase 1 design | Avoids a billed read per evaluation; keep role immutable to clients [VERIFIED: firestore.rules:17-25] |

**Deprecated/outdated:** Lighthouse PWA category (above); the Phase 1 scratch harness semantics; Node 18/20 for Functions (decommissioned/deprecated per project research).

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | "Teachers read their students" means reading `classes.student_ids` (roster projection); individual student `users/{uid}` docs stay owner/admin-only because the client never reads them and rules cannot query-join | Architecture Pattern 1, Alternatives | If literally per-student docs were intended, need a server-written `teacher_uid` field — schema change; confirm before locking |
| A2 | Recommended desktop minimum window size 600×480 logical px (width aligned to `kCompactBreakpoint = 600`) | Pattern 3 | Cosmetic if different; must be explicit in docs per locked decision |
| A3 | macOS `NSWindow.minSize` in `MainFlutterWindow.swift` and Windows `WM_GETMINMAXINFO` in `win32_window.cpp` are the native min-size hooks | Pattern 3 | Doc instructions could point at wrong generated filenames; verify after `flutter create` |
| A4 | Firestore accepts `where('student_ids', arrayContains: uid)` under `request.auth.uid in resource.data.student_ids` | Pattern 1/2 | Emulator test will falsify or confirm; cannot claim verified from docs alone |
| A5 | No new composite index is needed for the tightened `classes` reads | Supporting table | Deploy would return a FAILED_PRECONDITION link; emulator list query will reveal it |
| A6 | AGENTS.md's older stack pins are stale relative to checked-in manifests | Project Constraints | If the user intended the older pins, docs would contradict a locked decision — confirm only if challenged |
| A7 | `<one-file>` loop notation in the integration command is understandable shell pseudocode | Code Examples | Minor ambiguity; planner can spell out a `for f in ...` loop |

Everything not listed above is tagged `[VERIFIED: …]` from a file read or tool probe this session, or `[CITED: …]` from an official documentation page fetched this session.

## Open Questions

1. **Exact meaning of "their students under rules"**
   - What we know: `RosterScreen` reads only `classes` where `teacher_id == uid` and renders `student_ids`; no teacher code reads student `users` docs. [VERIFIED: roster_screen.dart:1-68; codebase grep]
   - What's unclear: whether the locked decision requires direct teacher reads of `users/{studentUid}`.
   - Recommendation: implement the classes-roster projection, state the interpretation explicitly in `docs/BUILD.md`, and add a confirmation checkpoint if per-student doc reads are demanded.

2. **Linux build here or UAT?**
   - What we know: GTK3 + clang present; CMake and ninja missing; `flutter doctor` marks the Linux toolchain broken. [VERIFIED: shell probe]
   - What's unclear: whether installing `cmake` and `ninja` is permitted in this environment.
   - Recommendation: record Linux as "blocked — install cmake + ninja to unblock"; do not claim a Linux build unless it actually runs.

3. **Where to keep the rewritten harness long-term**
   - What we know: locked decision says extend the scratch harness in `/tmp/opencode/gsd-rules-test`; that path is outside the repo and will not survive a fresh checkout.
   - What's unclear: whether to copy it into `scripts/` as a tracked dev test.
   - Recommendation: keep the scratch copy for this phase's proof, and document the full harness source in `docs/BUILD.md` so an operator can recreate it; do not add a new package or repo file without user direction.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Flutter SDK | Web/Linux builds, six-target docs | ✓ | 3.50.1 / Dart 3.14.0 at `/home/oncehuman/flutter-350/bin/flutter` | — |
| Node.js | Node unit suites, emulator harness | ✓ (host) | v26.10.0 | Functions clean install needs Node 24 (engine-strict) — operator UAT |
| Java | Firestore emulator | ✓ | OpenJDK 27 | — |
| firebase-tools | Emulators, rules deploy docs | ✓ via npx | 15.37.0 | — |
| `@firebase/rules-unit-testing` | Adversarial harness | ✓ (scratch dir) | 6.0.0 | Recreate via `npm install` in scratch dir |
| Chrome / chromium | Lighthouse PWA audit | ✗ | — | Operator UAT with exact `npx lighthouse` command + DevTools PWA check |
| Android SDK / adb | Android APK/AAB build | ✗ | — | Toolchain-gated UAT with exact commands |
| Xcode / xcrun | iOS + macOS builds | ✗ | — | Toolchain-gated UAT (must be a macOS host) |
| CMake | Linux desktop build | ✗ | — | Install `cmake` to unblock, else UAT |
| ninja | Linux desktop build | ✗ | — | Install `ninja` to unblock, else UAT |
| clang | Linux desktop build | ✓ | 22.1.8 | — |
| GTK3 dev files | Linux desktop build | ✓ | `pkg-config gtk+-3.0` present | — |
| Platform runner sources | Native min-window-size edits | ✗ (marker-only folders) | — | `flutter create --platforms=... .` first, then native edits |

**Missing dependencies with no fallback here:** Chrome (PWA audit), Android SDK, Xcode, CMake, ninja.
**Missing dependencies with fallback:** Node 24 clean install (existing `node_modules` runs unit tests; document operator clean-install UAT); platform runner sources (`flutter create` regeneration documented in `docs/SETUP.md:93-105`).
**Verified green without new installs:** 13/13 root Node tests, 56/56 Functions unit tests, `flutter analyze` clean, 116/116 Flutter tests, Web build. [VERIFIED: shell probes 2026-11-28]

## Security Domain

> Included because `workflow.security_enforcement` is `true` (ASVS level 1) in `.planning/config.json`.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|------------------|
| V2 Authentication | Indirect | Role comes only from `request.auth.token.role` — a verified Admin SDK claim; never from client data [VERIFIED: firestore.rules:8-9, 17-19] |
| V3 Session Management | No | No session code changes this phase |
| V4 Access Control | Yes | Role/ownership-scoped `classes` reads; deny-all for `meetings`/`exams`/`submissions`; owner-scoped `exam_drafts`/`notification_events`; no catch-all match [VERIFIED: firestore.rules:27-93] |
| V5 Input Validation (data validation in rules) | Yes | `affectedKeys().hasOnly(['fcm_tokens'])` + `roleUnchanged()` on `users` updates [VERIFIED: firestore.rules:32-35] |
| V6 Cryptography | No | Room-name generation unchanged (Phase 2); no crypto work here |

### Known Threat Patterns for Firestore Rules + Flutter/Firebase stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Student self-promotes `users.role` | Elevation of privilege | Role immutable to clients; Admin SDK only; `roleUnchanged()` + `hasOnly(['fcm_tokens'])`; `assertFails` test [VERIFIED: firestore.rules:32-35] |
| Student reads exam answer key | Information disclosure | `exams` deny-all; sanitized server projection; `assertFails` test [VERIFIED: firestore.rules:53-61] |
| Cross-user submission takeover / grade patch | Tampering | `submissions` deny-all; Admin SDK sole writer; rewrite stale harness checks to `assertFails` [VERIFIED: firestore.rules:63-73] |
| Teacher enumerates another teacher's roster / any signed-in user lists all classes | Information disclosure | Query-shaped membership rule + unfiltered-list `assertFails` test [CITED: https://firebase.google.com/docs/firestore/security/rules-query] |
| Room-name (bearer capability) leak via raw `meetings` read | Information disclosure | `meetings` deny-all; join URL released only by authorized route [VERIFIED: firestore.rules:44-51] |
| Admin SDK bypass of rules | Repudiation / control gap | Authorization duplicated in `requireRole` middleware; rules are not the only defense [VERIFIED: firestore.rules:8-9; PITFALLS.md:195-201] |

ASVS categories checked against the phase's actual stack (Firestore rules, emulator harness, build docs); no payment, proctoring, or video-storage surfaces are in scope. [VERIFIED: REQUIREMENTS.md:87-101 Out of Scope]

## Sources

### Primary (HIGH confidence — direct tool/file evidence this session)
- `firestore.rules` (full read) — current fail-closed contract and both TODOs.
- `scripts/test-firestore-rules.test.js`, `scripts/test-setClaims.test.js` — structural guard shape.
- `/tmp/opencode/gsd-rules-test/test.js` + live `emulators:exec` run — stale harness failure and passing baseline checks.
- `firebase.json`, `firestore.indexes.json`, `.firebaserc`, `functions/package.json`, `functions/.npmrc`, `app/pubspec.yaml`, `app/lib/main.dart`, `app/lib/core/routing/adaptive_shell.dart`, `app/lib/features/teacher/roster_screen.dart`, `app/lib/features/student/home_screen.dart`, `app/lib/core/notifications/local_platform.dart`, `app/lib/firebase_options.dart`, `app/web/manifest.json`, `app/web/firebase-messaging-sw.js`, `app/web/icons/README.md`, `docs/SETUP.md`, `docs/BILLING.md`, `docs/EMULATOR-VALIDATION.md`, `docs/TOOLCHAIN-VALIDATION.md` — all read this session.
- Shell probes: `flutter --version`, `flutter doctor -v`, `node --version`, `java -version`, `npx firebase-tools --version`, `node --test` runs, Web build, emulator runs, `npm view`, `pkg-config`.

### Secondary (MEDIUM confidence — official docs fetched this session)
- https://firebase.google.com/docs/firestore/security/rules-conditions — conditions, `get()` billing, access-call limits.
- https://firebase.google.com/docs/firestore/security/rules-query — rules are not filters; query constraints must match rules.
- https://firebase.google.com/docs/firestore/security/insecure-rules — open access / `auth != null` anti-patterns; rules playground.
- https://firebase.google.com/docs/firestore/security/test-rules-emulator — `rules-unit-testing` API, `emulators:exec`, stateful-emulator warnings, rule coverage endpoint.
- https://docs.flutter.dev/deployment/web.md, /deployment/android.md, /deployment/ios.md, /deployment/windows.md, /deployment/macos.md, /platform-integration/linux/building.md — build commands and output paths.
- https://developer.chrome.com/docs/lighthouse/pwa/installable-manifest — manifest criteria and Lighthouse PWA deprecation.
- https://docs.gtk.org/gtk3/method.Window.set_geometry_hints.html, https://docs.gtk.org/gdk3/struct.Geometry.html — native Linux min-size API.

### Tertiary (LOW confidence — project research carried forward / inference)
- `.planning/research/PITFALLS.md` and `SUMMARY.md` (2026-11-22) — threat patterns and phase-5 research flags; community-only items remain LOW.
- macOS/Windows native min-size hooks and the 600×480 value — [ASSUMED], see Assumptions Log A2/A3.

## Metadata

**Confidence breakdown:**
- Standard stack: MEDIUM — versions verified on npm registry and in manifests; no new installs; Context7 unavailable.
- Architecture: MEDIUM — official Firebase/Flutter docs plus direct reads of every access path; the "their students" interpretation is the one gap.
- Pitfalls: HIGH for the stale harness / integration state bleed / PWA placeholders (reproduced with tool output this session); MEDIUM for the rest (official docs); LOW for native macOS/Windows details.
- Security domain: MEDIUM — ASVS mapping derived from verified rule values and official insecure-rules guidance.

**Research date:** 2026-11-28
**Valid until:** 2026-12-28 (30 days; rules and Flutter build commands are stable, but re-check Chrome/Lighthouse guidance sooner)
**Nyquist validation:** Validation Architecture section intentionally omitted — `workflow.nyquist_validation` is `false` in `.planning/config.json`. [VERIFIED: .planning/config.json:21-55]
**Runtime State Inventory:** Not applicable — Phase 5 is finalization/documentation/testing, not a rename, rebrand, refactor, or migration.
