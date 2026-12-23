# Milestones

## v1.2 Deploy & Scale (Shipped: 2026-12-23)

**Phases completed:** 4 phases, 18 plans, 47 tasks

**Closeout type:** override_closeout — all four phases have passing in-repo `VERIFICATION.md` reports and the observed local suites pass (Functions 419/419, Flutter 432/432, analyzer clean, rules source 18/18 + 88/88 emulator-harness checks, web build exit 0), but 9/16 requirements (DEPLOY-01..04, GOOGLE-01..05) remain unchecked/Pending until live Altare deployment, authorized-domain, live Google popup/device and account-conflict verification. The 19 Functions integration emulator files were not re-run at v1.2 HEAD, and `.planning/WINDOWS.md` retains 24 open operator/environment items.

**Known verification overrides:** 0 newly acknowledged, 2 carried forward from a prior close (see STATE.md Deferred Items). No live Altare, Valkey/TLS/`allkeys-lru`/production hit-ratio, Google popup/native device or real-device hot-path verification was performed in this closeout.

### Known Gaps

- **DEPLOY-01..04 (Phase 12) — live Altare deployment:** the Always Free app at repo root `.` (Node 24, `npm start`, `FIREBASE_SERVICE_ACCOUNT_JSON`), `/health` `{ok:true}`, `/api/*` JSON 404, deep-link refresh, cache headers, deployed-origin sign-in/data load, Firebase Auth authorized domain, origin-only Vercel rollback and app-slot answer are not yet verified. The committed `public/` bundle is built against the documented example origin `https://educonnect.go.altare.global`; rebuild with `scripts/build-web.sh` if the real Altare origin differs.
- **GOOGLE-01..05 (Phase 13) — live Google sign-in:** real web popup/redirect from the authorized Altare origin, native Android/iOS/macOS `google_sign_in`, first-time bootstrap/typed 409 conflict in both orders, the Link Google resolution flow, linked-provider status, pending-access role assignment and Linux/Windows honest copy remain operator device/provider UAT. The real Firebase project's one-account-per-email behavior is not verified here.
- **CACHE-03 live measurement / Phase 15 operator checks:** live Altare-injected `REDIS_URL` (Valkey 8 Always Free 64 MB, `rediss://` TLS, same region), TLS/CA verification, console `allkeys-lru` confirmation, production per-process hit-ratio sampling over a stated window (counters reset on cold start/deploy/scale; the `docs/CACHING.md` sample is not live), live revoke/demotion adversarial recheck and real-device teacher roster check remain deferred.
- **Residual verification:** real-device exam autosave timing/flush and admin paginated Load more UAT (Phase 14); all 19 Functions integration emulator files were not re-run at v1.2 HEAD (last observed green baseline Phase 11 on 2026-12-14: 19 files / 88 tests; Phase 14 edited `admin.integration.test.js` and `class-overrides.integration.test.js`).
- **Carried debt:** `.planning/WINDOWS.md` lists 24 open / 12 fixed / 36 total operator-UAT/environment items (last updated 2026-12-13); not cleared in v1.2.

**Key accomplishments:**
- Single-origin Express host with per-API-group auth, cache-headed SPA serving and loud service-account startup validation
- Repo-root deploy manifest pinned to the four exact runtime dependencies with generated lockfile, Procfile and parity test
- Fail-loud web build script, corrected Altare/Vercel runbook and deploy build guide locked by doc-contract tests
- Flutter web release bundle built against the Altare origin and committed to `public/`; live Altare deploy and operator UAT remain deferred
- Server-side first-sign-in provisioning, the linked-provider projection and the additive typed error envelope
- Role assignment by UID with profile recovery, and typed duplicate-email conflicts on admin create
- Platform-branched Google sign-in (Web popup/redirect, native SDK, honest desktop note) with in-memory conflict linking
- Terminal pending-access screen with server retry, and the one-shot conflict-link confirmation
- Account surface with provider status and Link Google, reached from every dashboard AppBar
- Admin assign-by-UID surface with typed feedback and the create-account conflict copy
- Rebuilt committed web bundle against the Altare origin and corrected Google provider setup docs
- Bound the student exam list by enrolled class ids instead of scanning every published exam
- Debounced and coalesced exam draft autosave with flush before submit
- Cursor-paginated admin lists on the API and every Flutter consumer
- Valkey cache foundation: pinned client, lazy fail-open config, closed allow-list and cache-aside service
- Cache rollout on four allow-listed reads, admin stats route, delete-on-write invalidation and adversarial proofs
- Teacher roster now reads the cached `GET teacher/classes` API path instead of Firestore directly
- Cache runbook + env docs, doc-contract tests, rebuilt web bundle and full verification

---

## v1.1 Admin Control Center (Shipped: 2026-12-14)

**Phases completed:** 6 phases, 22 plans, 64 tasks

**Closeout type:** override_closeout — per-phase verification reports for Phases 6–10 are stale relative to later-phase source changes; Phase 11 (the release gate) re-ran every suite green on the final tree and the integration check confirmed all 20 requirements wired.

