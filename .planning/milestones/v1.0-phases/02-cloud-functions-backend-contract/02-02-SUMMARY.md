---
phase: 02-cloud-functions-backend-contract
plan: 02
subsystem: api
tags: [firebase, cloud-functions, gen2, express, firebase-admin, firestore, rbac, admin, node-test, emulators, aggregation]

# Dependency graph
requires:
  - phase: 02-cloud-functions-backend-contract
    provides: "02-01 delivered createApp(), the authenticate/requireRole/ApiError/errorHandler chain, modular firebase-admin config accessors, and merge-safe setRole"
provides:
  - "Full /api/admin/* route group: users GET/POST/PATCH/DELETE, classes POST, dashboard GET, all behind requireRole(['admin'])"
  - "Injectable firestoreService with document-level CRUD, locked schema builders, and a bounded count() aggregation helper"
  - "Emulator-only admin integration suite proving 200/403/401, exact persisted schemas, immutability rejection, and numeric bounded counts"
affects:
  - "03-flutter-core (Admin panel consumes the /api/admin/* contract)"
  - "05-firestore-rules-final (rules mirror the verified token-role contract; the Phase 1 rules draft is untouched here)"
  - "02-cloud-functions-backend-contract (plans 02-03/02-04/02-05 mount their routers in app.js the same way)"

# Actuals — chars/4 over the 5 files actually changed, not a harness token count.
actuals:
  tokens: 7027
  tasks: 2
  commits: 2
plan_head_before: 1c9b042f65c5b7974ab97ac15e89e7ec97f75fee
plan_head_after: d2d1102bf98159159bf70804fa582504a4251e0d

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Role-relative internal Express mounts preserve the locked public /api URLs supplied by the `api` onRequest function name"
    - "Every Admin SDK call lives in injectable services; route handlers only validate input and delegate"
    - "Dashboard counts use Firestore count() aggregation (bounded, no document fan-out), verified on the bundled emulator"

key-files:
  created:
    - functions/src/routes/adminRoutes.js
    - functions/src/services/firestoreService.js
    - functions/test/firestoreService.test.js
    - functions/test/integration/admin.integration.test.js
  modified:
    - functions/app.js

key-decisions:
  - "Internal mount is /admin (not a literal /api/admin): onRequest(api) already supplies /api, so this yields the locked public /api/admin/* URLs without doubling — consistent with the 02-01 empirically proven pattern (D-01)"
  - "POST /users delegates createUser and setRole to services; the route holds no Admin SDK call and never assigns req.user from the body (T-02-17)"
  - "PATCH rejects role/uid/created_at (immutable) and any unknown field with 422; role changes remain exclusively in claimsService.setRole (T-02-18)"
  - "created_at uses FieldValue.serverTimestamp() on every persisted doc; client-supplied time is never accepted"
  - "Dashboard counts use count() aggregation rather than collection scans; a fake-Firestore unit test asserts no unbounded read (T-02-19)"

patterns-established:
  - "Each new route group mounts in app.js with requireRole applied at mount time so no handler can omit the guard"
  - "Services expose __set*Provider injection hooks for network-free unit tests; integration tests drive the Auth/Functions/Firestore emulators with demo-educonnect only"

requirements-completed: [PLAT-03]

