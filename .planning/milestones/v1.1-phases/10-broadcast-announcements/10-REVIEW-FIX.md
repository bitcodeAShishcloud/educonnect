---
phase: 10-broadcast-announcements
fixed_at: 2026-12-13T18:10:00Z
review_path: .planning/phases/10-broadcast-announcements/10-REVIEW.md
iteration: 1
findings_in_scope: 5
fixed: 5
skipped: 0
status: all_fixed
---

# Phase 10: Code Review Fix Report

**Fixed at:** 2026-12-13T18:10:00Z
**Source review:** `.planning/phases/10-broadcast-announcements/10-REVIEW.md`
**Iteration:** 1

**Summary:**
- Findings in scope (`critical_warning`): 5 (CR-01, WR-01, WR-02, WR-03, WR-04)
- Fixed: 5
- Skipped: 0

Execution notes: sequential mode on the main working tree (`/home/oncehuman/Ashish/teaching_app`), one atomic commit per finding, normal commits with hooks enabled (no `--no-verify`). Every gate below therefore ran in the main checkout and is reproducible from this tree. The Info findings (IN-01..IN-05) are out of this run's `critical_warning` scope and remain in REVIEW.md.

## Fixed Issues

### CR-01: Web everyone-topic membership is never re-established after FCM token registration or rotation

**Files modified:** `app/lib/core/notifications/push_platform.dart`, `app/lib/core/notifications/notification_service.dart`, `app/lib/core/auth/auth_gate.dart`, `app/test/announcement_topic_test.dart`
**Commit:** `8dd7448`
**Applied fix:** The topic sync now follows the token, not only the role.
- `PushPlatform` fires an `onTokenChanged` hook after a token is written (including a deduped re-registration) and after a rotation (`_onTokenRefreshed` writes the new token, removes the exact old one, then resyncs). `hasToken()` reports whether the device already holds an FCM token.
- `NotificationService` wires that hook to a single resync that reuses the last role decision (`setAnnouncementsEnabled`, unchanged admin exclusion), and `syncTopicMembership()` skips the Web call while no token exists (the Web route can only manage already-stored tokens). On native targets the role gate at the call site still decides subscribe vs unsubscribe.
- `AuthGate`'s role listener now calls the facade instead of posting directly; `signOut()` keeps its unsubscribe-before-sign-out ordering.
- Tests: registration and rotation each produce a second `announcements/subscribe` request; the Web role sync waits for a token and then flips with the role (student subscribe / admin leave).

### WR-01: A malformed client-written `fcm_tokens` value aborts the whole announcement fan-out

**Files modified:** `functions/src/services/notificationService.js`, `functions/src/services/announcementService.js`, `functions/src/routes/adminRoutes.js`, `functions/test/announcement-delivery.test.js`, `functions/test/announcement-service.test.js`, `app/lib/features/admin/announcements_providers.dart`, `app/lib/features/admin/announcements_screen.dart`, `app/test/admin_announcements_test.dart`
**Commit:** `2883220`
**Applied fix:**
- `storedTokens(data)` validates the stored shape at every read (`notifyClass`, `notifyUids`, `notifyUser`): a non-array value or non-string/empty entries are skipped and logged instead of being spread, so one malformed user can no longer abort a class fan-out.
- `notifyUids` isolates each 500-recipient slice: a failed slice is logged and later slices still deliver; if every slice failed it throws so the failure is not silent. `notify()` also logs a multicast chunk that reached no device.
- `sendAnnouncement` reports `delivery_failed` in its result, and the admin screen renders `kAnnouncementDeliveryFailedCopy` instead of the success chip when it is set.
- **Decision (documented):** the HTTP status stays 200. The phase contract (10-01/10-02 plans, 10-SECURITY T-10-05/T-10-10, and the emulator assertion "a class send never 500s without FCM credentials") requires that a delivery failure never turns an already-committed announcement into an HTTP error. The send therefore no longer *claims* success: the body carries `delivery_failed` and the client shows a warning rather than "Announcement sent". Returning a non-200 would contradict that contract and the emulator suite.
- Tests: malformed values on class and user sends still deliver to everyone else, an all-slices-failed fan-out is reported, and one failed slice does not stop the later slices (1200 recipients → attempts `[500, 500, 200]`, 2 events). The existing notifier-failure HTTP test now also asserts `delivery_failed: true`.

### WR-02: `_pendingRequestId` survives an audience/target change, so a retry can replay the previous announcement

**Files modified:** `app/lib/features/admin/announcements_screen.dart`, `app/test/admin_announcements_test.dart`
**Commit:** `a12462f`
**Applied fix:** The audience, user-picker and class-picker handlers now go through `_composerChanged` (a target change is a composer edit), so the pending request id, success chip and stale send error are reset together; the 404 branch clears the pending id as well. Tests: after a failed send, changing the audience or the user posts a different `request_id` (and the new target), while Retry still re-posts the identical body (existing test).

### WR-03: `request_id` idempotency has a phantom-insert race between concurrent requests

**Files modified:** `functions/src/services/announcementService.js`, `functions/test/announcement-service.test.js`
**Commit:** `ca58edd`
**Applied fix:** The replay check no longer uses a transaction query. One fixed key document `request_ids/{base64url(request_id)}` is read, and created in the same commit as the announcement with `{request_id, created_by, announcement_id, audience, recipient_count}`. Firestore detects conflicts on documents read, so a concurrent loser retries, finds the winner's key and resolves as a duplicate (same admin) or 409 (another admin) instead of inserting a phantom; a later replay reads the key (never an ambiguous `limit(1)` query) and cannot 409 the admin who owns the announcement. The service-test fake now models read-conflict retries, and two new tests cover the concurrency and the two-historical-documents replay.
**Status:** fixed: requires human verification of real Firestore contention semantics (the fake models the documented retry behaviour and the emulator suite passes, but the true interleaving cannot be forced in tests).

### WR-04: `apiBaseUrlProvider` overrides are silently ignored by the API client

**Files modified:** `app/lib/core/api/api_providers.dart`, `app/test/api_client_test.dart`
**Commit:** `ecf8b2d`
**Applied fix:** `buildDefaultApiClient({String? baseUrl})` forwards an optional base URL and falls back to the build-time `API_BASE_URL` constant for non-Riverpod callers; `apiClientProvider` passes `ref.watch(apiBaseUrlProvider)`. Tests: an override reaches `ApiClient.baseUrl`, and the default stays `http://localhost:5001`.

## Skipped Issues

None in scope; the Info findings (IN-01..IN-05) remain in REVIEW.md.

## Verification

All commands ran in the main checkout (`/home/oncehuman/Ashish/teaching_app`, sequential mode), with normal commits and hooks:

| Gate | Result |
|------|--------|
| `npm --prefix functions test` | 275/275 passing after the last fix (baseline 269; +4 delivery, +2 service tests) |
| Emulator: `firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/announcement.integration.test.js"` | 7/7 passing after WR-03 |
| `flutter analyze` (app/, Flutter 3.50 at `/home/oncehuman/flutter-350/bin/flutter`) | No issues found |
| `flutter test` (app/) | 309/309 passing after the last fix (baseline 302; +2 CR-01, +1 WR-01, +2 WR-02, +2 WR-04) |

Each gate was re-run after its finding's fix; the numbers above are the final state.

---

_Fixed: 2026-12-13T18:10:00Z_
_Fixer: the agent (gsd-code-fixer)_
_Iteration: 1_
