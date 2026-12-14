---
phase: 11-hardening-adversarial-verification
plan: 01
subsystem: testing
tags: [firebase-emulator, adversarial, rbac, audit-cursor, firestore-rules]

requires:
  - phase: 10-broadcast-announcements
    provides: announcement cursor codec + document-id orderBy pattern, audit service, permissions middleware
provides:
  - Cross-phase adversarial integration file (SC-1/SC-2/SC-3-last-admin, IN-01 page-2, IN-03 crafted cursors)
  - Rules harness permission self-grant denial checks (88 total)
  - IN-01 audit page-2 document-id ordering mirror; IN-03 oversized-cursor 422 in both decoders
affects: [11-02 forced-retry proofs, 11-03 quota + full-suite register]

actuals:
  tokens: 9497
  tasks: 3
  commits: 3
commits: 3
plan_head_before: c5d3c1bdfa1ef1726fba0192f245b782ccc1de1a
plan_head_after: 6777a7c0fd75aaf1f07fc986d8854d9616ce8346

tech-stack:
  added: []
  patterns:
    - "One integration file per fresh emulators:exec session; consecutive-definition order for count-sensitive LAST_ADMIN invariant"
    - "Explicit descending document-id orderBy before pair startAfter (audit now mirrors announcements)"
    - "Cursor millis capped at 253402300799999 before Timestamp construction in both decoders"

key-files:
  created:
    - functions/test/integration/adversarial-hardening.integration.test.js
  modified:
    - functions/src/services/auditService.js
    - functions/src/services/announcementService.js
    - functions/test/audit-query.test.js
    - functions/test/announcement-service.test.js
    - functions/test/permission-route.test.js
    - functions/test/auditService.test.js
    - scripts/test-firestore-rules.adversarial.test.js

key-decisions:
  - "EXAM_HAS_ATTEMPTS is asserted while the exam is still published (shipped unpublishExam checks status before attempts); after close the same refusal is 409 INVALID_STATUS"
  - "/auth/me role field is the token claim (authRoutes.js) — the demote test asserts its 200 recovery read plus the fresh document role via Admin SDK, with no universal TOKEN_STALE claim"
  - "Two pre-existing unit fakes (permission-route, auditService) extended to multiple orderings instead of weakening the IN-01 query shape"

patterns-established:
  - "Pitfall-4 discipline: stored pre-revoke idToken reused verbatim; no sign-in/refresh after revocation in the revoke scenario"

requirements-completed: [SC-1, SC-2, SC-3]

coverage:
  - id: D1
    description: "Revoked teacher denied 403 PERMISSION_REQUIRED on the very next same-token request; demoted admin 401 TOKEN_STALE on privileged mounts with /auth/me 200 recovery read"
    requirement: "SC-1"
    verification:
      - kind: integration
        ref: "functions/test/integration/adversarial-hardening.integration.test.js#a revoked teacher is denied 403 PERMISSION_REQUIRED on the very next same-token request"
        status: pass
    human_judgment: false
  - id: D2
    description: "Attempt holder resumes+submits graded after close, non-starter 404, outsider 403 / member 409 MEETING_CANCELLED with no room fields; last-admin 409 on both removal paths"
    requirement: "SC-2"
    verification:
      - kind: integration
        ref: "functions/test/integration/adversarial-hardening.integration.test.js#a demoted admin stale token is 401 TOKEN_STALE on privileged mounts and 200 on /auth/me"
        status: pass
    human_judgment: false
  - id: D3
    description: "Rules harness denies teacher permission self-grant including fcm_tokens+permissions combo; audit/announcement isolation checks stay green (88 total)"
    requirement: "SC-3"
    verification:
      - kind: integration
        ref: "scripts/test-firestore-rules.adversarial.test.js#teacher cannot self-grant permissions via users update (npm --prefix scripts/rules-harness test)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Audit page 2 works with descending document-id tie-break; oversized crafted cursors return 422 INVALID_CURSOR on both admin endpoints (IN-01 + IN-03)"
    requirement: "SC-3"
    verification:
      - kind: unit
        ref: "functions/test/audit-query.test.js#cursor pagination returns tied-timestamp entries exactly once across pages"
        status: pass
      - kind: integration
        ref: "functions/test/integration/adversarial-hardening.integration.test.js#admin audit pages past page 1 with a stable descending document-id tie-break"
        status: pass
    human_judgment: false

