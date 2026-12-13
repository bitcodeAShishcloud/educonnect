# Phase 10: Broadcast Announcements - Context

**Gathered:** 2026-12-13
**Status:** Ready for planning

<domain>
## Phase Boundary

Admin broadcast of plain-text announcements to one user, one class, or everyone (students + teachers), delivered as FCM push and as desktop-fallback events, rate-limited, server-resolved audiences, and audited with audience and recipient count. No announcement inbox for recipients (future ANNC-04). No new design language.

</domain>

<decisions>
## Implementation Decisions

### User-resolved
- [Audience] Q: "Who receives 'everyone'?" → Selected: "Students and teachers; admins are excluded and read the announcement history in the admin panel instead." **Reversibility:** cheap — one audience filter.

### Decided autonomously
- [Storage] Q: "Where do announcements live?" → Selected: "An `announcements` collection (server-written, admin-readable): plain text, audience type/target, recipient count, created_by, created_at; notification events reference only the announcement id and kind." (reversible: one collection)
- [Push transport] Q: "How does everyone-audience push scale?" → Selected: "Global announcements are one readable document plus an FCM topic push for subscribers; class/user audiences fan out through the existing chunked `notifyUids` and write recipient-scoped notification events." (reversible: transport layer)
- [Event payload] Q: "What crosses into notification_events?" → Selected: "Only `kind: 'announcement'`, `announcementId`, `classId` (when class-scoped); operator text never crosses." (reversible: whitelist)
- [Rate limit] Q: "How is abuse limited?" → Selected: "At most 5 announcements per admin per minute, refused with 429." (reversible: constant)
- [Content] Q: "Formatting?" → Selected: "Plain text, trimmed, 1..500 characters; no HTML or links are rendered as markup." (reversible: validation)
- [Topic subscription] Q: "Who subscribes to the everyone topic?" → Selected: "The client subscribes on sign-in for student/teacher roles and unsubscribes on sign-out; failures degrade to event-based delivery." (reversible: client call)

### Research Open Questions (resolved autonomously)
- [Web topic] Q: "Web can't subscribe to FCM topics from Flutter — what next?" → Selected: "Add an authenticated `POST /api/announcements/subscribe` route that subscribes the caller's own stored tokens via Admin SDK `subscribeToTopic` (bounded, deduped); failures degrade gracefully." (reversible: one route)
- [Class audience] Q: "Who receives a class announcement?" → Selected: "Enrolled students plus the class's assigned teacher." (reversible: audience filter)
- [Push presentation] Q: "How is announcement push displayed when payloads stay generic?" → Selected: "Keep the opaque data-only payload; extend the Web service worker to show a generic 'EduConnect announcement' notification for `kind: announcement`, and reuse the foreground toast." (reversible: SW handler)
- [Retry idempotency] Q: "What about a retried send?" → Selected: "Accept an optional client `request_id`; a repeat returns the existing announcement with 200 instead of a second fan-out." (reversible: one lookup)

### the agent's Discretion

Internal file layout, chunk size, and test organization.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `notificationService.notifyUids`/`notifyClass`, `sendEachForMulticast` chunking, dead-token pruning, `notification_events` whitelist.
- `authorizePrivileged`/`requireRole`, audit service with summary allow-lists.
- Admin Overview tiles pattern, shared widgets, `ApiClient`.
- Firestore rules fail-closed posture; event kinds mirrored in Dart.

### Established Patterns
- Server authority; opaque data-only pushes; post-commit notifications; whitelisted summaries; emulator-first tests.

### Integration Points
- Phase 11 re-verifies audience isolation and quota.

</code_context>

<specifics>
## Specific Ideas

The recipient estimate must be shown before sending (roadmap criterion) and recomputed server-side at send time.

</specifics>

<deferred>
## Deferred Ideas

In-app inbox (ANNC-04), announcement editing/deletion, rich text/media.

</deferred>
