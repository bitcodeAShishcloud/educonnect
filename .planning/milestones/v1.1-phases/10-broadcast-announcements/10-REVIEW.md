---
phase: 10-broadcast-announcements
reviewed: 2026-12-13T17:33:22Z
depth: standard
files_reviewed: 31
files_reviewed_list:
  - functions/src/constants/announcements.js
  - functions/src/constants/auditActions.js
  - functions/src/routes/adminRoutes.js
  - functions/src/routes/announcementRoutes.js
  - functions/src/services/announcementService.js
  - functions/src/services/auditService.js
  - functions/src/services/notificationService.js
  - functions/test/announcement-delivery.test.js
  - functions/test/announcement-route.test.js
  - functions/test/announcement-service.test.js
  - functions/test/announcement-subscribe.test.js
  - functions/test/integration/announcement.integration.test.js
  - firestore.rules
  - firestore.indexes.json
  - scripts/test-firestore-rules.test.js
  - scripts/test-firestore-rules.adversarial.test.js
  - app/lib/core/api/api_providers.dart
  - app/lib/core/auth/auth_gate.dart
  - app/lib/core/auth/auth_providers.dart
  - app/lib/core/notifications/announcement_topic.dart
  - app/lib/core/notifications/foreground_toast.dart
  - app/lib/core/notifications/local_platform.dart
  - app/lib/core/notifications/notification_service.dart
  - app/lib/features/admin/admin_read_providers.dart
  - app/lib/features/admin/announcements_providers.dart
  - app/lib/features/admin/announcements_screen.dart
  - app/lib/features/admin/overview_screen.dart
  - app/test/admin_announcements_test.dart
  - app/test/announcement_topic_test.dart
  - app/test/desktop_notifications_test.dart
  - app/test/on_behalf_screen_test.dart
findings:
  critical: 1
  warning: 4
  info: 5
  total: 10
  necessity: 0
status: issues_found
---

# Phase 10: Code Review Report

**Reviewed:** 2026-12-13T17:33:22Z
**Depth:** standard
**Files Reviewed:** 31
**Status:** issues_found

## Summary

Reviewed the Phase 10 broadcast-announcement implementation: the Node service/routes/constants, delivery transports, rules and indexes, the rules harness, the Flutter notification/auth/admin surfaces and the accompanying tests.

The core design holds up well. I verified with the repository's own suites, which I ran:

- `node --test test/announcement-{service,delivery,route,subscribe}.test.js` → 30/30 pass
- `npm test` in `functions/` → 269/269 pass (no regression in earlier phases)
- `node --test scripts/test-firestore-rules.test.js` → 18/18 pass

Operator text is kept out of FCM data, `notification_events` and `audit_logs` at every layer I traced; the everyone audience excludes admins on the aggregation count, the topic-subscribe route and the desktop listener; the global send is one document plus one topic message with no user listing; the rate limit and request-id replay are transactional; the subscribe route only touches the caller's own stored tokens; and the rules/index changes match the shipped queries.

The main concern is on the client topic-membership lifecycle (CR-01): the subscription is synced only on role changes, so on Web it runs before the device has any stored FCM token and is never re-run after token registration or rotation. Backend robustness issues (WR-01) and two smaller logic gaps (WR-02, WR-03) are also listed, plus one latent provider-override regression (WR-04).

_Note:_ no Flutter/Dart toolchain is available in this review environment, so all Dart findings are from static review; the Node and rules suites above are the executed evidence.

## Narrative Findings (AI reviewer)

### Critical Issues

#### CR-01: Web everyone-topic membership is never re-established after FCM token registration or rotation

**File:** `app/lib/core/auth/auth_gate.dart:80-90`, `app/lib/core/notifications/push_platform.dart:55-91,123-134`, `app/lib/features/auth/enable_notifications_button.dart:37-40`, `app/lib/core/notifications/announcement_topic.dart:32-66`