duration: 9min
completed: 2026-12-14
status: complete
---

# Phase 11 Plan 01: Hardening & Adversarial Verification Summary

**Same-token revocation, exam/cancelled-meeting continuity, last-admin and rules self-grant denials proven in a fresh emulator session, plus IN-01 audit page-2 ordering and IN-03 oversized-cursor 422 fixed in both decoders**

## Performance

- **Duration:** 9 min
- **Started:** 2026-12-14T03:40:24Z
- **Completed:** 2026-12-14T03:49:13Z
- **Tasks:** 3
- **Files modified:** 8

## Accomplishments
- SC-1 proven end-to-end (tracer): granted teacher creates+starts a meeting, admin revokes both flags, the very next same-token meeting/exam creates are 403 `PERMISSION_REQUIRED`, ending the live meeting still 200; demoted-admin stale token is 401 `TOKEN_STALE` on `/admin/teachers` and 200 on `/auth/me`.
- SC-2 proven: holder resumes and submits graded (5 marks) after close, non-starter gets 404 on read+submit with no submission written, outsider 403 / member 409 `MEETING_CANCELLED` with no `jitsi_room_name`/`join_url` keys or room string in either body.
- SC-3 proven at HTTP + rules layers: last-admin 409 on both demote and delete in a count-asserted (exactly 1) fresh session; rules harness at 88 checks including permission self-grant (permissions-only and `fcm_tokens`+permissions combo) denied.
- IN-01/IN-03 fixed minimally: explicit descending document-id `orderBy` before pair `startAfter` in `listAudit`; millis cap `253402300799999` in both cursor decoders, with the at-maximum value still accepted.

## Task Commits

Each task was committed atomically:

1. **Task 1: Revoked teacher same-token denial + demoted-admin TOKEN_STALE (tracer)** - `e7d4165` (test)
2. **Task 2: Exam continuity, cancelled-meeting, last-admin, rules self-grant** - `1207268` (test)
3. **Task 3: IN-01 audit page-2 mirror + IN-03 oversized-cursor 422** - `6777a7c` (fix)

**Plan metadata:** recorded at completion (docs commit).

## Files Created/Modified
- `functions/test/integration/adversarial-hardening.integration.test.js` - 7 named adversarial scenarios; own fresh `emulators:exec` session only
- `functions/src/services/auditService.js` - FieldPath import, document-id orderBy in listAudit, millis cap in decodeCursor
- `functions/src/services/announcementService.js` - millis cap in decodeAnnouncementCursor
- `functions/test/audit-query.test.js` - multi-ordering fake, descending tie-break expectation (c,b,a), oversized/at-max cursor cases, orderings assertion
- `functions/test/announcement-service.test.js` - oversized/at-max cursor cases
- `functions/test/permission-route.test.js`, `functions/test/auditService.test.js` - fakes extended to multiple orderings (see Deviations)
- `scripts/test-firestore-rules.adversarial.test.js` - teacher-1 seed doc + 2 self-grant checks (86 -> 88)

## Decisions Made
- EXAM_HAS_ATTEMPTS asserted pre-close while published; post-close unpublish asserted 409 INVALID_STATUS (both refuse draft). See Deviations 1.
- /auth/me asserted as 200 recovery read only; fresh document role asserted via Admin SDK. See Deviations 2.
- No production behavior beyond IN-01/IN-03 changed; cursor wire format, index shapes and AUDIT_FILTER_SHAPES untouched.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug in plan assumption] Unpublish guard sequencing**
- **Found during:** Task 2 (exam continuity integration run: expected EXAM_HAS_ATTEMPTS, got INVALID_STATUS)
- **Issue:** Shipped `unpublishExam` (examService.js:855-873) checks `status !== 'published'` before the attempts probe, so `EXAM_HAS_ATTEMPTS` is only reachable while published — the plan sequenced the assertion after close.
- **Fix:** Assert EXAM_HAS_ATTEMPTS 409 while published (attempt exists), then close; after close assert the still-refused 409 INVALID_STATUS.
- **Files modified:** functions/test/integration/adversarial-hardening.integration.test.js
- **Verification:** Integration run green (7/7 final).
- **Committed in:** 1207268

