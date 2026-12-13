# Phase 10: Broadcast Announcements - Research

**Researched:** 2026-12-13
**Domain:** Server-resolved broadcast fan-out (Firebase Cloud Functions Gen 2 + FCM topics/multicast + Firestore rules) with a Flutter admin composer
**Confidence:** MEDIUM-HIGH — codebase integration points are HIGH (read directly); FCM/Firestore platform behavior is MEDIUM (official docs); the Web topic-subscription path is a verified negative that changes the locked client plan.

## User Constraints (from CONTEXT.md)

### Locked Decisions (verbatim from 10-CONTEXT.md)

- [Audience] Q: "Who receives 'everyone'?" → Selected: "Students and teachers; admins are excluded and read the announcement history in the admin panel instead." **Reversibility:** cheap — one audience filter.
- [Storage] Q: "Where do announcements live?" → Selected: "An `announcements` collection (server-written, admin-readable): plain text, audience type/target, recipient count, created_by, created_at; notification events reference only the announcement id and kind." (reversible: one collection)
- [Push transport] Q: "How does everyone-audience push scale?" → Selected: "Global announcements are one readable document plus an FCM topic push for subscribers; class/user audiences fan out through the existing chunked `notifyUids` and write recipient-scoped notification events." (reversible: transport layer)
- [Event payload] Q: "What crosses into notification_events?" → Selected: "Only `kind: 'announcement'`, `announcementId`, `classId` (when class-scoped); operator text never crosses." (reversible: whitelist)
- [Rate limit] Q: "How is abuse limited?" → Selected: "At most 5 announcements per admin per minute, refused with 429." (reversible: constant)
- [Content] Q: "Formatting?" → Selected: "Plain text, trimmed, 1..500 characters; no HTML or links are rendered as markup." (reversible: validation)
- [Topic subscription] Q: "Who subscribes to the everyone topic?" → Selected: "The client subscribes on sign-in for student/teacher roles and unsubscribes on sign-out; failures degrade to event-based delivery." (reversible: client call)

### the agent's Discretion

Internal file layout, chunk size, and test organization.

### Deferred Ideas (OUT OF SCOPE)

In-app inbox (ANNC-04), announcement editing/deletion, rich text/media.

## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| ANNC-01 | Admin can send a plain-text announcement to one user, one class, or all users | Server-resolved audience (`announcements` doc) + delivery matrix for the three audiences; composer with estimate/confirm (Pattern 1, 3) |
| ANNC-02 | Announcements deliver as push and as a desktop-fallback event | FCM topic (`everyone`) and token multicast (`class`/`user`); `notification_events` for targeted audiences; global-read `announcements` listener for desktop (Pattern 3, 4; Pitfalls 1-3) |
| ANNC-03 | Announcements are rate-limited and recorded in the audit log | Fixed-window Firestore counter in the send transaction (Pattern 2); `announcement.send` audit action with `{audience, recipient_count}` (Pattern 1, 6) |

## Summary

Phase 10 adds one server-owned collection (`announcements`), one small server-owned counter collection (rate limit), three admin routes (estimate, send, history), one audit action, one FCM topic, and one desktop listener. It needs **no new npm or pub package**: the existing `notificationService` (`notify`, `notifyClass`, `notifyUser`, `MAX_TOKENS = 500`, dead-token pruning), `auditService.runAuditedTransaction`, the admin router's structural `requireRole(['admin']) + authorizePrivileged` mount, and the existing `notification_events` desktop path cover everything.

The critical new finding is a platform constraint the locked decision did not anticipate: **Flutter Web cannot subscribe to FCM topics.** `firebase_messaging_web` implements `subscribeToTopic()` as `throw UnimplementedError('subscribeToTopic() is not supported on the web clients.')` [CITED: github.com/firebase/flutterfire, firebase_messaging_web source]. Android and iOS subscribe client-side; Web must either be subscribed server-side through the Admin SDK (`getMessaging().subscribeToTopic(tokens, topic)`, up to 1000 tokens per request) [CITED: firebase.google.com/docs/cloud-messaging/manage-topic-subscriptions] or be documented as a degraded target. The rest of the locked plan is sound: one announcement document (never per-recipient writes), a topic for `everyone`, chunked multicast for `class`/`user`, and whitelisted event payloads.

Two further platform facts shape the plan. First, the app sends **data-only** pushes, and the Web service worker only displays messages that carry a `notification` payload (`web/firebase-messaging-sw.js` returns early for data-only messages) [VERIFIED: app/web/firebase-messaging-sw.js]. So a Web announcement is visible only in the foreground toast, and `ForegroundToastBanner` reads `message.notification`, not `data` [VERIFIED: app/lib/core/notifications/foreground_toast.dart:60-61]. Push presentation is therefore a real decision, not an afterthought. Second, the desktop fallback is a Firestore listener, so the `everyone` audience has no desktop delivery unless the announcement document itself is read on desktop; this research recommends extending `LocalPlatform` with a global `announcements` listener that seeds its first snapshot silently (the existing `notification_events` listener replays its window on start, which is acceptable for rare events but not for announcements).

**Primary recommendation:** Implement `announcementService` with one audited transaction that (a) enforces the 5/min/admin fixed window, (b) writes the announcement document with a server-resolved audience and recipient count, and (c) co-writes the audit entry; deliver after commit via a topic send for `everyone`, chunked `notify()` for `class`/`user`, and one global-read announcements listener on desktop. Add `announcement` to all three Node whitelists and to the Dart known-kinds mirror. For Web topic subscription, add a small authenticated route that subscribes the caller's tokens server-side (recommended) or explicitly document Web as degraded.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Compose / validate announcement text and pick a target | Browser / Client (Flutter admin panel) | — | UX only; the client names a target, never an actor, permission, recipient list, or count |
| Authorization (admin only) | API / Backend | Database / Storage (rules) | Admin router inherits `requireRole(['admin'])` at mount; rules deny all client writes |
| Audience resolution + recipient estimate | API / Backend | Database / Storage | Counts and member lists are read with the Admin SDK; a client-supplied count is never trusted |
| Rate limiting | API / Backend | Database / Storage | Cross-instance fixed-window counter in Firestore (module memory is per Cloud Run instance) |
| Announcement persistence | Database / Storage | API / Backend | `announcements` is server-written; recipients read via rules, admins via the API projection |
| Push delivery | External service (FCM) | API / Backend | Topic send for `everyone`; token multicast for `class`/`user`; FCM has no emulator |
| Desktop fallback delivery | Browser / Client | Database / Storage | Client listener over server-written data; `notification_events` for targeted, `announcements` for global |
| Topic subscription | Browser / Client (mobile) | API / Backend (web) | Android/iOS subscribe in the client; Web cannot, so a server route is the only supported path |
| Audit + history | API / Backend | Database / Storage | Audit entry co-written in the transaction; history read through a paginated admin projection |

