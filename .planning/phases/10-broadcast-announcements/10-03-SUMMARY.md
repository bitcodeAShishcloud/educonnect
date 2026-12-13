---
phase: 10-broadcast-announcements
plan: 03
subsystem: notifications
tags: [firestore-rules, composite-index, desktop-listener, service-worker, fcm-topic, riverpod, flutter-test, emulator]

# Dependency graph
requires:
  - phase: 10-broadcast-announcements
    provides: "10-02: announcement constants/topic, delivery transports, POST /api/announcements/subscribe, notification whitelists with the announcement kind"
  - phase: 06-admin-control-center
    provides: "AuditActionCodes mirror discipline and the Node-source drift test"
  - phase: 09-class-overrides-safe-cascades
    provides: "desktop notification listener, known-kinds copy contract, WR-07 dedupe/no-op restart semantics"
provides:
  - "firestore.rules: announcements recipient-scoped read (audience == 'all' or uid in recipient_uids) with denied writes; rate_limits deny-all"
  - "firestore.indexes.json: announcements(audience ASC, created_at DESC) composite backing the desktop global query"
  - "Dart mirrors: announcement desktop kind + fixed generic copy, AuditActionCodes.announcementSend, generic foreground-toast copy, Web SW announcement branch — operator text never rendered"
  - "Silent-seeded desktop announcements listener behind the role-gated setAnnouncementsEnabled seam (separate seen set, admin never enables it)"
  - "announcement_topic.dart: platform-branched, failure-swallowing topic sync wired to sign-in by role and to unsubscribe-before-sign-out; Dart/Node mirror-parity test"
affects: [10-04 admin announcements screen, phase 11 adversarial verification]

# Actuals (#2632) — same chars/4 scale as the plan estimate.
actuals:
  tokens: 14268
  tasks: 3
  commits: 6
  plan_head_before: 42b14ff581e701adb50c5dbed23bce5f65f263b8
  plan_head_after: 850fed2

tech-stack:
  added: []
  patterns:
    - "Rules are not filters: the desktop global query carries where(audience == 'all') to prove the read rule, backed by a declared composite index"
    - "Silent-seed listener: the first snapshot after (re)subscribe records ids without presenting, so sign-in never replays a window"
    - "One kind, four mirrors in a single change (Node whitelist, Dart kind set, Dart audit codes, SW branch) guarded by a parity test that reads the Node sources"
    - "Topic membership transport branches by platform (native direct, Web via the authenticated server route, desktop no-op) and never throws into auth"

key-files:
  created:
    - app/lib/core/notifications/announcement_topic.dart
    - app/test/announcement_topic_test.dart
  modified:
    - firestore.rules
    - firestore.indexes.json
    - scripts/test-firestore-rules.test.js
    - scripts/test-firestore-rules.adversarial.test.js
    - app/lib/core/notifications/local_platform.dart
    - app/lib/core/notifications/notification_service.dart
    - app/lib/core/notifications/foreground_toast.dart
    - app/lib/features/admin/admin_read_providers.dart
    - app/web/firebase-messaging-sw.js
    - app/test/desktop_notifications_test.dart
    - app/lib/core/auth/auth_gate.dart
    - app/lib/core/auth/auth_providers.dart
    - app/lib/core/api/api_providers.dart

key-decisions:
  - "Announcement reads are recipient-scoped in rules (global audience or uid membership) with every client write denied; rate_limits is deny-all and server-only"
  - "The desktop announcements listener silent-seeds its first snapshot, keeps a seen set separate from notification event ids, and opens only behind setAnnouncementsEnabled(true) for student/teacher roles — an admin desktop never receives the everyone surface"
  - "Every announcement presentation surface (desktop notice, foreground toast, Web service worker) renders fixed generic copy keyed by kind; operator text never crosses into payloads, events, or display text"
  - "Topic sync is platform-branched and failure-swallowing: native subscribe/unsubscribe, Web through POST /api/announcements/subscribe, desktop no-op; signOut unsubscribes before FirebaseAuth sign-out while the token is still valid"
  - "buildDefaultApiClient() is the shared default-client factory for the Riverpod provider and the non-Riverpod sign-out path (identical base URL and token closure)"

