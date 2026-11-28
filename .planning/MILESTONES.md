# Milestones

## v1.0 EduConnect MVP (Shipped: 2026-11-28)

**Phases completed:** 5 phases, 26 plans, 62 tasks

**Closeout type:** override_closeout — per-phase verification reports were stale relative to later integration fixes; the integration re-check re-ran all suites green (60/60 Functions, 16/16 rules, 118/118 Flutter) and confirmed all 38 requirements wired.

**Known verification overrides:** 2 newly acknowledged (Phase 1 and Phase 3 operator-UAT files), 0 carried forward from a prior close (see STATE.md Deferred Items).

**Key accomplishments:**
- Gen 2 `onRequest` deployment boundary pinned to Node 22 with `maxInstances: 5` / `256MiB` guardrails, proven by toolchain-free `node:test`, plus a placeholder-only Firebase CLI descriptor.
- Single-codebase Flutter scaffold with 2026-11-22 registry-pinned dependencies, placeholder-only FirebaseOptions for all six targets, and inert Web/Android/iOS/Linux/Windows/macOS markers that a toolchain-equipped developer regenerates with `flutter create`.
- Fail-closed five-collection Firestore rules plus a merge-safe, ADC-only claims bootstrap, both proven by Node source tests without any Firebase toolchain
- Placeholder-only Firebase setup guide and blunt Blaze cost note, backed by the approved exact-pin npm install and a recorded smallest-positive-cap decision
- Single Gen 2 onRequest(app) with Bearer-token RBAC, a uniform error envelope, and merge-safe admin-only claims provisioning — proven end-to-end on the Auth/Functions emulators with no live project or credentials.
- Role-guarded admin REST surface with injectable Firestore services, locked user/class schemas, and bounded dashboard counts — proven on the Auth/Functions/Firestore emulators with no live project or credentials.
- FCM multicast fan-out with 500-token chunking, an injectable sender and ordered dead-token pruning via arrayRemove — proven with 16 unit tests and a credential-free Firestore emulator run on demo-educonnect.
- Server-generated 144-bit Jitsi room secrets with class-scoped join access, locked status transitions and post-commit push — proven on the Auth/Functions/Firestore emulators with an injected notifier and no live FCM or credentials.
- Sanitized exam projection with a server-clock access window, idempotent auto-graded submissions and teacher publish push — proven by 21 unit tests and three credential-free emulator suites with no answer key, client time or client score reaching the server's trust boundary.
- Firebase-initialized Flutter app with a forced-claim Riverpod auth spine, three role-gated Navigator dashboards, and the approved Material 3 token map
- Foreground forced-token refresh with a flag-only response hook, plus a shared Material 3 shell switching NavigationBar/NavigationRail at 600dp and multi-pane at 840dp across all roles
- FCM token lifecycle facade with Web VAPID and exact-token logout, a plain-text foreground toast, and an installable PWA with a root push service worker
- Server-written notification_events with recipient-only Firestore rules and a desktop Firestore-listener/local-notification fallback carrying an honest only-while-open note
- Pinned `http` 1.6.0 and shipped one bearer-token `ApiClient` with a typed error envelope, injectable Riverpod providers, and an admin Overview that renders three tabular metric cards or canonical error + Retry
- AdaptiveShell now publishes a Riverpod section index so admin destinations switch between the Plan 01 metric cards and shared EmptyState placeholders at 599/600/840/1100dp while Sign out remains a confirmation
- Account CRUD with claims-only role writes and transactional class membership assignment, all behind the verified-token admin router
- Server-resolved product assignment by email that fires one whitelisted push, plus one four-kind desktop contract proven end-to-end with injected senders
- One reusable JitsiMeetingRoom facade dispatches native/IFrame/webview/external strategies with a kIsWeb-first resolver, a blocked-IFrame recovery action, persistent no-recording and best-effort-moderator notices, and a real Linux/Windows launch of the server-provided meet.jit.si URL
- Ownership-filtered teacher roster and meeting schedule/start flows plus a field-by-field metadata-only exam list route that keeps the answer key on the server
- Exam builder with publish gating and answer-key containment, plus a read-only ownership-scoped results screen wired into the Teacher Exams section
- Student exam backend: metadata-only published-exam list, server-written owner-only draft autosave with no answer key, and a non-authoritative autoSubmitted hint copied only after server window validation
- Student home with four independently recoverable sections and a server-offset timed exam attempt whose deterministic shuffle, draft autosave and hint-only auto-submit never trust client authority
- Student in-app Jitsi join fetches the server room secret through the authorized GET join route, fails closed on 403, and is reachable from per-meeting Join Class CTAs on the student home
- Membership-scoped Firestore classes reads finalized and proven by a tracked 16-check credential-free emulator harness plus an extended structural guard
- Recorded a fresh-emulator integration proof and green Node/Flutter/Web baselines, and honestly gated the Linux build on the marker-only native scaffold
- Six-target Flutter build guide with exact commands, honest verified-here flags, the 840×600 dp desktop window contract, and verbatim no-hard-cap and PWA limitation copy

---
