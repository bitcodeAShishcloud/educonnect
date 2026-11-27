---
phase: 04-feature-verticals-live-class-exams-admin
plan: 01
subsystem: api
tags: [flutter, riverpod, http, bearer-token, firestore, admin, tabular-figures]
requires:
  - phase: 03
    provides: "Riverpod auth state, FirebaseAuth ID tokens, Material 3 AppTheme, and shared error/empty widgets"
provides:
  - "One injectable bearer-token ApiClient with typed ApiException from the shared error envelope"
  - "apiBaseUrlProvider, apiClientProvider and adminDashboardProvider"
  - "Admin Overview with three numeric monitoring cards and canonical error + Retry"
  - "Runnable api_client_test.dart tracer proving header, body, envelope and both UI states"
affects:
  - "04-02 Role section navigation"
  - "04-03 Admin account CRUD and class management"
  - "04-05 JitsiMeetingRoom platform facade"
  - "Every later Phase 4 plan that calls /api"
actuals:
  tokens: 4649
  tasks: 2
  commits: 2
tech-stack:
  added:
    - "http 1.6.0 (direct exact pin, promoted from transitive)"
  patterns:
    - "Bearer Firebase ID token read from FirebaseAuth on every request; never persisted"
    - "Typed ApiException built from the shared { error: { code, message } } envelope"
    - "Injectable http.Client enables network-free, credential-free tests"
key-files:
  created:
    - app/lib/core/api/api_client.dart
    - app/lib/core/api/api_providers.dart
    - app/lib/features/admin/overview_screen.dart
    - app/test/api_client_test.dart
  modified:
    - app/pubspec.yaml
    - app/pubspec.lock
key-decisions:
  - "Human approved exact pins http 1.6.0 and url_launcher 6.3.3 on their pub.dev pages; only http was installed now, url_launcher approval is carried forward for Plan 05"
  - "One ApiClient is the only HTTP seam; the token closure re-reads FirebaseAuth.currentUser per request so no token or role is cached"
  - "Riverpod 3 default auto-retry disabled on adminDashboardProvider to keep a failed fetch a bounded single request with an explicit Retry action (T-04-05)"
  - "Authority-field guard rejects client role/uid/marks/timestamp/answer key in any body, with a per-route allowed set for a validated target role"
  - "Cards use Display 28px semibold tabular figures, white faces on #E8F0FE fills, reusing AppTheme with no new palette"
patterns-established:
  - "ApiClient(baseUrl, httpClient, getIdToken) injection for all future /api call sites"
  - "Server envelope parsed once into ApiException; UI renders message as plain text only"
  - "FutureProvider disabled auto-retry when the product contract requires an explicit Retry"
requirements-completed: [ADMIN-04]
coverage:
  - id: D1
    description: "http 1.6.0 is a direct exact pin in app/pubspec.yaml; no caret or latest_version"
    verification:
      - kind: other
        ref: "app/pubspec.yaml#http: 1.6.0"
        status: pass
    human_judgment: false
  - id: D2
    description: "One authenticated ApiClient attaches a bearer ID token, sends an empty GET body, and turns the shared error envelope into a typed ApiException"
    requirement: ADMIN-04
    verification:
      - kind: unit
        ref: "app/test/api_client_test.dart#GET targets /api/, carries the bearer token and sends no body"
        status: pass
      - kind: unit
        ref: "app/test/api_client_test.dart#non-2xx envelope becomes a typed ApiException"
        status: pass
      - kind: unit
        ref: "app/test/api_client_test.dart#body authority guard rejects role/uid/marks/timestamp/answer key"
        status: pass
    human_judgment: false
  - id: D3
    description: "Admin Overview renders exactly three labeled numeric cards (zero renders 0) or canonical error copy with Retry"
    requirement: ADMIN-04
    verification:
      - kind: automated_ui
        ref: "app/test/api_client_test.dart#Overview renders exactly three labeled numeric cards, zero included"
        status: pass
      - kind: automated_ui
        ref: "app/test/api_client_test.dart#failed fetch shows canonical copy with a Retry action"
        status: pass
    human_judgment: false
  - id: D4
    description: "On a real Blaze project the three Overview counts match the console and an emulator 401 renders the Retry copy"
    requirement: ADMIN-04
    verification: []
    human_judgment: true
    rationale: "No real Firebase/Blaze credentials on this host; an operator must sign in, compare live counts, and confirm the emulator 401 copy."
duration: 8min
completed: 2026-11-27
status: complete
plan_head_before: 6c6af875460a2c47eb04549b38e33b23aa402580
plan_head_after: faf34273fb73d7e34fe300b54b043f7c8301fe37
---

# Phase 04: Feature Verticals — Live Class, Exams & Admin — Plan 01 Summary

**Pinned `http` 1.6.0 and shipped one bearer-token `ApiClient` with a typed error envelope, injectable Riverpod providers, and an admin Overview that renders three tabular metric cards or canonical error + Retry**

## Performance

- **Duration:** 8 min
- **Started:** 2026-11-27T07:09:27Z
- **Completed:** 2026-11-27T07:17:31Z
- **Tasks:** 2/2
- **Files modified:** 6 (4 created, 2 modified)

## Accomplishments

