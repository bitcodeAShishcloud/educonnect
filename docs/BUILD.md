# EduConnect — Six-Target Build & Run Guide

> **Documentation-only deliverable.** This guide lists the exact command for each of the six Flutter targets and states honestly which commands were actually executed in this environment. It adds no app screen, widget, color, type role, or spacing token: every Material 3 value is reused unchanged from `03-UI-SPEC.md` / `04-UI-SPEC.md`.
>
> The sole source of truth for verification status is [`docs/TEST-RESULTS.md`](TEST-RESULTS.md). A command that was not run there is never reported as green here. No Firebase credential, real project ID, or service-account JSON is committed; `demo-educonnect` and `PLACEHOLDER_*` are placeholders only.

---

## 1. Prerequisites & pinned versions

Install these on your own machine before building any target. Treat the checked-in manifests and the recorded toolchain as authoritative.

| Tool | Pinned / target version | Purpose |
|------|--------------------------|---------|
| Flutter SDK (stable) | **3.50.x** (verified here: 3.50.1) | Single codebase for all six targets |
| Dart | **3.14.x** (verified here: 3.14.0) | Language/runtime bundled with Flutter |
| Node.js | **24** | Functions Gen 2 deploy runtime; `functions/package.json` uses `engines.node = "24"` with `engine-strict=true` |
| Firebase CLI (`firebase-tools`) | **15.37.0** | Emulators, rules/deploy commands; used here via `npx --yes firebase-tools@15.37.0` |
| FlutterFire CLI | via `dart pub global activate flutterfire_cli` | Regenerates `lib/firebase_options.dart` from your own project |
| npm | current | Installs the pinned Functions dependencies |
| Android SDK + platform tools | minSdk 26 / compileSdk 36 per the pinned SDKs | Android AAB/APK builds and device smoke tests |
| Xcode + command-line tools | current (macOS host only) | iOS IPA and macOS desktop builds |
| Linux native toolchain | CMake, ninja, GTK3 dev files, clang | Linux desktop build (CMake + ninja were installed here; GTK3 + clang were already present) |
| Visual Studio, "Desktop development with C++" workload | current (Windows host only) | Windows desktop build |

Regenerate the platform runner sources first with the command in [`docs/SETUP.md`](SETUP.md) §7 — the committed `app/*` platform folders are Phase 1 generator markers, not native runner sources. The target-specific rows above are the additional prerequisites for the five non-Web targets.

## 2. Build commands — one command per fenced block

Every shell command in this guide stands alone in its own fenced code block, with the target named in a comment. Multi-command sequences are never inlined into prose. Desktop build commands appear in §4, after the minimum-window statement.

### Web (installable PWA)

```bash
flutter build web --release   # Web target -> build/web
```

The Web build actually executed here used the non-default dry-run flag; its exact command, duration, and exit code are recorded in [`docs/TEST-RESULTS.md`](TEST-RESULTS.md):

```bash
flutter build web --no-wasm-dry-run   # Web build executed here -> build/web (exit 0)
```

A passing Web build proves only that `build/web` was emitted. It is **not** proof of PWA installability or push delivery — see §5.

#### Web deploy build (Altare)

The Altare deploy root is the repository root: `npm start` runs `node functions/server.js`, which serves the committed `public/` bundle together with `/api/*` and `/health` from one origin. Build the web bundle against your own Altare origin — see [`FIREBASE.md`](../FIREBASE.md) §10 for the Altare console steps and the Firebase Auth authorized-domain setup (not duplicated here):

```bash
API_BASE_URL=https://<app>.go.altare.global scripts/build-web.sh   # Web deploy bundle -> repo-root public/ + build-info.json
```

To force the pinned Flutter SDK (for example when another Flutter is first on `PATH`), override `FLUTTER_BIN`:

