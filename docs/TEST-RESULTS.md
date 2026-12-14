# EduConnect — Test & Build Results (Phase 11)

**Recorded:** 2026-12-14
**Checkout:** `/home/oncehuman/Ashish/teaching_app` (11-03 run baseline `22b4992`; the 11-03 docs commits on top do not change the code under test)
**Environment:** Flutter 3.50.1 / Dart 3.14.0 at `/home/oncehuman/flutter-350/bin/flutter`; host Node v26.10.0 (Functions pin `engines.node = "24"`; the emulator `node@26 from host` warning is expected environment noise, recorded here rather than chased); OpenJDK 27; `firebase-tools` 15.37.0 via `npx`; `firebase-admin` 14.5.1 already installed under `functions/node_modules`.

This file records **only commands actually executed in this environment during the Phase 11 run**, each with its observed count and exit code. A command that was not run is not reported as green. Targets that require an SDK or toolchain absent here are listed as operator UAT in the final section. No live Firebase project, credential, or service account was contacted; all Firebase work uses `demo-educonnect` and the local emulator suite, and the `MetadataLookupWarning` from the credential-free run is expected noise. The quota estimate that pairs with this record lives in [`docs/BUILD.md`](BUILD.md) §10 — this file is the sole source of truth for verification status, and the quota section makes no green claim of its own.

## Result table

| Suite / target | Exact command | Run here? | Result (count + exit code) |
|---|---|---|---|
| Root Node rules-source guards | `node --test scripts/test-firestore-rules.test.js` | Yes | PASS — 18 tests, 18 pass, 0 fail, exit 0 |
| Adversarial Firestore rules harness | `npm --prefix scripts/rules-harness test` | Yes | PASS — ALL 88 EMULATOR RULE CHECKS PASSED, exit 0 |
| Functions unit tests | `npm --prefix functions test` | Yes | PASS — 278 tests, 278 pass, 0 fail, exit 0 |
| Integration — admin | `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/admin.integration.test.js"` | Yes | PASS — 11 tests, 11 pass, 0 fail, exit 0 |
| Integration — adversarial-hardening (11-01) | `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/adversarial-hardening.integration.test.js"` | Yes | PASS — 7 tests, 7 pass, 0 fail, exit 0 |
| Integration — announcement | `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/announcement.integration.test.js"` | Yes | PASS — 7 tests, 7 pass, 0 fail, exit 0 |
| Integration — claims | `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/claims.integration.test.js"` | Yes | PASS — 3 tests, 3 pass, 0 fail, exit 0 |
| Integration — claims-last-admin | `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/claims-last-admin.integration.test.js"` | Yes | PASS — 4 tests, 4 pass, 0 fail, exit 0 |
| Integration — class-overrides | `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/class-overrides.integration.test.js"` | Yes | PASS — 5 tests, 5 pass, 0 fail, exit 0 |
| Integration — exam-read | `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/exam-read.integration.test.js"` | Yes | PASS — 5 tests, 5 pass, 0 fail, exit 0 |
| Integration — exam-submit | `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/exam-submit.integration.test.js"` | Yes | PASS — 6 tests, 6 pass, 0 fail, exit 0 |
| Integration — exam-teacher | `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/exam-teacher.integration.test.js"` | Yes | PASS — 5 tests, 5 pass, 0 fail, exit 0 |
| Integration — hardening-repeat-call (11-02) | `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/hardening-repeat-call.integration.test.js"` | Yes | PASS — 4 tests, 4 pass, 0 fail, exit 0 |
| Integration — meeting | `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/meeting.integration.test.js"` | Yes | PASS — 4 tests, 4 pass, 0 fail, exit 0 |
| Integration — meeting-join | `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/meeting-join.integration.test.js"` | Yes | PASS — 10 tests, 10 pass, 0 fail, exit 0 |
| Integration — notification-events | `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/notification-events.integration.test.js"` | Yes | PASS — 1 test, 1 pass, 0 fail, exit 0 |
| Integration — notification | `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/notification.integration.test.js"` | Yes | PASS — 1 test, 1 pass, 0 fail, exit 0 |
| Integration — on-behalf-exams | `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/on-behalf-exams.integration.test.js"` | Yes | PASS — 1 test, 1 pass, 0 fail, exit 0 |
| Integration — on-behalf | `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/on-behalf.integration.test.js"` | Yes | PASS — 4 tests, 4 pass, 0 fail, exit 0 |
| Integration — permission-cascade | `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/permission-cascade.integration.test.js"` | Yes | PASS — 1 test, 1 pass, 0 fail, exit 0 |
| Integration — permissions | `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/permissions.integration.test.js"` | Yes | PASS — 6 tests, 6 pass, 0 fail, exit 0 |
| Integration — rbac | `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/rbac.integration.test.js"` | Yes | PASS — 3 tests, 3 pass, 0 fail, exit 0 |
| Flutter static analysis | `cd app && /home/oncehuman/flutter-350/bin/flutter analyze` | Yes | PASS — `No issues found! (ran in 4.3s)`, exit 0 |
| Flutter unit/widget tests | `cd app && /home/oncehuman/flutter-350/bin/flutter test` | Yes | PASS — 309 tests, `All tests passed!`, exit 0 |
| Web build | `cd app && /home/oncehuman/flutter-350/bin/flutter build web --no-wasm-dry-run` | Yes | PASS — `✓ Built build/web` (88.9s), `build/web/index.html` present, exit 0 |

