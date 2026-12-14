---
phase: 10-broadcast-announcements
verified: 2026-12-14T03:21:52Z
status: passed
score: 21/22 must-haves verified
covered_files:
  - ".planning/phases/10-broadcast-announcements/10-01-PLAN.md"
  - ".planning/phases/10-broadcast-announcements/10-01-SUMMARY.md"
  - ".planning/phases/10-broadcast-announcements/10-02-PLAN.md"
  - ".planning/phases/10-broadcast-announcements/10-02-SUMMARY.md"
  - ".planning/phases/10-broadcast-announcements/10-03-PLAN.md"
  - ".planning/phases/10-broadcast-announcements/10-03-SUMMARY.md"
  - ".planning/phases/10-broadcast-announcements/10-04-PLAN.md"
  - ".planning/phases/10-broadcast-announcements/10-04-SUMMARY.md"
  - "app/lib/core/api/api_providers.dart"
  - "app/lib/core/auth/auth_gate.dart"
  - "app/lib/core/auth/auth_providers.dart"
  - "app/lib/core/notifications/announcement_topic.dart"
  - "app/lib/core/notifications/foreground_toast.dart"
  - "app/lib/core/notifications/local_platform.dart"
  - "app/lib/core/notifications/notification_service.dart"
  - "app/lib/core/notifications/push_platform.dart"
  - "app/lib/features/admin/admin_read_providers.dart"
  - "app/lib/features/admin/announcements_providers.dart"
  - "app/lib/features/admin/announcements_screen.dart"
  - "app/lib/features/admin/overview_screen.dart"
  - "app/test/admin_announcements_test.dart"
  - "app/test/announcement_topic_test.dart"
  - "app/test/api_client_test.dart"
  - "app/test/desktop_notifications_test.dart"
  - "app/web/firebase-messaging-sw.js"
  - "firestore.indexes.json"
  - "firestore.rules"
  - "functions/app.js"
  - "functions/src/constants/announcements.js"
  - "functions/src/constants/auditActions.js"
  - "functions/src/routes/adminRoutes.js"
  - "functions/src/routes/announcementRoutes.js"
  - "functions/src/services/announcementService.js"
  - "functions/src/services/auditService.js"
  - "functions/src/services/notificationService.js"
  - "functions/test/announcement-delivery.test.js"
  - "functions/test/announcement-route.test.js"
  - "functions/test/announcement-service.test.js"
  - "functions/test/announcement-subscribe.test.js"
  - "functions/test/integration/announcement.integration.test.js"
  - "scripts/test-firestore-rules.adversarial.test.js"
  - "scripts/test-firestore-rules.test.js"
covered_digest: "v4:sha256:d3ebe16d5c698f1315b6b8fa93f14a2c52c67022c54141a5f09ab6d78be22b57"
behavior_unverified: 0
overrides_applied: 0
deferred:
  - truth: "[10-04] Backstop: an overlong email or batch name in a history audience chip stays on one line with an ellipsis and exposes the full value through the tooltip and semantics label."
    addressed_in: "End-of-phase operator UAT"
    evidence: "Implemented (announcements_screen.dart history chip: one-line ellipsis Text with Tooltip/Semantics) and widget-tested for the properties, but the backstop is a held-out visual check; recorded as operator handoff in 10-04-SUMMARY.md D4, same treatment as the Phases 1-9 visual backstops."
  - truth: "Visual UAT of the Announcements screen (composer, estimate card, dialog, history, countdown) at phone and wide widths with seeded roles."
    addressed_in: "End-of-phase operator UAT"
    evidence: "Widget tests assert copy, keys and the state matrix (admin_announcements_test.dart, green in the 309/309 Flutter run); actual rendering and layout need human eyes on a running app, same operator-UAT class as Phases 1-9."
  - truth: "Real-device push delivery: FCM topic/multicast arrival on physical devices and the Web service-worker background notification with production credentials."
    addressed_in: "End-of-phase operator UAT"
    evidence: "Emulator (demo-educonnect) and injected-notifier/unit proof only in this environment; payload key sets are proven operator-text-free by unit and emulator tests (announcementService.js, notificationService.js per-kind whitelists). The Web SW SDK pin remains the documented placeholder (A-NOTIF-05, 10-03-SUMMARY)."
  - truth: "WR-03 residual: true concurrent-transaction contention for the request_id key document cannot be forced in the unit fake or the emulator."
    addressed_in: "Phase 11 adversarial hardening / operator UAT"
    evidence: "The fix serializes on the fixed request_ids/{base64url(request_id)} document read and created inside the send transaction (announcementService.js:249-309); the fake models read-conflict retries and two concurrency tests pass (announcement-service.test.js), and the emulator suite passes sequentially (7/7 rerun in this verification). Real interleaving relies on Firestore's documented read-set conflict retry, already relied on by Phases 6-9."
  - truth: "IN-01 (pre-existing): audit-log cursor paging fails with 'Too many cursor values specified' on the second page."
    addressed_in: "Post-phase backlog (deferred-items.md)"
    evidence: "Recorded in .planning/phases/10-broadcast-announcements/deferred-items.md during 10-02; auditService.js listAuditLog uses startAfter(Timestamp, docId) with a single orderBy. The announcement history fixed exactly this pattern (announcementService.js:482-484). Pre-existing and outside Phase 10 scope."
  - truth: "IN-03: a crafted history cursor with millis above the Firestore maximum surfaces as a 500 instead of 422 INVALID_CURSOR."
    addressed_in: "Post-phase backlog (10-REVIEW.md IN-03)"
    evidence: "Reproduced in this verification: node -e Timestamp.fromMillis(999999999999999) throws 'Value for argument \"seconds\" must be within [-62135596800, 253402300799]'. decodeAnnouncementCursor (announcementService.js:402-412) accepts 1-15 digits without the 253402300799999 cap. Admin-only endpoint, no data risk; recorded as a review Info finding, out of the critical/warning fix scope."