```bash
FLUTTER_BIN=/home/oncehuman/flutter-350/bin/flutter API_BASE_URL=https://<app>.go.altare.global scripts/build-web.sh   # Web deploy bundle with pinned Flutter -> public/
```

`API_BASE_URL` is a compile-time `--dart-define` read by `app/lib/core/api/api_providers.dart`; it must be the Altare origin only (scheme + host, no `/api` suffix and never localhost). `ApiClient.buildUri` appends `/api/` itself, and a runtime environment variable does nothing — the URL is baked into the bundle at build time. The script refuses a bad or loopback `API_BASE_URL` before Flutter runs, replaces `public/` wholesale (no stale files survive), and stamps `public/build-info.json` with `api_base_url`, `commit`, `built_at`, `app_version` and `bundle`. Commit the refreshed `public/` so the deploy uploads it. The deploy bundle build was run in this environment against the documented example origin; its exact command, stamp and counts live in [`docs/TEST-RESULTS.md`](TEST-RESULTS.md). The live Altare deploy and origin verification were not run here and remain operator UAT.

The teacher roster reads its class list through the cached `GET /api/teacher/classes` route, so rebuild and commit `public/` after roster/client changes just like any other client change. The backend cache configuration (`REDIS_URL`, optional `REDIS_TLS_CA`), TTLs, stats, and live UAT checklist are in [`docs/CACHING.md`](CACHING.md).

A clean clone can verify the root deploy manifest before deploying:

```bash
rm -rf node_modules   # Deploy root: drop any local root modules
```

```bash
npm ci   # Deploy root: install the four pinned runtime dependencies from root package-lock.json
```

```bash
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9 npm start   # Deploy root: boot check with an emulator host precondition
```

```bash
FIREBASE_SERVICE_ACCOUNT_JSON="$(cat /secure/path/serviceAccount.json)" npm start   # Deploy root: boot check with service-account JSON (keep the secret out of the repo)
```

Bare `npm start` refuses to boot without `FIREBASE_SERVICE_ACCOUNT_JSON` (raw or base64 service-account JSON) or an emulator host variable (`FIREBASE_AUTH_EMULATOR_HOST` / `FIRESTORE_EMULATOR_HOST`) because startup validation is loud — the clean-clone smoke must supply `FIREBASE_SERVICE_ACCOUNT_JSON` in the environment or use the emulator-host-prefixed boot check above. These clean-clone commands are documented operator steps; a command that was not recorded in `docs/TEST-RESULTS.md` is never reported as green.

### Android (AAB + split APK)

```bash
flutter build appbundle   # Android target -> build/app/outputs/bundle/release/app.aab
```

```bash
flutter build apk --split-per-abi   # Android target -> build/app/outputs/flutter-apk/
```

### iOS (macOS host with Xcode)

```bash
flutter build ipa   # iOS target -> build/ios/ipa (requires macOS + Xcode)
```

Desktop commands (Linux, Windows, macOS) appear in §4, after the minimum-window statement.

## 3. Six-target build matrix

`Verified here?` means the command was actually run in this environment and recorded in [`docs/TEST-RESULTS.md`](TEST-RESULTS.md); a gated target is never marked green on the strength of a documented command alone.