**Issue:** `syncAnnouncementTopic` is only called from the role listener (`auth_gate.dart:85`) and from `signOut()` (`auth_providers.dart:31`). On Web, the subscribe call is a server request that subscribes the tokens *stored at that moment* in `users/{uid}.fcm_tokens`. But the only token writer is `PushPlatform.register`, which runs later from the Enable-notifications gesture (`enable_notifications_button.dart:38`), and `PushPlatform._onTokenRefreshed` replaces a rotated token without re-subscribing. Consequences on Web (a first-class target): a student who signs in and then enables notifications is **not** in `announcements-all` for the rest of that session, and after any token rotation the old (now dead) token stays in the topic while the new token is never added, so everyone-audience pushes silently stop. The phase's own research explicitly requires re-subscribing after `onTokenRefresh` because topic subscriptions do not migrate (`.planning/phases/10-broadcast-announcements/10-RESEARCH.md:244`), and no plan or summary covers it.

**Fix:** Re-run the topic sync whenever a token is obtained or rotated. For example, after a successful registration and inside `_onTokenRefreshed`, invoke the helper with the current role:

```dart
// push_platform.dart (after _writeToken succeeds, and in _onTokenRefreshed)
await syncAnnouncementTopic(subscribe: true); // web: server route re-checks role
```

Keep the role gate at the call site for native targets (the server route already refuses an admin subscribe on Web), and add a test that a post-registration token results in a second `announcements/subscribe` request.

### Warnings

#### WR-01: A malformed client-written `fcm_tokens` value aborts the whole announcement fan-out

**File:** `functions/src/services/notificationService.js:338` (`notifyUids`), `functions/src/services/notificationService.js:404` (`notifyUser`); the same pre-existing pattern is at `:306` (`notifyClass`)

**Issue:** `tokens.push(...(snap.data()?.fcm_tokens ?? []))` assumes `fcm_tokens` is an array. It is client-writable with any value: `firestore.rules:34-37` only checks `affectedKeys().hasOnly(['fcm_tokens'])`, not the value type. A user who writes `fcm_tokens: 42` makes the spread throw (`Spread syntax requires ...iterable[Symbol.iterator] to be a function`), which propagates out of `deliverAnnouncement` and is swallowed by the post-commit guard. The send still returns 200, but the rest of the 500-recipient slice and every later slice receive neither push nor desktop event. I reproduced the throw with a probe against the real `notifyUids`:

```
THREW: Spread syntax requires ...iterable[Symbol.iterator] to be a function
```

**Fix:** Validate the stored shape at the read:

```js
const stored = snap.data()?.fcm_tokens;
if (Array.isArray(stored)) {
  tokens.push(...stored.filter((t) => typeof t === 'string' && t.length > 0));
}
```

Apply the same guard in `notifyUser` (and ideally `notifyClass`).

#### WR-02: `_pendingRequestId` survives an audience/target change, so a retry can replay the previous announcement

**File:** `app/lib/features/admin/announcements_screen.dart:406-415` (audience), `:474-481` (user picker), `:547-554` (class picker)

**Issue:** Only `_composerChanged` (message edits, `:93-100`) clears `_pendingRequestId`; the audience and target handlers clear only `_sentCount`. Scenario: a send's HTTP response is lost although the server committed, the admin changes audience/target and sends again; `_send()` reuses the old request id (`:212`), the server returns the duplicate of the *previous* announcement with 200, the UI shows success, and the newly selected audience receives nothing. The comment at `:70-72` says the id is cleared "on any composer edit", but a target change is a composer edit.

**Fix:** Clear the pending id in the three `onChanged` handlers (or route them through `_composerChanged`), and on the 404 branch that already clears the pickers.

#### WR-03: `request_id` idempotency has a phantom-insert race between concurrent requests

**File:** `functions/src/services/announcementService.js:244-268`

**Issue:** The replay check is a transaction *query* read (`where('request_id','==',…)`). Firestore transaction conflict detection covers documents read, not query predicates, so two concurrent requests carrying the same `request_id` (a double click before the first response, or two admins sharing an id) can both see nothing and both commit, producing two announcement documents and two pushes. Afterwards the replay lookup uses `.limit(1)` with no `orderBy`, so a later retry can read either document and may return 409 to the admin who actually owns one of them. The unit tests cover only sequential replays.

**Fix:** Serialize on a fixed document, e.g. read/create `request_ids/{adminUid}_{requestId}` inside the same transaction (or derive the announcement document id deterministically from admin uid + request id so the second create conflicts), and add an `orderBy` if duplicates remain possible.

#### WR-04: `apiBaseUrlProvider` overrides are silently ignored by the API client

**File:** `app/lib/core/api/api_providers.dart:25-41`

