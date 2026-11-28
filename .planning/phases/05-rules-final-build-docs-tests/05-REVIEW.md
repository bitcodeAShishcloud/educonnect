---
phase: 05-rules-final-build-docs-tests
reviewed: 2026-11-28T06:39:42Z
depth: standard
files_reviewed: 6
files_reviewed_list:
  - docs/BUILD.md
  - docs/TEST-RESULTS.md
  - scripts/test-firestore-rules.adversarial.test.js
  - scripts/test-firestore-rules.test.js
  - firestore.rules
  - scripts/rules-harness/package.json
findings:
  critical: 0
  warning: 2
  info: 1
  total: 3
  necessity: 0
status: issues_found
---

# Phase 05: Code Review Report

**Reviewed:** 2026-11-28T06:39:42Z
**Depth:** standard
**Files Reviewed:** 6
**Status:** issues_found

## Summary

Reviewed the six Phase 5 source files (final `firestore.rules`, the source-level structural guard, the credential-free adversarial emulator harness, its harness manifest, and the two documentation deliverables) against the phase plans and the live codebase.

Positive verification performed during review:

- `firestore.rules` is genuinely fail-closed: no catch-all `match /{document=**}`, no unconditional `allow ... if true`, no write path gated only on `signedIn()` (verified: catch-all/`if true` count = 0; exactly one `allow read: if signedIn()` — the recipient-scoped `notification_events` read). `users`, `classes`, `meetings`, `exams`, `submissions`, `exam_drafts`, `notification_events` all carry explicit deny/owner/membership conditions. The `classes` read condition names both `teacher_id` and `student_ids` with no `signedIn()` prefix.
- The membership query shapes in the rules match the real client calls (`app/lib/features/teacher/roster_screen.dart:63` `where('teacher_id', isEqualTo: uid)`; `app/lib/features/student/home_screen.dart:140` `where('student_ids', arrayContains: uid)`; `app/lib/core/notifications/local_platform.dart:129` `where('recipient_uids', arrayContains: uid)`).
- The adversarial harness is credential-free (demo-educonnect, `127.0.0.1:8080`, fictional fixture UIDs, role claims from `authenticatedContext`, no credential path). I re-ran the exact plan command: **all 16 checks PASS, exit 0**. I also confirmed a legitimate FCM-token update on `users/{uid}` succeeds (the `evaluation error` line in the harness log for the malicious role-write case is a benign deny artifact, not a broken client path). The 16 `check(...)` calls cover the malicious-student matrix required by the plan.
- Reported green test counts reproduce: root Node suite 15/15 and Functions unit suite 56/56, both exit 0. `firebase-tools@15.37.0`, Flutter 3.50.1 / Dart 3.14.0, OpenJDK 27 in TEST-RESULTS.md match the environment; `--no-wasm-dry-run` is a valid, genuinely non-default flag in Flutter 3.50.1 (`web_options.dart:150-152` `defaultsTo: true`).
- Docs do not claim unrun builds as green (Web is the only "Verified here? Yes" target, backed by a recorded exit 0; Linux is explicitly a failed attempt; Android/iOS/Windows/macOS are toolchain-gated UAT) and do not claim a hard $0 spend cap. Facts 1, 2 and 4 and the blunt summary line are verbatim from `docs/BILLING.md`.

Two WARNING-level honesty/accuracy defects and one INFO-level traceability gap were found; no Critical issues. Necessity was assessed at standard depth per the rubric (`necessity-review.md` was read); no necessity findings were identified (`necessity: 0`).

## Narrative Findings (AI reviewer)

## Warnings

### WR-01: False "verbatim" attribution — compact cost copy is not in BILLING.md

**File:** `docs/BUILD.md:206-208` (context `docs/BUILD.md:190`, `docs/BILLING.md:6-49`)