## Standard Stack

### Core (existing, do not change)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| firebase-admin | 14.5.1 | Messaging (topic/multicast), Firestore, Auth | Already the only server SDK; `subscribeToTopic`/`unsubscribeFromTopic` and `send({topic})` are supported [CITED: firebase.google.com/docs/cloud-messaging/manage-topic-subscriptions, send-topic-messages] |
| firebase-functions | 7.4.0 | Gen 2 `onRequest(app)` hosting | Express app already deployed as one function |
| express | 5.3.0 | Admin route group | Existing router/middleware chain |
| cloud_firestore (Flutter) | 7.2.0 | Desktop listener + admin API client | Existing Firestore SDK |
| firebase_messaging (Flutter) | 17.1.0 | Client topic subscribe on Android/iOS | `subscribeToTopic` topic regex `[a-zA-Z0-9-_.~%]{1,900}` [CITED: pub.dev firebase_messaging API docs]; Web throws [CITED: flutterfire web source] |
| flutter_riverpod | 3.5.0 | Admin screen state | Locked project pattern |

### Supporting (existing)

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| flutter_local_notifications | 23.0.3 | Desktop local notification for the announcement | Extend `desktopEventCopyFor` + `knownDesktopEventKinds` |
| http / ApiClient | existing | Admin panel HTTP calls | Estimate, send, history |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Firestore fixed-window counter | In-memory Map in the Cloud Run instance | Cheaper, but per-instance: with maxInstances 3-5 the effective limit is 15-25/min, resets on cold start, and cannot be tested deterministically. Use only if the limit is explicitly best-effort |
| FCM topic (`everyone`) | Token multicast to all users | Requires reading every user and sending every token; defeats the locked decision and burns quota as the user base grows |
| Admin SDK `subscribeToTopic` for Web | Leave Web unsubscribed (documented) | Web/PWA is a first-class target; without it, `everyone` announcements never reach Web push. Choose this only if the user accepts the gap |
| `announcements` global listener on desktop | One global `notification_events` doc with `audience: 'all'` | Keeps the existing listener shape but needs a rules change plus a second query and never shows the announcement text; the announcement doc already exists, so listening to it is simpler |

**Installation:**

```bash
# None. Phase 10 installs no packages (npm or pub).
```

**Version verification:** No package is added, so no registry lookup is needed. Existing pins were read from `functions/package.json` (`firebase-admin 14.5.1`, `firebase-functions 7.4.0`, `express 5.3.0`, engines `node 24`) and `app/pubspec.yaml` (`firebase_messaging 17.1.0`, `flutter_riverpod 3.5.0`, `flutter_local_notifications 23.0.3`).

## Package Legitimacy Audit

None. Phase 10 installs no packages (npm or pub), so the Package Legitimacy Gate does not apply.

## Architecture Patterns

### System Architecture Diagram

```
Admin (Flutter admin panel)
  │  GET  /api/admin/announcements/estimate?audience=&class_id=|uid=
  │  POST /api/admin/announcements { audience, class_id|uid, body }
  ▼
Cloud Function  (/admin mount: requireRole(['admin']) → authorizePrivileged)
  │  1. validate: body string, trimmed, 1..500; audience ∈ {all,class,user}
  │  2. resolve audience server-side:
  │        all   → count(users where role in [student, teacher])      (no uid list)
  │        class → classes/{id}: student_ids ∪ teacher_id (dedupe)
  │        user  → users/{uid} must exist
  │  3. runAuditedTransaction (state only):
  │        read  rate_limits/{adminUid} → 429 RATE_LIMITED if count ≥ 5 in window
  │        set   announcements/{autoId} { body, audience, target, recipient_count,
  │                                        recipient_uids, created_by, created_at }
  │        set   rate_limits/{adminUid} { window_start_ms, count }
  │        set   audit_logs/{autoId}    { action: 'announcement.send',
  │                                      summary: { audience, recipient_count } }
  │  4. AFTER COMMIT (side effects, failures logged not 500):
  │        all   → messaging().send({ topic: 'announcements-all',
  │                                  data: { kind: 'announcement', announcementId } })
  │        class → notifyUids(uids, { kind:'announcement', announcementId, classId })
  │                 → notification_events doc(s) of ≤500 recipient_uids
  │        user  → notifyUser(uid, { kind:'announcement', announcementId })
  ▼
FCM  ──► topic subscribers (Android/iOS; Web only if server-subscribed)
     ──► token targets (class/user)
Firestore ──► desktop listener: notification_events (targeted) + announcements (global)
```

### Recommended Project Structure

```
functions/src/
├── constants/
│   └── announcements.js        # audience enum, topic name, limits (1..500, 5/min), event kind
├── services/
│   └── announcementService.js  # validate, resolve, rate limit, persist+audit, deliver
└── routes/adminRoutes.js       # GET /announcements/estimate, POST /announcements,
                                # GET /announcements (history)
functions/test/
├── announcementService.test.js # pure unit: validation, audience, rate limit, chunking
├── announcement-route.test.js  # route: 403, 404, 422, 429, audit summary
└── announcement-delivery.test.js # whitelists, topic sender injection, desktop events
scripts/
└── test-firestore-rules*.test.js # announcements read isolation + write denial
app/lib/
├── core/notifications/
│   ├── announcement_topic.dart  # shared topic constant + subscribe/unsubscribe helper
│   └── local_platform.dart      # 'announcement' copy + global announcements listener
├── features/admin/
│   ├── announcements_screen.dart
│   └── announcements_providers.dart
└── features/dashboard/admin_dashboard.dart  # new destination/section index
app/test/
├── admin_announcements_test.dart
└── announcement_topic_test.dart
```