| Target | Exact build command | Verified here? | UAT owner |
|--------|---------------------|----------------|-----------|
| Web (installable PWA) | `flutter build web --release` (verification used the `--no-wasm-dry-run` variant) | **Yes** — `flutter build web --no-wasm-dry-run` exited `0` and emitted `build/web` (see `docs/TEST-RESULTS.md`). Installability and push are not proven by the build. | Operator — PWA install prompt, VAPID push E2E, Lighthouse/DevTools audit |
| Android (AAB) | `flutter build appbundle` | Not built here — toolchain-gated UAT (Android SDK absent); no result in `docs/TEST-RESULTS.md`. | Operator — Android SDK host; install the AAB and smoke-test Jitsi + FCM |
| Android (split APK) | `flutter build apk --split-per-abi` | Not built here — toolchain-gated UAT (Android SDK absent); no result in `docs/TEST-RESULTS.md`. | Operator — Android SDK host; install the APK and smoke-test Jitsi + FCM |
| iOS | `flutter build ipa` | Not built here — toolchain-gated UAT (no macOS/Xcode host); no result in `docs/TEST-RESULTS.md`. | Operator — macOS + Xcode host; TestFlight/device smoke test |
| Linux | `flutter build linux --release` | Local attempt **recorded, not built**: exit `1` (`ninja: error: unknown target 'install'`) on the marker-only Phase 1 scaffold; no bundle. See `docs/TEST-RESULTS.md`. Toolchain-gated UAT. | Operator — regenerate native runner sources, rebuild, confirm `build/linux/x64/release/bundle` |
| Windows | `flutter build windows --release` | Not built here — toolchain-gated UAT (no Windows host / Visual Studio); no result in `docs/TEST-RESULTS.md`. | Operator — Windows host with the Visual Studio C++ workload |
| macOS | `flutter build macos --release` | Not built here — toolchain-gated UAT (no macOS/Xcode host); no result in `docs/TEST-RESULTS.md`. | Operator — macOS + Xcode host |

Only Web and Linux carry a local result in `docs/TEST-RESULTS.md`; Android, iOS, Windows, and macOS are labeled toolchain-gated UAT with an owner. A documented command is not a green build.

## 4. Desktop minimum window size

Desktop builds require a minimum window of **840×600 dp**. Below 840dp width the navigation rail and multi-pane layout cannot fit; use a compact-width window or the Web target instead.

Read this requirement before any desktop build step below. Desktop minimum size is enforced in the native runner sources, **not** by a Flutter window-sizing package: no such package is added here (no new dependency and no package-legitimacy gate).

### Linux

```bash
flutter build linux --release   # Linux target -> build/linux/x64/release/bundle
```

Set the GTK geometry hints in the generated `linux/runner/my_application.cc`:

```cpp
GdkGeometry hints;
hints.min_width  = 840;
hints.min_height = 600;
gtk_window_set_geometry_hints(GTK_WINDOW(window), nullptr, &hints, GDK_HINT_MIN_SIZE);
```

`gtk_window_set_geometry_hints` and `GdkGeometry` are official GTK3 APIs. The `840`/`600` values match the documented 840×600 dp minimum above; the height is a recommended default at the agent's discretion — adjust only on operator-UAT evidence. The native runner sources are marker-only in this checkout, so regenerate them with the command in [`docs/SETUP.md`](SETUP.md) §7 before editing. The Linux build attempted here failed on that marker scaffold — see `docs/TEST-RESULTS.md`.

### Windows

```bash
flutter build windows --release   # Windows target -> build/windows/x64/runner/Release/
```

Apply the minimum size with `WM_GETMINMAXINFO` in the generated Windows runner. The generated file name is expected to be `windows/runner/win32_window.cpp`; **verify the exact file name after `flutter create`** because the committed folder is marker-only here.

### macOS

```bash
flutter build macos --release   # macOS target -> build/macos/Build/Products/Release/
```

Set `NSWindow.minSize` in the generated macOS runner. The generated file name is expected to be `macos/Runner/MainFlutterWindow.swift`; **verify the exact file name after `flutter create`** because the committed folder is marker-only here.

## 5. PWA install + audit

### Installability prerequisites (operator-supplied)

A successful Web build does **not** produce installability by itself. `app/web/manifest.json` references icon binaries that are deliberately not committed; supply these four files in `app/web/icons/` before auditing or deploying:

| File (in `app/web/icons/`) | Size | Purpose |
|----------------------------|------|---------|
| `192.png` | 192×192 | Manifest `icons[]` `any` entry; background-notification icon |
| `512.png` | 512×512 | Manifest `icons[]` `any` entry |
| `maskable.png` | 512×512 | Manifest `icons[]` `maskable` entry; notification badge |
| `apple-touch-icon.png` | 180×180 | `index.html` `apple-touch-icon` for the iOS Home-Screen PWA |

