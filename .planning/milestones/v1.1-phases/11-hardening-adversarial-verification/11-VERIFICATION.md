---
phase: 11-hardening-adversarial-verification
verified: 2026-12-14T12:54:33Z
status: passed
score: 13/13 must-haves verified
covered_files:
  - ".planning/phases/11-hardening-adversarial-verification/11-01-PLAN.md"
  - ".planning/phases/11-hardening-adversarial-verification/11-01-SUMMARY.md"
  - ".planning/phases/11-hardening-adversarial-verification/11-02-PLAN.md"
  - ".planning/phases/11-hardening-adversarial-verification/11-02-SUMMARY.md"
  - ".planning/phases/11-hardening-adversarial-verification/11-03-PLAN.md"
  - ".planning/phases/11-hardening-adversarial-verification/11-03-SUMMARY.md"
  - "docs/BUILD.md"
  - "docs/TEST-RESULTS.md"
  - "functions/src/services/announcementService.js"
  - "functions/src/services/auditService.js"
  - "functions/test/announcement-service.test.js"
  - "functions/test/audit-query.test.js"
  - "functions/test/auditService.test.js"
  - "functions/test/class-archive.test.js"
  - "functions/test/class-reassign.test.js"
  - "functions/test/exam-close.test.js"
  - "functions/test/integration/adversarial-hardening.integration.test.js"
  - "functions/test/integration/hardening-repeat-call.integration.test.js"
  - "functions/test/permission-route.test.js"
  - "scripts/test-firestore-rules.adversarial.test.js"
covered_digest: "v4:sha256:57c18d3cfe48fb569c1c7741487b8401b64e5dcefa3a8dd7541165962686128f"
behavior_unverified: 0
overrides_applied: 0
deferred:
  - truth: "[SC-4 boundary] True concurrent-transaction contention (simultaneous duplicate publish/cancel/archive/announcement-send from two clients against a live project) produces exactly one audit row and one push per transition."
    addressed_in: "End-of-phase operator UAT (A-11-05)"
    evidence: "Cannot be forced in the fake-Firestore or emulator seams; the phase proves callback-retry (setRetryHook, one forced retry per transition) plus sequential emulator repeat-calls instead, and states that boundary in the integration headers, 11-SECURITY.md (T-11-08 accepted), and docs/TEST-RESULTS.md §Operator UAT. Same treatment as Phases 8-10."
  - truth: "[SC-5] Native builds (Android AAB/APK, iOS IPA, Windows, macOS, Linux bundle), PWA Lighthouse/installability, clean Node 24 install, and live-device Jitsi/push smoke."
    addressed_in: "End-of-phase operator UAT"
    evidence: "Toolchain-gated in this environment (no Android SDK/Xcode/Windows host/Chrome/physical device; host Node 26 vs node:24 pin; Linux marker-only scaffold). Recorded as operator UAT with exact commands in docs/TEST-RESULTS.md and docs/BUILD.md §3/§5, never marked green — same treatment as Phases 1-10."
---

# Phase 11: Hardening & Adversarial Verification Verification Report

