# Phase 5 — UI Review

**Audited:** 2026-11-28
**Baseline:** `.planning/phases/05-rules-final-build-docs-tests/05-UI-SPEC.md` (status: approved — documentation-only contract)
**Screenshots:** not captured (documentation-only phase — no app UI surface; dev-server probe on ports 3000/5173/8080 all returned `000`)
**Interaction captures:** off (no `interaction_capture` config flag; no interactive surface added in this phase)

> Audit target: the three operator-facing documentation surfaces named in the task — `docs/BUILD.md`, `docs/TEST-RESULTS.md`, `docs/BILLING.md` — scored against the documentation-surface contract in `05-UI-SPEC.md`. The spec explicitly marks every app-UI state N/A (no new screen/widget/token), so Visuals, Color, Typography and Spacing are scored on documentation structure/readability plus the "no new token introduced" clause, not on widget rendering.

---

## Pillar Scores

| Pillar | Score | Key Finding |
|--------|-------|-------------|
| 1. Copywriting | 4/4 | All 11 mandatory honest-limitation strings present verbatim; no green-washing of gated targets. |
| 2. Visuals | 3/4 | Blank line at `BUILD.md:71` splits the six-target matrix into two tables — the second block loses its header row. |
| 3. Color | 4/4 | N/A-by-design; no new color and no hardcoded hex/rgb in any audited doc. |
| 4. Typography | 4/4 | N/A-by-design; Markdown heading hierarchy + monospace commands correct, no third weight/size. |
| 5. Spacing | 3/4 | Same blank-line-in-table defect breaks matrix layout; all other doc-layout spacing rules followed. |
| 6. Experience Design | 4/4 | Exemplary honest status reporting (exact exit codes, failed Linux recorded, UAT owners); one minor command-label mismatch. |

**Overall: 22/24**

---

## Top 3 Priority Fixes

1. **Six-target build matrix renders as two tables** (`docs/BUILD.md:71`) — the blank line between the Web row and the Android row terminates the GFM table; the remaining six rows render as a headerless block, so operators cannot map columns to values. **WARNING.** Fix: delete the blank line at line 71 so all seven rows form one table under the single header at lines 68–69 (or repeat the header row above line 72 if the separation is intentional).
2. **"built and tested here (Web and Linux)" conflicts with the recorded Linux failure** (`docs/BUILD.md:186`) — factually misleading to a scanning operator because `TEST-RESULTS.md:22` records Linux exit `1` with no bundle. **WARNING** (the wording is contract-prescribed, but the doc should not repeat it unqualified). Fix: rewrite to "targets with a recorded local result are Web (built) and Linux (attempted, failed on marker scaffold)" and keep the existing clarification.
3. **Matrix "Exact build command" for Web does not match the command actually verified** (`docs/BUILD.md:70`) — column says `flutter build web --release`, while the recorded pass used `flutter build web --no-wasm-dry-run`. **WARNING.** Fix: footnote the cell with the exact executed command or change the column to list both, so the "Verified here? Yes" claim is unambiguous on a single read.

---

## Detailed Findings

### Pillar 1: Copywriting (4/4)

Every documentation-surface copy requirement in `05-UI-SPEC.md:114-126` is present verbatim (Markdown emphasis preserved):

| Required surface | Evidence |
|---|---|
| Desktop minimum window (840×600 dp) | `BUILD.md:83` exact match |
| PWA installability (Install / Add to Home Screen; iOS Share → Add to Home Screen) | `BUILD.md:139` exact match |
| PWA audit (`npx lighthouse <url>` + no-undisclosed-pass) | `BUILD.md:143` exact match |
| No-hard-cap billing caveat (compact operator copy) | `BUILD.md:208` exact; source facts in `BILLING.md:8-25` |
| Blunt billing summary | `BUILD.md:212` and `BILLING.md:49` exact |
| Platform-limitation table (6 rows, video/push/caveat) | `BUILD.md:153-160` matches the contract table cell-for-cell |
| Zero-recording notice | `BUILD.md:164` (footnote 1) and `:170` |
| Moderator ceiling | `BUILD.md:165` (footnote 2) and `:174` |
| Teacher roster security contract | `BUILD.md:182` exact |
| Toolchain-gated UAT | `BUILD.md:178` exact; `TEST-RESULTS.md:136-138` |
| Honest test reporting | `BUILD.md:186` exact |
| Placeholder / no-credentials guarantee | `BUILD.md:218` exact |

Verified the placeholder claim rather than trusting it: `app/lib/firebase_options.dart:32-67` uses `PLACEHOLDER_*` for every API key/app ID/sender ID and `demo-educonnect` for every project ID; a credential scan of all three docs found no `AIza…` key, private-key block, or real API-key assignment. No generic CTA/empty/error labels exist because no in-app surface was added.

Minor caution (not scored down): the contract-mandated phrase `(Web and Linux)` at `BUILD.md:186` implies Linux was built, but Linux is recorded as a failed scaffold attempt. The same line immediately qualifies it, so the copy is honest on close reading — see Fix #2.

