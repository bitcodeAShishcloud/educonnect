---
phase: 02-cloud-functions-backend-contract
plan: 03
subsystem: api
tags: [firebase, cloud-functions, fcm, sendEachForMulticast, firestore, node-test, emulators, tdd]

# Dependency graph
requires:
  - phase: 02-cloud-functions-backend-contract
    provides: "Route-free onRequest(app), modular firebase-admin accessors and uniform error envelope from Plan 02-01; admin route patterns from Plan 02-02"
provides:
  - "notify(tokens, payload, send?) — dedupe, 500-token chunking, injectable sendEachForMulticast sender"
  - "Ordered dead-token classification (three documented codes) with narrow FieldValue.arrayRemove pruning"
  - "notifyClass(classId, payload, send?) — class.student_ids to fcm_tokens fan-out in one send"
  - "Unit and emulator evidence proving pruning without any live FCM call or credential"
affects:
  - "02-cloud-functions-backend-contract (plans 02-04 and 02-05 call notifyClass for meeting and exam push triggers)"
  - "03-flutter-core (client owns arrayUnion/arrayRemove token registration; backend owns send + prune)"
  - "05-firestore-rules-final (final rules should restrict client user updates to fcm_tokens)"

# Actuals — chars/4 over the 3 files actually changed, not a harness token count.
actuals:
  tokens: 3479
  tasks: 2
  commits: 3
  plan_head_before: e3a2dde491f06e961d6034d61e5ddc71036a5e73
  plan_head_after: 84661bb6c6fa5966a9b660acc325e8927d37c0d8

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Injectable sender/firestore seams let production use getMessaging().sendEachForMulticast while tests use a structured fake BatchResponse"
    - "Prune by exact array member via FieldValue.arrayRemove located with an array-contains query; never replace or clear fcm_tokens"
    - "Payload stays opaque data-only; the notification service knows nothing about exam or meeting internals"

key-files:
  created:
    - functions/test/notificationService.test.js
    - functions/test/integration/notification.integration.test.js
  modified:
    - functions/src/services/notificationService.js

key-decisions:
  - "500-token chunks via a single Set dedupe; 501 unique tokens produce exactly two sender calls (500 + 1) (T-02-05)"
  - "Dead-token detection matches messaging/registration-token-not-registered, UNREGISTERED and INVALID_ARGUMENT; unrelated failures are never pruned (T-02-08)"
  - "Prune follows ordered responses[] and uses array-contains + FieldValue.arrayRemove for the one dead token, so healthy devices on the same user survive (T-02-07)"
  - "The sender is injectable with a lazy getMessaging() default; no test imports or invokes a live FCM endpoint and no test references a credential path"
  - "notifyClass resolves class.student_ids to user fcm_tokens and calls notify once; a missing class/user contributes no tokens"

patterns-established:
  - "TDD RED evidence is machine-validated (RED_EVIDENCE_OK) before GREEN: the target test fails on behavior via a loadable scaffold, never on MODULE_NOT_FOUND"
  - "Emulator integration seeds real users/classes through the Admin SDK and injects the only FCM sender, keeping demo-educonnect credential-free"

requirements-completed: [NOTIF-03, PLAT-03]

# Coverage — one entry per shipped deliverable, from commands actually run.
coverage:
  - id: D1
    description: "notify deduplicates tokens and calls the injected sender in chunks of at most 500 (501 unique -> 500 + 1)"
    requirement: NOTIF-03
    verification:
      - kind: unit
        ref: "functions/test/notificationService.test.js#notify deduplicates tokens and sends two chunks of 500 and 1"
        status: pass
    human_judgment: false
  - id: D2
    description: "Three documented dead-token codes are classified from ordered responses and pruned in input order; successful tokens are never pruned"
    requirement: NOTIF-03
    verification:
      - kind: unit
        ref: "functions/test/notificationService.test.js#notify prunes only dead-token codes in input order"
        status: pass
      - kind: unit
        ref: "functions/test/notificationService.test.js#notify ignores unrelated send failures"
        status: pass
    human_judgment: false
  - id: D3
    description: "Injectable sender keeps unit and emulator paths credential-free; default sender is the modular getMessaging().sendEachForMulticast"
    requirement: PLAT-03
    verification:
      - kind: other
        ref: "grep -RniE 'fcm.googleapis|GOOGLE_APPLICATION_CREDENTIALS|serviceAccount|private_key|admin.(auth|firestore|messaging)\\s*\\(' functions/src functions/test --include='*.js' -> no match"
        status: pass
    human_judgment: false
  - id: D4
    description: "notifyClass reads class.student_ids, resolves member fcm_tokens and hands the union to one sender call"
    requirement: NOTIF-03
    verification:
      - kind: integration
        ref: "functions/test/integration/notification.integration.test.js#notifyClass fans out real class tokens and removes only the dead token from its owner"
        status: pass
    human_judgment: false
  - id: D5
    description: "In the Firestore emulator only the dead token is removed from users/{uid}.fcm_tokens while a healthy token on the same user remains"
    requirement: NOTIF-03
    verification:
      - kind: integration
        ref: "functions/test/integration/notification.integration.test.js#notifyClass fans out real class tokens and removes only the dead token from its owner"
        status: pass
    human_judgment: false

# Metrics
duration: 3min
completed: 2026-11-24
status: complete
---

# Phase 2 Plan 03: Notification Service Summary

**FCM multicast fan-out with 500-token chunking, an injectable sender and ordered dead-token pruning via arrayRemove — proven with 16 unit tests and a credential-free Firestore emulator run on demo-educonnect.**

## Performance

- **Duration:** 3 min
- **Started:** 2026-11-24T19:12:02Z
- **Completed:** 2026-11-24T19:15:53Z
- **Tasks:** 2/2 (tracer + auto)
- **Files modified:** 3 (2 created, 1 modified)

