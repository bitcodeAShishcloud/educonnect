---
phase: 11-hardening-adversarial-verification
reviewed: 2026-12-14T12:35:54Z
depth: standard
files_reviewed: 14
files_reviewed_list:
  - functions/src/services/announcementService.js
  - functions/src/services/auditService.js
  - functions/test/announcement-service.test.js
  - functions/test/audit-query.test.js
  - functions/test/auditService.test.js
  - functions/test/class-archive.test.js
  - functions/test/class-reassign.test.js
  - functions/test/exam-close.test.js
  - functions/test/integration/adversarial-hardening.integration.test.js
  - functions/test/integration/hardening-repeat-call.integration.test.js
  - functions/test/permission-route.test.js
  - scripts/test-firestore-rules.adversarial.test.js
  - docs/BUILD.md
  - docs/TEST-RESULTS.md
findings:
  critical: 0
  warning: 3
  info: 3
  total: 6
  necessity: 0
status: issues_found
---

# Phase 11: Code Review Report

**Reviewed:** 2026-12-14T12:35:54Z
**Depth:** standard
**Files Reviewed:** 14
**Status:** issues_found

## Summary

Reviewed the IN-01/IN-03 cursor fixes, the adversarial and repeat-call integration suites, the forced-retry unit proofs, the Firestore-rules adversarial harness, and the BUILD/TEST-RESULTS honesty claims. The production cursor code itself is correct: both `listAudit` (`auditService.js:412`) and `listAnnouncements` (`announcementService.js:489`) add the explicit `.orderBy(FieldPath.documentId(), 'desc')` before `startAfter(Timestamp.fromMillis(millis), docId)`, and both decoders cap millis at `253402300799999` with a typed 422 before any `Timestamp` construction (`auditService.js:336`, `announcementService.js:414`). The adversarial scenarios assert real denials (same pre-revoke token string reused verbatim, `403 PERMISSION_REQUIRED`; `401 TOKEN_STALE` vs `200 /auth/me`; attempt-holder graded vs non-holder `404` with no submission document; outsider `403` / member `409 MEETING_CANCELLED` with no room keys). Counts in TEST-RESULTS cross-check: I re-ran `npm --prefix functions test` (278 pass, exit 0) and `node --test scripts/test-firestore-rules.test.js` (18 pass, exit 0) during this review, counted 88 `test(` definitions across the 19 integration files matching the table row-for-row, and counted 88 `check(...)` invocations in the rules harness. No real credentials appear in the scoped tests (only the documented Auth-emulator `fake-api-key`/`Passw0rd!` synthetic account password and `demo-educonnect`).

The defects below are therefore narrow but real: the announcement half of IN-01 has no test proof (its fake discards the very ordering the fix adds), the same oversized-value bug class fixed for cursors survives in the audit `from`/`to` date bounds and returns a 500, two named forced-retry tests never assert the retry fired, and the quota worked example has small internal arithmetic inconsistencies. Necessity review was performed per the standard-depth rubric; no necessity findings are claimed (`necessity: 0`) — the cursor guards sit on a trust boundary and the duplicated codec has two live instantiations, so neither qualifies.

## Narrative Findings (AI reviewer)

## Warnings

### WR-01: Announcement IN-01 mirror is unproven — fake discards the document-id orderBy and models the wrong tie direction