- Cleared the blocking-human package-legitimacy gate: `http: 1.6.0` is now a direct exact pin (no caret); `url_launcher: 6.3.3` is approved but deliberately NOT installed here, reserved for Plan 05.
- Built the single reusable HTTP seam: `ApiClient` targets `baseUrl + /api/ + path`, attaches `Authorization: Bearer <Firebase ID token>` on every request, sends no body on GET, and raises typed `ApiException` from `{ error: { code, message } }`.
- Wired injectable `apiBaseUrlProvider` / `apiClientProvider` / `adminDashboardProvider`; the dashboard reads only the three numeric counts from `GET /api/admin/dashboard`.
- Shipped the admin Overview tracer: three labeled numeric cards with Display 28px tabular figures on white faces over #E8F0FE, a 40dp progress indicator while pending, and canonical error copy with a Retry action.
- Proved it end-to-end with `app/test/api_client_test.dart`: 6 tests covering the bearer header, empty GET body, typed error envelope, missing-token short circuit, authority-field guard, and both UI states. Full suite 36/36 green; `flutter analyze` clean; `firestore.rules` `if true` baseline unchanged at 0.

## Task Commits

Each task was committed atomically (normal hooks, no `--no-verify`):

1. **Task 1: Confirm exact new package pins before any install** — `735d710` (chore)
2. **Task 2: Tracer — one authenticated API path renders the admin Overview counts** — `faf3427` (feat)

**Plan metadata:** included in the final `docs(04-01)` metadata commit that closes this plan.

## Files Created/Modified

- `app/pubspec.yaml` — added `http: 1.6.0` exact direct pin
- `app/pubspec.lock` — `http` reclassified transitive → direct main, version unchanged at 1.6.0
- `app/lib/core/api/api_client.dart` — bearer-token client, typed `ApiException`, authority-field guard
- `app/lib/core/api/api_providers.dart` — base URL / client / dashboard providers, no auto-retry
- `app/lib/features/admin/overview_screen.dart` — three-card monitoring surface and error/Retry state
- `app/test/api_client_test.dart` — runnable tracer test with a fake `http.Client`

## Decisions Made

- The human approved both exact pins on pub.dev (`http` 1.6.0, `url_launcher` 6.3.3 with the flutter.dev verified-publisher badge). Only `http` was installed; the `url_launcher` approval is recorded for Plan 05, which installs it. No `latest_version`, caret, or invented pin was used.
- The token is fetched from `FirebaseAuth.instance.currentUser` on each request rather than stored, so a stale cached credential cannot be reused by the client layer (T-04-01).
- `assertNoAuthorityFields` rejects `role`, `uid`, `marks`, `timestamp`, `created_at`, `answer_key` and `correct_option_index` in request bodies, with an explicit `allowed` set so a later admin route can forward a validated *target* role.
- Riverpod 3 retries failed async providers by default; this was turned off for `adminDashboardProvider` because T-04-05 requires a bounded single request and the explicit Retry button. Logged as `WINDOWS.md` entry 26.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing Critical Functionality] Disabled Riverpod 3 default auto-retry on the dashboard fetch**
- **Found during:** Task 2 (first `flutter test` run of the Retry case)
- **Issue:** Riverpod 3.5.0 automatically retries failed async providers. `pumpAndSettle()` produced 11 HTTP calls on a single 403, violating T-04-05's bounded-single-request requirement and adding hidden load to a $0-quota backend.
- **Fix:** Added `retry: (retryCount, error) => null` to `adminDashboardProvider`; the UI's Retry button is now the only retry trigger.
- **Files modified:** `app/lib/core/api/api_providers.dart`
- **Verification:** Tracer test asserts exactly 1 call on failure and exactly 1 more after tapping Retry; full suite 36/36 passes.
- **Committed in:** `faf3427` (part of Task 2 commit)

---

**Total deviations:** 1 auto-fixed (Rule 2)
**Impact on plan:** Correctness/security hardening only — no scope creep, no new dependency, no change to the locked server contract.

## Issues Encountered

- The plan's verify command `flutter test app/test/api_client_test.dart` assumes the Flutter project root is the repository root. In this repo the pubspec lives in `app/`, so the equivalent verified command was `flutter test test/api_client_test.dart` run from `/home/oncehuman/Ashish/teaching_app/app` with Flutter 3.50.1. Same file, same toolchain, same assertions.
- The blocking-human package gate was cleared by the operator with the exact response "http 1.6.0 and url_launcher 6.3.3"; no automated substitute was accepted and no other package was installed.

## User Setup Required

None for the automated path. End-of-phase UAT still needs an operator-supplied `--dart-define=API_BASE_URL`, a real Blaze project for the live count comparison, and an emulator 401 to confirm the Retry copy — all recorded as deliverable D4 for `verify-work`.

## Next Phase Readiness

- Every later Phase 4 plan can import one `ApiClient` and one `ApiException`; the injected `http.Client` keeps their tests credential-free.
- Wave 2 plans (04-02 role navigation, 04-05 JitsiMeetingRoom facade) can build on this seam without re-deriving a base URL or auth header.
- Outstanding end-of-phase UAT: live Blaze count comparison, emulator 401 copy, and the Cloud Run spend-cap confirmation before any live dashboard call.

---
*Phase: 04-feature-verticals-live-class-exams-admin*
*Completed: 2026-11-27*

## Self-Check: PASSED

- All 6 files created/modified by this plan exist on disk.
- Both task commits (`735d710`, `faf3427`) are ancestors of HEAD.
- `flutter analyze`: no issues. Tracer test: 6/6. Full suite: 36/36. `firestore.rules` `if true` = 0.