### Pattern 1: Server-resolved audience in one audited transaction, delivery after commit

**What:** The route accepts only `{ audience, class_id?, uid?, body }`. The service resolves who the audience is, writes exactly one announcement document, enforces the rate limit, and co-writes the audit entry in the same Firestore transaction. FCM and desktop-event writes happen only after the commit, and their failure is logged (`console.error`) without turning a committed announcement into a 500 — the same shape as `POST /api/admin/products/assign` [VERIFIED: functions/src/routes/adminRoutes.js:527-537].

**When to use:** Every announcement send.

**Example:**

```javascript
// functions/src/services/announcementService.js (sketch)
async function sendAnnouncement(caller, input, deps) {
  const { audience, classId, uid } = validateAnnouncement(input);
  const resolved = await resolveAudience(audience, { classId, uid }); // count + uids
  const announcementId = await deps.runAuditedTransaction(async (transaction, firestore) => {
    await assertWithinRateLimit(transaction, firestore, caller.uid, deps.now());
    const ref = firestore.collection('announcements').doc();
    transaction.set(ref, {
      body: input.body.trim(),
      audience,
      class_id: classId ?? null,
      recipient_uid: uid ?? null,
      recipient_uids: resolved.recipientUids, // [] for 'all'
      recipient_count: resolved.count,
      created_by: caller.uid,
      created_at: FieldValue.serverTimestamp(),
    });
    return {
      result: ref.id,
      audit: deps.buildEntry({
        actor: caller,
        action: 'announcement.send',
        targetType: 'announcement',
        targetId: ref.id,
        summary: { audience, recipient_count: resolved.count },
        outcome: 'success',
      }),
    };
  });
  await deliver(audience, announcementId, resolved, input); // post-commit, guarded
  return { announcement_id: announcementId, audience, recipient_count: resolved.count };
}
```

**Why the transaction:** Firestore retries the callback on contention but commits once, so one admin click cannot produce two audit rows or two rate-limit increments; the same reasoning is documented in `auditService.runAuditedTransaction` [VERIFIED: functions/src/services/auditService.js:230-245]. For a `class` audience, re-read the class document inside the transaction (or pass the transaction into the resolver) so the stored `recipient_uids`/`recipient_count` match the class at commit time; the token reads still happen after commit because they are delivery, not state.

### Pattern 2: Fixed-window rate limit in Firestore (5 per admin per minute)

**What:** One document per admin, `rate_limits/{adminUid}` = `{ window_start_ms: number, count: number }`. Inside the send transaction: read it; if `now - window_start_ms < 60000` and `count >= 5`, throw `new ApiError('RATE_LIMITED', 429, 'too many announcements; retry in a minute')`; otherwise reset the window when it has expired and write `count + 1`.

**When to use:** Only the send route (not estimate/history).

**Why not memory:** Cloud Run scales horizontally; module-scope state is per instance and resets on cold start, so the effective limit multiplies by instance count. The permission code already forbids module-scope caching for the same reason [VERIFIED: functions/src/middleware.js:57-63]. Cost is one read + one write per send attempt, negligible against 50K reads / 20K writes per day.

**Testing:** Inject `now()` (a clock) into the service so the window reset is deterministic in `node:test`; the emulator test sends 5 and asserts the 6th is 429 with no announcement document written.

**Alternative worth noting:** Count `audit_logs` for `actor_uid + action + created_at >= now-60s` using the existing composite index [VERIFIED: firestore.indexes.json:59-67] and never add a counter doc. It self-resets and needs no new collection, but two concurrent requests can both pass the check (slight overshoot) and a failed audit write loses a slot. Use the transaction counter when the limit must be exact.

### Pattern 3: `everyone` = FCM topic + one readable document; `class`/`user` = token fan-out + recipient-scoped events

**What:** Three delivery shapes behind one service:

1. **`all`:** write the announcement doc (`audience: 'all'`, `recipient_uids: []`) and send one topic message:
   ```javascript
   await getMessaging().send({
     topic: 'announcements-all',
     data: { kind: 'announcement', announcementId }, // all values strings
   });
   ```
   The Node shape is documented: `getMessaging().send({ topic, data })` [CITED: firebase.google.com/docs/cloud-messaging/send-topic-messages]. No user list is read for push; `recipient_count` comes from one aggregation query.
2. **`class`:** resolve `classes/{id}` → deduped `student_ids ∪ {teacher_id}` → read each user's `fcm_tokens` → one `notify(tokens, payload, send, recipientUids)` (chunks at 500 internally) [VERIFIED: functions/src/services/notificationService.js:208-248]. `notifyUids` from the CONTEXT is not an existing export: add a thin helper (in `notificationService` or the announcement service) that resolves a uid list to tokens + existing recipients and calls `notify` once; `notifyClass` is the existing single-class students-only variant.
3. **`user`:** `notifyUser(uid, payload)` [VERIFIED: functions/src/services/notificationService.js:285-296].

**Topic subscription matrix (the Web gap):**

| Target | Client-side `subscribeToTopic` | Reality |
|--------|-------------------------------|---------|
| Android | ✓ `FirebaseMessaging.instance.subscribeToTopic('announcements-all')` | Supported |
| iOS | ✓ same call | Supported |
| Web | ✗ throws `UnimplementedError` | Must be done server-side via Admin SDK or accepted as degraded |
| Desktop (Linux/Windows/macOS) | n/a | No FCM; the announcements listener is the fallback |

Server-side management is a supported path: `getMessaging().subscribeToTopic(tokens, topic)` / `unsubscribeFromTopic(tokens, topic)`, up to 1000 tokens per request [CITED: firebase.google.com/docs/cloud-messaging/manage-topic-subscriptions]. If adopted for Web, the route must run while the caller is still authenticated: unsubscribe **before** `FirebaseAuth.signOut()` in the `signOut()` seam, not from the post-sign-out auth listener (the ID token is gone by then). Topic subscriptions also do not migrate when an FCM token rotates [CITED: manage-topic-subscriptions], so re-subscribe after `onTokenRefresh` (mobile FCM re-requests topics on app start; the server-managed Web path does not).

**Topic name:** `announcements-all` (valid under `[a-zA-Z0-9-_.~%]{1,900}` [CITED: pub.dev firebase_messaging docs]). Define it once per language (`functions/src/constants/announcements.js`, `app/lib/core/notifications/announcement_topic.dart`) and assert equality in a test to prevent drift.

