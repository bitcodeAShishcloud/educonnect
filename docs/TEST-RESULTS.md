# EduConnect — Test & Build Results (v1.2 Deploy & Scale)

**Recorded:** 2026-12-23
**Checkout:** `/home/oncehuman/Ashish/teaching_app` at `4e97e96` (code under test `dfa3fe0`; `4e97e96` only rebuilds the committed `public/` bundle from that commit; the docs/planning commits after it do not change application code)
**Environment:** Flutter 3.50.1 / Dart 3.14.0 at `/home/oncehuman/flutter-350/bin/flutter`; host Node v26.10.0 (Functions pin `engines.node = "24"`; the emulator host-Node warning is environment noise); OpenJDK 27; `firebase-tools` 15.37.0 via `npx`. No live Firebase project, live Altare app, live Valkey instance, Google credential, service account, or physical device was contacted.

This file records **only commands actually executed in this environment during the v1.2 run**, each with its observed count and exit code. A command that was not run is not reported as green. In particular, the **integration emulator suites were not re-run at the v1.2 HEAD** — see the explicit section below — and live Altare/Valkey/Google/device checks remain operator UAT in the final section. The quota estimate paired with this record lives in [`docs/BUILD.md`](BUILD.md) §10; this file is the sole source of truth for verification status.

## Result table

| Suite / target | Exact command | Run in v1.2? | Result (count + exit code) |
|---|---|---|---|
| Root Node rules-source guards | `node --test scripts/test-firestore-rules.test.js` | Yes | PASS — 18 tests, 18 pass, 0 fail, exit 0 |
| Adversarial Firestore rules harness | `npm --prefix scripts/rules-harness test` | Yes | PASS — ALL 88 EMULATOR RULE CHECKS PASSED, exit 0 |
| Functions unit tests | `npm --prefix functions test` | Yes | PASS — 419 tests, 419 pass, 0 fail, exit 0 |
| Flutter static analysis | `cd app && /home/oncehuman/flutter-350/bin/flutter analyze` | Yes | PASS — `No issues found! (ran in 3.8s)`, exit 0 |
| Flutter unit/widget tests | `cd app && /home/oncehuman/flutter-350/bin/flutter test` | Yes | PASS — `+432: All tests passed!` (432/432), exit 0 |
| Altare web deploy bundle | `API_BASE_URL=https://educonnect.go.altare.global FLUTTER_BIN=/home/oncehuman/flutter-350/bin/flutter scripts/build-web.sh` | Yes | PASS — `✓ Built build/web` (285.5 s compile), exit 0; `public/build-info.json` stamped (see §Web deploy bundle below) |
| Functions integration emulator suites (19 files) | `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/<file>"` | **No — not re-run in v1.2 closeout** | Not verified at current HEAD. Last observed green baseline was Phase 11 (2026-12-14): 88 tests across 19 files. Phase 14 changed `admin.integration.test.js` and `class-overrides.integration.test.js`, so that baseline does not cover the current integration sources. |
| Live Altare deployment and origin UAT | Operator console + deployed URL checks | No | Deferred operator UAT (see below) |
| Live Valkey TLS/hit-ratio UAT | Live Altare Valkey + admin stats sampling | No | Deferred operator UAT (see below) |
| Real-device Google sign-in / hot-path UAT | Physical devices + live project | No | Deferred operator UAT (see below) |

## Functions unit tests — package script

```bash
npm --prefix functions test
```

Result: `ℹ tests 419`, `ℹ pass 419`, `ℹ fail 0`, exit `0` (run observed at v1.2 code `dfa3fe0` / `4e97e96`).

This is the complete Node unit suite (`node --test`, excluding `functions/test/integration/`), which now includes the v1.2 additions:

