---
phase: 02-cloud-functions-backend-contract
plan: 04
subsystem: api
tags: [firebase, cloud-functions, gen2, express, jitsi, rbac, firestore, node-test, emulators]

# Dependency graph
requires:
  - phase: 01-project-structure-firebase-foundation
    provides: "onRequest(api) boundary, modular firebase-admin accessors, uniform error envelope and fail-closed rules draft"
  - phase: 02-cloud-functions-backend-contract
    provides: "RequireRole/authenticate chain from 02-01 and injectable notifyClass FCM fan-out from 02-03"
provides:
  - "generateJitsiRoomName() — ec- prefix plus 144-bit CSPRNG room secret, generated only on the server"
  - "POST /api/teacher/meetings with class-ownership check, exact meetings schema and post-commit push"
  - "GET /api/meetings/:meetingId/join with verified-token role plus class-membership gate and https://meet.jit.si/<room> URL"
  - "PATCH /api/teacher/meetings/:meetingId/status with locked status whitelist, ownership scope and post-commit push"
  - "Emulator evidence of room randomness, server-only generation, RBAC, membership and notifier payload"
affects:
  - "03-flutter-core (client consumes create/join/status routes and the join URL)"
  - "04-feature-verticals (JitsiMeetingRoom consumes the stored room secret and join URL)"
  - "05-firestore-rules-final (rules must mirror membership and server-only meeting writes)"

# Actuals — chars/4 over the 7 files actually changed, not a harness token count.
actuals:
  tokens: 7584
  tasks: 2
  commits: 2
  plan_head_before: 0bda2c0112284a6616c6721a1875c1ae6cb4614e
  plan_head_after: 026f5bc4673a1a8ca71d644f33aed20d7a6e6293

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Room secret = node:crypto randomBytes(18).toString('base64url') with an ec- prefix; never Math.random, id, title or client input (D-06)"
    - "Thin routers delegate every authorization and write to injectable meetingService; the notifier is injected and called only after the Firestore commit"
    - "Per-route role + class-membership gate for join (teacher and student are both valid callers); mount-time requireRole for the teacher-only group"

key-files:
  created:
    - functions/src/utils/roomName.js
    - functions/src/routes/teacherRoutes.js
    - functions/src/routes/meetingRoutes.js
    - functions/test/integration/meeting.integration.test.js
    - functions/test/integration/meeting-join.integration.test.js
  modified:
    - functions/src/services/meetingService.js
    - functions/app.js

key-decisions:
  - "18 random bytes (144-bit entropy) plus ec- prefix is the authoritative D-06 decision; PITFALLS.md Pitfall 3 mentions randomBytes(24) but the locked plan wins"
  - "Client-supplied room-name fields (jitsi_room_name, roomName, room_name) are read nowhere in the service, so no client value can reach Firestore (T-02-09)"
  - "Join authorization uses req.user.role (verified token) plus class ownership or student_ids membership; an absent/unknown role fails closed with 403 (T-02-11)"
  - "Notification fan-out happens after the meeting write resolves and never inside runTransaction, so a retry cannot double-send (T-02-12)"
  - "setStatus gained an optional req.user actor check so a teacher cannot change another teacher's meeting status while an admin still can (Rule 2)"

patterns-established:
  - "Room-name utility is the sole source of the stored secret; meetingService is the sole writer of meetings documents"
  - "HTTP cases exercise emulator routes while payload/ordering cases call the service directly with an injected fake notifier — no live FCM and no credentials"
  - "Notifier claims are proven by reading the committed meeting document from inside the fake notifier at call time"

requirements-completed: [VID-04, PLAT-03]