## Accomplishments

- Built the single reusable notification service: `notify` dedupes, chunks at 500, and sends through an injectable sender whose production default is `getMessaging().sendEachForMulticast`.
- Classified dead tokens by exact index from the ordered `responses[]` using the three documented codes, then pruned only those tokens with `FieldValue.arrayRemove` located via an `array-contains` lookup — healthy devices on the same account are untouched.
- Added `notifyClass`, which resolves `classes/{id}.student_ids` to member `fcm_tokens` and delegates to `notify` once with the union.
- Proved all of it without live FCM: a fake `BatchResponse` in unit tests and an injected fake sender against real emulator documents. No credential path or real project ID appears in any test.

## Task Commits

Each task was committed atomically; the TDD tracer produced RED then GREEN commits.

1. **Task 1 RED: failing send-and-prune test** — `c3ea42c` (`test(02-03)`)
2. **Task 1 GREEN: multicast send + dead-token pruning** — `a445ae9` (`feat(02-03)`)
3. **Task 2: class fan-out + emulator-proven pruning** — `84661bb` (`feat(02-03)`)

Plan metadata follows this summary in a separate `docs(02-03)` commit.

### TDD Gate Compliance

| Gate | Commit | Result |
|------|--------|--------|
| RED | `c3ea42c` test(02-03) | Target test `notify deduplicates tokens and sends two chunks of 500 and 1` failed with `failureType: testCodeFailure` on the planned behavior; TAP v13, `1..4`, 0 pass / 4 fail, exit 1. `gsd_run check tdd-red-evidence` returned `RED_EVIDENCE_OK` (`reason: target_test_failed`) before GREEN. |
| GREEN | `a445ae9` feat(02-03) | 16/16 unit tests pass; GREEN commit descends from RED (verified with `git merge-base --is-ancestor`). |
| REFACTOR | — | Skipped: GREEN was already minimal (no commit). |

The RED phase used a deliberately loadable module scaffold so the named target failed on an assertion/exception inside the test body. A `MODULE_NOT_FOUND` load failure would have been rejected as `INVALID_RED` by the strict classifier (as the earlier 02-01 evidence was). Raw TAP and the validated record are stored gitignored under `.gsd/tdd-evidence/02-03/`.

## Files Created/Modified

- `functions/src/services/notificationService.js` — `notify`, `notifyClass`, injectable provider seams, 500-token chunking, three-code dead-token detection, narrow `arrayRemove` pruning
- `functions/test/notificationService.test.js` — 4 unit tests with a fake sender and a fake Firestore recording `arrayRemove` calls
- `functions/test/integration/notification.integration.test.js` — emulator seed + fake sender proof that only the dead token is removed

## Decisions Made

- Dedupe with a `Set` before chunking so an attacker cannot amplify send quota by repeating a token (T-02-05).
- Match dead-token codes as exact or substring values of `error.code`, covering namespaced variants while excluding unrelated failures such as `quota-exceeded` (T-02-08).
- Locate the owning user with `where('fcm_tokens', 'array-contains', token)` and remove exactly one member with `FieldValue.arrayRemove`; never write a replacement array (T-02-07, D-04/D-07).
- Keep the payload opaque and data-only; the service never inspects exam answers or meeting internals (T-02-06).

## Deviations from Plan

None - plan executed exactly as written. The RED scaffold is standard TDD sequencing, not a scope change; no new npm package, route prefix, or schema field was introduced.

## Issues Encountered

- The Firestore emulator run emitted a benign `MetadataLookupWarning: ... ETIMEDOUT, ENOTFOUND` while resolving ADC; the Admin SDK fell back to the emulator configuration and the test passed (exit 0). No code change needed.
- The Functions emulator warned that the requested Node 24 engine differs from the host Node 26 and ran on Node 26. Expected on this machine (`engine-strict=true` blocks a clean install); the existing `functions/node_modules` was used. No auth gates or blocking-human checkpoints were encountered.

## User Setup Required

None - no new external service configuration. The existing `01-USER-SETUP.md` still governs real Firebase credentials, VAPID and the Blaze billing setup.

## Known Stubs

None. The fake sender and fake Firestore in the tests are deliberate injected doubles, not runtime stubs; the gitignored RED scaffold was fully replaced by GREEN.

## Threat Flags

None. All new read/write surfaces (send path, `array-contains` lookup, single-member `arrayRemove`) are covered by the plan's threat register (T-02-05 through T-02-08); no new endpoint, auth path, file access pattern or schema change was introduced.

## Next Phase Readiness

- Ready for `02-04` (meetings) and `02-05` (exams): both can call `notifyClass(classId, payload)` without knowing FCM internals or supplying a sender.
- Carried forward: no real Firebase credentials here; live FCM delivery and the Blaze spend-cap verification remain human-owned. FCM has no emulator, so future callers must keep using the injectable sender in tests.

## Self-Check: PASSED

- All 3 produced files exist on disk; the SUMMARY exists at the scoped phase path.
- All three task commits (`c3ea42c`, `a445ae9`, `84661bb`) are ancestors of HEAD.
- Plan-level verification re-run after all commits: `npm --prefix functions test` 16/16 pass (exit 0); `emulators:exec --only auth,functions,firestore --project demo-educonnect` integration 1/1 pass (exit 0); no live FCM endpoint or credential reference under `functions/src` or `functions/test`.
- Tracer feedback gate re-ran the Task 1 `<verify>` end-to-end after GREEN: 16/16 pass — expanded to Task 2.
- TDD gate: RED evidence `RED_EVIDENCE_OK` before GREEN; RED -> GREEN ancestry verified with `git merge-base --is-ancestor`.