**Phase Goal:** The admin control plane is proven safe under adversarial use and retries, and the milestone is release-ready.
**Verified:** 2026-12-14T12:54:33Z
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
| --- | ----- | ------ | -------- |
| 1 | Revoked teacher denied 403 `PERMISSION_REQUIRED` on the very next same-token request, no re-sign-in (SC-1, PERM-01..03, CANC-03) | ✓ VERIFIED | `adversarial-hardening.integration.test.js:170-224` stores the granted teacher token once, creates+starts a meeting, revokes both flags via `PATCH /admin/teachers/{uid}/permissions`, then asserts 403/`PERMISSION_REQUIRED` on the next meeting and exam creates with that verbatim token; ending the live meeting still 200. Verifier re-ran the file in its own fresh `emulators:exec` session: 7/7 pass, exit 0. |
| 2 | Demoted admin stale token is 401 `TOKEN_STALE` on privileged mounts; `GET /auth/me` still 200 as the documented recovery read (SC-1) | ✓ VERIFIED | `adversarial-hardening.integration.test.js:226-261`: promote → sign-in captures admin-claim token → demote → fresh document role `teacher` asserted via Admin SDK → stale token 401/`TOKEN_STALE` on `/admin/teachers`, `/auth/me` 200 with matching uid. No universal-rejection claim (comment `:248-250`). Re-ran green in the same 7/7 session. |
| 3 | Attempt holder resumes + submits graded after close; enrolled non-starter gets 404 on read and submit, writes no submission (SC-2, CANC-02) | ✓ VERIFIED | `:265-353`: holder fetches while published (creates attempt), `EXAM_HAS_ATTEMPTS` 409 while published, close 200, holder resume 200 + submit 200 with `marks_obtained` 5 and the submission document present; non-holder 404/`NOT_FOUND` on read and submit with `submissions` doc absent; post-close unpublish still refused 409. Re-ran green. |
| 4 | Outsider join of cancelled meeting 403, member 409 `MEETING_CANCELLED`, neither body carries `jitsi_room_name`/`join_url`/room string (SC-2, CANC-01) | ✓ VERIFIED | `:357-401`: parsed-body key-absence assertions on both responses plus `JSON.stringify(body).includes(roomName) === false` when a room name exists. Re-ran green. |
| 5 | No client can read/create/update/delete `audit_logs`, self-grant permissions, or read another audience's announcement; sole-admin demote and delete each rejected 409 `LAST_ADMIN` (SC-3, AUDT-03, ANNC-01) | ✓ VERIFIED | Rules harness (verifier re-ran `npm --prefix scripts/rules-harness test`): `ALL 88 EMULATOR RULE CHECKS PASSED`, exit 0 — includes deny-all `audit_logs` get/set/update/delete for admin/teacher/student/unauthenticated, recipient-scoped announcement reads, and the two new self-grant denials (`permissions`-only and `fcm_tokens`+`permissions` combo, `scripts/test-firestore-rules.adversarial.test.js:155-165`). Last-admin: `:142-166` asserts exactly 1 admin doc at session start, 409 `LAST_ADMIN` on both `POST /auth/claims` demote and `DELETE /admin/users/{uid}`, document/credential intact, zero success `role.change` audit rows. Re-ran green. |
| 6 | Audit pages past page 1 with descending document-id tie-break; oversized crafted cursors return typed 422 `INVALID_CURSOR` on both admin endpoints (AUDT-02; IN-01/IN-03) | ✓ VERIFIED | `:405-473` (page 2 ids exact, oversized cursor 422 on `/admin/audit` and `/admin/announcements`) re-ran green. Production: explicit `.orderBy(FieldPath.documentId(), 'desc')` before pair `startAfter` in both `listAudit` (`auditService.js:417`) and `listAnnouncements` (`announcementService.js:489`); millis capped at `253402300799999` in both decoders. WR-01/WR-02 review fixes in HEAD — see Key Links. |
| 7 | Forced transaction retry in `publishExam` commits exactly one push and one `exam.publish` audit row (SC-4, BHLF-02/04) | ✓ VERIFIED | `exam-close.test.js` forced-retry test asserts `hookFires === 1`, stored status `published`, notifier called once (class-1), exactly one audit row with actor `admin-1` / `on_behalf_of` `teacher-1` / summary keys `[status]`. Ran inside verifier's `npm --prefix functions test`: 279/279, exit 0. |
| 8 | Forced retry in `archiveClass` and `reassignClass` claims each commit exactly one audit row and the single-run notification set (SC-4, CLAS-01/03) | ✓ VERIFIED | `class-archive.test.js` and `class-reassign.test.js` forced-retry tests each assert `hookFires === 1`, store contents (archived/teacher flip, cancelled/closed transitions), exactly one `class.archive`/`class.reassign` row, and the unchanged notification multiset. Ran in the 279/279 suite. |
| 9 | Emulator sequential repeat-calls (publish, cancel, archive, announcement `request_id`) return the idempotent shape with exactly one scoped audit row / document / event each (SC-4) | ✓ VERIFIED | `hardening-repeat-call.integration.test.js` (4 tests) counts via Admin SDK scoped by action+target / `request_id` / event id fields. Verifier re-ran in its own fresh session: 4/4 pass, exit 0. |
| 10 | Evidence distinguishes callback-retry + repeat-call proof from true contention; true contention recorded as operator UAT, never claimed (SC-4 boundary) | ✓ VERIFIED | Boundary stated in `hardening-repeat-call.integration.test.js` header, `11-SECURITY.md` (T-11-08 accepted, AR-01), and `docs/TEST-RESULTS.md` §True concurrent-transaction contention — operator UAT residual (A-11-05). Recorded under `deferred:` above. |
| 11 | `docs/BUILD.md` §10 quota estimate: estimate-status line before any number, verbatim no-hard-cap caveat cross-linked to `docs/BILLING.md`, per-operation table, 100/10/1 worked example with inputs beside every total, binding constraint, guardrails (SC-5) | ✓ VERIFIED | §10 (`BUILD.md:237-304`): "Estimate, not a measurement" at `:239` before the table; caveat at `:241` + §7 blockquote cross-linking `docs/BILLING.md`. Verifier re-summed the worked lines: reads 200+100+5+1+2+1+1+2+1+2+1+6+23+1+5+260+135+88 = **834** ✓; writes (12 lines) = **35** ✓; 834/50K ≈ 1.7%, 35/20K ≈ 0.2%, 6,000/2M = 0.3% ✓. Binding constraint named: Firestore daily reads (`:298`). Aggregation footnote attached inline (`[^quota-agg]`, `:292`/`:304`). |
| 12 | `docs/TEST-RESULTS.md` records only commands actually run here, with exact command/count/exit per suite, SC-1..SC-5 adversarial register, gated targets as operator UAT never green (SC-5) | ✓ VERIFIED | Result table (`:11-37`) + register (`:130-136`) present; gated targets (native builds, Lighthouse, clean Node 24, Linux scaffold, live-device, true contention) listed as operator UAT at `:138-191`, none marked green. Integration claim cross-checks: 19 files / 88 `test(` definitions counted by verifier, matching the file. One stale count noted under Advisory (Functions 278 recorded at the 11-03 baseline `22b4992`; WR-01 later added one test — see below). |
| 13 | Every suite run in this environment passes with its observed count (SC-5) | ✓ VERIFIED | Verifier re-ran: `npm --prefix functions test` **279/279 exit 0**; `node --test scripts/test-firestore-rules.test.js` **18/18 exit 0**; `npm --prefix scripts/rules-harness test` **ALL 88 exit 0**; `adversarial-hardening` **7/7 exit 0** (own session); `hardening-repeat-call` **4/4 exit 0** (own session); `flutter analyze` **No issues found, exit 0**; `flutter test` **309/309, exit 0**. The remaining 17 integration files were not re-run by the verifier; they were run green in 11-03 (recorded in TEST-RESULTS) and the WR-01-touched `announcement.integration.test.js` was re-run green in the review-fix round. |