patterns-established:
  - "Pattern: a new notification kind lands in every mirror (Node, Dart, audit codes, service worker) in one change, proven by a parity test reading the Node source"
  - "Pattern: listener replay windows are silent-seeded with a dedicated seen set whenever a sign-in subscription would otherwise re-present history"

requirements-completed: [ANNC-02]

# Coverage metadata (#1602)
coverage:
  - id: D1
    description: "Recipient-scoped announcement rules and server-only rate limits: global/targeted reads for recipients only, query-shaped proof, and create/update/delete denied for every context; announcements(audience ASC, created_at DESC) composite declared"
    requirement: ANNC-02
    verification:
      - kind: unit
        ref: "scripts/test-firestore-rules.test.js#announcements reads are recipient-scoped and client writes are denied"
        status: pass
      - kind: unit
        ref: "scripts/test-firestore-rules.test.js#announcements declares the composite index the desktop global listener query requires"
        status: pass
      - kind: integration
        ref: "NODE_PATH=scripts/rules-harness/node_modules npx --yes firebase-tools@15.37.0 emulators:exec --only firestore --project demo-educonnect -- \"node --test scripts/test-firestore-rules.adversarial.test.js\" (86 checks)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Presentation mirrors and the desktop listener: announcement kind with fixed generic copy, silent-seeded exactly-once global listener gated off for admins, generic toast copy, SW branch titled 'EduConnect announcement' reading no payload text, announcement.send audit mirror"
    requirement: ANNC-02
    verification:
      - kind: unit
        ref: "app/test/desktop_notifications_test.dart#announcements listener silently seeds, then presents each new announcement once"
        status: pass
      - kind: unit
        ref: "app/test/desktop_notifications_test.dart#web service worker shows generic announcement copy, never payload text"
        status: pass
      - kind: unit
        ref: "app/test/audit_log_screen_test.dart#AuditActionCodes mirrors every Node AUDIT_ACTIONS value"
        status: pass
    human_judgment: false
  - id: D3
    description: "Platform-branched topic sync wired to auth: native join/leave once, Web posts to announcements/subscribe, failures swallowed, role-based subscribe in auth_gate with the desktop gate, unsubscribe preceding sign-out, and Dart/Node mirror parity"
    requirement: ANNC-02
    verification:
      - kind: unit
        ref: "app/test/announcement_topic_test.dart#web branch posts subscribe true and false to the subscribe route"
        status: pass
      - kind: unit
        ref: "app/test/announcement_topic_test.dart#Dart mirrors agree with the Node kinds, audit codes, topic and index"
        status: pass
      - kind: unit
        ref: "app/test/announcement_topic_test.dart#auth wiring source contracts: subscribe by role, unsubscribe before sign-out"
        status: pass
    human_judgment: false

# Metrics
duration: 15min
completed: 2026-12-13
status: complete
---

# Phase 10 Plan 03: Broadcast Announcements Summary

**Platform contracts closed: recipient-scoped announcement rules with a declared composite index, every notification/audit mirror updated in one change, a silent-seeded role-gated desktop announcements listener, generic Web/toast announcement copy, and a failure-swallowing topic helper wired to sign-in and sign-out**

## Performance

- **Duration:** 15 min
- **Started:** 2026-12-13T15:32:09Z
- **Completed:** 2026-12-13T15:46:37Z
- **Tasks:** 3/3
- **Files modified:** 15 (13 modified, 2 created)

## Accomplishments