### Service-worker SDK pin (substitute, never invent)

`app/web/firebase-messaging-sw.js` carries the single token `PLACEHOLDER_PINNED_SDK_VERSION` in **both** `importScripts` URLs. On a toolchain-equipped host, read the exact firebasejs version from FlutterFire's `firebase_sdk_version.dart` (or current receive-messages guidance), replace that one token in both URLs with the identical verified version, replace the `PLACEHOLDER_*` Firebase config values, and serve over HTTPS before testing background push. **No version string is invented here** — the placeholder is retained until an authoritative value is available.

### Install

Install the Web app from the browser's **Install / Add to Home Screen** prompt. On iOS, use **Share → Add to Home Screen**; iOS 16.4+ supports Home-Screen push.

### Audit — operator UAT

Audit with `npx lighthouse <url>` and confirm the PWA category passes. If no Chrome binary is available, record this as operator UAT with that exact command — do not report a pass that was not run.

```bash
npx lighthouse <url>   # Web PWA audit — OPERATOR UAT (no Chrome binary in this environment)
```

Chrome has deprecated the Lighthouse PWA category and points to Chrome DevTools PWA tooling; use the DevTools Application panel as the alternative installability check. **No Lighthouse audit was run in this environment** — this line is operator UAT, never a reported pass. Installability stays gated on the four operator icon binaries above and a verified service-worker SDK pin; no installability pass is claimed here.

## 6. Platform limitation table

| Target | Live class (Jitsi) | Push notifications | Caveat to state |
|--------|--------------------|--------------------|-----------------|
| Web (installable PWA) | Jitsi IFrame API in-app | FCM via VAPID + service worker; foreground toast; iOS 16.4+ Home-Screen push | Install prompt required for PWA; audit with Lighthouse or operator UAT |
| Android | Native `jitsi_meet_flutter_sdk` | Native FCM | Build is toolchain-gated here → operator UAT |
| iOS | Native `jitsi_meet_flutter_sdk` | Native FCM | Build is toolchain-gated here → operator UAT |
| macOS | Webview embed (`webview_flutter`) | No native FCM — Firestore listeners + local notifications | Notifications work only while the app is open |
| Linux | External launch (`url_launcher`) | No native FCM — Firestore listeners + local notifications | In-app video unsupported; opens in browser; notifications only while app is open |
| Windows | External launch (`url_launcher`) | No native FCM — Firestore listeners + local notifications | In-app video unsupported; opens in browser; notifications only while app is open |

### Universal footnotes

1. All video is peer-to-peer. Nothing is recorded or stored on our servers.
2. Teacher moderator controls are best-effort on the public `meet.jit.si` service; admit/mute-others is not available in v1.
3. `meet.jit.si` public rooms have no JWT auth — unguessable server-generated room name is the access control.

### Zero-recording notice

All video is peer-to-peer. Nothing is recorded or stored on our servers.

### Moderator ceiling

Teacher moderator controls are best-effort on the public `meet.jit.si` service; admit/mute-others is not available in v1.

### Toolchain-gated UAT

Android, iOS, Windows, and macOS builds were **not executed in this environment** (SDK/toolchain gated). Exact build commands are documented; validation is operator UAT.

### Teacher roster security contract

Teachers can read only their assigned classes and the students in those classes. All other sensitive collections remain Admin-SDK-only. Roles, grades, and room names are never decided by the client.

### Honest test reporting

Report only what was actually built and tested here: Web (built and emitted `build/web`); Linux (attempt recorded, not built — no bundle). Record every command run and its result; do not mark a gated target green. The Linux row in `docs/TEST-RESULTS.md` is a scaffold-gated failed attempt with no bundle, so it is never presented as a built target here.