### Pattern 4: Extend every notification whitelist mirror in the same change

**What:** The event kind is fail-closed in three Node places and one Dart place. A new kind that misses any mirror fails silently (push sends, desktop event never appears).

Node, in `notificationService.js`:

```javascript
const EVENT_KIND_WHITELIST = Object.freeze([
  // ... existing ...
  'announcement',
]);
const EVENT_FIELDS_BY_KIND = Object.freeze({
  // ... existing ...
  'announcement': Object.freeze(['kind', 'announcementId', 'classId']),
});
const FCM_FIELDS_BY_KIND = Object.freeze({
  // ... existing ...
  'announcement': Object.freeze(['kind', 'announcementId', 'classId']),
});
```

Dart, in `local_platform.dart`: add `'announcement'` to `knownDesktopEventKinds` [VERIFIED: app/lib/core/notifications/local_platform.dart:32-40] and a `case 'announcement':` to `desktopEventCopyFor` returning plain-text copy (never body text from a payload field outside the whitelist).

**When to use:** Same commit as the new kind. Add a unit test that asserts every kind in `EVENT_KIND_WHITELIST` has an entry in both per-kind maps and in the Dart mirror list (a source-scanning test is acceptable; the existing `push-triggers.test.js` shows the style).

### Pattern 5: Rules and indexes for the readable announcement

**What:** `announcements` is server-written and recipient-readable. Write `recipient_uids: []` on global docs so the field is always a list (a missing field in a rule expression is an error → deny).

```javascript
match /announcements/{announcementId} {
  allow read: if signedIn() &&
    (resource.data.audience == 'all'
     || request.auth.uid in resource.data.recipient_uids);
  allow write: if false;
}
```

`request.auth.uid in resource.data.recipient_uids` is the same list-membership operator already used for `classes.student_ids` [VERIFIED: firestore.rules:49-50]. The rule is query-safe because the client queries carry the matching constraint: `where('audience','==','all')` proves the first disjunct and `where('recipient_uids','array-contains', uid)` proves the second; rules are not filters and reject any query whose potential result set could violate them [CITED: firebase.google.com/docs/firestore/security/rules-query].

Index for the desktop global listener (`where audience == 'all' orderBy created_at desc limit N`), appended to `firestore.indexes.json`:

```json
{
  "collectionGroup": "announcements",
  "queryScope": "COLLECTION",
  "fields": [
    { "fieldPath": "audience", "order": "ASCENDING" },
    { "fieldPath": "created_at", "order": "DESCENDING" }
  ]
}
```

If a targeted desktop listener is added later, it needs a second index: `recipient_uids` (arrayConfig CONTAINS) + `created_at` DESCENDING. The emulator serves any query, so add an index-coverage test mirroring the audit one (`AUDIT_FILTER_SHAPES`) or an emulator test that runs the exact production query.

### Pattern 6: Estimate and history are thin projections

**What:**

- `GET /api/admin/announcements/estimate?audience=all|class|user&class_id=&uid=` → `{ recipient_count }`. `all` uses `db.collection('users').where('role','in',['student','teacher']).count().get()`; `count()` takes query filters into account [CITED: firebase.google.com/docs/firestore/query-data/aggregation-queries] and the existing `countCollection` already uses the aggregation API [VERIFIED: functions/src/services/firestoreService.js:95-98]. `class` reads the class doc and returns `student_ids ∪ {teacher_id}` size; `user` returns 1 when the user exists (404 otherwise). Never accept a client-provided count.
- `POST /api/admin/announcements` recomputes the audience at send time (the locked specific) and returns `{ announcement_id, audience, recipient_count }`.
- `GET /api/admin/announcements?limit=&cursor=` → `{ announcements, has_more, next_cursor }`, newest first. Reuse the audit cursor shape (`base64url(<created_at millis>:<docId>)`, `startAfter(ts, docId)`) [VERIFIED: functions/src/services/auditService.js:313-331] so ties on `created_at` are unambiguous. A single-field `orderBy('created_at','desc')` needs no composite index; adding an `audience` filter later needs `(audience, created_at)`.

**Admin UI:** add an `Announcements` destination to `kAdminDestinations` [VERIFIED: app/lib/core/routing/app_router.dart:55-76] and a section constant in `AdminDashboard._bodyFor`. Positional constants exist for every destination (`kAdminUsersSection = 0` … `kAdminOverviewSection = 3`) [VERIFIED: app/lib/features/dashboard/admin_dashboard.dart:16-27]; appending the new destination after Overview avoids renumbering all four, but the constants must still be updated consistently with the destination list.

### Anti-Patterns to Avoid

- **Per-recipient writes for `everyone`:** one `notification_events` doc per user, or one doc with 10,000 `recipient_uids`, blows the 1 MiB document limit, the array index, and the daily write quota. One announcement doc + one topic send is the design.
- **Accepting recipients from the client:** the body may name `class_id` or `uid`, but the server resolves membership and counts. Never accept `recipient_uids`, `recipient_count`, or `audience: 'all'` with a client-supplied list.
- **FCM inside the transaction:** the callback retries; a push or event write inside it duplicates. State in the transaction, side effects after commit [CITED: .planning/research/v1.1-PITFALLS.md Pitfall 10].
- **Reusing `notification_events` for the global announcement:** a global event doc is either a giant recipient array or a rules special case; the announcement document already exists and is the readable surface.
- **Rendering the body as HTML:** the body is plain text; render with `Text` only. No `flutter_html`, `HtmlElementView`, or DOM injection on Web (stored XSS).
- **Leaking the body into the audit summary or the event payload:** the locked decision forbids operator text in `notification_events`; the audit summary carries `{audience, recipient_count}` only. The audit entry is long-lived and admin-readable, the event is client-readable.
- **Module-scope rate-limit state:** per-instance, untestable, resets.
- **Client-side estimate as the recorded count:** the audit's `recipient_count` must come from the server-side resolution in the send request.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Token fan-out and dead-token pruning | A new FCM loop | `notificationService.notify` / `notifyClass` / `notifyUser` | 500-chunking, dedupe, exact-token pruning, whitelist projection already exist [VERIFIED: notificationService.js] |
| Exactly-once audit | `console.log` or a second write after the mutation | `auditService.runAuditedTransaction` + `buildEntry` | Retried callbacks commit once; summary allow-list fails closed |
| Pagination | Offset/limit | The audit cursor codec | Ties on timestamps are ambiguous with offsets |
| Rate limiting | `Map` in module scope | Firestore fixed window in the transaction | Multi-instance correctness and deterministic tests |
| Topic management | Direct REST calls with a server key | Admin SDK `subscribeToTopic` / `unsubscribeFromTopic` | Credential handling stays in the SDK; 1000-token batching |
| Admin form controls | Custom widgets | Existing Material 3 patterns (`SegmentedButton`, `DropdownMenu`, `TextField(maxLength: 500)`, `AlertDialog`) + `ApiClient` | Consistency and the established error-banner style |
| Audience counts | Loading the whole users collection | Aggregation `count()` | 60s deadline, index-scan cost, no document fan-out |