- A signed-in recipient reads a global announcement (`audience == 'all'`) or one naming their uid in `recipient_uids`; a non-recipient student, teacher, admin, or unauthenticated context never reads a targeted announcement, and no context creates, updates, or deletes an announcement or a `rate_limits` document (86 emulator checks pass).
- The `announcements(audience ASC, created_at DESC)` composite is declared, and the desktop listener's exact query (`where audience == 'all'`, `orderBy created_at` descending, `limit 25`) is recorded by the fake-Firestore test.
- The desktop announcements listener silent-seeds its first snapshot (zero notifications for three old documents), presents each later announcement exactly once with title "Announcement" and the fixed generic body, keeps its seen set separate from event ids, survives its own stream error without taking `notification_events` down, and opens only after `setAnnouncementsEnabled(true)` — disable cancels and clears, re-enable re-seeds silently, and `stop()` clears both sets.
- The Web service worker shows "EduConnect announcement" with fixed generic copy for `kind: announcement` and never reads display text from `payload.data`; the foreground toast renders the same generic copy for data-only announcements and is unchanged for unknown kinds; `AuditActionCodes.announcementSend` mirrors `announcement.send` in the Node file order.
- `syncAnnouncementTopic` joins/leaves `announcements-all` natively off Web, posts `{subscribe: boolean}` to `announcements/subscribe` on Web, does nothing on desktop, and swallows both a throwing native action and a Web 500; `auth_gate` subscribes students/teachers, unsubscribes admins, and gates the desktop listener by the same role expression; `signOut()` unsubscribes before `FirebaseAuth.instance.signOut()`; a parity test proves the Dart mirrors equal the Node kinds, audit codes, topic literal, and composite index.

## Task Commits

Each task was committed atomically (TDD: RED then GREEN):

1. **Task 1: recipient-scoped rules, rate_limits, composite index** - `4fa029d` (test, RED) → `259c4c5` (feat, GREEN)
2. **Task 2: mirrors, SW branch, silent-seeded desktop listener** - `4321144` (test, RED) → `5c0f6c1` (feat, GREEN)
3. **Task 3: topic helper, auth wiring, mirror parity** - `04a69f3` (test, RED) → `850fed2` (feat, GREEN)

**Plan metadata:** the SUMMARY/STATE/ROADMAP/REQUIREMENTS commit that follows this file.

## TDD Gate Compliance

| Task | RED | GREEN | Evidence | Semantic assessment |
|------|-----|-------|----------|---------------------|
| 1 | ✓ `4fa029d` | ✓ `259c4c5` | `.gsd/tdd-evidence/10-03/task1-red.json` (`RED_EVIDENCE_OK`) | 3/4 new source tests failed on planned assertions (missing match blocks/index) and the emulator run failed at the first positive read (`No matching allow statements`); no fixture fault. |
| 2 | ✓ `4321144` | ✓ `5c0f6c1` | `.gsd/tdd-evidence/10-03/task2-red.json` + `task2-stageA-red.txt` / `task2-stageB-red.txt` | Stage A (+11 −4): the four compile-safe mirror tests failed on planned assertions while the unknown-kind preservation test passed. Stage B names the not-yet-created APIs (`setAnnouncementsEnabled`, `isAnnouncementsListening`, `announcementSend`) — the expected static-language RED for new Dart surface (04-05 precedent). The strict `gsd_run` classifier returns `INVALID_RED`/`invalid_record` for the Flutter report format (`unknown`), as recorded for 07-04; the semantic assessment above is the RED record. |
| 3 | ✓ `04a69f3` | ✓ `850fed2` | `.gsd/tdd-evidence/10-03/task3-red.json` | +4 −4 against a RED skeleton stub: native/Web calls never made and auth source contracts absent, failing on planned assertions rather than a missing-file load fault (10-02 precedent). |

## Files Created/Modified