## 7. No-hard-cap billing caveat

Read [`docs/BILLING.md`](BILLING.md) in full before linking a billing account. Its operator-facing cost truth is reproduced verbatim here — it is not softened or paraphrased:

> 1. **Blaze is mandatory for Gen 2 Functions.** Cloud Functions for Firebase 2nd gen requires the
>    **Blaze** (pay-as-you-go) plan with a linked billing account; Spark cannot deploy functions.
>    Linking a billing account auto-upgrades the project to Blaze. Blaze has **no hard spend cap by
>    default**.
>
> 2. **A budget alert is NOT a spend cap.** It only sends notifications when a threshold is
>    crossed; it does not pause usage, stop functions, or prevent charges. A "$0 budget alert" was
>    never a protection mechanism.
>
> 4. **Even that spend cap is not a hard cap.** It is **Preview**: enforcement can be delayed by
>    several minutes, and any spend during that delay is billed. Configure the budget slightly
>    below your absolute limit. **No cap is instantaneous or hard.** The only true stop is
>    **disabling billing**.

From the Phase 5 UI design contract, the compact operator copy retained verbatim:

> A **$0 budget alert is NOT a spend cap** — it only notifies. The Cloud Run functions spend cap and budget alerts are Preview and can be delayed; **no cap is instantaneous or hard**. The only true stop is **disabling billing**. Configure the cap below your absolute limit and keep emulator-first development.

**Blunt summary ([`docs/BILLING.md`](BILLING.md)):**

> A $0 budget alert alone never kept anything free.

No claim of a hard $0 cap appears in this guide. The mandatory guardrails remain the smallest-positive Cloud Run functions spend cap, low-threshold budget alerts (notify only), `maxInstances: 5`, `256 MiB` memory, region pinning `us-central1`, and emulator-first development; see [`docs/BILLING.md`](BILLING.md) for the full list and the differing no-cost quota cycles.

## 8. Placeholder / no-credentials guarantee

No real Firebase project ID, API key, service-account JSON, VAPID private key, or populated `.env` is committed. `demo-educonnect` and `PLACEHOLDER_*` are placeholders only.

Concretely: the committed Firebase alias is `demo-educonnect`; `app/lib/firebase_options.dart` and `app/web/firebase-messaging-sw.js` use `PLACEHOLDER_*` values such as `PLACEHOLDER_WEB_API_KEY` and `PLACEHOLDER_PINNED_SDK_VERSION`. The service-worker pin is replaced only with a verified version from FlutterFire on a toolchain-equipped host, never invented here. There are no real credentials to copy from this repository.

## 9. Audit retention (operator)

`audit_logs` entries are server-written with a fixed schema and a server-computed `expire_at` value (180 days after creation). Retention is enforced by a Firestore TTL policy on that field, not by application code, so it is deploy-time configuration:

```bash
gcloud firestore fields ttls update expire_at --collection-group=audit_logs --enable-ttl   # TTL policy for audit_logs.expire_at
```

Deploy the rules and the declared indexes (including the TTL field exemption) with:

```bash
firebase deploy --only firestore:rules,firestore:indexes   # audit_logs indexes + expire_at exemption
```

TTL deletion is asynchronous: Firestore typically deletes expired documents within 24 hours, and an expired document remains queryable until it is actually deleted. Do not treat TTL as a hard retention cutoff or rely on it for query correctness. TTL deletes are billed as delete operations.

## 10. Free-tier quota estimate (admin control plane)

Estimate, not a measurement: per-operation read/write counts × the documented free quota (Firestore 50K reads + 20K writes + 20K deletes/day, 1 GiB; Functions 2M invocations/month, 400K GB-seconds, 200K CPU-seconds, 5 GB egress; Auth 50K MAU; FCM free). Re-run against your own project usage in the Firebase console.