**Key insight:** this phase is mostly *composition* of existing server pieces. The only genuinely new mechanisms are the rate-limit counter, the topic send, and the global desktop listener.

## Common Pitfalls

### Pitfall 1: Web cannot subscribe to the topic from Flutter (locked client plan is only valid on Android/iOS)

**What goes wrong:** `FirebaseMessaging.instance.subscribeToTopic(...)` throws `UnimplementedError` on Web [CITED: flutterfire firebase_messaging_web source]. If the call is made unguarded in the sign-in path, it either breaks sign-in or is silently swallowed and Web never receives `everyone` announcements.
**Why it happens:** The FCM Web JS SDK has no client-side topic subscription; flutterfire implements the method as unimplemented. The CONTEXT decision assumed a uniform client call.
**How to avoid:** Platform-branch in one helper: Android/iOS call the SDK; Web calls a small authenticated server route that subscribes the caller's `fcm_tokens` via the Admin SDK (recommended), or is documented as degraded. Wrap every call in `try/catch` so failures never affect sign-in. On sign-out, unsubscribe before `signOut()` when using the server route.
**Warning signs:** `UnimplementedError` in logs; Web users never receive a global announcement; a topic call awaited inside `AuthGate`'s build/listener.

### Pitfall 2: Data-only announcement pushes are invisible in the background on Web, and the foreground toast reads `notification`, not `data`

**What goes wrong:** The app sends data-only messages (`{ tokens, data }`) [VERIFIED: notificationService.js:208-248]. `web/firebase-messaging-sw.js` returns early when `payload.notification.body` is absent [VERIFIED: app/web/firebase-messaging-sw.js], so a background Web push shows nothing. `ForegroundToastBanner` reads `message.notification?.title/body` [VERIFIED: foreground_toast.dart:60-61], so a data-only announcement shows an empty toast even in the foreground.
**Why it happens:** The Web service worker and toast were built for a notification-shaped payload while the server sends data-only; existing kinds share the limitation.
**How to avoid:** Decide presentation explicitly for this phase: map `data.kind == 'announcement'` to generic plain-text copy in the toast (and optionally the service worker) without crossing the body into the payload; or send a `notification` payload for announcements (deviates from the opaque data-only posture and the locked payload decision). At minimum, document that Web background delivery is not visible today.
**Warning signs:** A Web device receives the FCM message (console) but no UI appears; the toast is blank.

### Pitfall 3: The global announcements listener replays the whole window on sign-in

**What goes wrong:** `LocalPlatform._onSnapshot` presents every document in the first snapshot because `_seenEventIds` starts empty [VERIFIED: app/lib/core/notifications/local_platform.dart:231-259]. Applied to announcements (a lasting collection), every sign-in would re-notify the last N announcements.
**Why it happens:** For rare transient events a first-snapshot replay is tolerable; for a persistent collection it is not.
**How to avoid:** For the announcements listener only, treat the first snapshot as a seed: record ids in the seen set without presenting; present only documents that arrive in later snapshots. Alternatively query `created_at > listenerStartTime`. Keep separate seen sets per source so an event id and an announcement id cannot collide.
**Warning signs:** A burst of old announcements at every sign-in.

### Pitfall 4: The `everyone` fan-out quietly becomes O(users) again

**What goes wrong:** Someone implements `everyone` by listing all users to build `recipient_uids` (for the document or an event) "just for the desktop fallback", and the topic becomes decorative.
**Why it happens:** The desktop path needs *some* data, and listing users is the obvious way.
**How to avoid:** The global announcement document is the desktop data; do not read users for `all` at all (the estimate is a count aggregation). Add a test asserting the `all` send path performs no `users` document reads.
**Warning signs:** A code review shows `listDocuments('users')` in the send handler; the announcement doc has a large `recipient_uids` for `all`.

### Pitfall 5: A whitelist mirror is forgotten and desktop events silently disappear

**What goes wrong:** `persistDesktopEvent` drops unknown kinds and unknown per-kind fields [VERIFIED: notificationService.js:174-201]; the Dart listener drops unknown kinds [VERIFIED: local_platform.dart:238-242]. Push arrives, desktop shows nothing, no error.
**Why it happens:** Four mirrors (Node kind list, Node event-field map, Node FCM-field map, Dart kind set + copy switch) must change together.
**How to avoid:** Change all mirrors in one commit; add a mirror-consistency test.
**Warning signs:** `notification_events` has no `announcement` doc after an emulator send.

### Pitfall 6: Side effects inside the retried transaction (double push, double event)

**What goes wrong:** A `notify()` or topic send inside `runAuditedTransaction` runs again on contention.
**How to avoid:** Return the announcement id from the transaction; deliver after it resolves. Guard delivery with `try/catch` so a push failure does not 500 a committed announcement.
**Warning signs:** A forced-contention test produces two topic sends or two event docs.

### Pitfall 7: Duplicate announcement surfaces on the same device

**What goes wrong:** A targeted announcement arrives as a push, a `notification_events` doc (desktop), and a readable announcement doc; a global one as push + announcements listener. Without dedupe the same message appears twice.
**How to avoid:** One primary surface per platform: targeted = `notification_events` on desktop; global = announcements listener on desktop; push = mobile/Web. If a second listener is added later, dedupe by `announcementId` (the existing `_seenEventIds` pattern).
**Warning signs:** Two notifications for one send.