Integration total for this run: 88 tests across 19 files, every file exit 0 in its own fresh session.

## Functions integration — one file per fresh emulator session

```bash
npx --yes firebase-tools@15.37.0 emulators:exec \
  --only auth,functions,firestore --project demo-educonnect -- \
  "node --test functions/test/integration/hardening-repeat-call.integration.test.js"
```

Observed evidence (sample, from this run's `hardening-repeat-call` session):

```text
⚠  functions: Your requested "node" version "24" doesn't match your global version "26". Using node@26 from host.
✔  functions: Loaded functions definitions from source: api.
i  Running script: node --test functions/test/integration/hardening-repeat-call.integration.test.js
(node:7394) MetadataLookupWarning: received unexpected error = All promises were rejected code = ETIMEDOUT, ENOTFOUND
✔ publishing twice via on-behalf returns the claimed no-op shape with exactly one audit row and one event (10141.913992ms)
✔ cancelling twice via on-behalf returns the idempotent shape with exactly one audit row and one event (488.355252ms)
✔ archiving twice returns claimed-then-no-op with exactly one audit row and preserves the seeded submission (478.379717ms)
ℹ tests 4
ℹ pass 4
ℹ fail 0
✔  Script exited successfully (code 0)
```

Notes about this run:

- Each of the 19 integration files ran in its **own fresh `emulators:exec` session** (sequential loop, stop on first failure — no failure occurred). Running several integration files in one emulator session lets one file's writes inflate another file's count assertion; every integration file must be invoked in its own session, and a multi-file shared-state run is never summarised as green here.
- The emulator reported `demo-educonnect` as a demo project and refused non-emulated service access. The Functions emulator logged the host-Node version warning quoted above — the tests ran on the host Node version, and no deploy or install was attempted.
- The `MetadataLookupWarning` appeared because no ADC credentials exist here; this is expected for the credential-free demo run and did not affect any assertion.
- Tests inject fake notifier/sender seams; no live FCM endpoint was called and no credential path was referenced.

## Verified-green baseline suites

Run in this order from the checkout root (Node suites), then from `app/` (Flutter suites). Superseded baselines are replaced in place by these observed Phase 11 counts.

### Root Node rules-source guards

```bash
node --test scripts/test-firestore-rules.test.js
```

Result: `ℹ tests 18`, `ℹ pass 18`, `ℹ fail 0`, exit `0`.

### Adversarial Firestore rules harness

```bash
npm --prefix scripts/rules-harness test
```

Result: `ALL 88 EMULATOR RULE CHECKS PASSED`, exit `0`. The harness script sets `NODE_PATH` from the tracked `scripts/rules-harness` install of `@firebase/rules-unit-testing` — the declared dev dependency a fresh checkout installs; no scratch path is used.

### Functions unit tests — package script

```bash
npm --prefix functions test
```

Result: `ℹ tests 278`, `ℹ pass 278`, `ℹ fail 0`, exit `0`. This includes the 11-01 audit-query cursor cases (descending document-id tie-break, oversized/at-maximum cursors) and the 11-02 forced-retry publish/archive/reassign tests. The suite does not touch `functions/test/integration/`.

### Flutter static analysis

```bash
cd app && /home/oncehuman/flutter-350/bin/flutter analyze
```

Result: `No issues found! (ran in 4.3s)`, exit `0`.

### Flutter tests

```bash
cd app && /home/oncehuman/flutter-350/bin/flutter test
```

Result: `+309: All tests passed!` (309/309), exit `0`.

### Web build

```bash
cd app && /home/oncehuman/flutter-350/bin/flutter build web --no-wasm-dry-run
```

Result: `✓ Built build/web` (88.9s), exit `0`; `build/web/index.html` confirmed present. This proves the Web **build** only — it is not a PWA installability or push-delivery proof (see operator UAT).

No package was installed and no pinned version was changed to obtain these results; the Functions tests used the already-present `functions/node_modules`.

## Adversarial register

One row per Phase 11 roadmap success criterion, mapping it to its named, runnable proof, the expected outcome, and the observed result from this run. Together these rows re-verify all 20 v1.1 requirements (PERM-01..04, BHLF-01..04, CLAS-01..03, CANC-01..03, ANNC-01..03, AUDT-01..03) against the proofs named below; the per-suite integration rows in the result table above cover the remaining pre-existing suites.

| Criterion | Scenario (file / command) | Expected outcome | Observed |
|---|---|---|---|
| SC-1 — Revoked teacher denied on the very next request; demoted admin's stale token rejected server-side | `functions/test/integration/adversarial-hardening.integration.test.js` in its own fresh session (result table above); PERM-01..04, AUDT-01 | After admin revokes both permission flags, the teacher's very next requests with the pre-revoke token are typed 403 `PERMISSION_REQUIRED` (the unprivileged ending of the live meeting still succeeds); a demoted admin's stale-claims token is 401 `TOKEN_STALE` on privileged mounts and the 200 `/auth/me` recovery read still works | PASS — 7/7 tests in the file, session exit 0. Revocation took effect on the very next same-token request (permissions are re-read per request, never cached in the claim); demotion was rejected with `TOKEN_STALE` on `/admin/*` mounts and `/auth/me` returned 200 with the fresh document role asserted via the Admin SDK |
| SC-2 — Started-after-close student submits and is graded; closed exam unreadable by a non-starter; cancelled meeting releases no room secret | `functions/test/integration/adversarial-hardening.integration.test.js`; BHLF-02/03, CANC-01..03, CLAS-03 | Attempt holder resumes after close and submits graded (5 marks); a student with no attempt gets 404 on read and submit and writes no submission; outsider join is 403 and member join is 409 `MEETING_CANCELLED` with no `jitsi_room_name`/`join_url` keys or room string in either body | PASS — 7/7, exit 0. Interpretation recorded per A-11-02: "cannot read a closed exam" is asserted for the non-attempt-holder; the live-attempt holder intentionally resumes until the attempt deadline, and both halves were asserted separately. `EXAM_HAS_ATTEMPTS` fires only while the exam is still published; after close, unpublish is refused 409 `INVALID_STATUS` |
| SC-3 — Audit immutable by any client; announcement audiences isolated; removing the last admin rejected | `scripts/test-firestore-rules.adversarial.test.js` via `npm --prefix scripts/rules-harness test`; `functions/test/integration/claims-last-admin.integration.test.js` and `adversarial-hardening.integration.test.js` (AUDT-02/03, ANNC-01..03, CLAS-01/02) | Every client context including admin is denied audit update/delete (the API projection is the sole read path); a non-recipient cannot read a targeted announcement; demote and delete of the sole admin are each 409 `LAST_ADMIN` with document and credential intact; audit page 2 works with the descending document-id tie-break (IN-01) and oversized crafted cursors return typed 422 `INVALID_CURSOR` on both admin endpoints (IN-03), with the IN-01 query-construction proof also asserted in the unit fake beside the page-2 emulator row | PASS — rules harness `ALL 88 EMULATOR RULE CHECKS PASSED` exit 0 (including the teacher permission self-grant denials, permissions-only and `fcm_tokens`+permissions combo); claims-last-admin 4/4 exit 0; adversarial-hardening 7/7 exit 0 including page-2 and both oversized-cursor 422 probes; Functions unit 278/278 exit 0 includes the audit-query ordering/cursor cases. Emulator results are recorded as emulator evidence; the unit query-construction proof is cited beside the page-2 emulator row, and no emulator-only leniency is relabeled as production proof |
| SC-4 — Forced transaction retry produces exactly one push and one audit row; repeat calls are idempotent no-ops | Fake-Firestore forced-retry seam `setRetryHook` in `functions/test/exam-close.test.js` (publish), `functions/test/class-archive.test.js` (archive), `functions/test/class-reassign.test.js` (reassign) — run inside `npm --prefix functions test`; plus `functions/test/integration/hardening-repeat-call.integration.test.js` in its own fresh session | With one forced retry armed per transition (11-02 tasks 1–2: publish in task 1, archive and reassign in task 2), attempt-0 writes are discarded, the callback re-runs, and exactly one push and exactly one audit row commit; sequential second publish/cancel/archive calls return the idempotent 200 shape with exactly one scoped audit row, and a repeated announcement `request_id` returns `duplicate: true` with one stored announcement, one audit row and one event | PASS — unit suite 278/278 exit 0 (each new test asserts the hook fired once, exactly-one audit row in the store, and the single-run notifier multiset); hardening-repeat-call 4/4 exit 0 with scoped Admin-SDK counts (one `exam.publish` / meeting-cancel / `class.archive` audit row each, one persisted event where the service writes one, one announcement document/audit/event for the repeat) |
| SC-5 — Free-tier quota estimate documented; full suite passes with counts and exit codes | Quota section in [`docs/BUILD.md`](BUILD.md) §10; this file's result table and suite sections (all suites above) | `docs/BUILD.md` carries the estimate with the "Estimate, not a measurement" status line before any number, the verbatim no-hard-cap caveat cross-linked to `docs/BILLING.md`, a five-column per-operation table, the 100 users / 10 teachers / 1 admin worked example with inputs beside every total, the binding constraint, and the guardrails recap; every suite run in this environment passes with its observed count and exit 0, and gated targets stay operator UAT, never green | PASS — BUILD.md §10 present with status line, caveat, counting rule, complete table (including the everyone row: one aggregation, zero event writes, one topic send), worked example, binding constraint, aggregation footnote and guardrails; this run: root rules-source 18/18 exit 0, rules harness 88 checks exit 0, Functions unit 278/278 exit 0, 19 integration files 88 tests exit 0 each in its own fresh session, Flutter analyze clean exit 0, Flutter tests 309/309 exit 0, Web build emitted exit 0 |

## Operator UAT (toolchain-gated — not executed here)

Android, iOS, Windows, and macOS builds were **not executed in this environment** (SDK/toolchain gated). Exact build commands are documented; validation is operator UAT — each is a **toolchain-gated UAT** target, never a green result here. The Linux build was not re-run into a green claim: on the committed marker-only native scaffold it cannot produce a bundle (the earlier recorded attempt failed on that scaffold), so its disposition stays not built here with the exact command below. PWA Lighthouse auditing (no Chrome binary here), PWA installability (placeholder icon binaries and unpinned service-worker SDK), clean Node 24 installs (host is Node 26 with `engine-strict=true`), live-device Jitsi/push smoke tests, and true concurrent-transaction contention are likewise operator UAT. These targets are not marked green anywhere in this log.

### Native builds — operator UAT

```bash
cd app && /home/oncehuman/flutter-350/bin/flutter build appbundle
```

```bash
cd app && /home/oncehuman/flutter-350/bin/flutter build apk --split-per-abi
```

```bash
cd app && /home/oncehuman/flutter-350/bin/flutter build ipa
```

```bash
cd app && /home/oncehuman/flutter-350/bin/flutter build windows --release
```

```bash
cd app && /home/oncehuman/flutter-350/bin/flutter build macos --release
```

```bash
cd app && /home/oncehuman/flutter-350/bin/flutter build linux --release
```

Linux disposition: regenerate the native runner sources first (see [`docs/BUILD.md`](BUILD.md) §1/§4), then the command above must confirm `build/linux/x64/release/bundle` exists. Until then: **not built here**, toolchain/scaffold-gated operator UAT.

### PWA audit — operator UAT

```bash
npx lighthouse <url>
```

Record this as operator UAT with that exact command — do not report a pass that was not run.

### Clean Node 24 verification — operator UAT

```bash
node --version   # expect v24.x on the operator host
npm --prefix functions test
```

### Live-device smoke — operator UAT

On a physical device with production credentials: join a live class through the server-issued room, confirm push arrival for meeting/exam triggers and for each announcement audience (one user, one class, everyone), and confirm the Web service-worker background notification over HTTPS. Emulator and injected-notifier proof above is not a substitute for this check.

### True concurrent-transaction contention — operator UAT residual (A-11-05)

True concurrent-transaction contention cannot be forced in the fake-Firestore or emulator seams used here, so it is **not** claimed as proven. What was proven in this environment: callback-retry at the fake `setRetryHook` seam (one forced retry per transition, exactly-one push/audit) plus sequential emulator repeat-calls (`hardening-repeat-call`, 4/4 exit 0). Operator residual: under a live project, exercise simultaneous duplicate transitions (double-cancel, double-publish, duplicate announcement `request_id`) from two clients and confirm exactly one audit row and one push per transition.
