# Phase 3 — UI Review

**Audited:** 2026-11-27
**Baseline:** `.planning/phases/03-flutter-core-auth-routing-push-client/03-UI-SPEC.md` (status: approved) — plus abstract 6-pillar standards where the contract is silent
**Screenshots:** not captured (no dev server on localhost:3000/5173/8080 — all returned `000`); code-only audit
**Interaction captures:** off (no `workflow.ui_interaction_capture` config flag supplied)

> Scope note: this is a Flutter/ Material 3 codebase. The web/shadcn gates (screenshot CLI, component inventory, registry vetting) are not applicable; the UI-SPEC itself declares `shadcn_initialized: false`, `Tool: none`. All findings below are code-derived with file:line evidence.

---

## Pillar Scores

| Pillar | Score | Key Finding |
|--------|-------|-------------|
| 1. Copywriting | 2/4 | 4 of 5 contract strings verbatim, but the entire sign-out destructive confirmation copy is missing |
| 2. Visuals | 3/4 | Strong focal point/hierarchy and labelled glyphs, but rendering unverified (no screenshots) and one accent-on-label deviation |
| 3. Color | 2/4 | Correct 60/30/10 tokens, but accent applied to 2–3 unreserved elements; 19 hardcoded color literals |
| 4. Typography | 3/4 | Declared weights/sizes respected, but off-role 14/400 pairings and an undefined `bodyMedium` fallback |
| 5. Spacing | 3/4 | All values on the declared 4dp scale with 48dp hit targets, but theme spacing constants never used |
| 6. Experience Design | 2/4 | Broad state coverage, but required sign-out flow + destructive confirmation absent; toast tap is inert |

**Overall: 15/24**

---

## Top 3 Priority Fixes

1. **BLOCKER — Sign-out flow and its confirmation dialog are entirely missing.** No sign-out control or `FirebaseAuth.instance.signOut()` call exists anywhere in the repo; the UI-SPEC's destructive-confirmation copy has no home, and the NOTIF-02 token-removal listener (`auth_gate.dart:51-69`) can never fire from a UI action. Users cannot sign out. Add a sign-out control to the dashboard shell (AppBar action or rail item) and a Confirm/Cancel dialog that renders the exact contract copy, with Confirm in accent and the destructive action styled per the destructive token.
2. **WARNING — Accent escapes its reserved element list.** `#0D47A1` fills a second primary-style FilledButton (Enable notifications) and an informational icon, and colors the selected nav-rail label. Restrict accent to: Sign In fill, focused borders/cursor, selected nav indicator/icon, the primary dialog action, and the progress indicator; make the notifications button an outlined/tonal style and the info icon neutral.
3. **WARNING — Typography/spacing consistency.** Replace the off-role `14px/400` text styles (`error_banner.dart`, unselected nav label) with declared roles (Label 14/600 or Body 16/400), use `bodyLarge` instead of the undefined `bodyMedium` in the desktop notice, and replace magic-number paddings with the already-defined `AppTheme.space*` constants (notably the sign-in title gap, which the contract assigns to 64px).

---

## Detailed Findings

### Pillar 1: Copywriting (2/4)

Verbatim contract strings are present:
- Primary CTA `"Sign In"` — `features/auth/sign_in_screen.dart:139`.
- Empty heading `"Nothing here yet"` — `shared/widgets/empty_state.dart:6`; body verbatim at `:7-8`.
- Error state `"We couldn't sign you in. Check your email and password, then try again."` — `shared/widgets/error_banner.dart:6-7`, rendered at `:17,27-35`.
- No generic placeholder labels (`Submit`, `OK`, `No data`) were found; supplementary copy (no-role message `core/routing/app_router.dart:95`, permission notes `shared/widgets/permission_note.dart:23-25`, desktop notice `core/notifications/desktop_notice.dart:10-12`) is specific and non-leaking.

**BLOCKER — missing contract row:** the "Destructive confirmation" copy `"Sign out of EduConnect? This also removes this device's notifications. You'll need to sign in again."` (UI-SPEC:87) is absent from the implementation. A repo-wide search of every `*.dart` file found no sign-out UI text and no `signOut()` call. `COVERAGE.md:11` marks Sign-out as INTEGRATE and required by NOTIF-02, so this is an unmet Phase 3 requirement, not merely a missing string.

