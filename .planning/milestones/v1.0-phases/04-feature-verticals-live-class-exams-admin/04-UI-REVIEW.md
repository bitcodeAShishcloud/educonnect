# Phase 4 — UI Review

**Audited:** 2026-11-28
**Baseline:** `04-UI-SPEC.md` (approved 2026-11-27) — design contract + UI Considerations state table
**Screenshots:** not captured (no dev server on localhost:3000, 5173 or 8080 — code-only audit)
**Interaction captures:** off (workflow.ui_interaction_capture is false)
**Registry safety:** N/A — Flutter project, no `components.json`; UI-SPEC declares no third-party registries (not a shadcn audit).

> Audit method: full source read of all 19 screens under `app/lib/features/{admin,teacher,student,video}`, the three `app/lib/core/routing` files, the four shared widgets and `app/lib/core/theme/app_theme.dart`, plus quantitative grep of literal colors, font sizes/weights, text-theme roles, spacing values, CTAs, gaps and hit regions. All findings are code-derived; no visual state was captured, so "held-out" backstop states are marked unverified rather than passed.

---

## Pillar Scores

| Pillar | Score | Key Finding |
|--------|-------|-------------|
| 1. Copywriting | 2/4 | All CTA/error/dialog strings are verbatim, but the canonical "Nothing here yet" heading is absent from nearly every empty state and the "already submitted" screen promises a result it never renders. |
| 2. Visuals | 2/4 | Status chips are text-only (contract requires text + Material icon); empty states lose their icon/heading structure; several screens show two competing accent-filled buttons. |
| 3. Color | 2/4 | Correct palette values, but destructive is misused on the delete trigger icons and colors are hardcoded around the theme; a white scrim/black overlay introduce values outside the declared palette. |
| 4. Typography | 2/4 | `headlineSmall` (7 sites) and `bodyMedium` (5 sites) are not mapped in `AppTheme`, so titles render 24/400 and body copy 14/400 — outside the declared type scale. |
| 5. Spacing | 2/4 | No 16px gaps between list rows on any surface; ~24 of 30 `TextButton`s keep the 40dp default, below the 48dp minimum hit region. |
| 6. Experience Design | 2/4 | Broad state coverage, but "Leave meeting" has no confirmation, and exam terminal states are text-only dead-ends with no Retry/next-step. |

**Overall: 12/24** — all six pillars are WARNING (no score-1 pillar; no defect fully blocks task completion because platform back navigation exists). Contract partially met: the implementation is architecturally careful and copy-accurate, but systematic visual/type/spacing deviations keep every pillar below "Good".

---

## Top 3 Priority Fixes

1. **Exam attempt terminal states are dead-ends and the "already submitted" copy lies** — `exam_attempt_screen.dart:501-526` renders only a centered `Text` for `outsideWindow`, `forbidden`, `alreadySubmitted` and `error`; there is no Retry, no back action and no result, yet `kAlreadySubmittedCopy` (`:29-30`) says "Your result is shown below." Students who hit any terminal state cannot proceed in-app and are told to look at a result that does not exist. **Fix:** add a `Retry`/`Back to exams` action (48dp) to each terminal branch and either render the grade summary for `alreadySubmitted` or correct the copy to "You've already submitted this exam." Also give the generic error branch a Retry, per contract line 124.
2. **Screen titles and body copy render outside the declared type scale** — `textTheme.headlineSmall` is used for every screen title (users:339, classes:396, products:293, roster:114, meetings:307, exam_builder:670, results:150) and `textTheme.bodyMedium` for empty/error bodies (roster:105, meetings:341, exam_builder:707, results:156, results:204). Neither role is defined in `AppTheme.theme.textTheme` (`app_theme.dart:38-59`, only `bodyLarge`, `labelLarge`, `titleLarge`, `displaySmall`), so they fall back to Material 3 defaults — 24px/400 and 14px/400 — violating Heading 20/600 and Body 16/400 and the rule "No size outside this table". **Fix:** switch the 7 title sites to `textTheme.titleLarge` and the 5 body sites to `textTheme.bodyLarge`.
3. **Secondary buttons miss 48dp targets and list rows miss the 16px gap** — 30 `TextButton`s are declared but only 6 set `minimumSize: Size(48,48)`; the rest (Retry, Create Account, Assign Product, End class, Add option/question, Discard, View Results, Back to exams, View Results CTA) render at the Material 3 default 40dp height. Separately, `users_screen.dart:376-381` uses bare `ListTile`s, `classes_screen.dart:430-434`, `products_screen.dart:326-329`, `meetings_screen.dart:344-346`, `results_screen.dart:214` and `exam_builder_screen.dart:710` build `Column`s of cards with no inter-row spacing, and student home uses 8px (`home_screen.dart:389-392`) where the contract specifies 16px. **Fix:** set `TextButtonThemeData(minimumSize: Size(48,48))` in `AppTheme` and add `SizedBox(height: 16)` (or `ListView.separated`) between every list row.