**Score:** 13/13 truths verified (0 present, behavior-unverified)

### Deferred Items

| # | Item | Addressed In | Evidence |
|---|------|-------------|----------|
| 1 | True concurrent-transaction contention exactly-once proof | End-of-phase operator UAT (A-11-05) | Unforceable in fake/emulator seams; boundary documented, operator residual with exact exercise described in TEST-RESULTS |
| 2 | Native builds, PWA audit/installability, clean Node 24, live-device Jitsi/push smoke, Linux scaffold bundle | End-of-phase operator UAT | Toolchain-gated; exact commands recorded, never green (Phases 1-10 precedent) |

### Required Artifacts

| Artifact | Expected | Status | Details |
| -------- | -------- | ------ | ------- |
| `functions/test/integration/adversarial-hardening.integration.test.js` | SC-1..SC-3 adversarial scenarios, own fresh session | ✓ VERIFIED | 7 named tests, substantive same-token sequences; re-ran 7/7 |
| `functions/test/integration/hardening-repeat-call.integration.test.js` | SC-4 sequential repeat-call exactly-once proofs | ✓ VERIFIED | 4 tests with scoped Admin-SDK counts; re-ran 4/4 |
| `scripts/test-firestore-rules.adversarial.test.js` | Rules-level denials incl. permission self-grant | ✓ VERIFIED | 88 checks; re-ran green |
| `functions/src/services/auditService.js` | IN-01 document-id orderBy, IN-03 millis cap, WR-02 date bounds | ✓ VERIFIED | `auditService.js:417` orderBy; `MAX_TIMESTAMP_MS`/`MIN_TIMESTAMP_MS` range check in `normalizeDateBound`; wired via `listAudit` |
| `functions/src/services/announcementService.js` | IN-01 mirror + millis cap | ✓ VERIFIED | `announcementService.js:489` orderBy; cap in `decodeAnnouncementCursor`; wired via `listAnnouncements` |
| `functions/test/audit-query.test.js` | Ordering/cursor/date-bound regressions | ✓ VERIFIED | Descending tie-break (c,b,a), oversized/at-max cursors, WR-02 oversized-date 422 cases; mutation bites (below) |
| `functions/test/announcement-service.test.js` | WR-01 ordering proof | ✓ VERIFIED | Fake records all orderings incl. `__name__`; tied-millis c→b→a test; mutation bites (below) |
| `functions/test/exam-close.test.js` | Forced-retry publish + close proofs | ✓ VERIFIED | `hookFires === 1` + store/notifier/audit assertions in both tests; close test also asserts the `Renamed concurrently` title (WR-03) |
| `functions/test/class-archive.test.js` | Archive claim forced-retry seam + proof | ✓ VERIFIED | `setRetryHook` seam in queued fake; `hookFires === 1` + one audit row + single-run multiset |
| `functions/test/class-reassign.test.js` | Reassign claim forced-retry seam + proof | ✓ VERIFIED | Same pattern; one `class.reassign` row, one push per teacher |
| `docs/BUILD.md` §10 | Quota estimate | ✓ VERIFIED | Status line, caveat, 16-row table, worked example (834 reads / 35 writes re-summed), binding constraint, guardrails |
| `docs/TEST-RESULTS.md` | Phase 11 run record + adversarial register | ✓ VERIFIED | Result table, SC-1..SC-5 register, operator-UAT section; see Advisory for the one stale count |

