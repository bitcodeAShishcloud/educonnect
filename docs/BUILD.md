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
| Web (installable PWA) | `flutter build web --release` | **Yes** — `flutter build web --no-wasm-dry-run` exited `0` and emitted `build/web` (see `docs/TEST-RESULTS.md`). Installability and push are not proven by the build. | Operator — PWA install prompt, VAPID push E2E, Lighthouse/DevTools audit |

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
hints.min_width  = 600;
hints.min_height = 480;
gtk_window_set_geometry_hints(GTK_WINDOW(window), nullptr, &hints, GDK_HINT_MIN_SIZE);
```

`gtk_window_set_geometry_hints` and `GdkGeometry` are official GTK3 APIs. The `600`/`480` values are an assumed starting point aligned to the `kCompactBreakpoint = 600` in `app/lib/core/routing/adaptive_shell.dart`; adjust only on operator-UAT evidence. The native runner sources are marker-only in this checkout, so regenerate them with the command in [`docs/SETUP.md`](SETUP.md) §7 before editing. The Linux build attempted here failed on that marker scaffold — see `docs/TEST-RESULTS.md`.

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

Chrome has deprecated the Lighthouse PWA category and points to Chrome DevTools PWA tooling; use the DevTools Application panel as the alternative installability check. **No Lighthouse audit was run in this environment** — this line is operator UAT, never a reported pass.

## 6. Platform limitation table

| Target | Live class (Jitsi) | Push notifications | Caveat to state |
|--------|--------------------|--------------------|-----------------|
| Web (installable PWA) | Jitsi IFrame API in-app | FCM via VAPID + service worker; foreground toast; iOS 16.4+ Home-Screen push | Install prompt required for PWA; audit with Lighthouse or operator UAT |

The other five target rows and the universal footnotes are appended below with the remaining matrix rows.

## 7. No-hard-cap billing caveat

Read [`docs/BILLING.md`](BILLING.md) in full before linking a billing account. The following operator-facing truth is preserved verbatim from that document:

> A **$0 budget alert is NOT a spend cap** — it only notifies. The Cloud Run functions spend cap and budget alerts are Preview and can be delayed; **no cap is instantaneous or hard**. The only true stop is **disabling billing**. Configure the cap below your absolute limit and keep emulator-first development.
>
> A $0 budget alert alone never kept anything free.

## 8. Placeholder / no-credentials guarantee

No real Firebase project ID, API key, service-account JSON, VAPID private key, or populated `.env` is committed. `demo-educonnect` and `PLACEHOLDER_*` are placeholders only.

---

*Documentation-only phase: all Material 3 tokens are reused unchanged from `03-UI-SPEC.md` / `04-UI-SPEC.md`. Verification status for every target is recorded in [`docs/TEST-RESULTS.md`](TEST-RESULTS.md).*
