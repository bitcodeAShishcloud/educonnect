---
phase: 10-broadcast-announcements
plan: 02
subsystem: api
tags: [express, firebase-admin, fcm, topic-subscription, notification-events, chunking, emulator, node-test]

# Dependency graph
requires:
  - phase: 10-broadcast-announcements
    provides: "10-01: announcement constants, send transaction with rate limit and request_id, estimate/history, provider seams, the admin mount"
  - phase: 06-admin-control-center
    provides: "authorizePrivileged fresh profile read, ApiError envelope, audit allow-lists"
  - phase: 09-class-overrides-safe-cascades
    provides: "notification whitelist discipline and the integration harness patterns"
provides:
  - "notificationService: notifyUids (one event per <=500 recipients, multicast chunked at 500), notifyTopic (topic send through the per-kind data whitelist), subscribeTokensToTopic (caller-owned tokens chunked at 1000), bounded real FCM send"
  - "announcementService: resolveAudience(all) via one role-filtered aggregation, explicit user/class/all delivery branches"
  - "announcementRoutes: POST /api/announcements/subscribe -> {topic, subscribed_tokens}; mounted in app.js with authorizePrivileged"
  - "emulator proof of the whole announcement API: estimates, three audiences, 429, request_id no-op, cursor history, audit summaries, 403 matrix, direct event/topic keys"
affects: [10-03 rules/indexes/Dart mirrors and client topic helper, 10-04 admin screen, phase 11 adversarial verification]

# Actuals (#2632) — same chars/4 scale as the plan estimate.
actuals:
  tokens: 15148
  tasks: 3
  commits: 6
  plan_head_before: 7641c42e6fda78a36ceaa0129672a9e3273d1d11
  plan_head_after: bfa2ea1c049f3611eb915bc4599e73eb8995ead5

tech-stack:
  added: []
  patterns:
    - "One notifier seam, three transports: user push, chunked uid fan-out (event per slice), topic send (no event)"
    - "Everyone audience = one aggregation count snapshot inside the send callback with recipient_uids [] (no user listing, no stale membership)"
    - "Topic membership managed server-side for exactly the caller's stored tokens, bounded, deduplicated, failure-swallowing"
    - "Real FCM calls bounded by a race timeout so post-commit delivery can never hold a response to the function timeout"

key-files:
  created:
    - functions/src/routes/announcementRoutes.js
    - functions/test/announcement-delivery.test.js
    - functions/test/announcement-subscribe.test.js
    - functions/test/integration/announcement.integration.test.js
  modified:
    - functions/src/services/notificationService.js
    - functions/src/services/announcementService.js
    - functions/app.js
    - functions/test/announcement-service.test.js

key-decisions:
  - "Class/user delivery reuses the chunked notify path through notifyUids: one notification_events document per at most 500 resolved recipients and one 500-token multicast per slice"
  - "Everyone is one topic send to announcements-all with data only {kind, announcementId}; the count is one aggregation snapshot and recipient_uids stays []"
  - "The subscribe route manages only users/{caller.uid}.fcm_tokens: an admin may unsubscribe but never subscribe, and messaging failures degrade to subscribed_tokens 0"
  - "The real FCM send is bounded at 5s: a hanging credential lookup in a credential-less environment must not defeat the post-commit delivery guard"
  - "History cursor pages order explicitly by document id because startAfter carries two values and the implicit orderBy is not part of cursor validation"

patterns-established:
  - "Pattern: audience-specific transports stay behind one notifier seam so the send transaction never changes per audience"
  - "Pattern: topic membership is a bounded server route for caller-owned tokens only; the body never names a uid"

requirements-completed: [ANNC-01, ANNC-02, ANNC-03]