**Issue:** `apiClientProvider` watches `apiBaseUrlProvider` but discards its value; `buildDefaultApiClient()` reads `String.fromEnvironment('API_BASE_URL')` directly. Before this phase the client was constructed with the watched value (`ApiClient(baseUrl: baseUrl)`), so an override of `apiBaseUrlProvider` (tests, alternate environments) now has no effect and requests silently go to the compile-time URL. No current caller overrides it, so the regression is latent, but the comment "Watching the base-url provider keeps override/rebuild semantics" is no longer true.

**Fix:**

```dart
ApiClient buildDefaultApiClient({String? baseUrl}) => ApiClient(
      baseUrl: baseUrl ??
          const String.fromEnvironment('API_BASE_URL',
              defaultValue: 'http://localhost:5001'),
      getIdToken: () async => FirebaseAuth.instance.currentUser?.getIdToken(),
    );

final Provider<ApiClient> apiClientProvider = Provider<ApiClient>((ref) {
  return buildDefaultApiClient(baseUrl: ref.watch(apiBaseUrlProvider));
});
```

### Info

#### IN-01: Audit-log cursor paging remains broken (pre-existing, already deferred)

**File:** `functions/src/services/auditService.js:398-402`

**Issue:** The query has a single `orderBy('created_at','desc')` but `startAfter(Timestamp, docId)` passes two cursor values, which the Admin SDK rejects ("Too many cursor values specified"), so audit "Load more" cannot work. It is recorded in `.planning/phases/10-broadcast-announcements/deferred-items.md`, and the announcement history fixed exactly this bug.

**Fix:** Mirror `listAnnouncements`: when a cursor is present add `.orderBy(FieldPath.documentId(), 'desc')` before `startAfter`.

#### IN-02: Audience-mismatched target fields are silently ignored

**File:** `functions/src/services/announcementService.js:103-116`

**Issue:** `class_id` is accepted and dropped for audiences `all`/`user`, and `uid` for `all`/`class`, although the module comment (`:67-69`) says naming server-resolved fields is refused, not ignored. A caller that sends `{audience:'class', uid:'x', class_id:'c'}` gets a class send with the uid silently discarded.

**Fix:** Reject `class_id` unless the audience is `class` and `uid` unless it is `user` (422 `INVALID_ANNOUNCEMENT_FIELD`).

#### IN-03: Cursor timestamps are not range-checked, so a crafted cursor can surface as a 500

**File:** `functions/src/services/announcementService.js:374-384`, `:449-456`

**Issue:** `decodeAnnouncementCursor` accepts 1-15 digits, but values above the Firestore maximum (`253402300799999`) produce a `Timestamp` the SDK/backend rejects when the query is serialized, giving a 500 instead of the intended `422 INVALID_CURSOR`.

**Fix:** Reject `millis > 253402300799999` in the decoder (or wrap `startAfter` and throw `INVALID_CURSOR` on a timestamp error).

#### IN-04: The service-test fake does not model descending tie-breaks, so the document-id cursor tie-breaker is untested

**File:** `functions/test/announcement-service.test.js:62-81`

**Issue:** For equal `created_at` values the fake sorts ids ascending regardless of direction and filters `doc.id > docId` for the desc case; a real desc query returns `doc.id < docId`. The document-id tie-breaker is the reason the cursor encodes two values (`announcementService.js:450-456`), but no test exercises a same-millisecond page.

**Fix:** Reverse the id comparison for `direction === 'desc'` and add a page test with two announcements sharing one timestamp.

#### IN-05: Body/page-size limits are duplicated as Dart literals without parity coverage

**File:** `app/lib/features/admin/announcements_screen.dart:128,144,325,337,351` (500), `app/lib/features/admin/announcements_providers.dart:177` (25) vs `functions/src/constants/announcements.js:17,26`

**Issue:** The topic, event kinds and audit codes have explicit Dart/Node parity tests, but the 500-character body bound and the page size are bare literals on the client, so changing `ANNOUNCEMENT_BODY_MAX` or `ANNOUNCEMENT_PAGE_SIZE` silently desynchronizes the counter/validation UX from the server.

**Fix:** Declare named Dart constants (e.g. in `announcement_topic.dart` or a new constants file) and extend `announcement_topic_test.dart` to assert parity against the Node constants.

---

_Reviewed: 2026-12-13T17:33:22Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
