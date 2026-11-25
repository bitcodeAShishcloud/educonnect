# Phase 3: Flutter Core — Auth, Routing & Push Client - Context

**Gathered:** 2026-11-25
**Status:** Ready for planning

<domain>
## Phase Boundary

Build the Flutter client core: Firebase bootstrap, auth screen, Riverpod auth state, role-based routing and three role-aware adaptive dashboards, FCM token lifecycle (web VAPID + service worker + foreground toast, desktop Firestore-listener/local-notification fallback), token refresh after promotion (`getIdToken(true)` + Riverpod role-provider rebuild), and PWA manifest/install support. Live-class and exam feature screens remain Phase 4.

</domain>

<decisions>
## Implementation Decisions

### Decided autonomously
- [Auth state] Q: "How is auth state modeled?" → Selected: "Riverpod `authStateProvider` streaming `FirebaseAuth.authStateChanges()` with decoded role claim from `getIdToken(true)`" — cheap to change: single provider, no persisted schema.
- [Role routing] Q: "Where is role enforced in the client?" → Selected: "Top-level `AuthGate` + role-based `GoRouter`/Navigator branches; dashboards are separate widgets, not one re-skinned shell" — cheap to change: routing table only; server remains authoritative.
- [Token writes] Q: "How are FCM tokens stored?" → Selected: "Client-direct `arrayUnion` on login (VAPID key on web), `arrayRemove` only the presenting device's token on logout" — cheap to change: one helper; matches Phase 2 context decision D-07.
- [Claims refresh] Q: "When does the client force a token refresh?" → Selected: "After any claims write response carrying `tokenRefreshRequired: true`, then rebuild the Riverpod role provider" — cheap to change: additive hook in auth provider.
- [Desktop fallback] Q: "How do desktop targets handle notifications?" → Selected: "Firestore listener for meeting/exam events + `flutter_local_notifications`, with the native-push limitation stated in-app" — cheap to change: one platform facade.
- [UI anchor] Q: "What is the sign-in focal point?" → Selected: "The accent-filled Sign In button is the primary visual anchor; icon-only controls get `Tooltip`/`Semantics` labels" — cheap to change: styling/accessibility only.

### Research Open Questions (user-resolved)
- [Desktop event source] Q: "What does the desktop notification fallback listen to?" → Selected: "Server-written client-readable `notification_events` docs with recipient UID arrays, written alongside FCM sends; Firestore rules allow recipient-only reads." **Reversibility:** costly — additive backend write and rules collection; user-approved. Phase 3 must include this backend/rules change.
- [Router] Q: "Which navigation approach?" → Selected: "Plain `Navigator` + role-aware `AuthGate`; no `go_router` dependency" — cheap to change: routing tree only.
- [Claims refresh] Q: "When to wire the response hook?" → Selected: "Auth provider exposes invalidate/refresh now; wire the `tokenRefreshRequired` response hook in Phase 4 feature API calls" — cheap to change: one provider method.
- [iOS permission] Q: "Where to request notification permission?" → Selected: "Dedicated 'Enable notifications' control after sign-in" — cheap to change: one button/flow.

### the agent's Discretion

Internal folder layout, widget decomposition, and test structure are at the agent's discretion within the approved UI-SPEC and the Phase 2 route contract (`/api/<role>/<resource>`).

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `app/` scaffold from Phase 1: `pubspec.yaml` with exact pins, placeholder `firebase_options.dart`, `lib/main.dart`, `web/manifest.json`, inert `web/firebase-messaging-sw.js`, platform markers for all six targets.
- `functions/` Phase 2 exports `/api/*` routes; `GET /api/auth/me` is the authenticated probe; claims writes return `tokenRefreshRequired`.
- `03-UI-SPEC.md` (approved): Material 3, 8-point spacing, 4 sizes/2 weights, #0D47A1 accent, sensitive copy, 60/30/10 split, explicit state coverage.

### Established Patterns
- Admin SDK bypasses rules; client reads non-sensitive data under rules; all authority stays server-side.
- No real credentials committed; `demo-educonnect` and `PLACEHOLDER_*` only.
- Flutter/Dart toolchains absent in this environment — source-level verification and human gates, no invented build commands.

### Integration Points
- Phase 4 consumes auth state, adaptive shell, Jitsi/exam screens and notification plumbing.
- Phase 5 finalizes six-target build docs and tests.

</code_context>

<specifics>
## Specific Ideas

No extra specifics. Keep three distinct dashboards, role-aware routing, and honest desktop-push limitation copy.

</specifics>

<deferred>
## Deferred Ideas

None beyond previously recorded out-of-scope items (self-hosted Jitsi, moderator guarantees, rich exam types, native desktop push, payments).

</deferred>