# Coverage metadata (#1602)
coverage:
  - id: D1
    description: "Class and everyone fan-out: deduplicated class membership including the teacher, recipient-scoped events chunked at 500, one topic send for everyone with zero user document reads"
    requirement: ANNC-02
    verification:
      - kind: unit
        ref: "functions/test/announcement-delivery.test.js#a class send resolves deduped membership including the teacher and writes one recipient-scoped event"
        status: pass
      - kind: unit
        ref: "functions/test/announcement-delivery.test.js#a class fan-out of 1200 recipients chunks into at most 500 per multicast and per event"
        status: pass
      - kind: unit
        ref: "functions/test/announcement-delivery.test.js#an everyone send is one topic message and no event with zero user document reads"
        status: pass
    human_judgment: false
  - id: D2
    description: "Caller-owned topic subscription route: deduplicated own tokens, 1000-token chunks, admin subscribe refused with unsubscribe allowed, body validated, messaging failure degrades"
    requirement: ANNC-02
    verification:
      - kind: unit
        ref: "functions/test/announcement-subscribe.test.js#a student subscribes only their own stored tokens, deduplicated"
        status: pass
      - kind: unit
        ref: "functions/test/announcement-subscribe.test.js#an admin cannot subscribe but can unsubscribe"
        status: pass
      - kind: unit
        ref: "functions/test/announcement-subscribe.test.js#a messaging failure degrades to a 200 with zero subscribed tokens"
        status: pass
    human_judgment: false
  - id: D3
    description: "Emulator proof of the announcement API: three estimates, three HTTP audiences with documents and exactly-once audit, cursor history, sixth-send 429, request_id no-op, non-admin 403, direct event/topic key sets"
    requirement: ANNC-01
    verification:
      - kind: integration
        ref: "npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- \"node --test functions/test/integration/announcement.integration.test.js\""
        status: pass
    human_judgment: false

# Metrics
duration: 26min
completed: 2026-12-13
status: complete
---

# Phase 10 Plan 02: Broadcast Announcements Summary

**Three announcement transports behind one seam: deduplicated class fan-out with 500-bounded recipient events, one FCM topic send for everyone with no user listing, a caller-owned server topic-subscription route, and an emulator-proven API surface**

## Performance

- **Duration:** 26 min
- **Started:** 2026-12-13T14:39:41Z
- **Completed:** 2026-12-13T15:05:57Z
- **Tasks:** 3/3
- **Files modified:** 8

## Accomplishments

- A class announcement reaches the deduplicated enrolled students plus the class teacher, reads exactly those user documents, and writes one `notification_events` document per at most 500 recipients while chunking multicast at 500 tokens; a 1200-recipient send produces exactly three events whose union is all 1200.
- An everyone announcement stores `recipient_uids: []`/`class_id: null`, performs one role-filtered `count()` aggregation and zero user document reads, sends exactly one topic message with data keys exactly `[announcementId, kind]`, and writes no event.
- `POST /api/announcements/subscribe` manages only the caller's own stored tokens (deduplicated, chunked at 1000), refuses an admin subscribe with `403 ADMIN_NOT_SUBSCRIBED` while allowing unsubscribe, validates the body strictly, and degrades a messaging failure to `subscribed_tokens: 0` instead of a 500.
- The emulator suite proves the whole API: three estimates, three audiences with documents and exactly-once audit summaries free of operator text, cursor history with no repeats, sixth-send 429 with no write, request_id repeat with no second document, teacher/student 403 on every admin route, and the direct-delivery five-key event plus two-key topic data.

## Task Commits

Each task was committed atomically (TDD: RED then GREEN):

1. **Task 1: class and everyone fan-out** - `f6142b4` (test, RED) → `5d5a95c` (feat, GREEN)
2. **Task 2: topic subscription route** - `3634541` (test, RED) → `25ef6f2` (feat, GREEN)
3. **Task 3: emulator proof** - `f7d42d9` (test, RED) → `bfa2ea1` (fix, GREEN)

**Plan metadata:** the SUMMARY/STATE/ROADMAP/REQUIREMENTS commit that follows this file.

## TDD Gate Compliance

| Task | RED | GREEN | Evidence | Semantic assessment |
|------|-----|-------|----------|---------------------|
| 1 | ✓ `f6142b4` | ✓ `5d5a95c` | `.gsd/tdd-evidence/10-02/task1-red.json` | 6/6 tests discovered and failed on planned assertions: `notifyUids`/`notifyTopic` absent (zero multicasts, zero events) and the everyone branch `NOT_IMPLEMENTED`; no fixture fault. |
| 2 | ✓ `3634541` | ✓ `25ef6f2` | `.gsd/tdd-evidence/10-02/task2-red.json` | 7/7 tests discovered and failed as `404 !== 200` on the unregistered route (a router skeleton keeps the run an assertion failure, not a load failure). |
| 3 | ✓ `f7d42d9` | ✓ `bfa2ea1` | `.gsd/tdd-evidence/10-02/task3-red.json` | Emulator run 1: the everyone HTTP send was killed at the 60s function timeout (500) and the history cursor page 500d on `Too many cursor values specified`. Both are integration-only mismatches; the final emulator run passes 7/7. |

## Files Created/Modified

