# EduConnect — Test & Build Results (Phase 5)

**Recorded:** 2026-11-28
**Checkout:** `/home/oncehuman/Ashish/teaching_app` (commit baseline `82b7672`)
**Environment:** Flutter 3.50.1 / Dart 3.14.0 at `/home/oncehuman/flutter-350/bin/flutter`; Node v26.10.0 host; OpenJDK 27; `firebase-tools` 15.37.0 via `npx`; `firebase-admin` 14.5.1 already installed under `functions/node_modules`.

This file records **only commands actually executed in this environment**, with their exact exit results. A command that was not run is not reported as green. Targets that require an SDK or toolchain absent here are listed as operator UAT in the final section. No live Firebase project, credential, or service account was contacted; all Firebase work uses `demo-educonnect` and the local emulator suite.

## Result table

| Command | Target | Result | Exit code |
|---------|--------|--------|-----------|
| `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/notification-events.integration.test.js"` | Functions integration — `notification_events` fan-out/count | PASS — 1 test, 1 pass, 0 fail; `notifyClass persists exactly one answer-free, recipient-scoped event`. Count assertion `snap.size == 1` held (no shared-state inflation). | 0 |
| `node --test scripts/test-firestore-rules.test.js scripts/test-setClaims.test.js` | Root Node structural + claims guards | PASS — 15 tests, 15 pass, 0 fail (explicit two tracked files; no emulator harness pulled in). | 0 |
| `NODE_PATH=/tmp/opencode/gsd-rules-test/node_modules npx --yes firebase-tools@15.37.0 emulators:exec --only firestore --project demo-educonnect -- "node --test scripts/test-firestore-rules.adversarial.test.js"` | Adversarial Firestore rules harness — finalized membership/roster contract | PASS — `ALL 16 EMULATOR RULE CHECKS PASSED`, 1 test file, 0 fail. Credential-free; run against `demo-educonnect`. A fresh checkout installs `scripts/rules-harness/package.json` dev dependency instead of the scratch `NODE_PATH`. | 0 |
| `node --test functions/test/*.test.js` | Functions unit tests (direct root invocation) | PASS — 56 tests, 56 pass, 0 fail. | 0 |
| `npm --prefix functions test` | Functions unit tests via their package script | PASS — 56 tests, 56 pass, 0 fail. | 0 |
| `cd app && /home/oncehuman/flutter-350/bin/flutter analyze` | Flutter static analysis | PASS — `No issues found! (ran in 4.3s)`. | 0 |
| `cd app && /home/oncehuman/flutter-350/bin/flutter test` | Flutter unit/widget tests | PASS — 116/116 tests, `All tests passed!`. | 0 |
| `cd app && /home/oncehuman/flutter-350/bin/flutter build web --no-wasm-dry-run` | Web build | PASS — `✓ Built build/web` (86.2s); `build/web/index.html` present. | 0 |
| `sudo pacman -S --noconfirm cmake ninja` | Linux toolchain install | PASS — cmake 4.4.4 and ninja 1.13.2 installed; exit 0 (three mirror 404 warnings were followed by successful downloads/installs). | 0 |
| `cd app && /home/oncehuman/flutter-350/bin/flutter build linux --release` | Linux desktop build | NOT BUILT — exit 1, `ninja: error: unknown target 'install'`; `build/linux/x64/release/bundle` absent. Root cause: marker-only Phase 1 `linux/CMakeLists.txt`, not a product defect. Recorded as operator UAT, never green. | 1 |

## Functions integration — one file per fresh emulator session

```bash
npx --yes firebase-tools@15.37.0 emulators:exec \
  --only auth,functions,firestore --project demo-educonnect -- \
  "node --test functions/test/integration/notification-events.integration.test.js"
```

Observed evidence:

```text
✔  functions: Loaded functions definitions from source: api.
i  Running script: node --test functions/test/integration/notification-events.integration.test.js
✔ notifyClass persists exactly one answer-free, recipient-scoped event (5774.049555ms)
ℹ tests 1
ℹ pass 1
ℹ fail 0
✔  Script exited successfully (code 0)
```

Notes about this run:

- This is a **fresh `emulators:exec` session for this single file**. Running several integration files in one emulator session lets one file's writes inflate another file's count assertion (`notification-events.integration.test.js` previously observed `actual: 4, expected: 1` when the suite shared state). Every integration file must be invoked in its own session; do not summarise a multi-file shared-state run as green.
- The emulator reported `demo-educonnect` as a demo project and refused non-emulated service access. The Functions emulator logged `Your requested "node" version "24" doesn't match your global version "26". Using node@26 from host` — the test ran on the host Node version, and no deploy or install was attempted.
- A `MetadataLookupWarning` (`ETIMEDOUT, ENOTFOUND`) appeared because no ADC credentials exist here; this is expected for the credential-free demo run and did not affect the assertion.
- The test injects a fake sender; no live FCM endpoint was called and no credential path was referenced.