# Coverage — one entry per shipped deliverable, from commands actually run.
coverage:
  - id: D1
    description: "generateJitsiRoomName() returns ec- plus 24 base64url characters (144-bit CSPRNG), server-only"
    requirement: VID-04
    verification:
      - kind: integration
        ref: "functions/test/integration/meeting.integration.test.js#POST /api/teacher/meetings stores a server-only unguessable room name"
        status: pass
      - kind: other
        ref: "node -e check of ^ec-[A-Za-z0-9_-]{24}$ and two distinct outputs"
        status: pass
    human_judgment: false
  - id: D2
    description: "POST /api/teacher/meetings persists the exact meetings schema and ignores client-supplied room names"
    requirement: VID-04
    verification:
      - kind: integration
        ref: "functions/test/integration/meeting.integration.test.js#POST /api/teacher/meetings stores a server-only unguessable room name"
        status: pass
    human_judgment: false
  - id: D3
    description: "Meeting creation rejects students (403), anonymous callers (401) and non-owning teachers (403)"
    requirement: PLAT-03
    verification:
      - kind: integration
        ref: "functions/test/integration/meeting.integration.test.js#student token calling POST /api/teacher/meetings is rejected with 403"
        status: pass
    human_judgment: false
  - id: D4
    description: "GET /api/meetings/:id/join returns the room name and https://meet.jit.si/<room> only to the owning teacher or a class member"
    requirement: PLAT-03
    verification:
      - kind: integration
        ref: "functions/test/integration/meeting-join.integration.test.js#GET /api/meetings/:id/join returns room name and join URL to a class member"
        status: pass
    human_judgment: false
  - id: D5
    description: "Join rejects an outsider with 403 and an anonymous caller with 401"
    requirement: PLAT-03
    verification:
      - kind: integration
        ref: "functions/test/integration/meeting-join.integration.test.js#GET /api/meetings/:id/join rejects an outsider with 403"
        status: pass
    human_judgment: false
  - id: D6
    description: "PATCH status accepts only scheduled|ongoing|ended and is teacher/admin-only and ownership-scoped"
    requirement: PLAT-03
    verification:
      - kind: integration
        ref: "functions/test/integration/meeting-join.integration.test.js#PATCH status rejects an invalid value with 422 and writes nothing"
        status: pass
    human_judgment: false
  - id: D7
    description: "Create and start transitions call notifyClass after commit with a payload carrying room name and join URL"
    requirement: PLAT-03
    verification:
      - kind: integration
        ref: "functions/test/integration/meeting-join.integration.test.js#createMeeting calls the injected notifier after commit with room name and join URL"
        status: pass
      - kind: integration
        ref: "functions/test/integration/meeting-join.integration.test.js#setStatus calls the injected notifier after commit and never on invalid status"
        status: pass
    human_judgment: false
  - id: D8
    description: "No room-name generation uses Math.random and no source reads credentials or calls a live project"
    requirement: VID-04
    verification:
      - kind: other
        ref: "grep -Rni 'Math.random' functions/src --include='*.js' -> no match"
        status: pass
    human_judgment: false

# Metrics
duration: 7min
completed: 2026-11-24
status: complete
---

# Phase 2 Plan 04: Meetings & Jitsi Room Secret Summary

**Server-generated 144-bit Jitsi room secrets with class-scoped join access, locked status transitions and post-commit push — proven on the Auth/Functions/Firestore emulators with an injected notifier and no live FCM or credentials.**

## Performance

- **Duration:** 7 min
- **Started:** 2026-11-24T19:20:37Z
- **Completed:** 2026-11-24T19:28:06Z
- **Tasks:** 2/2 (tracer + auto)
- **Files modified:** 7 (5 created, 2 modified)

## Accomplishments

- Added `generateJitsiRoomName()` = `ec-` + `randomBytes(18).toString('base64url')`, the sole source of the stored room secret (D-06).
- Implemented `POST /api/teacher/meetings`: class ownership is checked before the write, the exact seven-field meetings schema is persisted, and every client-supplied room-name spelling is ignored.
- Implemented `GET /api/meetings/:meetingId/join`: releases the room name and `https://meet.jit.si/<room>` URL only to the owning teacher/admin or a `student_ids` member, using the role from the verified token.
- Implemented `PATCH /api/teacher/meetings/:meetingId/status` with the locked `scheduled|ongoing|ended` whitelist and teacher/admin + ownership scoping.
- Wired creation and start transitions through the Plan 02 `notifyClass` with a payload carrying room name and join URL; the notifier is injectable and is called only after the Firestore write commits, never in a transaction.
- Proved all of it with 13 emulator integration tests plus a 16-test unit regression, with no new packages, no FCM emulator call and no credentials.

## Task Commits

Each task was committed atomically with hooks enabled:

1. **Task 1 (tracer): end-to-end meeting creation with a server-only room secret** — `7fa0d86` (`feat(02-04)`)
2. **Task 2: membership-scoped join, status transitions and push wiring** — `026f5bc` (`feat(02-04)`)

Plan metadata follows this summary in a separate `docs(02-04)` commit.

## Files Created/Modified

- `functions/src/utils/roomName.js` — server-only 144-bit room-name generator
- `functions/src/services/meetingService.js` — `createMeeting`, `getJoinInfo`, `setStatus`, injectable Firestore/notifier seams, post-commit push
- `functions/src/routes/teacherRoutes.js` — create and status handlers behind the mount-time role guard
- `functions/src/routes/meetingRoutes.js` — per-route membership-scoped join handler
- `functions/app.js` — mounts teacher (`requireRole(['teacher','admin'])`) and meetings routers
- `functions/test/integration/meeting.integration.test.js` — randomness, server-only value and RBAC emulator proof
- `functions/test/integration/meeting-join.integration.test.js` — join membership, status whitelist and notifier payload emulator proof