### Pitfall 8: `everyone` includes the wrong roles

**What goes wrong:** `countCollection('users')` counts admins too, or the role filter omits users with a null role. Conversely, admins who were teachers earlier may still be topic subscribers and receive the push.
**How to avoid:** Always filter `role in ['student','teacher']` for the count; never subscribe admins to the topic; unsubscribe on role change if feasible (document the residual window).
**Warning signs:** Estimate equals the admin dashboard's total users.

### Pitfall 9: Rate limit implemented per instance

Covered in Pattern 2. Warning signs: six sends in a minute succeed when the function scales out; the limit resets after a cold start.

### Pitfall 10: The recipient-readable document exposes `created_by` and `recipient_uids`

**What goes wrong:** Firestore rules cannot hide fields; a recipient reading `announcements/{id}` sees the admin's uid and (for class/user audiences) the other recipients' uids.
**Why it happens:** The locked schema includes `created_by`, and recipient-scoped rules require a field the rule can test.
**How to avoid:** Accept and document it (uids are opaque; `users` docs are owner/admin-only), or keep the actor only in `audit_logs` and use a per-recipient marker (`recipient_uid`) plus a class-membership `get()` in rules at extra read cost. Do not store emails or names on the announcement.
**Warning signs:** A field beyond the documented schema appears on the readable document.

### Pitfall 11: Missing composite index passes in the emulator and fails in production

**What goes wrong:** The global listener query (`audience ==` + `orderBy created_at`) fails with `FAILED_PRECONDITION` only against the real backend; the emulator serves any query. The desktop listener already documents this failure mode for `notification_events` [VERIFIED: local_platform.dart:201-213].
**How to avoid:** Add the index to `firestore.indexes.json` in the same plan as the query; if a targeted listener is added, add its index too.
**Warning signs:** Log `announcements listener failed` with FAILED_PRECONDITION after deploy.

### Pitfall 12: Body validation is done twice, differently

**What goes wrong:** The Flutter form allows 500 characters after trimming but the server validates before trimming (or counts code units vs characters), so a valid compose is rejected or an over-limit body is stored.
**How to avoid:** One canonical rule: `typeof body === 'string'`, `const trimmed = body.trim()`, `1 <= trimmed.length <= 500` (UTF-16 code units for both Dart `String.length` and Node `String.length`; a 500-emoji body exceeds 500 code units in both, consistently). Test exactly 1, exactly 500, 501, whitespace-only, and non-string. The client mirrors the server for UX only; the server is authoritative.
**Warning signs:** Emoji bodies behave differently from the counter.

## Code Examples

### Announcement validation + audience resolution (server)

```javascript
// functions/src/constants/announcements.js
const ANNOUNCEMENT_AUDIENCES = Object.freeze(['all', 'class', 'user']);
const ANNOUNCEMENTS_TOPIC = 'announcements-all';
const ANNOUNCEMENT_BODY_MAX = 500;
const ANNOUNCEMENT_RATE_LIMIT = Object.freeze({ max: 5, windowMs: 60_000 });

// functions/src/services/announcementService.js
function validateAnnouncement(input) {
  const body = input?.body;
  if (typeof body !== 'string') throw new ApiError('INVALID_ANNOUNCEMENT', 422, 'body must be a string');
  const trimmed = body.trim();
  if (trimmed.length < 1 || trimmed.length > ANNOUNCEMENT_BODY_MAX) {
    throw new ApiError('INVALID_ANNOUNCEMENT', 422, 'body must be 1..500 characters');
  }
  const audience = input?.audience;
  if (!ANNOUNCEMENT_AUDIENCES.includes(audience)) {
    throw new ApiError('INVALID_AUDIENCE', 422, 'audience must be all, class or user');
  }
  let classId = null;
  let uid = null;
  if (audience === 'class') {
    classId = input?.class_id;
    if (typeof classId !== 'string' || classId.length === 0) {
      throw new ApiError('INVALID_CLASS_ID', 422, 'class_id is required for a class announcement');
    }
  }
  if (audience === 'user') {
    uid = input?.uid;
    if (typeof uid !== 'string' || uid.length === 0) {
      throw new ApiError('INVALID_USER_ID', 422, 'uid is required for a user announcement');
    }
  }
  return { body: trimmed, audience, classId, uid };
}
```

### The send transaction (state only)

```javascript
// functions/src/services/announcementService.js (sketch)
async function assertWithinRateLimit(transaction, firestore, adminUid, nowMs) {
  const ref = firestore.collection('rate_limits').doc(adminUid);
  const snap = await transaction.get(ref);
  const data = snap.exists ? snap.data() : null;
  const inWindow = data && nowMs - data.window_start_ms < ANNOUNCEMENT_RATE_LIMIT.windowMs;
  if (inWindow && data.count >= ANNOUNCEMENT_RATE_LIMIT.max) {
    throw new ApiError('RATE_LIMITED', 429, 'too many announcements; retry in a minute');
  }
  transaction.set(ref, {
    window_start_ms: inWindow ? data.window_start_ms : nowMs,
    count: inWindow ? data.count + 1 : 1,
  });
}
```

### Post-commit delivery (guarded)

```javascript
async function deliverAnnouncement(audience, announcementId, resolved, deps) {
  try {
    const payload = { kind: 'announcement', announcementId };
    if (audience === 'all') {
      await deps.sendTopic(ANNOUNCEMENTS_TOPIC, payload);
      return;
    }
    if (audience === 'class') {
      await deps.notifyUids(resolved.recipientUids, { ...payload, classId: resolved.classId });
      return;
    }
    await deps.notifyUser(resolved.recipientUids[0], payload);
  } catch (err) {
    console.error('[announcements] delivery failed', {
      announcementId,
      error: err && err.message ? err.message : String(err),
    });
  }
}
```

### Topic helper on the client (platform-branched, failure-swallowing)

