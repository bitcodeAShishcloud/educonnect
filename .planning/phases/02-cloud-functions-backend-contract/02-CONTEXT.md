# Phase 2: Cloud Functions Backend Contract - Context

**Gathered:** 2026-11-24
**Status:** Ready for planning

<domain>
## Phase Boundary

Implement the single Gen 2 Express application that owns every authoritative write: auth/claims, Admin, Teacher, Student, Meetings and Exams route groups; RBAC middleware; the FCM notification service with invalid-token cleanup; server-generated unguessable Jitsi room names; sanitized exam projections; and server-time exam window/grading. The Flutter client and final Firestore rules remain later phases.

</domain>

<decisions>
## Implementation Decisions

### Public HTTPS Contract
- `/api/<role>/<resource>` route naming — **Reversibility:** costly — public URLs consumed by the Flutter client; changing later requires coordinated client updates. Examples: `POST /api/auth/claims`, `/api/admin/users`, `/api/teacher/meetings`, `/api/student/exams`, `POST /api/exams/submit`.

### Exam Answer Key
- Function-only sanitization — **Reversibility:** one-way — students are denied all direct `exams` reads; `getExamForStudent` strips `correct_option_index`; grading is server-side. No new collection, preserving the fixed five-collection schema.

### Decided autonomously
- [Error shape] Q: "What JSON error envelope should routes return?" → Selected: "Uniform `{ error: { code, message } }` with HTTP status mapped to code (401/403/404/409/422/500)" — cheap to change: internal helper only, no persisted data.
- [Token storage] Q: "How are multi-device FCM tokens stored in the fixed `fcm_tokens` array?" → Selected: "Append stable string tokens, dedupe on register, delete only the presenting device's token on logout, prune invalid tokens from `sendEachForMulticast` responses" — cheap to change: local array operations.
- [Claims refresh] Q: "How does the client learn a role claim changed?" → Selected: "Claims service returns `role` plus `tokenRefreshRequired: true` after a write; client calls `getIdToken(true)` in Phase 3" — cheap to change: additive response field.
- [Room naming] Q: "How is `jitsi_room_name` generated?" → Selected: "`crypto.randomBytes(18).toString('base64url')` with an unguessable prefix, generated only in the create-meeting server route" — cheap to change: one helper function.

### Research Open Questions (resolved autonomously — reversible technical choices)
- [FCM token writes] Q: "Where are device tokens registered/unregistered?" → Selected: "Client-direct Firestore `arrayUnion`/`arrayRemove` under owner-only rules; backend notification service prunes dead tokens via Admin SDK" — cheap to change: client helper and rules update only.
- [Exam time wire format] Q: "How is `start_time` stored and returned?" → Selected: "Firestore `Timestamp` in storage, epoch milliseconds in API responses for client offset calculation" — cheap to change: one serializer.
- [Duplicate submission] Q: "What does a repeated submit return?" → Selected: "HTTP 200 replay with the saved grade (idempotent), not 409" — cheap to change: one branch.
- [Function runtime] Q: "What timeout/concurrency settings are used?" → Selected: "`timeoutSeconds: 60`, default concurrency (80), no `minInstances` to protect the $0 budget" — cheap to change: function options.

### the agent's Discretion

Internal file layout, test organization, and emulator harness details are at the agent's discretion within the declared route contract.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- Phase 1 delivered `functions/index.js` exporting `api = onRequest({region, maxInstances:5, memory:'256MiB'}, app)` with a zero-route Express app, Node 24 engine pin, exact dependency pins, and tests.
- `firestore.rules` draft denies all exam reads, pins immutable roles, and has owner-scoped submissions; use it as the authorization contract baseline.
- `scripts/setClaims.js` provides the merge-safe ADC claims bootstrap pattern to reuse in the claims route.
- `docs/EMULATOR-VALIDATION.md` proves the Firestore emulator harness works here (Java + firebase-tools 15.37.0 via npx, `@firebase/rules-unit-testing` in a scratch dir).

### Established Patterns
- Admin SDK bypasses rules; every privileged write goes through the Cloud Function using `verifyIdToken` + `requireRole`.
- Server time (`Date.now()` on the function host) is authoritative for exam windows and grades.
- Placeholder-only config; no real credentials or live deploys.

### Integration Points
- Phase 3 Flutter client consumes `/api/<role>/<resource>`.
- Phase 4 consumes notification service and exam grading outputs.
- Phase 5 finalizes rules against the implemented access paths.

</code_context>

<specifics>
## Specific Ideas

No extra specifics. Keep public routes under `/api/<role>/<resource>`; never expose answer keys; never trust client time, role, or marks.

</specifics>

<deferred>
## Deferred Ideas

None beyond phase scope. Self-hosted Jitsi, moderator guarantees, rich exam types, and native desktop push remain out of scope or deferred as previously recorded.

</deferred>