- `firestore.rules` - `announcements` recipient-scoped read with denied writes; deny-all `rate_limits`
- `firestore.indexes.json` - `announcements(audience ASC, created_at DESC)` composite
- `scripts/test-firestore-rules.test.js` - announcements/rate_limits/index source tests
- `scripts/test-firestore-rules.adversarial.test.js` - g1/t1/t2 seeds; recipient, query, and write-denial checks (86 total)
- `app/lib/core/notifications/local_platform.dart` - `announcement` kind + fixed copy; silent-seeded, role-gated global listener with its own seen set
- `app/lib/core/notifications/notification_service.dart` - `setAnnouncementsEnabled` pass-through
- `app/lib/core/notifications/foreground_toast.dart` - generic copy for data-only announcement messages
- `app/lib/features/admin/admin_read_providers.dart` - `AuditActionCodes.announcementSend` appended in Node file order
- `app/web/firebase-messaging-sw.js` - generic announcement branch before the data-only early return
- `app/test/desktop_notifications_test.dart` - collection-aware fake with recorded query shape; seeding/gating/separate-seen/error cases, toast and SW source contracts
- `app/lib/core/notifications/announcement_topic.dart` - `kAnnouncementsTopic` + platform-branched, failure-swallowing `syncAnnouncementTopic`
- `app/lib/core/auth/auth_gate.dart` - role-driven topic sync and desktop-listener gate
- `app/lib/core/auth/auth_providers.dart` - unsubscribe-before-sign-out
- `app/lib/core/api/api_providers.dart` - shared `buildDefaultApiClient()` factory
- `app/test/announcement_topic_test.dart` - topic helper, auth source contracts, Dart/Node mirror parity

## Decisions Made

- Announcement reads prove recipient status in rules (`audience == 'all'` or uid membership); the client query carries the matching constraint because rules are not filters.
- The desktop announcements listener treats its first snapshot as a silent seed and keeps `_seenAnnouncementIds` separate from `_seenEventIds`, so sign-in never replays the window and an event id can never suppress an announcement.
- The listener flag survives `stop()`/account-switch restarts (only the subscriptions, seen sets, and seed flag reset), so enabling before, during, or after `start(uid)` converges on exactly one subscription; disabling is the only path that closes the gate.
- All announcement presentation is fixed generic copy keyed by kind: the SW shows "EduConnect announcement", the toast and desktop notice show "Announcement" with the administrator sentence — no surface reads operator text from a payload.
- Topic sync never throws and never blocks auth: native and Web transports degrade to the event/desktop paths, and the authoritative admin exclusion stays in the 10-02 server route's fresh role read.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

- Task 2's first stage-A run exposed a test-harness fault (the toast `InkWell` needs a `Material` ancestor); wrapping the pumped banner in a `Scaffold` fixed the harness before the RED commit, after which the run failed only on the four planned mirror assertions.
- The strict TDD evidence classifier cannot parse `flutter test` output (`format: unknown`, `INVALID_RED`), so Task 2/3 RED records carry the real unmodified output in `.gsd/tdd-evidence/10-03/*.txt` with a written semantic assessment, matching the 07-04 precedent for Flutter tasks. Task 1's Node TAP record passes the classifier (`RED_EVIDENCE_OK`).
- Web background delivery remains an operator UAT item: the service worker's SDK pin is still the documented placeholder (A-NOTIF-05); the announcement branch itself is proven by the SW source-contract test and `node --check`.

## Verification

- `node --test scripts/test-firestore-rules.test.js` — 18/18 pass.
- Adversarial emulator run — `ALL 86 EMULATOR RULE CHECKS PASSED`.
- `cd app && flutter test test/desktop_notifications_test.dart test/audit_log_screen_test.dart test/announcement_topic_test.dart` — 48/48 pass; full suite 257/257 pass.
- `cd app && flutter analyze` — no issues.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- 10-04 can now build the admin announcements screen against the landed contracts: the `announcement.send` audit filter code, the recipient-readable rules/index, and the client topic helper already wired to sign-in/sign-out.
- Phase 11 re-verifies audience isolation (rules, topic exclusion, desktop gate) against this surface.

## Self-Check: PASSED