- Phase 12 single-origin host, API JSON 404/SPA fallback, loud service-account validation, deploy-root manifest parity, web build script and doc contracts (`static-serving`, `firebase-config`, `deploy-root`, `build-web`, `deploy-docs` tests)
- Phase 13 bootstrap/provider projection, role-by-uid conflict and API error-details suites (`authBootstrap`, `authMe`, `apiErrorDetails`, `claimsByUid`, `claimsLastAdmin`, `adminUserConflict`, `admin-audit` tests)
- Phase 14 bounded student exam reads, debounced draft autosave and cursor-paginated admin lists (`student-exams`, `exam-draft`, `admin-pagination`, `adminRoutes` and updated exam tests)
- Phase 15 cache config/service/policy/routes/invalidation/adversarial/doc suites — 63 tests total: `cache-config` 10, `cache-service` 19, `cache-policy` 7, `cache-routes` 6, `cache-invalidation` 7, `cache-adversarial` 7, `cache-docs` 7 — all passing within the 419.

The suite uses in-memory fakes and injected seams only; no live FCM, Redis/Valkey, or Firebase credential path was contacted.

## Functions integration emulator suites — NOT re-run at v1.2 HEAD

The 19 integration files under `functions/test/integration/` were **not executed during the v1.2 closeout**. The last observed green run was the Phase 11 baseline on 2026-12-14 (19 files, 88 tests, each in its own fresh `emulators:exec` session, exit 0). They are listed here only as an outstanding verification item, not as a current pass:

- `admin`, `adversarial-hardening`, `announcement`, `claims`, `claims-last-admin`, `class-overrides`, `exam-read`, `exam-submit`, `exam-teacher`, `hardening-repeat-call`, `meeting`, `meeting-join`, `notification-events`, `notification`, `on-behalf-exams`, `on-behalf`, `permission-cascade`, `permissions`, `rbac`
- Two of these files changed in Phase 14 (`admin.integration.test.js`, `class-overrides.integration.test.js`), so the Phase 11 green count cannot be attributed to the current files.
- Exact re-run pattern (one file per fresh session, so shared writes do not pollute count assertions):

```bash
npx --yes firebase-tools@15.37.0 emulators:exec \
  --only auth,functions,firestore --project demo-educonnect -- \
  "node --test functions/test/integration/admin.integration.test.js"
```

Run each file the same way; an emulator `MetadataLookupWarning` is expected in this credential-free environment, and `demo-educonnect` refuses non-emulated service access.

## Verified-green baselines

### Root Node rules-source guards

```bash
node --test scripts/test-firestore-rules.test.js
```

Result: 18 tests, 18 pass, 0 fail, exit `0`.

### Adversarial Firestore rules harness

```bash
npm --prefix scripts/rules-harness test
```

Result: `ALL 88 EMULATOR RULE CHECKS PASSED`, exit `0`. The wrapper sets `NODE_PATH` from the tracked `scripts/rules-harness` install of `@firebase/rules-unit-testing`; invoking `node --test scripts/test-firestore-rules.adversarial.test.js` directly without that `NODE_PATH` fails on module resolution and is not the documented command.

### Flutter static analysis

```bash
cd app && /home/oncehuman/flutter-350/bin/flutter analyze
```

Result: `No issues found! (ran in 3.8s)`, exit `0`. The three analyzer warnings fixed in `dfa3fe0` (pending Google-link credential read, redirect fallback exception path) are covered by this clean run.

### Flutter tests

```bash
cd app && /home/oncehuman/flutter-350/bin/flutter test
```

Result: `+432: All tests passed!` (432/432), exit `0`. This includes the Phase 13 Google auth/sign-in/account/pending-access tests (including the redirect-fallback and web link-popup failure cases), Phase 14 autosave/pagination widget tests, and the Phase 15 teacher roster API-path tests.

### Web deploy bundle

```bash
API_BASE_URL=https://educonnect.go.altare.global \
FLUTTER_BIN=/home/oncehuman/flutter-350/bin/flutter \
scripts/build-web.sh
```

Result: exit `0`, `✓ Built build/web` (285.5 s compile). The committed `public/` bundle is stamped in `public/build-info.json`:

```json
{
  "api_base_url": "https://educonnect.go.altare.global",
  "commit": "dfa3fe0",
  "built_at": "2026-12-23T02:23:08Z",
  "app_version": "0.1.0+1",
  "bundle": "flutter-web-release"
}
```

