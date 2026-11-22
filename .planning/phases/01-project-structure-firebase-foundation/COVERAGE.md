# API Coverage — Firebase SDKs (Phase 1 surface)

> Full coverage by default. Opt-outs are explicit, reasoned decisions.
> Detector result: `detected: true` (signals: "Admin SDK claims script", "custom REST endpoint" in phase scope).
> Phase 1 writes exactly one external-API call site: `scripts/setClaims.js` → Firebase Admin SDK Auth
> (`auth().getUser`, `auth().setCustomUserClaims`). Every other SDK is pinned in manifests with
> placeholder config only — no runtime calls exist in this phase.

## Firebase Admin SDK — Auth (the integrated surface)

| capability | decision | reason |
|---|---|---|
| `auth().getUser(uid)` | INTEGRATE | Read existing claims before merge; required by setClaims.js |
| `auth().setCustomUserClaims(uid, claims)` | INTEGRATE | Core purpose of the bootstrap script |
| `auth().createUser` / `updateUser` / `deleteUser` | OPT-OUT | Phase 4 admin user CRUD owns these routes |
| `auth().getUserByEmail` / `listUsers` | OPT-OUT | Phase 4 admin lookup/roster; not needed for bootstrap |
| `auth().verifyIdToken` | OPT-OUT | Phase 2 RBAC middleware owns token verification |
| `auth().createCustomToken` | OPT-OUT | Email/Password auth is locked; no custom-token flow |
| `auth().revokeRefreshTokens` | OPT-OUT | No session revocation flow in Phase 1 |
| `auth().setCustomUserClaims` from a client route | OPT-OUT | Script is developer-local only; Phase 2 owns the claims endpoint |

## Firebase Admin SDK — other namespaces

| capability | decision | reason |
|---|---|---|
| `admin.firestore()` writes / `admin.messaging().sendEachForMulticast()` | OPT-OUT | Phase 2 notification service + authoritative writes |
| `admin.credential.applicationDefault()` | INTEGRATE | ADC path used by setClaims.js; keeps service-account JSON out of the repo |

## Firebase client SDKs (pinned + placeholder config only in Phase 1)

| capability | decision | reason |
|---|---|---|
| `firebase_core.initializeApp` | OPT-OUT | Bootstrap + Riverpod wiring land in Phase 3 |
| `firebase_auth` sign-in / token refresh | OPT-OUT | Phase 3 auth UI + `getIdToken(true)` propagation |
| `cloud_firestore` reads / listeners | OPT-OUT | Phase 3 dashboards and Phase 4 features |
| `firebase_messaging` token / `onMessage` / VAPID | OPT-OUT | Phase 3 web push/PWA wiring; Phase 1 only generates VAPID steps + stub service worker |
| Jitsi `join()` / IFrame / webview | OPT-OUT | Phase 4; Phase 1 pins the SDK only |
| Firebase Local Emulator Suite (auth/functions/firestore) | INTEGRATE | Command set documented in SETUP.md; emulator-first is mandatory for $0 dev |

## Declaration

No other external API is integrated in Phase 1. All opt-outs above are owned by Phase 2–5 per
`ROADMAP.md`; none is a silently dropped capability of this phase.