A **$0 budget alert is NOT a spend cap** — it only notifies. The Cloud Run functions spend cap and budget alerts are Preview and can be delayed; **no cap is instantaneous or hard**. The only true stop is **disabling billing**. Configure the cap below your absolute limit and keep emulator-first development. Full wording is in [`docs/BILLING.md`](BILLING.md). A $0 budget alert alone never kept anything free.

Counts are per invocation at steady state, excluding security-rule `get()` lookups (this ruleset performs none); listeners bill a read per delivered update.

| Operation | Firestore reads | Firestore writes | FCM sends | Notes |
|-----------|-----------------|------------------|-----------|-------|
| Privileged request (fresh caller read) | 1 | 0 | 0 | One `users/{caller}` read per privileged request (`authorizePrivileged` re-reads the caller profile; no cache) |
| On-behalf target read (extra) | +1 | 0 | 0 | Admin acting for a teacher adds one `users/{target}` read |
| Teachers list (permission read) | 10 at example scale (1 query) | 0 | 0 | One `role == teacher` query returns one document per teacher (PERM-04) |
| Permission grant/revoke (steady state) | 2 | 2 | 0 | Caller + target-in-transaction reads; user update + `permission.update` audit. Cascade probes (meetings ≤51, exams ≤51, attempts ≤1/exam) and a `permission.cascade` write fire only on true→false transitions, plus one fan-out per cancelled meeting |
| On-behalf meeting schedule/end/cancel | 3 | 2 | Fan-out below | Caller + target + class/meeting-in-transaction reads; meeting write + audit (admin only); `notifyClass` fan-out after commit |
| Exam create/publish/close/unpublish | 3–4 | 2 | Publish: fan-out below; else 0 | Caller + target + exam-in-transaction (+ class for create/publish; + attempts probe ≤1 for unpublish); exam write + audit (admin); publish fan-out only |
| Class reassign cascade | Claim reads + drain probes | 2 + transitions | Fan-out per cancelled meeting | Claim reads class + new-teacher user; drain passes probe ≤51 meetings + ≤51 exams per pass; claim + audit + `class.cascade` per productive pass; +1 `notifyUser` per teacher (old/new) |
| Class archive cascade | Claim read + drain probes | 2 + transitions | Fan-out per cancelled meeting | Claim reads the class; drains as reassign; claim + audit + `class.cascade` per productive pass; winner-only `notifyClass`/`notifyUser` |
| Announcement — one user | 3 | 3 | Multicast (≤500 chunks) | Transaction reads user + rate-limit (+ key document if `request_id` supplied) and delivery adds 1 user read; writes announcement + rate-limit + audit (+ `request_ids` if supplied); ≤5 sends/min/admin |
| Announcement — one class | ~23 at example scale (2 + 21) | 4 | Multicast (≤500 chunks) | 2 reads (class + rate-limit); delivery re-reads 1 user document per recipient (20 students + teacher = 21 at example scale); ⌈recipients/500⌉ event slices; ≤5 sends/min/admin |
| Announcement — everyone | 1 aggregation + 1 read | 3 | 1 topic send | One `count()` over students + teachers (admins excluded — count 99 at example scale) plus the unconditional rate-limit document read inside the send transaction; announcement + audit + rate-limit writes, **0 event writes**; one topic send to `announcements-all`; ≤5 sends/min/admin |
| Announcement estimate | 1 read or 1 aggregation | 0 | 0 | User/class resolve via 1 read; everyone via 1 `count()`; advisory only, writes nothing |
| Audit browse page | 26 | 0 | 0 | `limit + 1` reads (default 25 → 26); denormalized labels, no joins |
| Announcement history page | ~27 | 0 | 0 | `limit + 1` plus ≤1 cached label read per distinct creator/recipient/class on the page |
| Dashboard | 3 aggregations | 0 | 0 | Three `count()` aggregations |
| Class notification fan-out (generic) | 1 + N | 1 per slice | Multicast (≤500 chunks) | `notifyClass` reads the class once, then re-reads every recipient user document (the N+1 recipient-read cost); one event document per ≤500-recipient slice |