**File:** `functions/test/announcement-service.test.js:100-109` (also `:62-81`, `:801-832`)
**Issue:** Production `listAnnouncements` is correct by inspection (`announcementService.js:488-490` mirrors `auditService.js:411-413`), but no scoped test would catch its regression. The fake's `orderBy` explicitly ignores `__name__` (`if (String(field) !== '__name__') state.orderBy = ...`, line 103) and records no orderings, its sort always breaks ties by ascending id (line 68), and its `startAfter` filter for `desc` keeps `doc.id > docId` (lines 76-77) — the ascending-tie model, inverted from the descending `__name__` semantics the fix relies on. The only history pagination test seeds distinct millis (1000..5000), so the tie path never executes; the integration suite proves page-2 tie ordering only for audit logs, and the announcement oversized-cursor probe (422) throws in the decoder before any query is built. Deleting `.orderBy(FieldPath.documentId(), 'desc')` from `announcementService.js:489` — the exact IN-01 defect — leaves every scoped test green, and the failure would surface only in production as the SDK cursor-arity rejection on page 2. The audit side does this properly (`audit-query.test.js:310-314` asserts the recorded orderings; `:318-338` paginates tied timestamps), so the pattern to copy exists in the same suite.
**Fix:** Make the announcement fake record all orderings (including `__name__`), model the descending tie-break (`doc.id < docId` after the cursor for `desc`), assert `recorded.orderings` deep-equals `[{created_at desc}, {__name__ desc}]` when a cursor is supplied, and add a tied-millis pagination test (e.g. ids `a`,`b`,`c` at the same millis, limit 1 → pages `c`, `b`, `a`, each exactly once), mirroring `audit-query.test.js:318-338`.

### WR-02: Oversized audit `from`/`to` dates escape the IN-03 cap and return 500, not typed 422

**File:** `functions/src/services/auditService.js:286-296`
**Issue:** `normalizeDateBound` checks only `Number.isFinite(millis)` before `Timestamp.fromMillis(millis)`. A crafted admin query such as `GET /admin/audit?from=%2B010000-01-01T00%3A00%3A00.000Z` parses to `253402300800000` (one past the Timestamp maximum), and `Timestamp.fromMillis` throws a bare `Error` ("Value for argument \"seconds\" must be within [-62135596800, 253402300799]…"). I reproduced this against `listAudit` directly: it rejects with a non-`ApiError` (no `status`/`code`), so `errorHandler` (`middleware.js:208-213`) maps it to `500 INTERNAL` — precisely the hostile-input-becomes-500 failure IN-03 fixed for cursors (`auditService.js:336-338`), left open in the sibling input on the same endpoint. The route passes `req.query.from/to` raw into `listAudit` (`adminRoutes.js:634-643`); the existing date tests cover NaN dates and reversed ranges but never an out-of-Timestamp-range year.
**Fix:**
```js
const MAX_TIMESTAMP_MS = 253402300799999;
const MIN_TIMESTAMP_MS = -62135596800000;
const millis = Date.parse(value);
if (!Number.isFinite(millis) || millis > MAX_TIMESTAMP_MS || millis < MIN_TIMESTAMP_MS) {
  throw new ApiError('INVALID_QUERY', 422, `${name} must be an ISO date`);
}
return Timestamp.fromMillis(millis);
```
Add a case to the date-range test in `audit-query.test.js`: `from: '+010000-01-01T00:00:00.000Z'` rejects `INVALID_QUERY` 422.

### WR-03: Two forced-retry tests never assert the retry fired

**File:** `functions/test/exam-close.test.js:426-436` and `functions/test/permission-route.test.js:340-342`
**Issue:** The exam-close test titled "a forced transaction retry still commits exactly one close audit entry" arms a hook that renames the exam title, then asserts only `status === 'closed'` and one audit row. It never counts hook fires and never asserts the renamed title, so the test passes identically if the `setRetryHook` seam silently stops discarding attempt 0 — the callback may run exactly once and the "exactly one" claim is unproven for close. The permission-route test ("writes exactly one audit entry even when the transaction callback retries", line 340) arms an empty hook `fake.setRetryHook(() => {})` with no fire counter at all; one audit row is also the single-attempt outcome, so a broken seam is invisible. The publish/archive/reassign proofs in the same files do this correctly (`exam-close.test.js:262`, `class-archive.test.js:951`, `class-reassign.test.js:669` each assert `hookFires === 1`); SC-4 in TEST-RESULTS correctly claims only those three transitions, but these two test names assert a retry proof they do not contain.
**Fix:** Add a fire counter to both hooks and assert it fired exactly once before the exactly-one assertions; in the close test also assert `fake.store.exams['exam-1'].title === 'Renamed concurrently'` (observable only if attempt 0 was discarded and the callback re-ran against the mutated store).

