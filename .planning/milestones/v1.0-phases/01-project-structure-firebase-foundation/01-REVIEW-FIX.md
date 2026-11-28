---
phase: 01-project-structure-firebase-foundation
fixed_at: 2026-11-24T10:48:31Z
review_path: .planning/phases/01-project-structure-firebase-foundation/01-REVIEW.md
iteration: 1
findings_in_scope: 3
fixed: 3
skipped: 0
status: all_fixed
---

# Phase 1: Code Review Fix Report

**Fixed at:** 2026-11-24T10:48:31Z
**Source review:** `.planning/phases/01-project-structure-firebase-foundation/01-REVIEW.md`
**Iteration:** 1
**Fix scope:** `critical_warning` (CR + WR; Info findings left untouched)

**Summary:**
- Findings in scope: 3 (CR-01, WR-01, WR-02 — the fix request listed "WR-01" twice; both warnings were addressed)
- Fixed: 3
- Skipped: 0

**Verification environment:** All syntax checks and tests ran in the **main checkout**
(`/home/oncehuman/Ashish/teaching_app`), not in an isolated worktree, per the orchestrator's
`SEQUENTIAL=true` / main-working-tree instruction. Commits were made with git hooks enabled
(no `--no-verify`).

## Fixed Issues

### CR-01: Submission `update` checks the post-image, allowing cross-user takeover

**Status:** fixed: requires human verification (authorization logic change)
**Files modified:** `firestore.rules`, `scripts/test-firestore-rules.test.js`
**Commit:** `c9d8458`
**Applied fix:** Split the combined `allow create, update` grant. `create` still checks
`ownsSubmission(request.resource)`; `update` now gates on `ownsSubmission(resource)` (ownership
of the **existing** document) **and** pins `request.resource.data.student_id ==
resource.data.student_id`, so a caller cannot reassign `student_id` to take over another
student's submission. The source-level guard test was strengthened to require the split form,
the existing-document ownership check, and the unchanged-`student_id` invariant, and to reject
the old `allow create, update` pattern.

**Verification:** Tier 1 re-read of both files; `node -c` on the test file passed;
`node --test scripts/test-firestore-rules.test.js` passed 6/6; full relevant Node suite passed
15/15 at this step. Human verification is still advised because rules syntax/structure checks
do not prove runtime authorization semantics — exercise the takeover scenario in the Firestore
emulator before Phase 5 finalization.

### WR-01: Deploy runtime pinned to Node 22 but lockfile resolves deps requiring Node >= 24.12.0

**Status:** fixed
**Files modified:** `functions/package.json`, `functions/package-lock.json`,
`functions/test/scaffold.test.js`, `functions/.npmrc` (**new file**), `docs/SETUP.md`
**Commit:** `b2b3118`
**Applied fix:** Chose the reviewer's recommended path — align everything on Node 24 (Gen 2):
- `engines.node` moved from `"22"` to `"24"` in both `functions/package.json` and the root
  package entry of `functions/package-lock.json` (the resolved `@firebase/database` 1.1.6 and
  `@firebase/database-compat` 2.1.8 already declare `node >= 24.12.0`).
- Added `functions/.npmrc` with `engine-strict=true` so future engine mismatches fail at install
  time instead of only warning.
- Updated the scaffold test's engine assertion to `'24'` and added a test asserting
  `.npmrc` contains `engine-strict=true`.
- Updated `docs/SETUP.md` prerequisites table and Functions-install section to Node 24, noting
  the `firebase-tools >= 14.26.0` requirement (pinned 15.37.0 already satisfies it).

**Verification:** JSON parse checks on both package manifests; `node -c` on the test file;
`.npmrc` content re-read; full Node suite passed 16/16.

**Notes / follow-up for the operator:**
- `docs/BILLING.md` was named in the review but contains **no Node runtime pin**, so no edit was
  needed there.
- `AGENTS.md` / `.planning/research/STACK.md` still describe Node 22 as the "safe default"
  (with Node 24 "acceptable"). They are planning/guidance docs and were left untouched to respect
  the "do not modify unrelated files" constraint; reconcile them if Node 24 becomes the locked
  project default.
- A true `npm install` under Node 24 to fully regenerate the lockfile could not be run in this
  environment (no Node 24 toolchain / registry access). The only project-owned engine field in
  the lockfile was updated by hand; transitive versions/integrity hashes were not altered.
  Confirm `npm --prefix functions install` is clean on a Node 24 host.
- Local Node here is v26.10.0; with `engine-strict=true`, installs must be run with Node 24.

### WR-02: `url_launcher: any` violates the exact-pin policy and is non-reproducible

**Status:** fixed
**Files modified:** `app/pubspec.yaml`
**Commit:** `2c70d97`
**Applied fix:** Removed the open-ended `url_launcher: any` dependency from the committed
manifest and replaced it with an explanatory comment deferring the dependency to Phase 4, where
it will be added with an exact verified version via `flutter pub add url_launcher`. This is the
reviewer's "omit until Phase 4 actually needs it" option: no Phase 1 Dart code imports
`package:url_launcher`, and no registry version was verified in Phase 1, so no version was
invented. The top-of-file `flutter pub add` re-resolve instruction was left unchanged.

**Verification:** Tier 1 re-read of `app/pubspec.yaml` confirmed the `any` pin is gone and the
remaining pins are intact; no Dart source imports `url_launcher`; full relevant Node suite still
passed 16/16. No YAML parser was available in this environment, so structural verification was
Tier 1 only (Tier 3 fallback).

## Skipped Issues

None. All in-scope findings were fixed and committed.

## Out of Scope (left in REVIEW.md for a later decision)

- IN-01 — `cloud_firestore` 7.2.0 vs documented 7.1.0 (Info)
- IN-02 — redundant double spread in `setClaims.js` (Info)
- IN-03 — wide-open CORS default in `functions/index.js` (Info)
- IN-04 — placeholder `compileSdkVersion 36` vs local-notifications floor of 37 (Info)
- Necessity findings: none were present (`necessity: 0`).

---

_Fixed: 2026-11-24T10:48:31Z_
_Fixer: the agent (gsd-code-fixer)_
_Iteration: 1_