**2. [Rule 1 - Plan/code mismatch] /auth/me `role` is the token claim, not the document role**
- **Found during:** Task 1 (read authRoutes.js:44 before writing assertions)
- **Issue:** Plan behavior said /auth/me body role is the fresh document role; the handler returns `req.user.role` (token claim).
- **Fix:** Demote test asserts 200 + uid on /auth/me and the fresh teacher document role via Admin SDK; comment records TOKEN_STALE scope as authorizePrivileged mounts only. No production change (the 200 recovery read is the contract).
- **Files modified:** functions/test/integration/adversarial-hardening.integration.test.js
- **Verification:** Integration run green.
- **Committed in:** e7d4165

**3. [Rule 3 - Blocking] Two pre-existing unit fakes broke on the IN-01 query shape**
- **Found during:** Task 3 (`npm --prefix functions test`: 273/275, two audit pagination tests returned empty page 2)
- **Issue:** `permission-route.test.js` and `auditService.test.js` fakes recorded a single `orderBy` (overwritten by the new document-id ordering), directly caused by the IN-01 fix.
- **Fix:** Extended both fakes to an orderings array with `__name__` handling and descending-tie startAfter filter, mirroring audit-query.test.js. Not weakened: tie semantics now match the production shape.
- **Files modified:** functions/test/permission-route.test.js, functions/test/auditService.test.js
- **Verification:** `npm --prefix functions test` exits 0, 275/275.
- **Committed in:** 6777a7c

---

**Total deviations:** 3 auto-fixed (2 Rule 1 plan/code corrections in tests only, 1 Rule 3 blocking fake fix)
**Impact on plan:** No production scope beyond the planned IN-01/IN-03 minimal fixes. Test assertions corrected to shipped contracts where the plan text diverged from code.

## TDD Evidence
- Task 3 RED (real): added HTTP probes first and ran the integration file against unfixed code — page-2 returned 500 (SDK cursor-arity rejection) and oversized cursor returned 500 on /admin/audit (5 pass / 2 fail). After the decoder/query fixes: integration 7/7 pass, targeted unit 30/30, full Functions suite 275/275.
- Tasks 1-2 (tracer/auto, tdd=true): the behaviors under test already shipped, so the new suites passed on first run (task 1 pre-creation run failed with file-not-found); the task-2 run surfaced deviation 1 as its RED before correction.

## Verification Commands (exit 0)
- `npx --yes firebase-tools@15.37.0 emulators:exec --only auth,functions,firestore --project demo-educonnect -- "node --test functions/test/integration/adversarial-hardening.integration.test.js"` — 7/7 pass
- `npm --prefix scripts/rules-harness test` — ALL 88 EMULATOR RULE CHECKS PASSED
- `node --test functions/test/audit-query.test.js functions/test/announcement-service.test.js` — 30/30 pass
- `npm --prefix functions test` — 275/275 pass
- `grep -c "FieldPath.documentId" functions/src/services/auditService.js` = 1; `grep -c "253402300799999"` = 1 in each service; `grep -c "permissions" scripts/test-firestore-rules.adversarial.test.js` = 6
- Expected emulator noise (host Node 26 vs node:24 pin warning, MetadataLookupWarning) observed and not treated as failure.

## Issues Encountered
None beyond the deviations above. Node 26 host ran the node:24-pinned functions via the emulator warning path, as in prior phases.

## User Setup Required
None - no external service configuration required. No new packages installed.

## Next Phase Readiness
- 11-02 (forced-retry proofs) and 11-03 (quota estimate + full-suite register) can build on the adversarial file's helpers and session discipline.
- No blockers.

## Self-Check: PASSED

- Created file exists: functions/test/integration/adversarial-hardening.integration.test.js (FOUND)
- Commits exist and are ancestors of HEAD: e7d4165, 1207268, 6777a7c (FOUND)
- Stub scan over created/modified files: no TODO/FIXME/placeholder stubs (only the Auth-emulator fake-api-key comment)

---
*Phase: 11-hardening-adversarial-verification*
*Completed: 2026-12-14*