## Info

### IN-01: Quota worked example arithmetic is internally inconsistent (conclusion unaffected)

**File:** `docs/BUILD.md:256-257` (worked lines `:284-285`, sum `:292`, footnote `:304`)
**Issue:** Three small inconsistencies in §10. (1) The class-announcement row states components "Class + rate-limit reads; delivery re-reads 1 user document per recipient (20 students + teacher)" — that is 2 + 21 = **23** reads (class read `announcementService.js:156`, rate-limit read `:223`, per-recipient gets `notificationService.js:373`), but the headline, the worked line (`:284`), and §10 prose (`:266`) all say ~22. (2) The everyone row counts only "1 aggregation" reads, omitting the rate-limit document read inside the send transaction (`announcementService.js:222-223`, unconditional in `assertWithinRateLimit`) — the one-user row does count its rate-limit read, so the omission is inconsistent within the same table. Corrected, the example sum is ≈834 reads/day, not 832. (3) The sum sentence attributes "31 `count()` aggregations from the everyone/estimate/dashboard lines" (1 + 30), which silently assumes all 5 estimates are reads, while the estimate row (`:286`) allows aggregations — under an all-aggregation mix the figure is 36, and the estimate audience mix is never stated. The `[^quota-agg]` footnote at line 304 is also orphaned: it is defined but referenced nowhere inline. None of this changes the conclusion (≈834 vs 50K reads/day is still ~1.7%; the estimate-not-a-measurement status line at `:239` and the verbatim caveat are intact), but §10's contract is that "every total shows its multiplication."
**Fix:** Recount the class row as 23 reads (or name the component actually excluded), add the everyone rate-limit read to the reads column and the sum (≈834), state the assumed estimate audience mix beside the aggregation total, and attach `[^quota-agg]` to the aggregation sentence at `:292` (or delete the definition).

### IN-02: Cursor codec duplicated across both services — the divergence that caused IN-01/IN-03

**File:** `functions/src/services/auditService.js:262-348` and `functions/src/services/announcementService.js:378-426`
**Issue:** `encodeCursor`/`decodeCursor`, `toIsoString`, and near-identical limit normalization exist verbatim in both services (including the same `253402300799999` cap literal and 512-char cursor cap). IN-01 (missing `__name__` orderBy) and IN-03 (missing millis cap) each had to be fixed twice, once per copy; WR-01 shows the copies' tests have already diverged in what they prove. This is a maintainability defect, not a necessity finding: both instantiations are live and the cursor is trust-boundary input, so a shared helper is still warranted.
**Fix:** Extract one `cursor` helper (encode/decode with the shared cap, `toIsoString`, limit normalization parameterized by default/max) and consume it from both services, so the next cursor fix lands once.

### IN-03: TEST-RESULTS misdescribes how integration suites avoid live FCM

**File:** `docs/TEST-RESULTS.md:70`
**Issue:** The integration-run notes state "Tests inject fake notifier/sender seams; no live FCM endpoint was called." Injection is true of the unit suites, but the integration suites run the production `notificationService` inside the functions emulator (real `app.js` routers/services, no seam injection); no FCM send occurs because seeded users carry `fcm_tokens: []`, which short-circuits the token loop in `notify()` (`notificationService.js:279-281`) while `persistDesktopEvent` still writes the event documents the suites count. The integration file's own header states this boundary accurately (`hardening-repeat-call.integration.test.js:14-16`); the results note contradicts it. The outcome claim (no live endpoint called) is correct; the mechanism recorded for it is not.
**Fix:** Reword line 70 to distinguish the suites, e.g.: "Unit tests inject fake notifier/sender seams. Integration suites run the production notifier against the emulator with empty `fcm_tokens` lists, so no live FCM endpoint is called and notification evidence is the persisted `notification_events` documents."

---

_Reviewed: 2026-12-14T12:35:54Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