### Worked example — 100 users / 10 teachers / 1 admin

Scale: 100 users total (89 students, 10 teachers, 1 admin), so an everyone announcement resolves count 99 (students + teachers only; admins excluded) with zero per-user reads and zero event writes. Volumes below are **assumed inputs for one busy example day** (A-11-09), not measurements — every total shows its multiplication. The fresh caller read is counted once in the first line; later lines are operation-specific reads on top of it. A class announcement to 20 students plus the teacher is the RESEARCH example at roughly 23 reads (2 + 21 recipients) and 4 writes.

Assumed volumes (example day): 200 privileged requests; 10 teachers-list views; 1 permission grant/revoke (no cascade firing); 5 on-behalf actions (2 meeting creates, 1 meeting cancel, 1 exam create, 1 exam publish); 1 exam close/unpublish; 1 class reassign and 1 class archive with no drain transitions; 2 one-user announcements; 1 class announcement (21 recipients); 1 everyone announcement; 5 announcement estimates; 10 audit pages; 5 history pages; 10 dashboard loads; 4 class fan-out events (2 meeting-create + 1 meeting-cancel + 1 exam-publish).

| Line | Arithmetic (per-operation count × assumed volume = total) | Total |
|------|------------------------------------------------------------|-------|
| Fresh caller reads | 1 read × 200 privileged requests = 200 reads/day | 200 reads/day |
| Teachers list | 10 documents × 10 views = 100 reads/day | 100 reads/day |
| On-behalf target reads | 1 read × 5 on-behalf actions = 5 reads/day | 5 reads/day |
| Permission grant/revoke | 1 target read × 1 = 1 read/day; 2 writes × 1 = 2 writes/day | 1 read/day, 2 writes/day |
| Meeting create (operation-specific) | 1 class read × 2 = 2 reads/day; 2 writes × 2 = 4 writes/day | 2 reads/day, 4 writes/day |
| Meeting cancel (operation-specific) | 1 meeting read × 1 = 1 read/day; 2 writes × 1 = 2 writes/day | 1 read/day, 2 writes/day |
| Exam create (operation-specific) | 1 class read × 1 = 1 read/day; 2 writes × 1 = 2 writes/day | 1 read/day, 2 writes/day |
| Exam publish (operation-specific) | 2 reads (exam + class) × 1 = 2 reads/day; 2 writes × 1 = 2 writes/day | 2 reads/day, 2 writes/day |
| Exam close/unpublish | 1 exam read × 1 = 1 read/day; 2 writes × 1 = 2 writes/day | 1 read/day, 2 writes/day |
| Class reassign (no drain transitions) | 2 claim reads × 1 = 2 reads/day; 2 writes × 1 = 2 writes/day | 2 reads/day, 2 writes/day |
| Class archive (no drain transitions) | 1 claim read × 1 = 1 read/day; 2 writes × 1 = 2 writes/day | 1 read/day, 2 writes/day |
| Announcement — one user | 3 reads × 2 = 6 reads/day; 3 writes × 2 = 6 writes/day | 6 reads/day, 6 writes/day |
| Announcement — one class | ~23 reads (2 + 21) × 1 = ~23 reads/day; 4 writes × 1 = 4 writes/day | ~23 reads/day, 4 writes/day |
| Announcement — everyone | 1 aggregation × 1 = 1 aggregation/day; 1 rate-limit read × 1 = 1 read/day; 3 writes × 1 = 3 writes/day; 0 event writes; 1 topic send × 1 = 1 send/day | 1 aggregation/day, 1 read/day, 3 writes/day, 1 topic send/day |
| Announcement estimate | 1 read/aggregation × 5 = 5 reads-or-aggregations/day; 0 writes | 5/day, 0 writes/day |
| Audit browse | 26 reads × 10 pages = 260 reads/day | 260 reads/day |
| Announcement history | ~27 reads × 5 pages = ~135 reads/day | ~135 reads/day |
| Dashboard | 3 aggregations × 10 loads = 30 aggregations/day | 30 aggregations/day |
| Class fan-out events | 22 reads (1 class + 21 recipients) × 4 events = 88 reads/day; 1 event write × 4 = 4 writes/day | 88 reads/day, 4 writes/day |