**Known verification overrides:** 0 newly acknowledged UAT items this close (1 stale deferred-items entry resolved as already-fixed in Phase 11), 2 carried forward from the v1.0 close (see STATE.md Deferred Items).

**Key accomplishments:**
- Fresh-read caller authorization with default-deny per-teacher permissions, a transactional append-only audit log, an admin-only cursor projection, and deny-all Firestore rules/indexes/TTL configuration
- Audited every shipped admin mutation inside its Firestore transaction, converged users.role with the role claim behind a last-admin guard, and finished the validated cursor-paginated audit projection with index-coverage proof
- Typed default-deny caller state from /api/auth/me with a single stale-token refresh/retry, 403-driven invalidation, and accessible disabled-action gating on four teacher controls while End class stays usable
- Two admin surfaces over the Phase 6 backend: a teacher permission screen whose every flip is a confirmed single-key PATCH with revert-on-failure, and a filterable cursor-paginated audit log with composed accessibility entries, both reached from new Overview admin-tools tiles
- Action-context primitive plus meeting on-behalf create/status: ownership written to the selected teacher, one attributed audit entry per mutation, claim-based idempotency, and 409 mismatch rejection before any write
- Context-aware exam create/publish plus a new attempt-safe close: ownership written to the selected teacher, one attributed audit entry per mutation, a server-window guard against voiding an in-progress attempt, and `teacherId` in the metadata projection
- Read-only All results across every teacher with staged class/exam filters, a deep-linked exam, 25-row chunks and fail-closed states, plus `on_behalf_of` surfaced end-to-end in the audit log with the five Phase 7 action codes mirrored
- An acting-as surface with a pinned attribution banner, the teacher meeting and exam forms extracted into shared composers, target-carrying on-behalf actions, one destructive close dialog and a filtered results deep link
- Server-written exam attempt records with a write-once deadline snapshot, attempt-first authorization that survives a close, an always-allowed idempotent close, and an attempt-aware audited unpublish
- A dedicated terminal `cancelMeeting` transition with a membership-first 409 join gate that withdraws the Jitsi room secret, an exactly-once attributed audit row, and a secret-free cancellation push/desktop event
- A true→false-only revoke cascade inside the permission transaction — scheduled meetings cancelled, attempt-free exams drafted, attempted exams closed — with per-pass `permission.cascade` count summaries, post-commit secret-free pushes, bounded follow-up passes, and emulator proof that a started attempt still grades
- The Phase 8 client surface: a cancelled chip and secret-free `meeting-cancelled` desktop copy, student Join suppression with a fixed 409 cancelled state, and admin Cancel/Unpublish controls with confirmations and refusal copy — all four mirrors in agreement, proven by 210 passing Flutter tests
- Teacher reassignment as a claim+drain cascade and remove-capable membership deltas — both admin-only, validated against live user docs, audited exactly once, with attempt continuity proven in the emulator.
- Archive-instead-of-delete: a claim-once marker transaction plus a bounded drain that cancels scheduled meetings and closes published exams while every submission, draft, attempt and result is preserved byte-for-byte, and every later write path refuses archived classes with 409 CLASS_ARCHIVED.
- Classes screen rebuilt around reassign/add/remove/archive dialogs with verbatim UI-SPEC copy, archived read-only cards and member displays, plus Dart audit and desktop-notification mirrors — 240-test Flutter suite green.
- Server send pipeline for announcements: one audited transaction persisting a server-resolved announcement with a 5/min fixed-window counter and request_id idempotency, opaque post-commit delivery, and thin estimate/history projections behind the admin mount
- Three announcement transports behind one seam: deduplicated class fan-out with 500-bounded recipient events, one FCM topic send for everyone with no user listing, a caller-owned server topic-subscription route, and an emulator-proven API surface
- Platform contracts closed: recipient-scoped announcement rules with a declared composite index, every notification/audit mirror updated in one change, a silent-seeded role-gated desktop announcements listener, generic Web/toast announcement copy, and a failure-swallowing topic helper wired to sign-in and sign-out
- The admin announcement surface end to end: a server-authoritative composer with the estimate card, a confirmed single-flight send with status-keyed fixed copy and a retryable request_id, a 60-second rate-limit countdown, and the paged history section reachable from a new Overview tile
- Same-token revocation, exam/cancelled-meeting continuity, last-admin and rules self-grant denials proven in a fresh emulator session, plus IN-01 audit page-2 ordering and IN-03 oversized-cursor 422 fixed in both decoders
- publishExam, archive and reassign claims proven exactly-once under a forced transaction-callback retry at the fake seam, and publish/cancel/archive/announcement repeats proven exactly-once by scoped Admin-SDK counts in a fresh emulator session — with true contention explicitly left as an operator-UAT residual
- Free-tier quota estimate documented in BUILD.md §10 with inputs beside every total and the no-hard-cap caveat verbatim, and the full Phase 11 suite re-run and recorded in place in TEST-RESULTS.md — every suite exit 0 with observed counts, SC-1..SC-5 mapped to named proofs, gated targets left as operator UAT

---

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