**Issue:** Section 7 opens by asserting the operator cost truth "is reproduced verbatim here — it is not softened or paraphrased" (line 190) and reproduces facts 1, 2, 4 and the blunt summary genuinely verbatim from `docs/BILLING.md`. Line 206 then says "From the same document, the compact operator copy retained verbatim" — "the same document" being `docs/BILLING.md`. The paragraph quoted at line 208 ("A **$0 budget alert is NOT a spend cap** — it only notifies. The Cloud Run functions spend cap and budget alerts are Preview and can be delayed; ... keep emulator-first development.") does **not** appear in `docs/BILLING.md` (verified by grep: no "compact operator", "only notifies", or "Configure the cap below" text there). It is the approved copy from `.planning/phases/05-rules-final-build-docs-tests/05-UI-SPEC.md:119`. The content is honest, but the provenance claim is false in a document whose stated contract is verbatim reproduction — an operator following the cross-link to BILLING.md will not find the quoted text.

**Fix:** Correct the attribution rather than the cost copy, e.g.:

```markdown
From the approved build-doc copy contract (`.planning/phases/05-rules-final-build-docs-tests/05-UI-SPEC.md`), the compact operator statement retained verbatim:
```

Alternatively delete lines 206-208 entirely: the verbatim facts and blunt summary immediately above already carry the full no-hard-cap truth.

### WR-02: Stated desktop minimum (840×600) contradicts the GTK hint values (600×480)

**File:** `docs/BUILD.md:83` vs `docs/BUILD.md:93-102`

**Issue:** Line 83 states "Desktop builds require a minimum window of **840×600 dp**. Below 840dp width the navigation rail and multi-pane layout cannot fit". The GTK snippet an operator is told to copy into `linux/runner/my_application.cc` at lines 96-99 sets `hints.min_width = 600; hints.min_height = 480;`, permitting a window down to 600×480 — a width at which the same document says the layout cannot fit. Line 102 calls 600/480 "an assumed starting point aligned to `kCompactBreakpoint = 600`" but never reconciles it with the stated 840×600 requirement. An operator who follows the snippet sets a minimum that violates the documented contract; the two statements cannot both be true.

**Fix:** Make the native hint match the stated requirement, or explicitly reconcile them. Concrete fix for the first option:

```cpp
GdkGeometry hints;
hints.min_width  = 840;
hints.min_height = 600;
gtk_window_set_geometry_hints(GTK_WINDOW(window), nullptr, &hints, GDK_HINT_MIN_SIZE);
```

If 600×480 is genuinely intended, change line 83 to state that as the enforced minimum and explain that the shell falls back to the compact layout below 840dp (`adaptive_shell.dart:41-42`) instead of claiming the layout "cannot fit".

## Info

### IN-01: Adversarial rules harness green run is absent from the canonical results file

**File:** `docs/TEST-RESULTS.md:7,50-60`; `docs/BUILD.md:5`

**Issue:** `docs/BUILD.md:5` declares `docs/TEST-RESULTS.md` "the sole source of truth for verification status". The credential-free adversarial harness (`scripts/test-firestore-rules.adversarial.test.js`) is the only dynamic proof that the finalized fail-closed rules and both membership query shapes work, yet its green result is recorded only in the planning artifact `.planning/phases/05-rules-final-build-docs-tests/05-01-SUMMARY.md:73` ("ALL 16 EMULATOR RULE CHECKS PASSED", exit 0) and is missing from TEST-RESULTS.md entirely. During this review I re-ran the exact plan command and confirmed 16/16 PASS, exit 0, so this is a traceability/completeness gap, **not** a false pass. A reader relying on the designated source of truth would conclude the rules contract was never dynamically verified.

**Fix:** Add a row to the Result table in `docs/TEST-RESULTS.md` recording the exact command and result, matching the 05-01 summary, e.g.:

```markdown
| `export NODE_PATH=/tmp/opencode/gsd-rules-test/node_modules; npx --yes firebase-tools@15.37.0 emulators:exec --only firestore --project demo-educonnect -- "node scripts/test-firestore-rules.adversarial.test.js"` | Firestore rules — credential-free adversarial harness | PASS — 16 checks, 16 pass, 0 fail; both shipped query shapes assertSucceeds, unfiltered list and malicious-student cases assertFails | 0 |
```

---

_Reviewed: 2026-11-28T06:39:42Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