---

## Detailed Findings

### Pillar 1: Copywriting (2/4)

**Passing evidence.** Declared CTAs are exact: "Schedule Meeting" (`meetings_screen.dart:240`), "Create Exam"/"Publish Exam" (`exam_builder_screen.dart:542,548,592`), "View Results" (`:653`), "Join Class"/"Start Exam" (`home_screen.dart:305,332`), "Submit Exam" (`exam_attempt_screen.dart:597`), "Create Account"/"Create Class"/"Assign Product" (users:280, classes:295, products:239). All surface-specific empty bodies and the canonical error copy are verbatim constants (e.g. `users_screen.dart:17-22`, `roster_screen.dart:12-15`, `home_screen.dart:27-35`). The three destructive dialogs name target and consequence correctly (users:189-191, classes:203-205, products:154-157) and both persistent Jitsi notices are present (`jitsi_iframe_platform.dart:21-24`, `jitsi_meeting_room.dart:151-153`).

**Findings.**
- **Missing empty-state heading (all surfaces).** Contract line 106: "use the canonical heading above with these bodies; each pairs with its surface CTA". The canonical heading `kEmptyStateHeading = 'Nothing here yet'` (`empty_state.dart:6`) is only rendered by the shared `EmptyState` widget (which no Phase 4 screen uses) and by `results_screen.dart:194-200`. Every other empty state renders body text alone: `users_screen.dart:363-374`, `classes_screen.dart:417-428`, `products_screen.dart:314-325`, `roster_screen.dart:98-109`, `meetings_screen.dart:337-343`, `exam_builder_screen.dart:703-709`, `home_screen.dart:382-387`, `exam_attempt_screen.dart:501-526`. **WARNING.**
- **"Result is shown below" never renders.** `kAlreadySubmittedCopy` (`exam_attempt_screen.dart:29-30`) is displayed at `:518` inside a branch that mounts no `ResultScreen` — the student is told about a result that is absent. **WARNING — user-facing misleading copy.**
- **No Retry / next-step on exam terminal states.** `:501-526` has no action of any kind, contradicting contract lines 120-130 ("with Retry or next-step where applicable"). The generic submit-failure branch also uses `kOfflineSaveCopy` with no action (`:378-385`). **WARNING.**
- **Uncontracted fallback copy.** `outsideWindowText` returns "This exam isn't available right now. Check the exam schedule and try again." (`exam_attempt_screen.dart:74`) — not one of the contract strings. **WARNING (minor).**
- **Confirm-button label mismatch.** Contract line 134 requires Confirm / Cancel; delete account (`users_screen.dart:200`) and delete class (`classes_screen.dart:214`) label the destructive button "Delete". Only `products_screen.dart:166` uses "Confirm". **WARNING (minor).**

### Pillar 2: Visuals (2/4)

**Passing evidence.** Clear focal points via a heading + single form Card on each dashboard surface; icon-only controls carry accessible names — delete buttons use `tooltip` (`users_screen.dart:322`, `classes_screen.dart:337`, `products_screen.dart:277`), Jitsi control buttons use `tooltip` + 48dp constraints (`jitsi_meeting_room.dart:195-203`), nav glyphs use `Semantics` + `Tooltip` (`adaptive_shell.dart:66-81`) and the sign-out AppBar action uses both (`:171-181`). Status is never colored green/amber/red — the no-new-semantic-colors rule is respected.