```dart
// app/lib/core/notifications/announcement_topic.dart
const String kAnnouncementsTopic = 'announcements-all';

/// Subscribe/unsubscribe this installation. Android/iOS use the FCM SDK;
/// Web cannot (firebase_messaging_web throws UnimplementedError), so Web
/// either calls the server route or degrades to event-based delivery.
Future<void> syncAnnouncementTopic({required bool subscribe}) async {
  if (!pushSupportedOnPlatform) return; // desktop has no FCM
  try {
    if (kIsWeb) {
      // Optional server route: POST /api/notifications/announcement-topic
      // (must run before signOut when unsubscribing).
      await announcementTopicApi(subscribe: subscribe);
    } else if (subscribe) {
      await FirebaseMessaging.instance.subscribeToTopic(kAnnouncementsTopic);
    } else {
      await FirebaseMessaging.instance.unsubscribeFromTopic(kAnnouncementsTopic);
    }
  } on Object {
    // Graceful degradation: never break sign-in/sign-out.
  }
}
```

### Desktop global listener seeding (first snapshot is silent)

```dart
// app/lib/core/notifications/local_platform.dart (new listener sketch)
bool _seeded = false;
final Set<String> _seenAnnouncementIds = <String>{};

void _onAnnouncementSnapshot(QuerySnapshot<Map<String, dynamic>> snapshot) {
  for (final doc in snapshot.docs) {
    final first = !_seeded;
    if (!_seenAnnouncementIds.add(doc.id)) continue;
    if (first) continue; // seed: remember, do not notify
    final body = doc.data()['body'];
    if (body is! String || body.isEmpty) continue;
    unawaited(_notifications.show(
      id: doc.id.hashCode & 0x7fffffff,
      title: 'Announcement',
      body: body.length > 500 ? body.substring(0, 500) : body,
      notificationDetails: const NotificationDetails(
        android: _androidDetails, iOS: _darwinDetails, macOS: _darwinDetails,
        linux: _linuxDetails, windows: _windowsDetails,
      ),
    ));
  }
  _seeded = true;
}
```

### Event whitelist mirrors (Node)

```javascript
// Existing shape, extended (notificationService.js)
EVENT_KIND_WHITELIST: [..., 'announcement']
EVENT_FIELDS_BY_KIND: { ..., 'announcement': ['kind', 'announcementId', 'classId'] }
FCM_FIELDS_BY_KIND:   { ..., 'announcement': ['kind', 'announcementId', 'classId'] }
```

### Audit registration

