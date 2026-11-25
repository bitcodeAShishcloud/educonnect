# API Coverage — Firebase client SDKs (Auth / Firestore / FCM) and Phase 2 HTTP contract

> Full coverage by default. Opt-outs are explicit, reasoned decisions. Source scope: ROADMAP Phase 3 + 03-CONTEXT.md + 03-RESEARCH.md. Detector result: `detected: true` (signals: "wire API", "Admin SDK", "Flutter API spellings").

| capability | decision | reason |
|---|---|---|
| Firebase Core `initializeApp` bootstrap | INTEGRATE | Required before any Firebase plugin; owns app startup in 03-01. |
| Email/password sign-in `signInWithEmailAndPassword` | INTEGRATE | AUTH-01; sign-in form in 03-01. |
| Auth state stream `authStateChanges()` | INTEGRATE | Locked D-01; Riverpod provider in 03-01. |
| ID-token role decode with forced refresh `getIdToken(true)` | INTEGRATE | AUTH-02/03; role provider and refresh hook in 03-01/03-02. |
| Sign-out | INTEGRATE | Required by NOTIF-02 exact-token removal on logout in 03-03. |
| Firestore `users/{uid}.fcm_tokens` `arrayUnion` / `arrayRemove` | INTEGRATE | NOTIF-01/02; client-direct writes allowed under the existing owner rule. |
| Firestore real-time listener for desktop events | INTEGRATE | NOTIF-06; recipient-scoped `notification_events` listener in 03-04. |
| FCM `requestPermission()` | INTEGRATE | NOTIF-01; dedicated post-sign-in control in 03-03. |
| FCM `getToken(vapidKey:)` on Web | INTEGRATE | NOTIF-01/05; locked token-array contract in Phase 2 sender. |
| FCM `getToken()` on Android/iOS | INTEGRATE | NOTIF-01; same token-array contract. |
| FCM `onTokenRefresh` re-registration | INTEGRATE | Token rotation hygiene from PITFALLS.md Pitfall 5; dedupe and rewrite in 03-03. |
| FCM `onMessage` foreground handler | INTEGRATE | NOTIF-05; 0-or-1 plain-text toast in 03-03. |
| Web background handler in root `firebase-messaging-sw.js` | INTEGRATE | NOTIF-05; pinned compat SDK imports and `onBackgroundMessage` in 03-03. |
| `getInitialMessage` / `onMessageOpenedApp` deep links | OPT-OUT | Not needed yet — no notification-detail route exists until Phase 4; deep-link behavior is owned there. |
| Firebase Installation IDs `register()` / `onRegistered` | OPT-OUT | Backend consumes registration tokens through `sendEachForMulticast({ tokens })`; an FID-to-token exchange does not exist in Phase 2, so migration is v2. |
| Native FCM on Linux / Windows / macOS | OPT-OUT | No native desktop path exists; NOTIF-06 explicitly requires the honest listener + local-notification fallback. |
| Admin SDK custom-claims writes | OPT-OUT | Phase 2 owns provisioning and already returns `tokenRefreshRequired`; Phase 3 only consumes the flag and refreshes. |
| Phase 2 HTTP route groups (Admin/Teacher/Student/Meetings/Exams) | OPT-OUT | Phase 3 decodes the signed claim locally and adds no HTTP client dependency; feature API calls and response-hook wiring belong to Phase 4. |
| Jitsi native SDK / Web IFrame / desktop webview | OPT-OUT | Explicitly scoped to Phase 4; no Phase 3 screen imports those packages. |
| `go_router` navigation package | OPT-OUT | Locked D-02 selects plain `Navigator`; adding an unpinned dependency would require a separate legitimacy checkpoint. |