# Coverage — one entry per shipped deliverable, all verified by commands actually run.
coverage:
  - id: D1
    description: "POST /api/admin/users creates an Auth user, delegates the role claim, and persists the exact users schema"
    requirement: PLAT-03
    verification:
      - kind: integration
        ref: "functions/test/integration/admin.integration.test.js#admin token creates a user end-to-end with the locked schema and delegated claim"
        status: pass
    human_judgment: false
  - id: D2
    description: "Every admin route rejects a student token with 403 and an unauthenticated caller with 401 in the uniform envelope"
    requirement: PLAT-03
    verification:
      - kind: integration
        ref: "functions/test/integration/admin.integration.test.js#every admin route rejects a student with 403 and an anonymous caller with 401"
        status: pass
    human_judgment: false
  - id: D3
    description: "User list/read/update/delete verbs respond behind RBAC with immutable-field and identity protection"
    requirement: PLAT-03
    verification:
      - kind: integration
        ref: "functions/test/integration/admin.integration.test.js#PATCH rejects immutable role, identity and unknown fields with 422"
        status: pass
    human_judgment: false
  - id: D4
    description: "POST /api/admin/classes persists class_id, batch_name, teacher_id, student_ids and created_at"
    requirement: PLAT-03
    verification:
      - kind: integration
        ref: "functions/test/integration/admin.integration.test.js#POST /api/admin/classes persists the exact locked class schema"
        status: pass
    human_judgment: false
  - id: D5
    description: "GET /api/admin/dashboard returns numeric users/meetings/exams counts from bounded aggregations"
    requirement: PLAT-03
    verification:
      - kind: unit
        ref: "functions/test/firestoreService.test.js#countCollection uses a bounded aggregation, not an unbounded read"
        status: pass
      - kind: integration
        ref: "functions/test/integration/admin.integration.test.js#GET /api/admin/dashboard returns numeric users/meetings/exams counts"
        status: pass
    human_judgment: false
  - id: D6
    description: "All Admin SDK access is centralized in an injectable service; route handlers stay thin"
    requirement: PLAT-03
    verification:
      - kind: other
        ref: "grep -nE 'getAuth|getFirestore|getMessaging' functions/src/routes/adminRoutes.js (no matches) + unit fake-Firestore tests pass"
        status: pass
    human_judgment: false
  - id: D7
    description: "No file under functions/ uses a legacy admin root call, a credential reference, or a live project ID; firestore.rules is byte-for-byte unchanged"
    requirement: PLAT-03
    verification:
      - kind: other
        ref: "grep -RniE 'admin\\.(auth|firestore|messaging)\\s*\\(|GOOGLE_APPLICATION_CREDENTIALS|serviceAccount|private_key' functions --include='*.js' --exclude-dir=node_modules; sha256sum firestore.rules matches baseline"
        status: pass
    human_judgment: false

# Metrics
duration: 7 min
completed: 2026-11-24
status: complete
---

# Phase 2 Plan 02: Cloud Functions Backend Contract Summary

**Role-guarded admin REST surface with injectable Firestore services, locked user/class schemas, and bounded dashboard counts — proven on the Auth/Functions/Firestore emulators with no live project or credentials.**

## Performance

- **Duration:** 7 min
- **Started:** 2026-11-24T18:59:16Z
- **Completed:** 2026-11-24T19:06:54Z
- **Tasks:** 2/2 (tracer + auto)
- **Files modified:** 5 (4 created, 1 modified)

## Accomplishments

- Mounted the entire `/api/admin/*` route group with `requireRole(['admin'])` applied once at mount time, so no admin handler can omit its role guard; verified 200/403/401 with real emulator HTTP calls.
- Centralized every Admin SDK call in an injectable `firestoreService`, with document-level CRUD, exact `users`/`classes` schema builders, and a bounded `count()` aggregation for the dashboard.
- Implemented full user CRUD plus class creation, with PATCH rejecting immutable role/identity/unknown fields (422) so role changes stay only in the claims route.
- Proved exact persisted schemas, delegated claims, numeric bounded counts, and rejection on every admin route via 11 emulator tests and 4 network-free unit tests.

## Task Commits

Each task was committed atomically; hooks ran (no `--no-verify`).

1. **Task 1 (tracer): end-to-end admin user creation behind requireRole** — `3954f8a` (`feat(02-02)`)
2. **Task 2: user CRUD, class creation and dashboard counts** — `d2d1102` (`feat(02-02)`)

Plan metadata follows in a separate `docs(02-02)` commit.

### Tracer Feedback Gate

| Check | Result |
|-------|--------|
| `gate="blocking-human"` on tracer task | Absent — gate not required |
| Mode | Interactive, `human_verify_mode=end-of-phase`, verify carries only `<automated>` (no `<human-check>`) |
| Re-ran tracer `<verify>` after commit | 3/3 admin integration tests pass, exit 0 |
| Outcome | `⚡ Tracer verified end-to-end — expanding` to Task 2; no checkpoint |

