# Phase 3 Toolchain Validation Evidence

**Date:** 2026-11-25
**Toolchain:** Flutter 3.50.1 / Dart 3.14.0 installed locally at `/home/oncehuman/flutter-350` (cloned at the SDK version required by `app/pubspec.yaml`).

## Commands and results

| Command | Result |
|---------|--------|
| `flutter pub get` | Resolved 71 dependencies; SDK floor satisfied |
| `flutter analyze` | No issues found (exit 0) |
| `flutter test` | 25/25 tests passed (exit 0) |
| `flutter build web --no-wasm-dry-run` | `✓ Built build/web` (exit 0); `build/web/index.html` present |

## Fixes made as a result of real compilation

The toolchain exposed errors that source-level assertions missed. Eight atomic `fix(03):` commits corrected:
- `local_platform.dart` notification plugin API signatures (named args + desktop init settings)
- `claims_refresh_observer.dart` `WidgetRef` → provider-side `Ref`
- `notification_service.dart` redundant null assertions
- `adaptive_shell.dart` nav theming via inherited `NavigationBarTheme`/`NavigationRailTheme`
- `app_router.dart` nonexistent `Icons.monitoring*` → `Icons.insights*`, non-null role
- `main.dart` removed `useMaterial3:` (removed parameter)
- `claims_refresh_test.dart` unused import
- `analysis_options.yaml` accepted documented `material.dart`/FCM deprecation infos

Final analyze and test runs are green after all fixes.

## What remains genuinely human

- Sign-in / role E2E against a real Firebase project with three provisioned accounts (HV-SC1).
- Visual breakpoint inspection on running phone/tablet/desktop/Web devices (HV-SC3).
- FCM token lifecycle across two real devices with VAPID (HV-SC4), token rotation/account switch (HV-T16), and foreground toast latest-wins (HV-T21).
- Web PWA push E2E with real compat-SDK pin, icon binaries, HTTPS hosting and iOS 16.4+ Home-Screen push (HV-SC5 web).
- Desktop fallback E2E on Linux/Windows/macOS with deployed composite index (HV-SC5 desktop).
- Backstop visual observations (long text truncation, toast clamp; `onOpenDetail` detail screen is Phase 4 work).
- Android/iOS/Windows/macOS builds require platform SDKs not available here; the Web target is proven.

## Relation to verification

This evidence closes UAT items 1 (toolchain/analyze/test) and the Web-build portion of item 8. The remaining items require real credentials, devices, or platform SDKs and stay in `03-UAT.md`.
