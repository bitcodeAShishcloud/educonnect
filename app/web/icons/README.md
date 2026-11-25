# Web icon assets (human-supplied — NOT committed by this plan)

`manifest.json` and `index.html` reference four real bitmap icons. Binary image
files cannot be generated from source in this checkout and are deliberately NOT
committed here. Supply them before running a Lighthouse installability audit or
deploying the PWA:

| File (place in `app/web/icons/`) | Size | Purpose |
|----------------------------------|------|---------|
| `192.png` | 192×192 | Manifest `icons[]` `any` entry; background-notification icon |
| `512.png` | 512×512 | Manifest `icons[]` `any` entry |
| `maskable.png` | 512×512 | Manifest `icons[]` `maskable` entry; notification badge |
| `apple-touch-icon.png` | 180×180 (Apple guidance) | `index.html` `apple-touch-icon` for iOS Home-Screen PWA |

## Flagged assumption: compat SDK pin (A-NOTIF-05)

`app/web/firebase-messaging-sw.js` currently uses the single placeholder token
`PLACEHOLDER_PINNED_SDK_VERSION` in **both** compat `importScripts` URLs. This
environment has no Flutter/Dart toolchain and no authoritative documentation
fetch, so no version string could be verified here — none was invented.

Before deployment, on a toolchain-equipped host:

1. Read the exact firebasejs version from FlutterFire's
   `firebase_sdk_version.dart` (or current receive-messages guidance).
2. Replace `PLACEHOLDER_PINNED_SDK_VERSION` in both `importScripts` URLs with
   that one identical version.
3. Replace the `PLACEHOLDER_*` Firebase config values with the real project
   values (source of truth: locally regenerated `app/lib/firebase_options.dart`;
   never commit the real file).
4. Serve over HTTPS and send a background push to a Chrome tab and an iOS 16.4+
   Home-Screen PWA to confirm the worker controls the page.

No real credential, VAPID key or FCM token is committed by this plan.
