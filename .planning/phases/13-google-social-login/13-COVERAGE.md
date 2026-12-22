# API Coverage — Google Sign-In

> Full coverage by default. Opt-outs are explicit, reasoned decisions for this phase.
> Integration: Google identity via `google_sign_in 7.2.0` (Android/iOS/macOS) and the Firebase Auth Google provider (`firebase_auth 7.1.0`, Web popup/redirect), plus Admin SDK Auth reads on the server.

| capability | decision | reason |
|---|---|---|
| web sign-in popup (`signInWithPopup`) | INTEGRATE | Primary web sign-in on the Altare origin; needs the host in Authorized domains and no strict COOP. |
| web redirect fallback (`signInWithRedirect` + `getRedirectResult`) | INTEGRATE | Used only when the popup is blocked; the result is consumed on the next load, including conflict credentials. |
| native Google authenticate (`google_sign_in.initialize` + `authenticate`) | INTEGRATE | Android/iOS/macOS path; `initialize` runs once, then the ID token becomes a Firebase credential. |
| credential exchange (`GoogleAuthProvider.credential` + `signInWithCredential`) | INTEGRATE | Converts the native Google ID token into a Firebase session. |
| conflict credential capture | INTEGRATE | `FirebaseAuthException.credential` on web; the native ID token on native, so the pending Google credential survives the existing-method sign-in in memory. |
| link credential to the signed-in user (`linkWithCredential`) | INTEGRATE | Completes the conflict flow and the native Account "Link Google" action on the same uid. |
| web link popup (`linkWithPopup`) | INTEGRATE | Account "Link Google" on web. |
| linked-provider enumeration (`providerData` via Admin SDK `getUser`) | INTEGRATE | `GET /api/auth/me` projects the allow-listed providers for the Account screen. |
| admin lookup by email (`getUserByEmail`) | INTEGRATE | Duplicate-email refusal on `POST /api/admin/users` before any Auth create. |
| admin lookup by uid (`getUser`) | INTEGRATE | Bootstrap reads the Auth record; claims-by-uid resolves the target profile from it. |
| custom claims write (`setCustomUserClaims`) | INTEGRATE | Existing `claimsService.setRole` convergence after the document transaction. |
| Google SDK sign-out on app sign-out | INTEGRATE | Best-effort local Google session clear on native after Firebase sign-out; memory-only pending credential is dropped. |
| Google SDK disconnect | OPT-OUT | Revoking the Google grant is a user Google-account action; EduConnect only ends its own session. |
| OAuth scopes / access tokens (`authorizationForScopes`, `authorizeScopes`) | OPT-OUT | Only authentication (ID token) is needed; no Google API is called. |
| web GSI button (`renderButton`) | OPT-OUT | Web uses the Firebase popup, not the Google Sign-In web widget. |
| web GSI authenticate | OPT-OUT | Explicitly prohibited: web must never call `google_sign_in.authenticate()`. |
| lightweight/silent authentication (`attemptLightweightAuthentication`) | OPT-OUT | Sign-in is an explicit user button; no silent account selection. |
| `authenticationEvents` stream | OPT-OUT | The future-based `authenticate()` result is used directly; no stream UI is built. |
| `linkWithRedirect` | OPT-OUT | Linking uses a popup on web or a credential on native; a redirect link would need its own result handling. |
| reauthentication (`reauthenticateWithPopup` / `reauthenticateWithCredential`) | OPT-OUT | `requires-recent-login` is resolved by the documented sign-out/sign-in copy instead of a reauth flow. |
| `fetchSignInMethodsForEmail` | OPT-OUT | Prohibited by the locked conflict decision: no account enumeration. |
| `initialize` nonce / hostedDomain options | OPT-OUT | Not needed for consumer Google accounts; no server nonce infrastructure exists. |
