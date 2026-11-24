# API Coverage — Firebase Admin SDK (Auth / Firestore / Messaging)

> Full coverage by default. Every `OPT-OUT` carries a one-line reason. Phase 2 owns the
> server-side surface of these APIs; client SDK coverage (FirebaseAuth.instance, Cloud
> Firestore listeners, FCM token registration) belongs to Phase 3 and is out of this phase's scope.

## Firebase Auth (Admin SDK, `firebase-admin/auth`)

| capability | decision | reason |
|---|---|---|
| verifyIdToken (Bearer → decoded claims) | INTEGRATE | |
| getUser (read existing custom claims) | INTEGRATE | |
| setCustomUserClaims (merge-safe role write) | INTEGRATE | |
| createUser (admin user provisioning) | INTEGRATE | |
| deleteUser / updateUser | INTEGRATE | |
| revokeRefreshTokens / check revocation | OPT-OUT | no sign-out-everywhere requirement in v1 (research Open Question 5) |
| listUsers / pagination | OPT-OUT | admin dashboard uses Firestore counts; no bulk user listing route in Phase 2 |
| Auth emulator REST signUp / signInWithPassword | INTEGRATE | non-interactive integration-test harness (research Environment Availability) |

## Cloud Firestore (Admin SDK, `firebase-admin/firestore`)

| capability | decision | reason |
|---|---|---|
| document get / set / update / delete | INTEGRATE | |
| runTransaction (idempotent submission) | INTEGRATE | |
| FieldValue.serverTimestamp | INTEGRATE | |
| FieldValue.arrayRemove (dead-token prune) | INTEGRATE | |
| Timestamp.now / toMillis (server time) | INTEGRATE | |
| collection count / bounded reads (dashboard) | INTEGRATE | |
| realtime listeners / onSnapshot | OPT-OUT | client-side direct Firestore reads belong to Phase 3/4, not this server contract |

## Firebase Cloud Messaging (Admin SDK, `firebase-admin/messaging`)

| capability | decision | reason |
|---|---|---|
| sendEachForMulticast (≤500 tokens/chunk) | INTEGRATE | |
| ordered BatchResponse.responses inspection | INTEGRATE | |
| dead-token cleanup via arrayRemove | INTEGRATE | |
| topic subscription / sendToTopic | OPT-OUT | no broadcast-topic need at target scale (0–1k users) |
| Android/iOS/web push delivery mechanics | OPT-OUT | client-platform push wiring is Phase 3; no FCM emulator exists here |

## Jitsi (external video service)

| capability | decision | reason |
|---|---|---|
| server-side room-name generation | INTEGRATE | generated locally with crypto CSPRNG; stored in Firestore |
| Jitsi REST / JWT / lobby / moderation APIs | OPT-OUT | public meet.jit.si has no JWT/lobby control; self-hosting is out of scope (CONTEXT.md deferred) |