**Findings.**
- **Status chips lack the required Material icon.** Contract line 79: status is "text label + Material icon on a #E8F0FE chip". All seven chips are text-only: `classes_screen.dart:303-306` (Unassigned), `meetings_screen.dart:267-270`, `exam_builder_screen.dart:582-585,630-633`, `results_screen.dart:127-130`, `student/result_screen.dart:45-48`. **WARNING.**
- **Empty states lose visual hierarchy.** The reusable `EmptyState` widget (`empty_state.dart:10-40`) supplies an inbox icon, "Nothing here yet" heading and body, but no Phase 4 screen uses it; the surfaces render bare `Text`, leaving no icon/heading focal point (sites listed in Pillar 1). **WARNING.**
- **Competing accent-filled buttons.** Contract line 93: each surface has one accent-filled CTA; all other actions are text/tonal. `meetings_screen.dart` shows "Schedule Meeting" FilledButton (`:237-241`) and "Start class" FilledButton (`:279-283`) together; `exam_builder_screen.dart:539-549` shows "Create Exam" and "Publish Exam" as two simultaneous FilledButtons; student home renders a FilledButton per meeting/exam row (`home_screen.dart:301-306,328-333`). **WARNING.**
- Backstop states (long-text clamping, "Show more", chat bubbles, toast clamping) are marked 🧪 held-out in the contract and are not visually verifiable in a code-only audit; no evidence of implementation found (e.g. no detail screen for product descriptions). **Unverified — not scored as a pass.**

### Pillar 3: Color (2/4)

**Passing evidence.** Where palette colors are used they are the correct values: 60% `#FFFFFF`, 30% `#E8F0FE`, accent `#0D47A1`, destructive `#B3261E` (`app_theme.dart:9-12`). No new green/amber/red semantic hue appears; countdown urgency is conveyed by copy + thicker treatment, not a new color, and the grade screen uses an accent check + neutral outline (`student/result_screen.dart:29-40,71-88`) as specified.

**Findings.**
- **Destructive color on trigger icons, not just confirmation buttons.** Contract line 77 reserves destructive for error/validation, invalid fields, closed/already-submitted states and "the confirmation buttons for the three destructive actions. No other element uses this color." The `Icons.delete_outline` buttons that *open* those dialogs are destructive-colored: `users_screen.dart:319-324`, `classes_screen.dart:334-339`, `products_screen.dart:274-279`. **WARNING.**
- **Pervasive hardcoded literals instead of `AppTheme` tokens.** Card fills use `Color(0xFFE8F0FE)` at users:226, classes:241, products:200, meetings:193, exam_builder:413, results:129, exam_builder:584/632; validation uses `Color(0xFFB3261E)` at meetings:232 and exam_builder:519; accent literal at `student/result_screen.dart:32`; `Colors.black87` for unselected nav at `adaptive_shell.dart:259,285,295`; an unused `kAccentColor` literal at `users_screen.dart:14`. The shared tokens exist but are bypassed. **WARNING.**
- **Values outside the declared palette.** The time's-up scrim `Color(0x99000000)` (`exam_attempt_screen.dart:604`) and connecting overlay `Colors.white54` (`student/meeting_screen.dart:270`) introduce neutral overlay tints not in the four-color palette. **WARNING (minor — scrims are arguably neutral, but not declared).**
- Accent isolation diluted by the multiple FilledButtons listed in Pillar 2 (19 FilledButtons across the audited screens). **WARNING.**

### Pillar 4: Typography (2/4)

**Distribution (explicit literals only):** sizes — 14px ×12, 16px ×12, 20px ×4, 28px ×1; weights — w600 ×19, w400 ×12. Both distributions are within the contract (no size outside 14/16/20/28, no third weight), and tabular figures are applied to metric values (`overview_screen.dart:86-90`) and the countdown (`exam_attempt_screen.dart:538-542`) as required.

**Findings.**
- **`headlineSmall` is not a declared token.** `app_theme.dart:38-59` defines only `bodyLarge`, `labelLarge`, `titleLarge`, `displaySmall`. The seven screen titles using `textTheme.headlineSmall` therefore resolve to the Material 3 default (24px/400), not the contract's Heading 20px/600: `users_screen.dart:339`, `classes_screen.dart:396`, `products_screen.dart:293`, `roster_screen.dart:114`, `meetings_screen.dart:307`, `exam_builder_screen.dart:670`, `results_screen.dart:150`. **WARNING — contract size violation on every screen.**
- **`bodyMedium` is not a declared token.** Five empty/error body sites use `textTheme.bodyMedium`, which resolves to M3 default 14px/400 rather than Body 16px/400: `roster_screen.dart:105`, `meetings_screen.dart:341`, `exam_builder_screen.dart:707`, `results_screen.dart:156,204`. **WARNING.**
- Note: `meeting_screen.dart:188` and `jitsi_meeting_room.dart:99` correctly use `textTheme.titleLarge` (20/600), showing the intended mapped role exists — the title sites above simply do not use it.

### Pillar 5: Spacing (2/4)