### Key Link Verification

| From | To | Via | Status | Details |
| ---- | --- | --- | ------ | ------- |
| `adversarial-hardening.integration.test.js` | `functions/src/middleware.js` | Same-token HTTP through `authorizePrivileged` fresh read + `requirePermission` | ✓ WIRED | 403 on next request proven end-to-end over HTTP in the emulator |
| `adversarial-hardening.integration.test.js` | `examService.js` / `meetingService.js` | Attempt-first gates; membership-before-cancelled ordering | ✓ WIRED | Holder graded / non-holder 404; outsider 403 / member 409 with no room fields |
| Rules harness | `firestore.rules` | Deny-all `audit_logs`, recipient-scoped `announcements`, `hasOnly(fcm_tokens)` users update | ✓ WIRED | 88/88 checks pass against the emulator |
| `auditService.js` / `announcementService.js` | Firestore query | Explicit `__name__` desc orderBy before pair `startAfter`; millis cap before `Timestamp` | ✓ WIRED | Page-2 + 422 proven over HTTP; unit fakes record orderings |
| WR-01 fix `36d4b22` | `announcement-service.test.js` | Fake records `__name__` ordering; tied pagination c→b→a | ✓ WIRED | **Mutation check by verifier:** deleting `.orderBy(FieldPath.documentId(), 'desc')` from `announcementService.js:489` → 2 fail / 16 pass; restored, tree clean |
| WR-02 fix `d29a690` | `auditService.js` `normalizeDateBound` | Range check → typed `INVALID_QUERY` 422 before `Timestamp.fromMillis` | ✓ WIRED | **Mutation check by verifier:** removing the range check → `audit-query.test.js` 1 fail / 12 pass; restored, 31/31 green across both cursor suites. Commit is an ancestor of HEAD |
| WR-03 fix `2ee815a` | `exam-close.test.js` / `permission-route.test.js` | `hookFires` counters asserted `=== 1`; close title observable only after discard+rerun | ✓ WIRED | All five forced-retry tests (publish, close, archive, reassign, permission) assert hook fired once. Commit is an ancestor of HEAD |
| IN-01 quota fix `8b0b84d` | `docs/BUILD.md` §10 | Class row 23 reads, everyone rate-limit read, sum ≈834, mix stated, footnote attached | ✓ WIRED | Verifier re-sum matches (834 / 35). Commit is an ancestor of HEAD |
| `docs/TEST-RESULTS.md` | Integration files | Register rows name exact per-file `emulators:exec` commands | ✓ WIRED | 19 files / 88 tests enumerated by verifier match the table |