## Files Created/Modified

- `functions/src/services/firestoreService.js` — lazy modular Admin SDK helpers, schema builders, bounded `count()`
- `functions/src/routes/adminRoutes.js` — all seven admin method/path handlers, RBAC inherited from mount
- `functions/app.js` — mounts `/admin` with `requireRole(['admin'])` after the auth router
- `functions/test/firestoreService.test.js` — fake-Firestore unit proof of bounded counts and document-level access
- `functions/test/integration/admin.integration.test.js` — emulator proof of schemas, counts, 401 and 403 on every route

## Decisions Made

- **Role-relative internal mount.** The plan's `app.use('/api/admin', ...)` key-link was read as the public mapping, not a literal internal path: the `api` onRequest function name already supplies `/api`, so mounting at `/admin` yields the locked public URLs `/api/admin/*` without a doubled prefix. This matches the 02-01 pattern proved empirically in the emulator.
- **Service-only Admin SDK access.** `createUser` lives in `firestoreService` (not the route) to satisfy the "all Admin SDK access in the service" acceptance criterion; the route only validates and delegates.
- **Fail-closed PATCH.** A whitelist of mutable fields plus explicit immutable/unknown-field rejection prevents any body-driven privilege change; even the admin caller's identity fields cannot be written from the request body.
- **Server time only.** `created_at` is written with `FieldValue.serverTimestamp()` on both users and classes documents.

## Deviations from Plan

None - plan executed as written. The two interpretation points above (internal mount path, createUser call site) implement the plan's locked D-01 public URLs and "all Admin SDK in the service" criterion; neither changes the public contract.

## Issues Encountered

- The Functions emulator warns that the requested Node 24 engine differs from the host Node 26 and runs on Node 26. Expected on this machine (`engine-strict=true` prevents a clean install); all tests still pass with the existing `functions/node_modules`.
- The Admin SDK emitted a harmless `MetadataLookupWarning` (ADC metadata lookup timeout) in the credential-free environment; it did not affect any test.
- No authentication gates, no blocking-human checkpoints, and no package installs were encountered.

## User Setup Required

None — no new external service configuration was introduced. The existing `01-USER-SETUP.md` still governs real Firebase credentials and Blaze billing setup.

## Known Stubs

None. The `fcm_tokens: []` / `assigned_products: []` values are the locked initial schema (not UI stubs), `fake-api-key` is an Auth-emulator placeholder, and `fakeFirestore`/`calls` in the unit test are test doubles.

## Threat Flags

None. All new endpoints and write paths were already in the plan's threat register (T-02-17 through T-02-19, T-02-SC); no new network surface, auth path, file access pattern, or schema change was introduced.

## Next Phase Readiness

- Ready for `02-03`, `02-04` and `02-05`: their routers mount in `functions/app.js` the same way and inherit `authenticate` + `requireRole` without new middleware.
- The Admin panel (Phase 3/4) can code against `/api/admin/users` and `/api/admin/classes`; route verbs and dashboard field names are reversible proposals until then.
- Carried forward: no real Firebase credentials here; live deploy and Blaze spend-cap verification remain human-owned. `firestore.rules` is unchanged and remains a Phase 5 concern.

## Self-Check: PASSED

- All 6 created/modified files exist on disk (4 new source/test files, `functions/app.js`, and this SUMMARY).
- Both task commits (`3954f8a`, `d2d1102`) are ancestors of HEAD.
- Plan-level verification: `npm --prefix functions test` 12/12 pass; emulator admin integration 11/11 pass; combined regression across all integration suites 17/17 pass; `node --check` passes on every source and test file.
- Tracer feedback gate re-ran the Task 1 `<verify>` end-to-end after commit: 3/3 pass, exit 0 — expanded to Task 2.
- No credential reference, live project ID, or legacy `admin.*` root call under `functions/`; `firestore.rules` SHA-256 unchanged from baseline.

---
*Phase: 02-cloud-functions-backend-contract*
*Completed: 2026-11-24*