### Pillar 2: Visuals (3/4)

- **FAIL — broken matrix structure:** `BUILD.md:70` (Web row) is followed by an empty line at `:71`, then the Android/iOS/Linux/Windows/macOS rows at `:72-77`. In GitHub-flavored Markdown a blank line closes a table, so the contract's "six-target build matrix" renders as a one-row header table plus a six-row headerless paragraph. Focal scanning of the core build surface is degraded. This is the single concrete visual defect in the phase.
- **PASS — heading hierarchy and hierarchy cues:** fixed 8-section order confirmed at `BUILD.md:9,28,64,81,120,151,188,216`, with `##` sections and `###` sub-sections (`:32,46,56,87,104,112,122,133,137,141,162,168,172,176,180,184`); bold used for status and emphasis; tables used for the matrix, prerequisites, limitations and icons.
- **PASS — no new app visuals:** no new widget/route added, so there is no unpaired icon-only control or new focal element to audit. All Material 3 tokens are explicitly reused (`BUILD.md:3`).

### Pillar 3: Color (4/4)

- The contract marks this pillar reused-unchanged / no new surface (`05-UI-SPEC.md:84-95`). No hex literal, `rgb(` value, or color token appears in any audited doc; no new semantic color or accent usage is introduced. Compliant by absence, verified by scan.
- N/A-by-design: documentation files carry no color tokens, so the 60/30/10 distribution cannot be violated here. No Registry Safety flag applies (see note below).

### Pillar 4: Typography (4/4)

- No new type role or size introduced; docs rely on Markdown semantics: `#` title, `##` sections, `###` sub-sections, monospace backticks for commands, paths, env vars and placeholder tokens (`BUILD.md:34-36,49-60,89-100,145-147`; `TEST-RESULTS.md:26-30,57-59`).
- No third font weight or off-scale size is declared (no CSS/font-size rules exist in these Markdown files). Placeholders consistently take `PLACEHOLDER_*` form (`BUILD.md:135,220`). Compliant by absence, verified by scan.
- Minor observation (not scored down): `npx lighthouse <url>` uses `<url>` rather than `{placeholder}`/`PLACEHOLDER_*`; it is a shell argument placeholder, not a credential placeholder, so the contract's guarantee is unaffected.

### Pillar 5: Spacing (3/4)

- **FAIL — blank line inside a table:** `BUILD.md:71` violates the doc-layout rule that blank lines separate *sections*, not rows of a table (`05-UI-SPEC.md:65`). Root cause is the same as Pillar 2 Fix #1; it is counted in both pillars because it breaks both the visual hierarchy and the layout contract.
- **PASS — command fencing:** every shell command in `BUILD.md` stands alone in a fenced block with a target comment (`:34-36,40-42,48-54,58-60,89-91,95-100,106-108,114-116,145-147`); no multi-command inline prose. `TEST-RESULTS.md` splits the long emulator command with `\` continuations (`:27-29`) so it does not horizontally scroll.
- **PASS — section separation:** blank lines between all sections; tables used for both the build matrix and platform-limitation surfaces as required.

### Pillar 6: Experience Design (4/4)

This pillar maps to documentation state coverage: honesty of verification status, error/limitation disclosure, and gated-target handling (`05-UI-SPEC.md:160-175`).

- **PASS — honest result recording:** `TEST-RESULTS.md:11-22` records exact exit codes for every command actually run, including the Linux failure (`exit 1`, "NOT BUILT", no bundle) at `:22` and its root-cause analysis at `:128-134`. Nothing is reported green that was not run.
- **PASS — gated targets never green:** `BUILD.md:68-79` labels Android/iOS/Windows/macOS as "toolchain-gated UAT" with named owners; Web pass is explicitly scoped to build emission only, not installability or push (`BUILD.md:44`, `:93`).
- **PASS — limitation/error states covered:** PWA audit marked operator UAT with no false pass (`BUILD.md:141-149`); Lighthouse PWA-category deprecation disclosed (`:149`); toolchain-gated UAT, zero-recording, moderator ceiling and roster-security disclosures all present (`:162-186`); cross-links to `TEST-RESULTS.md` and `BILLING.md` resolve.
- **PASS — no destructive in-app action:** "disabling billing" is documented as a last-resort operator action only (`BILLING.md:24-25`), matching the contract's N/A classification.
- Minor caution (not scored down): the Web matrix cell's command label mismatch (Fix #3) requires a second read to reconcile with the verified command.

---

## Files Audited

- `.planning/phases/05-rules-final-build-docs-tests/05-UI-SPEC.md` (design contract, approved)
- `docs/BUILD.md` (6-section operator build guide — primary build-doc surface)
- `docs/TEST-RESULTS.md` (command/result evidence log)
- `docs/BILLING.md` (operator cost-truth source)
- Spot-checked for claim validation only: `app/lib/firebase_options.dart` (placeholder guarantee)

Registry audit: skipped — `components.json` absent (shadcn not initialized); UI-SPEC declares no third-party registries, so no Registry Safety section applies. No source files were modified and no commit was made.
