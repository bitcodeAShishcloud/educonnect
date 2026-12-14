---
phase: 11-hardening-adversarial-verification
fixed_at: 2026-12-14T12:45:25Z
review_path: /home/oncehuman/Ashish/teaching_app/.planning/phases/11-hardening-adversarial-verification/11-REVIEW.md
iteration: 1
findings_in_scope: 4
fixed: 4
skipped: 0
status: all_fixed
---

# Phase 11: Code Review Fix Report

**Fixed at:** 2026-12-14T12:45:25Z
**Source review:** /home/oncehuman/Ashish/teaching_app/.planning/phases/11-hardening-adversarial-verification/11-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 4 (WR-01, WR-02, WR-03 per `fix_scope: critical_warning`, plus IN-01 — docs-only arithmetic the spawn brief authorized if trivially in scope)
- Fixed: 4
- Skipped: 0

Scope notes: `IN-02` (cursor-codec extraction) and `IN-03` (TEST-RESULTS wording) were out of scope under `critical_warning` and the spawn brief, and remain open in REVIEW.md. All fixes were applied, verified, and committed on the main working tree (`workflow.use_worktrees: false`, sequential, normal commits with hooks, no `--no-verify`). This report is intentionally not committed.

## Fixed Issues

### WR-01: Announcement IN-01 mirror is unproven — fake discards the document-id orderBy

**Files modified:** `functions/test/announcement-service.test.js`
**Commit:** 36d4b22
**Applied fix:** The fake now records every ordering (including `__name__`) in `state.orderings` and in an exposed `queries` log, sorts by all orderings with the implicit `__name__` tie-break following the last direction (mirroring `audit-query.test.js`), and models the descending cursor tie-break (`doc.id < docId` for `desc`). The existing history test now asserts `recorded.orderings` deep-equals `[{created_at desc}, {__name__ desc}]` on page 2, and a new tied-millis test seeds ids `a`/`b`/`c` at the same millis with limit 1, asserting pages `c`, `b`, `a` each exactly once plus the same recorded-orderings assertion. Mutation proof: temporarily deleting `.orderBy(FieldPath.documentId(), 'desc')` from `announcementService.js:489` made both history tests fail (2 fail / 16 pass), and the line was restored unchanged.

### WR-02: Oversized audit `from`/`to` dates escape the IN-03 cap and return 500

**Files modified:** `functions/src/services/auditService.js`, `functions/test/audit-query.test.js`
**Commit:** d29a690
**Applied fix:** Added `MAX_TIMESTAMP_MS` (253402300799999) / `MIN_TIMESTAMP_MS` (-62135596800000) constants and a range check in `normalizeDateBound` so out-of-Timestamp-range dates throw typed `ApiError('INVALID_QUERY', 422)` before any `Timestamp.fromMillis` construction; `decodeCursor` now reuses `MAX_TIMESTAMP_MS` instead of the bare literal. The date-range test adds oversized (`+010000-…` on both `from` and `to`, `-010000-…`, year `0000-…`) rejections and exact-boundary acceptance (`0001-01-01` to `9999-12-31T23:59:59.999Z`). Mutation proof: removing the range check made the date-range test fail (1 fail / 12 pass); restoring it returned 13/13.

### WR-03: Two forced-retry tests never assert the retry fired

**Files modified:** `functions/test/exam-close.test.js`, `functions/test/permission-route.test.js`
**Commit:** 2ee815a
**Applied fix:** Both hooks now count fires (`hookFires`) and assert `hookFires === 1` ("attempt 0 must be discarded and the callback re-run once") before the exactly-one-audit assertions, matching the publish/archive/reassign proofs. The close test also asserts `fake.store.exams['exam-1'].title === 'Renamed concurrently'`, observable only if attempt 0 was discarded and the callback re-ran against the mutated store.

### IN-01: Quota worked example arithmetic is internally inconsistent

**Files modified:** `docs/BUILD.md`
**Commit:** 8b0b84d
**Applied fix:** Class-announcement row recounted as ~23 reads (2 class/rate-limit + 21 recipients) in the table, §10 prose, and worked line; everyone row now counts the unconditional rate-limit document read (1 aggregation + 1 read); example sum corrected to ≈834 reads/day (verified: 200+100+5+1+2+1+1+2+1+2+1+6+23+1+5+260+135+88 = 834) in both the sum sentence and the "what runs out first" paragraph; the aggregation total now states its assumed mix (1 everyone + 30 dashboard = 31, with all 5 estimates on the user/class 1-read path; an all-aggregation mix totals 36 aggregations and 5 fewer reads) and the `[^quota-agg]` footnote is attached inline. Conclusion unchanged (~1.7% of 50K reads/day).

## Verification

All gates ran in the main checkout (`/home/oncehuman/Ashish/teaching_app`; no worktree — `workflow.use_worktrees: false`), so results are reproducible from this tree:

- After each of WR-01/WR-02/WR-03: `npm --prefix functions test` — 279/279 pass (baseline 278/278 + 1 new WR-01 tied-pagination test), exit 0.
- Relevant emulator suites, each in its own fresh `emulators:exec` session (`--only auth,functions,firestore --project demo-educonnect`): `adversarial-hardening.integration.test.js` 7/7, `hardening-repeat-call.integration.test.js` 4/4, `announcement.integration.test.js` 7/7.
- Final re-run after IN-01: `npm --prefix functions test` — 279/279 pass.
- Per-finding Tier 1/Tier 2: modified sections re-read and `node --check` clean on every touched JS file; WR-01/WR-02 additionally mutation-proved as noted above.
- Flutter: no Dart file was touched (changed files: 5 JS under `functions/` + `docs/BUILD.md`), so `flutter analyze` / `flutter test` were not required and were not run; the 309/309 Dart baseline is unaffected.

---

_Fixed: 2026-12-14T12:45:25Z_
_Fixer: the agent (gsd-code-fixer)_
_Iteration: 1_