## Decisions Made

- Followed the locked 18-byte CSPRNG decision (D-06) over the 24-byte suggestion in PITFALLS.md Pitfall 3; 18 bytes already yield 144 bits and satisfy the plan's regex.
- Join has no mount-time `requireRole` because both teachers and students are legitimate callers; the per-class check lives in `getJoinInfo` and derives role only from `req.user` (the verified token).
- Status changes are notification-bearing side effects, so the notifier runs after `update()` resolves and outside any `runTransaction`.
- The fake notifier reads the committed meeting document at call time, giving direct evidence that pushes are post-commit rather than inside a transaction.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing Critical] Added ownership scope to `setStatus`**
- **Found during:** Task 2 (implementing the status route)
- **Issue:** The plan's `setStatus(meetingId, status, notifier)` signature and acceptance only required teacher/admin role gating. With role alone, any teacher could end or resume another teacher's meeting — a real authorization gap under the project's "RBAC enforced in every Cloud Function" constraint.
- **Fix:** Added an optional fourth `actor` argument (`req.user`). A teacher must own the meeting; an admin may change any meeting. The plan's first three parameters are unchanged, and the direct-service notifier tests were updated accordingly.
- **Files modified:** `functions/src/services/meetingService.js`, `functions/src/routes/teacherRoutes.js`, `functions/test/integration/meeting-join.integration.test.js`
- **Verification:** `PATCH status is teacher/admin-only and ownership-scoped` returns 403 for a member and a non-owning teacher; owner and admin paths remain 200.
- **Committed in:** `026f5bc` (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (Rule 2 missing critical authorization). **Impact on plan:** Additive security hardening only; no route URL, schema field, status value or public contract changed.

## Issues Encountered

- The Functions emulator warned that the requested Node 24 engine differs from the host Node 26 and ran on Node 26. Expected here (`engine-strict=true` blocks a clean install); the existing `functions/node_modules` was used. No code change.
- The Firestore emulator emitted a benign `MetadataLookupWarning: ... ETIMEDOUT, ENOTFOUND` while resolving ADC; the Admin SDK fell back to emulator config and every suite passed. No credentials were read.
- Committed on the main working tree branch `master` per the explicit sequential-execution objective (`SEQUENTIAL=true`) and the established Phase 2 pattern (02-01/02/03 committed the same way); hooks ran normally, no `--no-verify`.
- No authentication gates and no blocking-human checkpoints were encountered.

## User Setup Required

None — no new external service configuration was introduced. The existing `01-USER-SETUP.md` still governs real Firebase credentials, VAPID and the Blaze billing setup.

## Known Stubs

None. The `fake-api-key` constants in the two integration tests are deliberate Auth-emulator placeholders, not runtime stubs; the injected fake notifier and fake provider seams are test doubles, not unimplemented production paths.

## Threat Flags

None. All new surfaces (create/join/status routes, room-secret generation, membership reads, post-commit notifier calls) are in the plan's threat register (T-02-09 through T-02-12, T-02-SC). No new network endpoint, auth path, file access pattern or schema field was introduced.

## Next Phase Readiness

- Ready for `02-05`: the exam plan can mount its routers in `functions/app.js` and use the same `createApp()` chain, the shared error envelope and the `notifyClass` push seam.
- Ready for Phase 3/4: the Flutter client can code against `/api/teacher/meetings`, `/api/meetings/:meetingId/join` and the status PATCH; the room secret and join URL are returned by the join route.
- Carried forward: no real Firebase credentials here; live FCM delivery and Blaze spend-cap verification remain human-owned. Room-name secrecy is the only access control on public `meet.jit.si` (no JWT/lobby), as previously documented.

## Self-Check: PASSED

- All 7 created/modified files exist on disk.
- Both task commits (`7fa0d86`, `026f5bc`) are ancestors of HEAD.
- Plan verification re-run after all commits: Task 1 suite 4/4 (exit 0), Task 2 suite 9/9 (exit 0), unit regression 16/16 (exit 0), and `grep -Rni 'Math.random' functions/src` returns no matches.
- Tracer feedback gate re-ran the Task 1 `<verify>` end-to-end after its commit: 4/4 pass, exit 0 — expanded to Task 2.

---
*Phase: 02-cloud-functions-backend-contract*
*Completed: 2026-11-24*