### Pillar 2: Visuals (3/4)

- Clear focal point on the auth screen: Display "EduConnect" plus a single accent FilledButton inside a constrained 400dp card (`sign_in_screen.dart:64-79,130-143`).
- Hierarchy is carried by size (28/20/16/14), weight (600/400) and restrained color; role dashboards share one palette and are differentiated by labels/content, as the contract requires.
- Icon glyphs are never unlabelled: 48dp hit boxes with `Semantics` + `Tooltip` on every nav destination (`adaptive_shell.dart:43-71`) and on the notifications control (`enable_notifications_button.dart:27-35`). No icon-only buttons exist, so that criterion is satisfied by construction.
- Deduction reasons: (a) no screenshots were captured — visual rendering is unverified and this score is code-derived; (b) the selected nav-rail label uses the accent color (`adaptive_shell.dart:176-180`), which the contract does not list as an accent-eligible element (also counted under Color).

### Pillar 3: Color (2/4)

Correct declared tokens exist in `core/theme/app_theme.dart:9-12` (accent `#0D47A1`, container `#E8F0FE`, surface `#FFFFFF`, destructive `#B3261E`), and the intended 60/30/10 split is visible in white scaffolds, blue-tint nav/input fills, and accent on Sign In fill, focused borders, selected nav and progress indicator (`app_theme.dart:34-78`).

- **WARNING — accent overuse.** `enable_notifications_button.dart:47-51` renders a second accent-filled FilledButton; this visually makes it a second primary CTA, contradicting both its own header comment (`:3-4`) and the reserved list (UI-SPEC:70,73). `permission_note.dart:36` uses accent on an informational icon (decorative fill, not reserved). `adaptive_shell.dart:177` uses accent on the selected rail *label text*.
- **WARNING — hardcoded palette literals.** 19 `Color(0xFF…)` literals appear across the audited files (6 accent / 7 `#E8F0FE` / 3 destructive / 3 white) instead of `AppTheme` constants, e.g. `sign_in_screen.dart:60,89,92,105,108,135-136`, `error_banner.dart:23-24,32`, `permission_note.dart:32,36`, `foreground_toast.dart:70`. Palette discipline relies on duplicated literals.
- Minor: `ColorScheme.fromSeed(seedColor: accent)` (`app_theme.dart:24-32`) generates a full tonal palette beyond the four declared colors; default Material surfaces such as the AppBars (`adaptive_shell.dart:131`, `app_router.dart:84`) may adopt undeclared seed-derived colors.
- Destructive color usage is compliant (error banner border/text — `error_banner.dart:24,32`; contract permits error text/banner).

### Pillar 4: Typography (3/4)

The contract's four roles are encoded exactly in `app_theme.dart:38-59`: Body 16/400/1.5, Label 14/600/1.4, Heading 20/600/1.3, Display 28/600/1.2. Across all audited files only the two declared weights (400, 600) and the four declared sizes (14, 16, 20, 28) are used — this part of the contract is met.

- **WARNING — off-role pairings:** `error_banner.dart:29-34` and `adaptive_shell.dart:181-185` pair 14px with weight 400. 14px is the Label size (requires 600) and 400 is the Body weight (requires 16px), so neither matches a declared role.
- **WARNING — undefined style fallback:** `desktop_notice.dart:27` uses `Theme.of(context).textTheme.bodyMedium`, which the custom `TextTheme` does not define; it falls back to the Material default (~14px) rather than the declared 16px Body role.
- Minor: `foreground_toast.dart:89` sets only `fontSize: 16`, leaving weight/line-height to the ambient SnackBar text style instead of explicitly applying the Body role.

### Pillar 5: Spacing (3/4)

Every observed spacing value is a declared multiple of 4 (24, 48, 16, 8, 32, 4) — e.g. `sign_in_screen.dart:63,80,96,112,116,121`, `empty_state.dart:17,22,30`, `student_dashboard.dart:48,58,70,79`, `teacher_dashboard.dart:19,25`, `admin_dashboard.dart:20,26`, `permission_note.dart:31,37`, `foreground_toast.dart:69`. No arbitrary `[Npx]`-style values exist, and 48×48dp hit targets are honored (`sign_in_screen.dart:130`, `enable_notifications_button.dart:50`, `adaptive_shell.dart:50-55`).