Review-fix commits verified in HEAD: `36d4b22` (WR-01), `d29a690` (WR-02), `2ee815a` (WR-03), `8b0b84d` (IN-01) — each `git merge-base --is-ancestor <hash> HEAD` = yes at HEAD `2ff261c`.

### Data-Flow Trace (Level 4)

Not applicable as a rendering trace (testing/documentation phase); the equivalent check — that the integration proofs read outcomes from real emulator state rather than HTTP status alone — was performed per scenario: audit/event counts via Admin-SDK queries scoped by action+target/`request_id`/event-id (`hardening-repeat-call.integration.test.js:105-106,310`), submission document existence (`adversarial-hardening.integration.test.js:321-342`), document role after demote (`:246`), and parsed-body room-field absence (`:390-400`). All FLOWING.

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Functions unit suite (incl. all forced-retry proofs) | `npm --prefix functions test` | 279 tests, 279 pass, exit 0 | ✓ PASS |
| Root rules-source guards | `node --test scripts/test-firestore-rules.test.js` | 18/18 pass, exit 0 | ✓ PASS |
| Rules adversarial harness | `npm --prefix scripts/rules-harness test` | ALL 88 EMULATOR RULE CHECKS PASSED, exit 0 | ✓ PASS |
| SC-1..SC-3 adversarial scenarios | fresh `emulators:exec` — `adversarial-hardening.integration.test.js` | 7/7 pass, exit 0 | ✓ PASS |
| SC-4 repeat-call exactly-once | fresh `emulators:exec` — `hardening-repeat-call.integration.test.js` | 4/4 pass, exit 0 | ✓ PASS |
| Flutter analysis | `cd app && flutter analyze` | No issues found, exit 0 | ✓ PASS |
| Flutter tests | `cd app && flutter test` | +309 All tests passed, exit 0 | ✓ PASS |
| WR-01 proof bites (mutation) | remove `__name__` orderBy → `node --test functions/test/announcement-service.test.js` | 2 fail / 16 pass; restored clean | ✓ PASS |
| WR-02 proof bites (mutation) | remove date-range check → `node --test functions/test/audit-query.test.js` | 1 fail / 12 pass; restored, 31/31 across both cursor suites | ✓ PASS |

### Probe Execution

No `scripts/*/tests/probe-*.sh` probes are declared for this phase; the runnable evidence is the test suites above, each re-run by the verifier. Step 7c: SKIPPED (no probes declared).

### Requirements Coverage

Phase 11 directly owns no numbered requirement (release gate re-verifying all 20 v1.1 requirements, per ROADMAP). The TEST-RESULTS adversarial register maps SC-1..SC-5 to the 20 requirements (PERM-01..04, BHLF-01..04, CLAS-01..03, CANC-01..03, ANNC-01..03, AUDT-01..03); the verifier spot-re-ran the load-bearing proofs for PERM-01..03, CANC-01..03, AUDT-01..03, BHLF-02/04, CLAS-01/03, ANNC-01..03 surfaces named in the plan coverage. No orphaned requirements: REQUIREMENTS.md traceability maps all 20 to Phases 6-10, re-verified here.