## Verified-green baseline suites

Run in this exact order from the checkout root (Node suites), then from `app/` (Flutter suites). The root Node command names the two tracked files explicitly so the emulator-backed adversarial harness is not pulled into a non-emulator run.

### Root Node structural and claims guards

```bash
node --test scripts/test-firestore-rules.test.js scripts/test-setClaims.test.js
```

Result: `ℹ tests 15`, `ℹ pass 15`, `ℹ fail 0`, exit `0`. This includes the finalized `classes` membership guard and the no-unresolved-marker check from 05-01.

### Functions unit tests — package script

```bash
npm --prefix functions test
```

Result: `ℹ tests 56`, `ℹ pass 56`, `ℹ fail 0`, exit `0`. The equivalent direct invocation `node --test functions/test/*.test.js` from the checkout root was also run: 56 pass, 0 fail, exit `0`. Neither invocation touched the `functions/test/integration/` directory.

### Flutter static analysis

```bash
cd app && /home/oncehuman/flutter-350/bin/flutter analyze
```

Result: `No issues found! (ran in 4.3s)`, exit `0`.

### Flutter tests

```bash
cd app && /home/oncehuman/flutter-350/bin/flutter test
```

Result: `01:21 +116: All tests passed!` (116/116), exit `0`.

### Web build

```bash
cd app && /home/oncehuman/flutter-350/bin/flutter build web --no-wasm-dry-run
```

Result: `✓ Built build/web` (86.2s), exit `0`; `build/web/index.html` confirmed present. This proves the Web **build** only — it is not a PWA installability or push-delivery proof (see operator UAT).

No package was installed and no pinned version was changed to obtain these results; the Functions tests used the already-present `functions/node_modules`.

## Linux desktop target — toolchain installed, build blocked by marker scaffold

Toolchain install (user-approved system package manager; no new Flutter package, no npm install):

```bash
sudo pacman -S --noconfirm cmake ninja
```

Result: exit `0`. Post-install probe: `cmake version 4.4.4`, `ninja 1.13.2`, both on `PATH`. pacman printed three mirror `404` warnings for the cmake package before a working mirror served it; the transaction completed and both binaries work.

Release build attempt:

```bash
cd app && /home/oncehuman/flutter-350/bin/flutter build linux --release
```

Result: exit `1`. Observed tail:

```text
CMake Warning (unused-cli):
  Manually-specified variables were not used by the project:

    FLUTTER_TARGET_PLATFORM


ninja: error: unknown target 'install'
Build process failed
```

Bundle check: `test -d build/linux/x64/release/bundle` → **false** (no bundle exists). No Linux artifact is claimed.

Root cause (read from the checkout and the installed Flutter tool, not inferred from the error alone):

- `app/linux/CMakeLists.txt` is the Phase 1 **marker-only scaffold**: its first lines say `PLACEHOLDER / generator-shape marker — Phase 1 scaffold` and it contains only `cmake_minimum_required(VERSION 3.10)` and `project(educonnect LANGUAGES CXX)`. It has no `install()` rule and no `flutter-gtk` runner sources.
- Flutter 3.50.1's `packages/flutter_tools/lib/src/linux/build_linux.dart:219` invokes `ninja -C <buildDir> install`, so a generated project is required for that target to exist. The failed configure produced a `build.ninja` with only `all`, `clean`, `help`, `edit_cache`, `rebuild_cache` targets — no `install`.
- Regenerating the native scaffold (`flutter create --platforms=web,android,ios,linux,windows,macos .`, documented in `docs/SETUP.md` §7) is an operator prerequisite and a structural change outside this documentation/test-recording plan, so it was deliberately **not** performed here. This is a scaffold/toolchain gate, not a product build regression.

Status: **toolchain-gated UAT — NOT built in this environment.** An operator with the regenerated native runner sources should reproduce the exact build command above and confirm `build/linux/x64/release/bundle` exists.

## Operator UAT (toolchain-gated — not executed here)

Android, iOS, Windows, and macOS builds were **not executed in this environment** (SDK/toolchain gated). Exact build commands are documented; validation is operator UAT — each is a **toolchain-gated UAT** target, never a green result here. The Linux build above was attempted and failed on the marker-only native scaffold, so it is also recorded as toolchain-gated UAT rather than a pass. PWA Lighthouse auditing (no Chrome binary here), PWA installability (placeholder icon binaries and unpinned service-worker SDK), clean Node 24 installs (host is Node 26 with `engine-strict=true`), and device-level Jitsi/push smoke tests are likewise operator UAT. These targets are not marked green anywhere in this log.