---

# Phase 10: Broadcast Announcements Verification Report

**Phase Goal:** An admin can broadcast a plain-text announcement to one user, one class, or everyone, and it reaches each audience as push and as a desktop-fallback event.
**Verified:** 2026-12-14T03:21:52Z
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
| --- | ----- | ------ | -------- |
| 1 | [10-01] An admin can send a plain-text announcement to one existing user; the server resolves the recipient inside the send transaction and stores exactly one announcement document carrying the audience, the target, the recipient count, the sender and a server timestamp | ✓ VERIFIED | `sendAnnouncement` runs `runAuditedTransaction` and calls `resolveAudience(audience, {classId, uid, transaction})` inside it (announcementService.js:256-298); the user branch reads `users/{uid}` through the transaction (announcementService.js:149-153) and the stored document has exactly the nine locked keys (test asserts deep-equal in announcement-service.test.js). Emulator rerun: HTTP user send 200, count 1 (announcement.integration.test.js, 7/7 pass in this verification) |
| 2 | [10-01] Every successful send co-writes exactly one announcement.send audit entry whose summary is exactly {audience, recipient_count}; the operator text never reaches the audit log or the push payload | ✓ VERIFIED | Audit built inside the transaction with `summary: {audience, recipient_count}` (announcementService.js:318-325); SUMMARY_KEYS allow-list `['audience', 'recipient_count']` (auditService.js:101); serialized-entry-contains-body assertions in announcement-service.test.js; payload is `{kind, announcementId}` only (announcementService.js:200-213) projected through FCM_FIELDS_BY_KIND (notificationService.js:185) |
| 3 | [10-01] A sixth send by the same admin inside one 60-second window is refused with 429 RATE_LIMITED, and a refused send writes no announcement, no audit row and sends no push | ✓ VERIFIED | `assertWithinRateLimit` reads/writes `rate_limits/{adminUid}` inside the send transaction before the announcement write (announcementService.js:221-234, 286); deterministic-clock tests assert sends 1-5 succeed, the sixth is 429 with store/notifier counts unchanged, and the window resets at exactly 60000 ms (announcement-service.test.js, in the 275/275 rerun) |
| 4 | [10-01] A repeated request_id returns the existing announcement with 200 and produces no second document, audit row or push | ✓ VERIFIED | WR-03 fix in HEAD (`ca58edd`): replay check reads the fixed key document `request_ids/{base64url(request_id)}` before any resolution/rate-limit/write, created in the same commit as the announcement (announcementService.js:249-309); same-admin repeat returns `duplicate: true` with `audit: null` and delivery skipped (announcementService.js:329-344); cross-admin reuse is 409. Sequential and fake-concurrency tests pass; emulator repeat test passes (7/7 rerun) |
| 5 | [10-01] The estimate endpoint returns the server-resolved recipient count for user, class and everyone audiences, counting students and teachers (never admins) for everyone, and the history endpoint pages announcements newest-first with an opaque cursor | ✓ VERIFIED | `estimateRecipients` uses one `where('role','in',['student','teacher']).count()` for `all` (announcementService.js:364-373) and zero user document reads (test records the call kinds); `listAnnouncements` orders `created_at desc` + document-id tie-breaker, limit+1 paging, ten-field label-resolved projection (announcementService.js:425-500). Routes registered before history in adminRoutes.js:553-588 behind the admin mount (app.js:36); teacher 403 asserted in announcement-route.test.js |
| 6 | [10-02] A class announcement reaches every enrolled student and the class's assigned teacher, delivered as chunked token fan-out with recipient-scoped desktop events of at most 500 recipients each | ✓ VERIFIED | Class resolver dedupes `student_ids` + `teacher_id` (announcementService.js:155-181); `notifyUids` slices at `MAX_EVENT_RECIPIENTS = 500`, one `notify()` (one event, 500-token multicast chunks) per slice, per-slice failure isolation (notificationService.js:355-399). The 1200-recipient test asserts exactly 3 events, each ≤500, union 1200 (announcement-delivery.test.js, 275/275 rerun) |
| 7 | [10-02] An everyone announcement is one readable announcement document plus one topic push to announcements-all; the send path never lists users and writes no per-recipient event | ✓ VERIFIED | `all` branch returns `recipientUids: []` from one role-filtered `count()` (announcementService.js:188-193); delivery is a single `notifyTopic(ANNOUNCEMENTS_TOPIC, {kind, announcementId})` (announcementService.js:203-205, notificationService.js:405-409). Delivery test asserts zero user reads, exactly one topic send, zero events; emulator direct-service section asserts the same (7/7 rerun) |
| 8 | [10-02] A signed-in student or teacher can have the server subscribe their own stored tokens to the topic; an admin can never subscribe, and a messaging failure degrades without failing the request | ✓ VERIFIED | `POST /api/announcements/subscribe` reads only `users/{caller.uid}` (never a body uid), validates `{subscribe: boolean}` key-exactly, refuses admin subscribe with 403 ADMIN_NOT_SUBSCRIBED while allowing unsubscribe, and calls Admin SDK `subscribeToTopic`/`unsubscribeFromTopic` chunked at `MAX_TOPIC_TOKENS = 1000` with per-chunk failure swallowed (announcementRoutes.js:46-73, notificationService.js:416-443). Caller role is the fresh profile read in `authorizePrivileged` with TOKEN_STALE guard (middleware.js:90-111). Mount: app.js:69 |
| 9 | [10-02] Push, event and audit surfaces carry only kind/announcementId/classId (plus an event's recipients and timestamp), never the operator text | ✓ VERIFIED | `announcement` in EVENT_KIND_WHITELIST, EVENT_FIELDS_BY_KIND and FCM_FIELDS_BY_KIND each exactly `[kind, announcementId, classId]` (notificationService.js:137-140, 157, 185); `projectPayloadForKind` builds a new payload from the allow-list only (notificationService.js:192-200); persisted-event and topic-data exact-key assertions in announcement-delivery.test.js and the emulator suite |
| 10 | [10-02] The emulator proves the full announcement API: three estimates, three audiences, 429, request_id no-op, history paging, audit summaries and non-admin 403 | ✓ VERIFIED | Reran in this verification: `firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/announcement.integration.test.js"` → 7/7 pass, exit 0 |
| 11 | [10-03] A signed-in recipient can read a global announcement or a targeted one naming their uid, and nobody else can read a targeted announcement; every client write to announcements and rate_limits is denied | ✓ VERIFIED | firestore.rules:115-125 — `allow read: if signedIn() && (resource.data.audience == 'all' \|\| request.auth.uid in resource.data.recipient_uids)`, `allow write: if false`, rate_limits deny-all; the WR-03 `request_ids` collection has no match block, so it is deny-by-default. Source suite 18/18 rerun; adversarial emulator rerun: `ALL 86 EMULATOR RULE CHECKS PASSED` including query-shaped and four-context write-denial checks |
| 12 | [10-03] The desktop global-listener query (audience == 'all' ordered by created_at descending) is backed by the announcements(audience ASC, created_at DESC) composite in firestore.indexes.json | ✓ VERIFIED | firestore.indexes.json:137-144 declares the COLLECTION index audience ASCENDING + created_at DESCENDING; the listener query matches it (local_platform.dart:274-279); asserted by the rules source test and the Dart parity test |
| 13 | [10-03] The desktop listener presents an announcement exactly once, seeds its first snapshot silently, keeps announcement ids separate from notification event ids, and is enabled only for student and teacher roles so an admin desktop never receives the everyone surface | ✓ VERIFIED | `setAnnouncementsEnabled` gate with `_seenAnnouncementIds` separate from event ids and `_announcementsSeeded` silent first snapshot (local_platform.dart:249-327); auth_gate.dart:82-83 enables it only for `role == 'student' \|\| role == 'teacher'` (false for admin/null). Fake-Firestore widget tests assert seed → present-once → no replay (desktop_notifications_test.dart, in the 309/309 rerun) |
| 14 | [10-03] The Web service worker shows a generic EduConnect announcement notification for kind announcement without rendering operator text, and the foreground toast shows fixed generic copy for the same kind | ✓ VERIFIED | firebase-messaging-sw.js:32-38 branches on `kind === 'announcement'` with literal title/body and no payload-text read; foreground_toast.dart:70-72 maps data-only announcement messages to the fixed generic copy. Source-contract tests in desktop_notifications_test.dart pass |
| 15 | [10-03] The Dart mirrors agree with the Node source: event kinds, desktop copy, audit action codes and the topic name | ✓ VERIFIED | Parity test reads the Node sources as text — EVENT_KIND_WHITELIST vs `knownDesktopEventKinds`, AUDIT_ACTIONS vs `AuditActionCodes.all` (admin_read_providers.dart:111 `announcementSend = 'announcement.send'`), `kAnnouncementsTopic` vs `ANNOUNCEMENTS_TOPIC` (announcement_topic_test.dart:123-130, 349+). Green in the 309/309 rerun |
| 16 | [10-03] The client subscribes to the everyone topic at sign-in for students and teachers, unsubscribes for admins and on sign-out before FirebaseAuth.signOut, and failures never break sign-in or sign-out | ✓ VERIFIED | auth_gate.dart:80-87 role listener (student/teacher subscribe, admin unsubscribe); CR-01 fix (`8dd7448`) re-runs the sync on token registration/rotation via `onTokenChanged` → `NotificationService.handleTokenChanged`, skipping the Web call until a token is stored (notification_service.dart:29-32, 89-117; push_platform.dart hook); auth_providers.dart:31 unsubscribes before `FirebaseAuth.instance.signOut()`; `syncAnnouncementTopic` swallows every failure (announcement_topic.dart:56-65) |
| 17 | [10-04] An admin can compose a plain-text announcement, choose one user, one class or everyone, and see the server's recipient estimate before sending | ✓ VERIFIED | announcements_screen.dart composer (500 counter retained past limit, audience pickers, everyone helper) + `announcementEstimateProvider` over `admin/announcements/estimate`; widget test proves the server integer renders even when it exceeds the loaded user list (no client computation). Green in the 309/309 rerun |
| 18 | [10-04] Sending is confirmed with the audience and estimate and the irreversibility stated; a successful send clears the composer, shows the recipient-count confirmation and reloads history | ✓ VERIFIED | Confirmation dialog copy per audience with server estimate; success chip `announcement-sent-confirmation`, composer cleared, history invalidated/reloaded (announcements_screen.dart send flow; announcements_providers.dart send notifier). WR-01: a total delivery failure renders `kAnnouncementDeliveryFailedCopy` instead of the success chip (announcements_screen.dart:41, 240; providers parse `delivery_failed`) |
| 19 | [10-04] A failed send renders fixed client copy keyed by HTTP status (400/403/404/429/5xx/TOKEN_STALE), and Retry re-runs exactly the failed send with the same request_id, never twice in flight | ✓ VERIFIED | One status-keyed copy switch, server message never rendered (test sends 'BOOM secret' and asserts absence); in-flight lock posts once under double-tap; Retry body byte-identical including request_id. WR-02 fix (`a12462f`): audience/user/class handlers route through `_composerChanged()` which clears `_pendingRequestId` (announcements_screen.dart:98-106, 428, 493, 564), so a target change can no longer replay the previous send. All in admin_announcements_test.dart, 309/309 rerun |
| 20 | [10-04] History shows the audience chip, recipient count, sender and timestamp newest-first with cursor paging, no duplicates and a stored-id fallback for an unresolved target | ✓ VERIFIED | History section renders message, audience chip, `N recipients`, `Sent by {email}` + `formatAuditTimestamp(created_at)`; paging merges by id, load-more failure keeps loaded entries; null `audience_label` falls back to the stored id, entry never hidden (announcements_screen.dart history builders; tests cover loading/populated/singular/unresolved/empty/error/403/paging) |
| 21 | [10-04] Recipients get no new surface: the phase adds only the admin composer/history and the Overview tile | ✓ VERIFIED | Overview tile `admin-tools-announcements` after Audit log pushing AnnouncementsScreen on the root navigator (overview_screen.dart:118); recipient surfaces are only the pre-existing toast/desktop/SW paths with generic copy (truths 13-14). No inbox/recipient screen exists in the diff |
| 22 | [10-04] Backstop: an overlong email or batch name in a history audience chip stays on one line with an ellipsis and exposes the full value through the tooltip and semantics label | ⚠️ DEFERRED | Implemented with one-line ellipsis + Tooltip + Semantics; held out for operator UAT per the project backstop pattern — see Deferred Items |

**Score:** 21/22 truths verified (0 present, behavior-unverified; 1 backstop visual check deferred to operator UAT)

Roadmap success criteria 1-4 are covered by truths 17+5 (SC1), 6-9+13-16 (SC2), 3+5+1 (SC3), 7+11 (SC4).

### Deferred Items

Items not yet met but explicitly operator UAT or documented limitations, as in Phases 1-9.

| # | Item | Addressed In | Evidence |
| --- | ---- | ------------ | -------- |
| 1 | Overlong audience-chip ellipsis backstop | End-of-phase operator UAT | Implemented; no held-out visual test can assert rendered overflow — same handoff as Phases 1-9 backstops |
| 2 | Visual UAT of the Announcements screen at phone and wide widths | End-of-phase operator UAT | 309/309 widget tests assert copy/keys/states; rendering needs human eyes |
| 3 | Real-device FCM delivery and live Web SW background notification | End-of-phase operator UAT | Emulator + injected-notifier proof here; SW SDK pin is the documented placeholder (A-NOTIF-05) |
| 4 | WR-03 true Firestore transaction contention for request_ids | Phase 11 / operator UAT | Fake models documented read-conflict retry; emulator cannot force the interleaving |
| 5 | IN-01 pre-existing audit cursor paging bug | Post-phase backlog | deferred-items.md; announcement history fixed the same pattern |
| 6 | IN-03 crafted-cursor millis overflow returns 500 | Post-phase backlog | Reproduced by probe in this verification; admin-only, review Info finding |

### Decision Coverage

Skipped by the gate: `check.decision-coverage-verify` returned `skipped: true, reason: 'no trackable decisions'` for 10-CONTEXT.md (the locked decisions in its `<decisions>` block are prose, not trackable entries). The substantive decisions were verified directly as truths 1-9, 11-16 above.

### Required Artifacts

| Artifact | Expected | Status | Details |
| -------- | -------- | ------ | ------- |
| `functions/src/constants/announcements.js` | Audience enum, topic, body bound, rate limit, page bounds | ✓ VERIFIED | 41 lines; `ANNOUNCEMENTS_TOPIC = 'announcements-all'`, `ANNOUNCEMENT_BODY_MAX = 500`, rate limit `{max: 5, windowMs: 60000}` |
| `functions/src/services/announcementService.js` | Validate, in-tx resolution, rate limit, idempotent send, estimate, history | ✓ VERIFIED | 513 lines; exercised by unit + emulator suites |
| `functions/src/services/notificationService.js` | announcement kind, notifyUids/notifyTopic/subscribeTokensToTopic, bounded chunks | ✓ VERIFIED | Whitelists :110-186; `storedTokens` WR-01 guard :60-81; notifyUids :355-399; notifyTopic :405-409; subscribeTokensToTopic :416-443 |
| `functions/src/routes/adminRoutes.js` | POST/estimate/history announcement routes | ✓ VERIFIED | :553-588, behind `requireRole(['admin'])` mount (app.js:36) |
| `functions/src/routes/announcementRoutes.js` | Caller-owned topic subscribe route | ✓ VERIFIED | 78 lines; mounted app.js:69 with `authorizePrivileged` |
| `functions/src/constants/auditActions.js` + `auditService.js` | announcement.send + summary allow-list | ✓ VERIFIED | auditActions.js:29; auditService.js:101 |
| `firestore.rules` / `firestore.indexes.json` | Recipient-scoped announcements, deny-all rate_limits, composite index | ✓ VERIFIED | rules:110-125; indexes:137-144; 18/18 source + 86/86 adversarial emulator checks rerun |
| `app/lib/core/notifications/announcement_topic.dart` | Platform-branched failure-swallowing topic sync | ✓ VERIFIED | 66 lines; topic literal mirrors Node |
| `app/lib/core/notifications/local_platform.dart` | announcement kind/copy, silent-seeded role-gated listener | ✓ VERIFIED | Kind :40, copy :96-102, listener :249-327 |
| `app/lib/core/notifications/notification_service.dart` + `push_platform.dart` | Token-change resync (CR-01) | ✓ VERIFIED | onTokenChanged wiring :29-32; `syncTopicMembership` Web-token gate :113-117 |
| `app/lib/core/notifications/foreground_toast.dart` | Generic announcement toast copy | ✓ VERIFIED | :70-72 fixed copy for data-only announcement |
| `app/lib/features/admin/announcements_providers.dart` | Estimate family, choices, history, single-flight send | ✓ VERIFIED | Parses `delivery_failed` (:409); request-id generator <129 chars |
| `app/lib/features/admin/announcements_screen.dart` | Composer, estimate card, send flow, history | ✓ VERIFIED | WR-02 `_composerChanged` clears pending id on every composer edit (:98-106) |
| `app/lib/features/admin/overview_screen.dart` | Announcements tile | ✓ VERIFIED | `admin-tools-announcements` at :118, after Audit log |
| `app/lib/features/admin/admin_read_providers.dart` | AuditActionCodes.announcementSend mirror | ✓ VERIFIED | :111, in `all` at :135 |
| `app/lib/core/auth/auth_gate.dart` / `auth_providers.dart` | Role-driven topic sync + desktop gate; unsubscribe before sign-out | ✓ VERIFIED | auth_gate:80-87; auth_providers:31 precedes FirebaseAuth signOut |
| `app/lib/core/api/api_providers.dart` | Watched base URL forwarded (WR-04) | ✓ VERIFIED | `buildDefaultApiClient({String? baseUrl})`, provider passes `ref.watch(apiBaseUrlProvider)` (:27-44) |
| `app/web/firebase-messaging-sw.js` | Generic announcement background branch | ✓ VERIFIED | :32-38 literal title/body, no payload-text read |
| Tests (Node unit ×4, emulator, rules source+adversarial, Flutter ×5) | Behavioral proof of the above | ✓ VERIFIED | All rerun green in this verification — see Behavioral Spot-Checks |

### Key Link Verification

| From | To | Via | Status | Details |
| ---- | --- | --- | ------ | ------- |
| `adminRoutes.js` | `announcementService.js` | POST/GET estimate/GET history inside the `requireRole(['admin'])` mount | WIRED | adminRoutes.js:55 import, :553-588 handlers; app.js:36 mount |
| `announcementService.js` | `auditService.js` | `runAuditedTransaction` co-writing announcement.send in the send transaction | WIRED | announcementService.js:17, 256, 318-325 |
| `announcementService.js` | `notificationService.js` | Post-commit `notifyUser`/`notifyUids`/`notifyTopic` through the notifier seam, guarded, duplicate-skipped | WIRED | announcementService.js:36-47, 200-213, 334-344 |
| `announcementService.js` | `announcements.js` constants | Audience enum, body max, rate limit, topic, page bounds | WIRED | announcementService.js:19-28 |
| `announcementRoutes.js` | `notificationService.js` | `subscribeTokensToTopic` on the caller's own stored tokens via Admin SDK | WIRED | announcementRoutes.js:15, 62-68; app.js:69 mount |
| `local_platform.dart` | `firestore.rules` + indexes | `audience == 'all'` listener query proving the signedIn read rule, backed by the composite | WIRED | local_platform.dart:274-279; firestore.rules:116; firestore.indexes.json:137-144 |
| `announcement_topic.dart` | `announcements.js` | Same `announcements-all` literal, asserted equal by parity test | WIRED | announcement_topic.dart:28; announcement_topic_test.dart:123-130 |
| `auth_providers.dart` | `announcement_topic.dart` | `signOut()` unsubscribes before `FirebaseAuth.instance.signOut()` | WIRED | auth_providers.dart:31 (source-contract test asserts ordering) |
| `auth_gate.dart` | `notification_service.dart` | Role listener sets the student/teacher gate and syncs topic membership | WIRED | auth_gate.dart:80-87 |
| `push_platform.dart` | `notification_service.dart` | `onTokenChanged` after registration and rotation re-runs topic sync (CR-01) | WIRED | notification_service.dart:32; push_platform.dart hook + `hasToken()` |
| `announcements_screen.dart` | `announcements_providers.dart` | Estimate/send/history providers over `apiClientProvider` | WIRED | Recording-stub widget tests assert exact request shapes |
| `overview_screen.dart` | `announcements_screen.dart` | `admin-tools-announcements` tile pushes the screen on the root navigator | WIRED | overview_screen.dart:118; navigation test green |

The automated `verify.key-links` verb reports false negatives here (it searches for full path strings; the wiring uses relative `require('./notificationService')` and facade calls) — every link above was verified by direct source reading.

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
| -------- | ------------- | ------ | ------------------ | ------ |
| Announcement document | `recipient_uids`, `recipient_count` | Transaction-resolved membership / role-filtered aggregation | Yes | ✓ FLOWING |
| Audit summary | `{audience, recipient_count}` | Same transaction values, allow-listed | Yes | ✓ FLOWING |
| Desktop events | event fields + `recipient_uids` | Whitelisted payload + server-resolved existing users per ≤500 slice | Yes | ✓ FLOWING |
| Estimate card | server integer | `GET admin/announcements/estimate` | Yes (client never computes) | ✓ FLOWING |
| History list | ten-field projection | `GET admin/announcements` with server-resolved labels | Yes | ✓ FLOWING |
| Topic membership | caller `fcm_tokens` | `users/{caller.uid}` via Admin SDK subscribe calls | Yes | ✓ FLOWING |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Node unit/route suite | `npm --prefix functions test` | 275 tests, 275 pass, 0 fail | ✓ PASS |
| Flutter static analysis | `cd app && /home/oncehuman/flutter-350/bin/flutter analyze` | No issues found | ✓ PASS |
| Flutter widget/unit suite | `cd app && /home/oncehuman/flutter-350/bin/flutter test` | 309 tests, all passed | ✓ PASS |
| Rules source suite | `node --test scripts/test-firestore-rules.test.js` | 18 pass, 0 fail | ✓ PASS |
| Rules adversarial emulator | `firebase-tools@15.37.0 emulators:exec --only firestore -- "node --test scripts/test-firestore-rules.adversarial.test.js"` | `ALL 86 EMULATOR RULE CHECKS PASSED` | ✓ PASS |
| Announcement emulator API | `firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore -- "node --test functions/test/integration/announcement.integration.test.js"` | 7 pass, 0 fail | ✓ PASS |
| Review-fix commits in HEAD | `git merge-base --is-ancestor` per hash | CR-01 `8dd7448`, WR-01 `2883220`, WR-02 `a12462f`, WR-03 `ca58edd`, WR-04 `ecf8b2d` all ancestors of HEAD (`e3791c5`) | ✓ PASS |
| IN-03 cursor probe | `node -e "Timestamp.fromMillis(999999999999999)"` (functions/) | Throws range error — crafted oversized cursor would 500 on the admin-only history route | ⚠️ INFO (see Anti-Patterns) |

### Probe Execution

SKIPPED (no probes declared or implied by this phase).

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| ----------- | ----------- | ----------- | ------ | -------- |
| ANNC-01 | 10-01, 10-02, 10-04 | Admin can send a plain-text announcement to one user, one class, or all users (with a recipient estimate) | ✓ SATISFIED | Three server-resolved audiences (truths 1, 5-7), estimate-before-send composer (truth 17), emulator proof (truth 10) |
| ANNC-02 | 10-02, 10-03, 10-04 | Announcements deliver as push and as a desktop-fallback event | ✓ SATISFIED | Topic/multicast push + recipient events (truths 6-9), silent-seeded desktop listener (truth 13), generic SW/toast (truth 14), no new recipient surface (truth 21) |
| ANNC-03 | 10-01, 10-02 | Announcements are rate-limited and recorded in the audit log | ✓ SATISFIED | Transactional 5/min 429 with no writes on refusal (truth 3); exactly-once `announcement.send` audit with `{audience, recipient_count}` (truth 2) |

No orphaned requirements: ANNC-01..03 are claimed by plans and mapped to Phase 10 in REQUIREMENTS.md; ANNC-04 (in-app inbox) is a Future requirement, not mapped to this phase.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| — | — | No TBD/FIXME/XXX/TODO/HACK markers in the files changed by this phase (grep clean) | ℹ️ Info | None |
| `functions/src/services/auditService.js` | 398-402 | IN-01: pre-existing audit cursor bug (`startAfter` pair with single orderBy) | ℹ️ Info | Audit "Load more" only; pre-existing, recorded in deferred-items.md; announcement history fixed the same pattern |
| `functions/src/services/announcementService.js` | 80-135 | IN-02: audience-mismatched allowed keys (`class_id` on user/all, `uid` on class/all) silently ignored rather than 422 | ℹ️ Info | Server still resolves the chosen audience correctly; no authority crosses. Documented in 10-REVIEW.md, out of fix scope |
| `functions/src/services/announcementService.js` | 402-412 | IN-03: cursor millis not range-checked; oversized value throws in `Timestamp.fromMillis` → 500 instead of 422 | ℹ️ Info | Admin-only endpoint; reproduced by probe in this verification; no data risk |
| `functions/test/announcement-service.test.js` | 62-102 | IN-04: service-test fake does not model descending document-id tie-breaks | ℹ️ Info | Cursor tie-break ordering proven by code + emulator paging test, not by a same-millisecond unit case |
| `app/lib/features/admin/announcements_screen.dart` | 133, 149, 339, 351 | IN-05: 500/25 limits are Dart literals without parity coverage against the Node constants | ℹ️ Info | UX-only mirror; server remains authoritative and rejects drift |

The code review's Info findings (IN-01..IN-05) remain open by design: they were outside the critical/warning fix scope (10-REVIEW-FIX.md) and none blocks a must-have — every CR/WR fix is verified in HEAD above.

### Test Quality Audit

| Test File | Linked Req | Active | Skipped | Circular | Assertion Level | Verdict |
|-----------|-----------|--------|---------|----------|-----------------|---------|
| `functions/test/announcement-service.test.js` | ANNC-01/03 | 17 | 0 | No | Value/behavioral (exact key sets, counts, clock boundary) | ✓ |
| `functions/test/announcement-delivery.test.js` | ANNC-02 | 10 | 0 | No | Value/behavioral (chunking unions, read-set equality) | ✓ |
| `functions/test/announcement-subscribe.test.js` | ANNC-02 | 7 | 0 | No | Value/behavioral (call args, 403, degradation) | ✓ |
| `functions/test/announcement-route.test.js` | ANNC-01 | 2 | 0 | No | Status + shape | ✓ |
| `functions/test/integration/announcement.integration.test.js` | ANNC-01..03 | 7 | 0 | No | Behavioral (HTTP → documents/audit) | ✓ |
| `app/test/admin_announcements_test.dart` | ANNC-01/02 | 48 | 0 | No | Behavioral (posted bodies, countdown ticks, dedupe) | ✓ |
| `app/test/announcement_topic_test.dart` | ANNC-02 | 10 | 0 | No — parity oracle is the Node source text (external) | Value (literal equality) + source contracts | ✓ VALID |
| `app/test/desktop_notifications_test.dart` | ANNC-02 | — | 0 | No | Behavioral (seed/present-once transitions) | ✓ |
| `scripts/test-firestore-rules.test.js` + adversarial | ANNC-02 | 18 + 86 checks | 0 | No | Value (rule text) + behavioral (emulator contexts) | ✓ |

**Disabled tests on requirements:** 0 → no BLOCKER.
**Circular patterns detected:** 0 → no BLOCKER. Expected values are hand-written constants; the parity tests read the Node sources as an independent oracle (VALID provenance).
**Insufficient assertions:** 0. Behavior-dependent truths (rate-limit window transition, request_id replay, desktop silent-seed/present-once, single-flight send, token-change topic resync) each have a passing named test in the rerun suites, so none is left PRESENT_BEHAVIOR_UNVERIFIED.

### Human Verification Required

None beyond the operator-UAT handoffs recorded under Deferred Items (visual backstop, screen UAT, real-device push), following the Phases 1-9 pattern for this project.

### Gaps Summary

No gaps. The phase goal is observably achieved in HEAD: an admin composes a plain-text announcement, picks one user / one class / everyone, sees the server-resolved estimate, and sends through one transactional path — in-transaction audience resolution (aggregation-only for everyone, so the global send is one document plus one `announcements-all` topic push with no user listing), a transactional 5/min rate limit (429 with zero writes), request_id idempotency serialized on a key document, exactly-once `announcement.send` audit with `{audience, recipient_count}`, and post-commit delivery that never carries operator text (chunked ≤500-recipient events and multicast for class/user, one topic message for everyone). Everyone excludes admins on the count, the subscribe route (fresh role read, caller-owned tokens only via the Admin SDK), and the desktop listener (student/teacher gate). Rules are recipient-scoped with denied client writes, the composite index backs the global query, and every mirror (Node whitelists, Dart kinds/copy/audit codes, service worker) agrees under parity tests. All five review fixes (CR-01 `8dd7448`, WR-01 `2883220`, WR-02 `a12462f`, WR-03 `ca58edd`, WR-04 `ecf8b2d`) are ancestors of HEAD and were re-verified in source. Suites rerun in this verification: functions 275/275, flutter analyze clean, flutter test 309/309, rules source 18/18, rules adversarial 86/86, announcement emulator 7/7. The remaining Info findings (IN-01..IN-05), the visual backstop, real-device push, and true transaction contention are documented operator/backlog handoffs, none of which blocks a must-have.

---

_Verified: 2026-12-14T03:21:52Z_
_Verifier: the agent (gsd-verifier)_