| Requirement | Source Plan | Description | Status | Evidence |
| ----------- | ---------- | ----------- | ------ | -------- |
| PERM-01..04 | 11-01 | Permission grant/revoke + one-place state | ✓ SATISFIED (re-verified) | Same-token revoke denial + teachers list integration green |
| BHLF-01..04 | 11-02 (partial) | On-behalf actions + dual attribution | ✓ SATISFIED (re-verified) | On-behalf publish/cancel/close/unpublish in integration files; audit `on_behalf_of` asserted |
| CLAS-01..03 | 11-02 | Reassign/archive cascades | ✓ SATISFIED (re-verified) | Forced-retry + repeat-call archive/reassign proofs green |
| CANC-01..03 | 11-01 | Cancel/unpublish continuity | ✓ SATISFIED (re-verified) | Holder graded after close, non-holder 404, cancelled-join denials green |
| ANNC-01..03 | 11-01/11-02 | Audiences, delivery, rate-limit/audit | ✓ SATISFIED (re-verified) | Rules audience isolation 88/88; repeated `request_id` exactly-one green |
| AUDT-01..03 | 11-01 | Audit record/browse/immutability | ✓ SATISFIED (re-verified) | Page-2 tie-break, oversized-cursor/date 422, deny-all rules, scoped audit counts green |

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| — | — | No TODO/FIXME/TBD/XXX/HACK or placeholder stubs in phase-modified files (verifier grep clean; `PLACEHOLDER_*` config tokens in BUILD.md predate the phase and are the documented no-credentials contract) | ℹ️ Info | None |
| `docs/TEST-RESULTS.md` | 15, 98, 134-136 | Functions count recorded as 278 (the 11-03 run at baseline `22b4992`); WR-01 (`36d4b22`, after that recording) added one tied-pagination test, so HEAD runs 279 | ℹ️ Info | Record was accurate for its stated baseline and undercounts rather than overclaims; `11-REVIEW-FIX.md` records 279/279. Not a fake-green. Recommend a one-line count refresh opportunistically |
| `docs/TEST-RESULTS.md` | 70 | "Tests inject fake notifier/sender seams" misdescribes the integration suites (production notifier runs in-emulator; no send occurs because `fcm_tokens: []`). Already tracked as REVIEW IN-03, out of the critical_warning fix scope | ℹ️ Info | Outcome claim (no live FCM called) is correct; mechanism wording only. Tracked in 11-REVIEW.md |
| `functions/src/services/auditService.js`, `announcementService.js` | — | Cursor codec duplicated across both services (REVIEW IN-02): the divergence that produced IN-01/IN-03 historically | ℹ️ Info | Maintainability only; both copies currently correct and proven (WR-01/WR-02 mutations). Extraction deferred beyond this phase's scope |

No secrets found in phase files (only documented `fake-api-key`/`Passw0rd!` emulator fixtures and `demo-educonnect`). No hard-cap claim: BUILD §10 and §7 retain the BILLING.md caveat ("A $0 budget alert is NOT a spend cap … The only true stop is disabling billing") verbatim with cross-link.

### Human Verification Required

None blocking. The deferred operator-UAT items (true transaction contention under A-11-05; native builds, PWA audit, clean Node 24, live-device smoke) are recorded in the `deferred:` frontmatter per the Phases 1-10 precedent and the A-11-05 decision — they do not gate this phase's verdict.

### Gaps Summary

No gaps. Every roadmap success criterion SC-1..SC-5 is backed by a named runnable proof that the verifier re-ran (or, for the 17 pre-existing integration files, enumerated and cross-checked against the recorded 11-03 run), the four review fixes (WR-01 `36d4b22`, WR-02 `d29a690`, WR-03 `2ee815a`, IN-01 `8b0b84d`) are verified ancestors of HEAD with mutation-proven regression tests for WR-01/WR-02, the quota estimate's arithmetic re-sums exactly (834 reads / 35 writes per day on stated inputs, Firestore daily reads as binding constraint, caveat verbatim), and TEST-RESULTS records only run commands with gated targets honestly left as operator UAT. Residuals are documentation nits (one stale suite count, one wording line, cursor-codec duplication) tracked as Info in 11-REVIEW.md — none affects the release gate.

---

_Verified: 2026-12-14T12:54:33Z_
_Verifier: the agent (gsd-verifier)_