Post-build scans of `public/main.dart.js`: configured Altare origin occurrences = 2; loopback (`localhost:5001` / `127.0.0.1:5001`) occurrences = 0.

This proves the **build** output and its baked origin only. `https://educonnect.go.altare.global` is the documented example origin: the live Altare app does not exist yet, and `/health` returned HTTP 404 ("This domain isn't set up") when previously checked. If the operator's real Altare origin differs, rerun `scripts/build-web.sh` with that origin and commit the regenerated `public/`. The build is also not a PWA installability or live push-delivery proof.

## Operator UAT (toolchain/live-gated — not executed here)

Android, iOS, Windows, and macOS native builds remain **not executed in this environment** (SDK/toolchain gated). Linux was attempted earlier on the marker-only native scaffold and failed (no bundle); it stays toolchain-gated. PWA Lighthouse audit and installability, clean Node 24 installs, true concurrent-transaction contention, and live-device smoke tests remain operator UAT. No target below is marked green anywhere in this log.

### v1.2 deferred operator UAT

**Phase 12 — Altare deployment**
- Create/configure the Altare Always Free app at repo root `.` with Node 24, start `npm start`, health check `/health`, and `FIREBASE_SERVICE_ACCOUNT_JSON` (raw or base64) injected server-side; keep any real secret out of the repository.
- Add the Altare host to Firebase Auth authorized domains, keep the Vercel rollback configured with `API_BASE_URL` set to the Altare origin only until Altare is verified, and record the Always Free app-slot answer from the console.
- Rebuild with `scripts/build-web.sh` if the real origin differs from the documented example, deploy, then verify `/health`, an unknown `/api/*` JSON 404, a deep-link refresh, sign-in, and data load from the deployed URL.

**Phase 13 — Google social login**
- Sign in with Google on the deployed Altare origin (web popup; confirm no strict COOP header blocks it).
- Verify native Google sign-in on real Android/iOS/macOS devices (macOS is unproven), the first-time bootstrap profile, pending-access terminal screen, and admin role assignment by UID.
- Verify the duplicate-email account-conflict link flow and the honest email/password copy on Linux and Windows.

**Phase 14 — Read/write hot-path device checks**
- On a device, confirm the exam attempt screen's debounced/coalesced draft autosave and flush-before-submit behavior, and the admin users/classes/teachers "Load more" paginated lists (append/dedupe, no gaps or duplicate rows).

**Phase 15 — Valkey caching live checks (docs/CACHING.md §7)**
- Confirm Altare injects `REDIS_URL` for a Valkey 8 Always Free instance (64 MB, same region, `rediss://`), and verify TLS with certificate verification enabled (optional `REDIS_TLS_CA` if Altare uses a private CA).
- Confirm `allkeys-lru` eviction in the provider console (managed config cannot be checked in code).
- Run warm/cached read smoke checks and sample admin-only `GET /api/admin/cache/stats` over a stated per-instance window. Counters are per process and reset on cold start/deploy/scale; there is no cross-instance aggregation. Do not present the local/unit sample in `docs/CACHING.md` as a live Altare measurement.
- Re-check revoke/demotion adversarial behavior live against a revoked teacher and a demoted admin, and verify the teacher roster reads the cached `GET /api/teacher/classes` path on a real device.

**Integration suites**
- Re-run the 19 Functions integration emulator files at the current HEAD (see the section above); they were not re-run in this closeout.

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

### True concurrent-transaction contention — operator UAT residual (A-11-05)

True concurrent-transaction contention cannot be forced in the fake-Firestore or emulator seams used here, so it is **not** claimed as proven. What was proven in earlier phases: callback-retry at the fake `setRetryHook` seam (one forced retry per transition, exactly-one push/audit) and sequential repeat-calls in the emulator (`hardening-repeat-call`). Operator residual: under a live project, exercise simultaneous duplicate transitions (double-cancel, double-publish, duplicate announcement `request_id`) from two clients and confirm exactly one audit row and one push per transition.
