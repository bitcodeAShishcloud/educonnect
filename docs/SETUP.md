# EduConnect — Firebase Setup Contract (Phase 1)

> **PLACEHOLDER-ONLY DOCUMENT.** No real Firebase project, API key, service-account JSON, VAPID
> private key, or populated `.env` exists in this repository. Every value below is a placeholder
> for the developer to supply locally. **Never commit real credentials.** The committed alias
> `demo-educonnect` is not a real project.
>
> This environment has **no Flutter, Dart, or Firebase CLI installed**. Every toolchain command
> below is a reproducible instruction for a host that has those tools; none was executed here.
> See `01-USER-SETUP.md` for the operator hand-off checklist and `COVERAGE.md` for the API
> surface declared for Phase 1.

---

## 1. Prerequisites and toolchain versions

Install on your own machine before starting:

| Tool | Target version | Purpose |
|------|----------------|---------|
| Flutter SDK (stable) | **3.50.0** (Dart **3.14.0**) | Six-target scaffold and builds |
| Node.js | **24** (Gen 2 only) | Functions deploy runtime (`functions/package.json` `engines.node`); needs `firebase-tools >= 14.26.0` (pinned 15.37.0) |
| Firebase CLI (`firebase-tools`) | **15.37.0** | `firebase init`, emulators, deploy |
| FlutterFire CLI | via `dart pub global activate flutterfire_cli` | Generates `lib/firebase_options.dart` |
| npm | current | Installs pinned Functions dependencies |

```bash
dart pub global activate flutterfire_cli          # add ~/.pub-cache/bin to PATH
npm install -g firebase-tools@15.37.0
```

The two npm packages flagged SUS in the Phase 1 package-legitimacy audit
(`firebase-admin` 14.5.1 and `firebase-tools` 15.37.0) must be human-verified **before** any
install — see `01-04-PLAN.md` Task 3 and `docs/BILLING.md`. Do not bypass that gate.

## 2. Create a fresh Firebase project

1. Go to <https://console.firebase.google.com/> → **Add project** → use a new, dedicated
   EduConnect project name.
2. Skip Google Analytics unless you deliberately want it (not required here).
3. Add a **Web app** to the project (`</>` icon) and copy the emitted config values into your
   **local** environment only.
4. **Never commit real project IDs or API keys.** The repository keeps `demo-educonnect` in
   `.firebaserc` and `PLACEHOLDER_*` values in `app/lib/firebase_options.dart`.

CLI alternative: `firebase login` then `firebase projects:create <your-project-id>` — but do not
run it in an environment that must stay credential-free.

## 3. Enable Email/Password authentication

Firebase Console → **Authentication** → **Sign-in method** → **Email/Password** → **Enable** → Save.
No other provider is enabled in Phase 1. No client auth code ships in this phase.

## 4. Generate Web Push (VAPID) keys

Firebase Console → **Cloud Messaging** → **Web Push certificates** → **Generate key pair**.
Copy **only the public key** into your local `.env` as `VAPID_PUBLIC_KEY`, or pass it at runtime:

```bash
flutter run -d chrome --dart-define=VAPID_PUBLIC_KEY=<your-public-key>
```

The **VAPID private key must never be committed**. `.env.example` carries only empty placeholder
keys; `.env` is gitignored.

Phase 15 Valkey cache placeholders (`REDIS_URL`, optional `REDIS_TLS_CA`) are also documented in
`.env.example`; see [docs/CACHING.md](CACHING.md) for the setup, allow-list/TTLs, fail-open
behavior, admin stats route, measurement window, and operator UAT checklist. No real cache URL,
password, or CA is committed.

## 5. Service account and Application Default Credentials

Firebase Console → **Project settings** → **Service accounts** → **Generate new private key**.
This downloads a JSON file. Store it **outside the repository** (for example `/secure/path/sa.json`),
confirm `.gitignore` excludes `*serviceAccount*.json`, and point ADC at it:

```bash
export GOOGLE_APPLICATION_CREDENTIALS=/secure/path/sa.json
```

The Admin SDK reads this variable through `applicationDefault()`. `firebase login:ci` is
**deprecated** — use ADC, not a CI token. Never place the JSON body in a tracked file.

## 6. Bootstrap a user role with the claims script

```bash
GOOGLE_APPLICATION_CREDENTIALS=/secure/path/sa.json node scripts/setClaims.js <uid> <role>
```

- `<role>` is exactly one of `admin`, `teacher`, `student` (no other values are accepted).
- The script **merges** the new `role` into existing claims — `setCustomUserClaims` overwrites
  everything otherwise.
- This is a developer-local script only; it is never imported by the client or a Cloud Function
  route (Phase 2 owns the claims endpoint).
- Clients must force `getIdToken(true)` and rebuild the role provider to see the change; that
  wiring lands in Phase 3.

## 7. Regenerate the six-target Flutter scaffold

The committed `app/` tree contains canonical generator markers, not hand-written platform config.
On a Flutter-equipped host, regenerate from the repo root:

```bash
cd app
flutter create --platforms=web,android,ios,linux,windows,macos . \
  --project-name educonnect --org com.example.educonnect
```

Research assumption A1: if that flag form fails, run plain `flutter create .` and then
`flutter create --platforms=<target>` once per target.

Add the pinned dependencies with `flutter pub add` (resolves compatible versions — do **not**
hand-type stale pins or the literal `latest_version`):

```bash
flutter pub add flutter_riverpod firebase_core firebase_auth cloud_firestore \
  firebase_messaging flutter_local_notifications jitsi_meet_flutter_sdk \
  webview_flutter url_launcher
flutterfire configure                 # regenerates firebase_options.dart from YOUR project
flutter pub get
flutter analyze
flutter test
```

Do not commit the real `firebase_options.dart` emitted by `flutterfire configure` — restore the
`PLACEHOLDER_*` values before staging.

## 8. Install Functions dependencies

Only after the Task 3 package-legitimacy gate is approved by a human:

```bash
npm --prefix functions install
npm --prefix functions test
```

`functions/package.json` pins exact versions (`cors` 2.8.6, `express` 5.3.0, `firebase-admin`
14.5.1, `firebase-functions` 7.4.0) and `engines.node = "24"` (Gen 2 only). Node 24 is required
because the resolved `@firebase/database` / `@firebase/database-compat` transitive dependencies
declare `node >= 24.12.0`; `functions/.npmrc` sets `engine-strict=true` so a runtime mismatch
fails at install time instead of warning.

## 9. Emulator-first workflow

All development stays inside the free quota by using emulators, never live deploys:

```bash
firebase emulators:start --only auth,functions,firestore --project demo-educonnect
```

| Emulator | Port |
|----------|------|
| Auth | 9099 |
| Functions | 5001 |
| Firestore | 8080 |
| Emulator UI | 4000 |

Point the Flutter app at the emulator with `API_BASE_URL`: `http://localhost:5001` for web and
desktop, `http://10.0.2.2:5001` from the Android emulator. Emulator UI is at
<http://localhost:4000>. No live Firebase resource is created by these commands.

## 10. Rules status

`firestore.rules` is a **fail-closed draft** for Phase 1. It mirrors all five collections
(`users`, `classes`, `meetings`, `exams`, `submissions`), reads role from
`request.auth.token.role`, denies student reads of `exams`, and carries TODOs for Phase 2/5.

- Load it in the **emulator only** to sanity-check access paths.
- **Do not deploy it as final** — finalization is Phase 5.
- **Do not edit rules in the Firebase console**: a later `firebase deploy --only firestore`
  overwrites console edits. `firestore.rules` is the single source of truth.

---

**Placeholder guarantee:** this guide contains no real Firebase project ID, API key,
service-account JSON body, or private key. All credential material is supplied locally by the
operator and kept out of git.