Example-day sums from the lines above (arithmetic on the stated inputs): reads ≈ 200 + 100 + 5 + 1 + 2 + 1 + 1 + 2 + 1 + 2 + 1 + 6 + 23 + 1 + 5 + 260 + 135 + 88 = **≈834 reads/day** (plus 31 `count()` aggregations from the everyone/estimate/dashboard lines [^quota-agg] — 1 everyone + 30 dashboard, under the stated mix that all 5 estimates take the user/class 1-read path counted as reads above; an all-aggregation estimate mix would instead total 36 aggregations and 5 fewer reads), and writes = 2 + 4 + 2 + 2 + 2 + 2 + 2 + 2 + 6 + 4 + 3 + 4 = **35 writes/day**. Mapped against the documented free quota: ≈834 reads/day vs Firestore **50K reads/day** (~1.7%); 35 writes/day vs **20K writes/day** (~0.2%); 0 deletes/day on these paths vs **20K deletes/day**; stored data at this scale is far under **1 GiB**. Admin-plane invocations ≈200/day × 30 days = **≈6,000 invocations/month** vs Functions **2M invocations/month** (~0.3%), with GB-seconds (**400K GB-seconds/month**), CPU-seconds (**200K CPU-seconds/month**) and egress (**5 GB/month**) scaling with that same small invocation count at 256 MiB. Auth users ≈100 vs **50K MAU**; FCM sends are **free** (no-cost). This estimate covers the admin control plane operations in the table; student exam-taking invocations add to the same quotas but are outside this section's per-operation table.

Suite results for this release are recorded in [`docs/TEST-RESULTS.md`](TEST-RESULTS.md); this section makes no verification claim of its own.

### What runs out first

The binding constraint at this scale is **Firestore daily reads** — desktop listeners billing a read per delivered update, the N+1 fan-out recipient reads, and audit/history paging reads (260 + 135 + 88 of the ≈834 example-day reads) — not Functions invocations, which have large headroom (6,000/month vs 2M/month above). Announcements are additionally bounded at 5 sends/minute/admin (`{max: 5, windowMs: 60000}`), but meeting/exam fan-outs are not under that cap. Operator actions when reads grow: paginate every list (already `limit + 1` everywhere), cache label resolutions, bound fan-out slices (≤500 recipients per event), scope listeners narrowly, and watch for any future security-rule `get()` lookups (this ruleset performs none).

### Guardrails recap

Deployed guardrails in `functions/index.js`: `region: 'us-central1'`, `maxInstances: 5`, `memory: '256MiB'`, `timeoutSeconds: 60`. Recap: `maxInstances` 5 on the single `api` function, 256 MiB memory, region-pinned, budget alerts at $0/$1 (notify-only — a $0 budget alert is NOT a spend cap), emulator-first development, and disabling billing as the only true stop. See [`docs/BILLING.md`](BILLING.md) for the full caveat — no cap is instantaneous or hard, and this estimate is never a guarantee that spend cannot occur.

[^quota-agg]: `count()` aggregations (everyone estimate/send, dashboard) are treated as one aggregation query each in this table, not as a precise billed-reads figure (A-11-10); at 100-user scale the difference cannot change the conclusion.

---

*Documentation-only phase: all Material 3 tokens are reused unchanged from `03-UI-SPEC.md` / `04-UI-SPEC.md`. Verification status for every target is recorded in [`docs/TEST-RESULTS.md`](TEST-RESULTS.md).*