```javascript
// functions/src/constants/auditActions.js
ANNOUNCEMENT_SEND: 'announcement.send',

// functions/src/services/auditService.js SUMMARY_KEYS
[AUDIT_ACTIONS.ANNOUNCEMENT_SEND]: Object.freeze(['audience', 'recipient_count']),
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Legacy FCM server key + Instance ID API | Admin SDK `subscribeToTopic` / HTTP v1 topic subscriptions | Legacy Instance ID service is deprecated and will be removed 2027-09-29 | Use the Admin SDK; no server key in this project |
| Registration tokens in the Admin SDK | Firebase Installation IDs (FIDs) are the recommended target; token field deprecated | Ongoing migration documented in 2026 docs | The app's `fcm_tokens` array remains token-based for now; do not add new token plumbing beyond what exists |
| Per-user broadcast writes | Topic fan-out or chunked event docs | Established practice | Keeps the free-tier write budget viable |

**Deprecated/outdated:**
- `subscribeToTopic` on Flutter Web: never supported; throws `UnimplementedError`.
- Legacy FCM server keys: never used in this project.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | A class audience includes the class teacher in addition to `student_ids` | Pattern 3, Pattern 6 | Students-only is the existing `notifyClass` behavior; the teacher would not see the announcement. Confirm in discuss/plan. |
| A2 | The rate limit is a fixed 60s window anchored at the first send, stored in `rate_limits/{uid}` | Pattern 2 | A sliding window or per-instance limiter changes tests and cost; any implementation must still return 429 |
| A3 | Desktop `everyone` delivery reads the `announcements` collection (not `notification_events`) | Pattern 3, Pitfall 3 | If rejected, the alternative is a global event doc plus a rules/query change |
| A4 | Global announcement docs store `recipient_uids: []` | Pattern 5 | A missing field makes the membership test error → deny; the doc would be unreadable |
| A5 | The audit target is `announcement` + the announcement doc id, with audience in the summary | Pattern 1, 6 | If target should be the class/user, audit filters by target id differ |
| A6 | Web topic subscription is solved server-side (or documented as degraded) | Pitfall 1 | Web never receives `everyone` push |
| A7 | Push presentation stays generic copy; the body is not added to the FCM/event payload | Pitfall 2 | Recipients see the text only in the desktop global listener or a future inbox |

## Open Questions

All five questions below are RESOLVED; each resolution is recorded in 10-CONTEXT.md and implemented by the named plan.

1. **Web topic subscription** (RESOLVED)
   - What we know: the Flutter Web plugin throws; the Admin SDK can subscribe tokens server-side; the service worker only displays notification-shaped payloads today.
   - What's unclear: whether the milestone accepts a Web gap or wants the extra authenticated route (and its sign-out ordering).
   - Resolution: 10-CONTEXT [Web topic] adds the authenticated `POST /api/announcements/subscribe` route for the caller's stored tokens (10-02), with the client call and sign-out ordering in 10-03; failures degrade gracefully.

2. **Class audience membership** (RESOLVED)
   - What we know: `notifyClass` reaches students only; the teacher owns the class.
   - What's unclear: product intent ("one class" = members or students).
   - Resolution: 10-CONTEXT [Class audience] selects enrolled students plus the class's assigned teacher; 10-01 resolves the audience and 10-02 delivers it.

3. **Announcement text in the push** (RESOLVED)
   - What we know: the locked payload is `kind/announcementId/classId`; the data-only push shows no text in the foreground toast or Web background.
   - What's unclear: whether a generic "New announcement" is acceptable UX.
   - Resolution: 10-CONTEXT [Push presentation] keeps the opaque payload and shows generic copy in the Web service worker and foreground toast (10-03); the body lives only on the announcement document.

4. **Idempotency of a retried send** (RESOLVED)
   - What we know: the transaction prevents duplicates within one request, but a client retry creates a second announcement.
   - Resolution: 10-CONTEXT [Retry idempotency] accepts an optional client `request_id`; a repeat returns the existing announcement with 200 (10-01), and the admin screen reuses it on Retry (10-04).

5. **Announcement retention** (RESOLVED)
   - What we know: no requirement mentions expiry.
   - Resolution: announcements are kept indefinitely this milestone (A-10-14); editing, deletion and the in-app inbox are deferred to ANNC-04.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | Functions + tests | ✓ | v26.10.0 (host) | `functions/package.json` pins engines `node 24`; 26 runs the `node --test` suite |
| npm | install/test | ✓ | 12.1.0 | — |
| Java | Firestore emulator (rules tests) | ✓ | OpenJDK 27 | — |
| firebase-tools | Emulator harness | ✗ on PATH | — | `npx firebase-tools@15.37.0` (declared in `scripts/rules-harness/package.json`) |
| Flutter / Dart | App build + widget tests | ✗ on this host | — | Run on a toolchain-equipped host; the app cannot be compiled here |
| FCM emulator | Push/topic verification | ✗ (does not exist) | — | Inject a fake messaging provider in tests (existing `__setMessagingProvider`) |
| Real Firebase credentials | Live verification | ✗ | — | Demo project `demo-educonnect` + emulators |

**Missing dependencies with no fallback:**
- Flutter toolchain for the app-side verification; the planner should mark app tests as "run on a toolchain host" and not claim local execution.

**Missing dependencies with fallback:**
- firebase-tools → `npx firebase-tools@15.37.0` (network required).
- FCM → injected fakes in tests; a deliberate manual checkpoint for real push.

## Security Domain

`security_enforcement` is enabled in `.planning/config.json` (`security_asvs_level: 1`), so this section is required even though no new collection is client-writable.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V1 Architecture | yes | Client names a target only; server resolves audience, count and delivery; rules deny all client writes |
| V2 Authentication | yes (inherited) | Firebase ID token via `authenticate`; no new auth mechanism |
| V3 Session Management | no | No sessions added |
| V4 Access Control | yes | `/admin` mount applies `requireRole(['admin'])` before `authorizePrivileged`; `announcements` read is recipient-scoped in rules |
| V5 Input Validation | yes | Body type/trim/length 1..500; audience allow-list; class/user existence; rate limit 429 |
| V6 Cryptography | no | No new crypto; never hand-roll |
| V7 Errors and Logging | yes | `ApiError` envelope; push failures logged server-side without tokens or bodies |

### Known Threat Patterns for this stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Non-admin calls the send route | Spoofing / Elevation | Mount-time `requireRole(['admin'])`; test a teacher token → 403 |
| Client writes/forges an announcement or audit row | Tampering | `allow write: if false` on `announcements`; `audit_logs` deny-all |
| Non-recipient reads a targeted announcement | Information disclosure | `request.auth.uid in resource.data.recipient_uids`; adversarial rules test |
| Client supplies recipient list/count | Elevation / Tampering | Server resolves; body keys outside the allow-list are rejected |
| Admin floods sends to exhaust quota | Denial of service | 5/min/admin transaction counter → 429 |
| HTML injection through the body on Flutter Web | Tampering (XSS) | Plain text only; render with `Text`; no HTML/WebView/DOM path |
| Body or tokens leak into audit/events | Information disclosure | Summary allow-list `{audience, recipient_count}`; per-kind field whitelist |
| Retried transaction duplicates push | Repudiation | State in transaction, delivery after commit |

## Sources

### Primary (HIGH confidence)
- This repository, read directly: `functions/src/services/notificationService.js`, `auditService.js`, `firestoreService.js`, `functions/src/routes/adminRoutes.js`, `functions/src/middleware.js`, `functions/src/constants/auditActions.js`, `firestore.rules`, `firestore.indexes.json`, `functions/package.json`, `app/pubspec.yaml`, `app/lib/core/notifications/{notification_service,push_platform,local_platform,foreground_toast}.dart`, `app/lib/core/auth/{auth_gate,auth_providers}.dart`, `app/lib/core/routing/{app_router,adaptive_shell}.dart`, `app/lib/features/dashboard/admin_dashboard.dart`, `app/lib/features/admin/products_screen.dart`, `app/web/firebase-messaging-sw.js`.
- `.planning/phases/10-broadcast-announcements/10-CONTEXT.md`, `.planning/ROADMAP.md`, `.planning/REQUIREMENTS.md`, `.planning/research/v1.1-SUMMARY.md`, `.planning/research/v1.1-PITFALLS.md`.

### Secondary (MEDIUM confidence)
- FCM topic sends (Node shape `getMessaging().send({ topic, data })`) and conditions — firebase.google.com/docs/cloud-messaging/send-topic-messages.
- Topic subscription management (client Android/iOS, server Admin SDK, 1000-token batches, no migration on token rotation) — firebase.google.com/docs/cloud-messaging/manage-topic-subscriptions.
- Topic messaging limits/throttling (2000 topics/app instance, 3000 QPS subscription throttle) — firebase.google.com/docs/cloud-messaging/android/topic-messaging.
- Admin SDK multicast (500 targets) and FID migration notes — firebase.google.com/docs/cloud-messaging/send/admin-sdk.
- Firestore count() aggregations with filters; pricing per 1000 index entries; 60s deadline — firebase.google.com/docs/firestore/query-data/aggregation-queries.
- Firestore rules are not filters; OR/`in` query evaluation; `get()` call limits and billing — firebase.google.com/docs/firestore/security/{rules-conditions,rules-query}.
- `firebase_messaging` `subscribeToTopic` topic regex `[a-zA-Z0-9-_.~%]{1,900}` — pub.dev API docs.
- Flutter Web `subscribeToTopic` throws `UnimplementedError` — firebase/flutterfire `firebase_messaging_web` source and issues #11084/#16913 (official repository).

### Tertiary (LOW confidence)
- The exact product expectation for a class audience including the teacher, and Web push presentation expectations — inferred from the app's existing behavior, not stated by the user.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — no new package; existing versions read from manifests.
- Architecture: HIGH for integration points (direct code reads); MEDIUM for FCM/Web topic behavior (official docs + official repo).
- Pitfalls: MEDIUM-HIGH — codebase-grounded for the local listener/whitelist issues; MEDIUM for platform limits.
- Audience/rate-limit/product choices: MEDIUM — locked where CONTEXT.md decided; the remaining choices are marked in the Assumptions Log.

**Research date:** 2026-12-13
**Valid until:** ~2027-01-12 for the codebase facts (30 days); FCM/Firestore platform facts should be re-checked against the official docs before deployment.