**Passing evidence.** All explicit spacing literals are contract multiples of 4 (4/8/16/24/32); card insets are 16 (`users_screen.dart:228`, `classes_screen.dart:243`, `roster_screen.dart:129`, etc.); the Jitsi control bar uses 8px gaps between 48dp targets (`jitsi_meeting_room.dart:208-213`); metric cards use `spacing: AppTheme.spaceMd` (`overview_screen.dart:49-51`); several CTAs and nav destinations explicitly set 48×48 (`home_screen.dart:303,330`, `exam_attempt_screen.dart:593`, `meeting_screen.dart:240,285,251`, `adaptive_shell.dart:74-77,178`). Non-scale sizes (40dp spinner, 200dp metric card, 320dp iframe) are component dimensions, not spacing tokens.

**Findings.**
- **No 16px gaps between list rows.** Contract lines 154,165,174 specify 16px gaps for populated lists. `users_screen.dart:376-381` uses `ListView.builder` with bare `ListTile`s (no separator); `classes_screen.dart:430-434`, `products_screen.dart:326-329`, `meetings_screen.dart:344-346`, `results_screen.dart:214`, `exam_builder_screen.dart:710` use gapless `Column`s of cards; `roster_screen.dart:116` spreads cards with no gap; `home_screen.dart:389-392` uses 8px. **WARNING.**
- **Sub-48dp TextButtons.** 30 `TextButton`s exist; only 6 set `minimumSize: Size(48,48)`. The others (e.g. `users_screen.dart:357,369`, `classes_screen.dart:414,423`, `products_screen.dart:311,320`, `meetings_screen.dart:288,313,330`, `exam_builder_screen.dart:445,534,551,595,643,676,698`, `results_screen.dart:180,207`) keep the M3 default ~40dp height, below the "minimum 48×48dp for every tappable element — including all form buttons" rule (contract line 45). **WARNING — accessibility/tap target.**

### Pillar 6: Experience Design (2/4)

**Passing evidence.** Loading indicators on every async surface (40dp `CircularProgressIndicator`; `LinearProgressIndicator` skeleton per home section at `home_screen.dart:374-379`); error banners with Retry on admin/teacher list loads and on the meeting join (`meeting_screen.dart:233-245`); disabled/submitting guards on all CRUD and exam actions; three destructive confirmations (users:184-204, classes:198-218, products:149-170) plus the sign-out confirmation (`adaptive_shell.dart:184-218`); neutral unanswered-questions submit confirmation (`exam_attempt_screen.dart:448-484`); debounced owner-scoped autosave with reconnect retry and offset resync (`:297-328`); server-offset countdown, time's-up overlay and auto-submit (`:330-343,601-615`); fail-closed 403 handling on results, meeting join and exam attempt.

**Findings.**
- **"Leave meeting" has no confirmation.** Contract line 134 requires the neutral copy "Leave this meeting? You can rejoin with the same link." The control at `jitsi_meeting_room.dart:220` calls `onCommand('hangup')` immediately (`_control`, `:195-203`) with no dialog. **WARNING — spec-required safety confirmation missing.**
- **Exam terminal states are text-only dead-ends** — no Retry, next-step, back or result (Pillars 1 & 2, `exam_attempt_screen.dart:501-526`). **WARNING.**
- **Admin loading uses a spinner, not skeleton rows.** Contract line 149 specifies "list skeleton rows" for admin lists; admin users/classes/products show a single 40dp `CircularProgressIndicator` (`users_screen.dart:345-350`, `classes_screen.dart:402-407`, `products_screen.dart:299-304`). **WARNING (minor).**
- **Notification center unresolved** (contract line 182, v2 NOTF-01) — deliberately deferred; not counted as a defect.

---

## Files Audited

- `app/lib/features/admin/overview_screen.dart`, `users_screen.dart`, `classes_screen.dart`, `products_screen.dart`
- `app/lib/features/teacher/roster_screen.dart`, `meetings_screen.dart`, `exam_builder_screen.dart`, `results_screen.dart`
- `app/lib/features/student/home_screen.dart`, `meeting_screen.dart`, `exam_attempt_screen.dart`, `result_screen.dart`
- `app/lib/features/video/jitsi_meeting_room.dart`, `jitsi_iframe_platform.dart`, `jitsi_external_platform.dart`, `jitsi_native_platform.dart`, `jitsi_webview_platform.dart`
- `app/lib/core/routing/app_router.dart`, `adaptive_shell.dart`, `section_provider.dart`
- `app/lib/shared/widgets/empty_state.dart`, `error_banner.dart`, `permission_note.dart`
- `app/lib/core/theme/app_theme.dart`
- Contract: `.planning/phases/04-feature-verticals-live-class-exams-admin/04-UI-SPEC.md`