- **WARNING — unused scale:** `AppTheme.spaceXs…space3Xl` (`app_theme.dart:15-21`) are declared but never referenced; all spacing is hard-coded magic numbers, so future changes cannot be made via the token layer.
- Minor: `sign_in_screen.dart:80` uses 48px (2xl) between the title and form group, while the contract assigns 64px (3xl) to "sign-in card vertical rhythm".
- Minor: `admin_dashboard.dart:20` uses 32px body padding while teacher/student use 24px — inconsistent role gutters (contract only specifies "wider gutters" for the medium breakpoint, not per role).

### Pillar 6: Experience Design (2/4)

Coverage is otherwise strong and evidence-backed:
- Loading/auth bootstrap: 40dp indicator + disabled fields/button while pending (`sign_in_screen.dart:24,56-57,83,99,119-143`; `auth_gate.dart:26-36`).
- Error: inline banner above the form with the documented copy (`sign_in_screen.dart:113-118`).
- Populated/empty: role allow-list shells with no cross-role destinations (`app_router.dart:16-75,143-153`) and shared empty states (`empty_state.dart`); 3/3/4 destinations per role.
- Zero-or-one toast with latest-wins (`foreground_toast.dart:26-37`, `student_dashboard.dart:115-127`) and 3-line body clamp (`foreground_toast.dart:85-89`).
- Partial/claims refresh: role provider rebuild re-routes without manual sign-out (`auth_providers.dart:69-79`); fail-closed no-role view (`app_router.dart:77-103`).
- Permission-denied and platform-limit notes are non-blocking (`permission_note.dart`, `adaptive_shell.dart:113-120`); disabled states exist for pending submit and unsupported notifications.
- Long-text ellipsis backstops on titles/labels/headings (`sign_in_screen.dart:77-78`, `adaptive_shell.dart:70,134-135`, `empty_state.dart:27-28`).

**BLOCKER — required destructive flow missing:** no sign-out control and no confirmation dialog exist (see Pillar 1). `auth_gate.dart:51-69` only reacts to auth becoming null, so token cleanup (NOTIF-02) is unreachable from any UI action. This breaks a required user task and leaves the contract's destructive-confirmation and accent-on-dialog-action rules unimplemented.

**WARNING — inert affordance:** `student_dashboard.dart:121-124` passes `onOpenDetail: () {}`; the toast exposes a tap affordance (`foreground_toast.dart:62-67`) but tapping does nothing. The contract acknowledges the detail screen is Phase 4 work, so this is reported as an unverifiable backstop rather than a blocker.

Minor: with no dev server or interaction captures, all interaction findings are code-derived; no runtime state was observed.

---

## Registry Safety

No `components.json` exists (`shadcn_initialized: false`) and the UI-SPEC declares no third-party registries or blocks. Registry audit is not applicable; no flags.

---

## Files Audited

Requested scope:
- `app/lib/features/auth/sign_in_screen.dart`
- `app/lib/features/auth/enable_notifications_button.dart`
- `app/lib/features/dashboard/student_dashboard.dart`
- `app/lib/features/dashboard/teacher_dashboard.dart`
- `app/lib/features/dashboard/admin_dashboard.dart`
- `app/lib/core/routing/app_router.dart`
- `app/lib/core/routing/adaptive_shell.dart`
- `app/lib/core/theme/app_theme.dart`
- `app/lib/shared/widgets/empty_state.dart`
- `app/lib/shared/widgets/error_banner.dart`
- `app/lib/shared/widgets/permission_note.dart`

Supporting files read for state/coverage evidence:
- `app/lib/core/auth/auth_gate.dart`, `app/lib/core/auth/auth_providers.dart`
- `app/lib/core/notifications/foreground_toast.dart`, `desktop_notice.dart`
- planning artifacts: `03-UI-SPEC.md`, `COVERAGE.md`, `03-UAT.md`