- `functions/src/services/notificationService.js` - `notifyUids`, `notifyTopic`, `subscribeTokensToTopic`, `MAX_EVENT_RECIPIENTS`/`MAX_TOPIC_TOKENS`, bounded real FCM send
- `functions/src/services/announcementService.js` - the everyone branch of `resolveAudience`, explicit user/class/all delivery branches, document-id-ordered cursor page
- `functions/src/routes/announcementRoutes.js` - `createAnnouncementRouter` with `POST /subscribe`
- `functions/app.js` - `/announcements` mount behind `authorizePrivileged`
- `functions/test/announcement-delivery.test.js` - fake Firestore/messaging, 6 delivery tests
- `functions/test/announcement-subscribe.test.js` - local Express app with the real `authorizePrivileged`, 7 tests
- `functions/test/integration/announcement.integration.test.js` - emulator proof, 7 tests
- `functions/test/announcement-service.test.js` - the fake's `orderBy` keeps the primary ordering (assertions unchanged)

## Decisions Made

- Delivery stays behind one notifier seam with three explicit branches, so the send transaction is identical for every audience.
- The everyone count is an aggregation snapshot taken inside the send callback (aggregations cannot be transaction reads) and `recipient_uids` is always `[]`, so no membership list can go stale.
- Topic membership is bounded at 1000 tokens per Admin SDK call and only the caller's document is read; the body can never name a uid.
- The real FCM sender is bounded at 5s: without credentials the Application Default Credentials metadata lookup can block until the function timeout, which would turn a committed announcement into a 500 and defeat the delivery guard.
- Cursor pages add an explicit `FieldPath.documentId()` descending order because `startAfter(ts, docId)` supplies two cursor values while the implicit document-id order is not part of cursor validation.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Bounded the real FCM send**
- **Found during:** Task 3 (emulator proof)
- **Issue:** With no FCM credentials, `messaging().send()` blocked on the metadata token lookup for the full 60s function timeout, so the guarded post-commit delivery returned 500 instead of the planned 200.
- **Fix:** Added `withSendTimeout` (5s race, late rejection kept handled, timer unref'd) around the default multicast and topic senders; injected senders are unchanged.
- **Files modified:** `functions/src/services/notificationService.js`
- **Verification:** The emulator HTTP everyone send now returns 200 with a logged `fcm topic timed out after 5000 ms`.
- **Committed in:** `bfa2ea1`

**2. [Rule 3 - Blocking] Fixed the history cursor query**
- **Found during:** Task 3 (emulator proof)
- **Issue:** The Firestore SDK rejects `startAfter(Timestamp, docId)` when only `created_at` is ordered: `Too many cursor values specified`.
- **Fix:** Cursor pages chain `.orderBy(FieldPath.documentId(), 'desc')` before `startAfter`; the 10-01 fake now keeps its primary ordering when the document-id tie-breaker is added (all 10-01 assertions unchanged).
- **Files modified:** `functions/src/services/announcementService.js`, `functions/test/announcement-service.test.js`
- **Verification:** The history cursor page returns the remaining entry; the full unit suite passes 269/269 and the emulator suite 7/7.
- **Committed in:** `bfa2ea1`

---

**Total deviations:** 2 auto-fixed (2 blocking)
**Impact on plan:** Both fixes are required for the plan's own success criteria (HTTP sends never 500 without FCM; cursor paging works). No scope creep; no contract weakened.

## Issues Encountered

- Task 2's first RED was a module-load failure (`announcementRoutes` did not exist). Adding the router skeleton made the run fail on assertions (404) as the TDD gate requires.
- The functions emulator runs the pinned `node 24` project on the host's `node 26` with a warning; all suites pass in that configuration.

## Deferred Items

- `auditService.listAuditLog` uses the same `startAfter(ts, docId)` pattern with a single `orderBy('created_at')`, so audit cursor pagination would hit the same SDK validation error. It is a pre-existing bug outside this plan's scope; recorded in `.planning/phases/10-broadcast-announcements/deferred-items.md`.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- 10-03 can now mirror the topic constant and kind in Dart, extend the Web service worker, add the desktop announcements listener with first-snapshot seeding, add rules/indexes, and wire the client topic helper to `POST /api/announcements/subscribe`.
- 10-04 has the estimate/history shapes and the send outcome (`duplicate`, `recipient_count`) it renders.
- Final verification: unit 269/269, emulator 7/7, no live FCM, no credential path.

## Self-Check: PASSED
