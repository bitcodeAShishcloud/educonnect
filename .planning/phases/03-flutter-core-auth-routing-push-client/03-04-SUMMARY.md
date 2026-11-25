---
phase: 03-flutter-core-auth-routing-push-client
plan: 04
subsystem: notifications
tags: [flutter, firebase, firestore, cloud-functions, fcm, desktop, local-notifications, riverpod, material3, wave0-tests, dart, security-rules]
requires:
  - phase: 03-flutter-core-auth-routing-push-client
    provides: "FCM token facade and push branch from 03-03"
  - phase: 02-cloud-functions-backend-contract
    provides: "notifyClass fan-out and the meeting-created / meeting-status / exam-published payloads"
provides:
  - "One server-written notification_events doc per class fan-out with recipient UIDs and a strict answer-free field whitelist"
  - "Recipient-only Firestore reads and a denied client write path, with an emulator proof on demo-educonnect"
  - "Desktop Firestore listener plus flutter_local_notifications presenting only three known kinds, one notification per event"
  - "Honest in-app only-while-open limitation note rendered by the adaptive desktop shell"
  - "Five Wave 0 named desktop test cases"
affects: [phase-4-feature-verticals, phase-5-verification]
tech-stack:
  added: []
  patterns:
    - "Server-writes/client-reads delivery transport keyed by recipient UID arrays; users/{uid} remains the sole identity (assumption_delta_decision: no-change)"
    - "Field-by-field whitelist projection at the write boundary; the payload is never spread and no answer-key or authority field is copied"
    - "One facade keeps FCM on mobile/Web and swaps to a Firestore listener + local notifications on Linux/Windows/macOS"
key-files:
  created:
    - functions/test/integration/notification-events.integration.test.js
    - app/lib/core/notifications/local_platform.dart
    - app/lib/core/notifications/desktop_notice.dart
    - app/test/desktop_notifications_test.dart
  modified:
    - functions/src/services/notificationService.js
    - functions/test/notificationService.test.js
    - firestore.rules
    - app/lib/core/notifications/notification_service.dart
    - app/lib/core/routing/adaptive_shell.dart
key-decisions:
  - "D-07: one server-written notification_events document per class fan-out, recipient-only reads, all client writes denied; recorded as costly and not re-gated because 03-CONTEXT.md:25 already settled it"
  - "D-05: desktop uses a Firestore listener plus flutter_local_notifications and states the only-while-open limitation in-app; no FCM API is called on Linux/Windows/macOS"
  - "Unknown event kinds are ignored so an injected payload cannot create arbitrary UI; only meeting-created, meeting-status and exam-published are presented"
  - "The event is built field-by-field from kind/classId/meetingId/examId/joinUrl plus recipient_uids and a server timestamp; no payload spread and no answer-key field"
patterns-established:
  - "Optional fourth notify() argument supplies server-resolved recipients; three-argument callers keep unchanged behaviour"
  - "Dedupe by Firestore doc ID so a re-emitted snapshot cannot show a second notification for the same event"
  - "Wave 0 named-case scaffolds with explicit MISSING sentinels whenever the Flutter toolchain is absent"
requirements-completed: [NOTIF-06]
coverage:
  - id: D1
    description: "Server persists one answer-free notification_events document per recipient fan-out"
    requirement: NOTIF-06
    verification:
      - kind: unit
        ref: "functions/test/notificationService.test.js#notify persists exactly one event with exact recipients and a server timestamp"
        status: pass
    human_judgment: false
  - id: D2
    description: "Event projection copies only whitelisted fields; no answer key, role, uid or client authority field reaches the collection"
    requirement: NOTIF-06
    verification:
      - kind: unit
        ref: "functions/test/notificationService.test.js#notify event copies only whitelisted fields and never an answer key"
        status: pass
    human_judgment: false
  - id: D3
    description: "Recipient-only read rule with a denied client write path and unchanged exam deny rule"
    requirement: NOTIF-06
    verification:
      - kind: other
        ref: "shell: RULES_EVENT_SCAFFOLD_OK (recipient condition, write denial, exam deny count=1, notification_events count>=3, no 'if true')"
        status: pass
    human_judgment: true
    rationale: "Static rule text is proven here, but runtime denial against a non-recipient client is explicitly a Phase 5 adversarial-test item; the emulator suite reads via the Admin SDK, which bypasses rules."
  - id: D4
    description: "Emulator proof of exactly one recipient-scoped, answer-free event for a class fan-out"
    requirement: NOTIF-06
    verification:
      - kind: integration
        ref: "functions/test/integration/notification-events.integration.test.js#notifyClass persists exactly one answer-free, recipient-scoped event"
        status: pass
    human_judgment: false
  - id: D5
    description: "Desktop listener selects only known kinds, ignores unknown kinds and shows one local notification per event"
    requirement: NOTIF-06
    verification:
      - kind: other
        ref: "shell: DESKTOP_FALLBACK_OK (arrayContains query, platform guard, flutter_local_notifications, three known kinds, no FCM import)"
        status: pass
    human_judgment: true
    rationale: "Real local-notification presentation and the platform guard need a toolchain-equipped desktop host with a recipient UID and the app running (Task 3 human-check)."
  - id: D6
    description: "Desktop/adaptive layout states that notifications work only while the app is open"
    requirement: NOTIF-06
    verification:
      - kind: other
        ref: "shell: desktop_notice.dart imported by adaptive_shell.dart and limitation copy asserted by the Wave 0 scaffold"
        status: pass
    human_judgment: true
    rationale: "Visibility and placement at 600/840dp are visual states; Flutter is absent in this environment."
  - id: D7
    description: "Five named Wave 0 desktop test cases committed as a scaffold"
    verification:
      - kind: other
        ref: "shell: five named cases in app/test/desktop_notifications_test.dart (desktop selection, mobile non-selection, known kinds, unknown kinds, limitation note)"
        status: pass
    human_judgment: true
    rationale: "flutter test is not runnable here; execution is deferred to end-of-phase UAT and recorded in the broken-windows ledger."
actuals:
  tokens: 7012
  tasks: 3
  commits: 3
duration: 1h 44m
completed: 2026-11-25
status: complete
plan_head_before: 2b6584d4fe0d8e14fb53f2038631e29a8576d561
plan_head_after: 954a11df6a5b2b0f4ffd252af8288cf6b4b792a1
---

# Phase 3 Plan 04: Desktop Notification Fallback Summary

**Server-written notification_events with recipient-only Firestore rules and a desktop Firestore-listener/local-notification fallback carrying an honest only-while-open note**

## Performance

- **Duration:** 1h 44m
- **Started:** 2026-11-25T04:39:53Z
- **Completed:** 2026-11-25T06:24:25Z
- **Tasks:** 3/3
- **Files modified:** 9 (4 created, 5 modified)

## Accomplishments

- `notify(tokens, payload, send, recipientUids)` now persists exactly one `notification_events` doc after the FCM fan-out and prune; `notifyClass` resolves recipients from the same deduplicated, existing-user loop, so no client value can reach the event. Three-argument callers are byte-for-byte unchanged in behaviour.
- `persistDesktopEvent` builds the document field-by-field from `recipient_uids`, `created_at: FieldValue.serverTimestamp()` and the whitelist `kind`/`classId`/`meetingId`/`examId`/`joinUrl` with an auto-generated server doc ID. The payload is never spread and answer-key/authority fields are rejected.
- `firestore.rules` gained a recipient-only `match /notification_events/{eventId}` block: signed-in readers only when their UID is in `recipient_uids`, and `allow write: if false`. No catch-all, no `if true`, and the exam deny rule plus all five existing collection rules are untouched.
- A `demo-educonnect` emulator suite seeds two students, calls `notifyClass` with a fake sender and proves one event with exact recipients, whitelisted keys and no answer-key field. It ran green under `firebase-tools@15.37.0` with no live FCM and no credential path.
- `LocalPlatform` guards on `kIsWeb` + `defaultTargetPlatform`, subscribes with `where('recipient_uids', arrayContains: uid)` (ordered and bounded to 25 events), presents only the three server-known kinds through `flutter_local_notifications`, and dedupes by doc ID so one event yields one notification. It imports no FCM API.
- The facade selects the local branch on Linux/Windows/macOS and keeps the 03-03 FCM branch unchanged on mobile/Web; `AdaptiveShell` renders the honest limitation note on desktop layouts without altering the 600/840dp navigation logic.
- Five Wave 0 named desktop cases were committed with explicit MISSING sentinels for the absent Flutter toolchain.

## Task Commits

Each task was committed atomically, with hooks enabled (no `--no-verify`):

1. **Task 1 (tracer): End-to-end server event write alongside FCM fan-out** — `35afe89` (feat)
2. **Task 2: Recipient-only Firestore rules and emulator proof** — `e57a397` (feat)
3. **Task 3: Desktop listener, local notifications, honest in-app note** — `954a11d` (feat)

**Plan metadata:** the final `docs(03-04)` commit (SUMMARY + STATE + ROADMAP + REQUIREMENTS).

## Files Created/Modified

- `functions/src/services/notificationService.js` — whitelist, `persistDesktopEvent`, recipient-aware `notify`/`notifyClass` (modified).
- `functions/test/notificationService.test.js` — four event cases plus a three-argument no-event regression assertion (modified).
- `functions/test/integration/notification-events.integration.test.js` — emulator proof of one answer-free recipient-scoped event (created).
- `firestore.rules` — recipient-only read and client-write denial for `notification_events` (modified).
- `app/lib/core/notifications/local_platform.dart` — desktop platform guard, Firestore listener and local notification presentation (created).
- `app/lib/core/notifications/desktop_notice.dart` — only-while-open limitation copy (created).
- `app/lib/core/notifications/notification_service.dart` — desktop/mobile platform selection (modified).
- `app/lib/core/routing/adaptive_shell.dart` — desktop note placement (modified).
- `app/test/desktop_notifications_test.dart` — five Wave 0 named cases (created).

## Decisions Made

- Followed locked decisions D-05 and D-07 verbatim; D-07's costly rating was recorded, not re-gated, because CONTEXT.md:25 already carries human approval.
- `notification_events.recipient_uids` is a second delivery transport keyed by `users/{uid}` identity, not a second identity (assumption_delta_decision: `no-change`).
- Whitelist values are copied only when they are strings, adding a type guard on top of the field whitelist (T-03-12).
- The desktop listener is bounded (25 events) and deduped by doc ID in a 100-entry set to protect the free-tier read quota and prevent duplicate notifications.
- Rule enforcement against a live non-recipient client is deliberately left to Phase 5 adversarial tests rather than claimed here.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Three self-inflicted errors in the new Task 1 unit scaffold**
- **Found during:** Task 1 automated tracer verify (first run: 3 failures, exit 1).
- **Issue:** the pre-existing chunk test destructured `fakeFirestore` without `eventWrites`; `notifyClass` was used in a new case but never imported; and `examId` (a legitimately whitelisted field) was mistakenly placed in the smuggled-field list of the whitelist case.
- **Fix:** added `eventWrites` to that destructuring, added `notifyClass` to the module import, and removed `examId` from the smuggled-field payload so the case asserts it is absent when not supplied. No production logic changed.
- **Files modified:** `functions/test/notificationService.test.js`
- **Verification:** full suite re-run from scratch — 27 tests, 27 pass, 0 fail, all four new event cases in the pass list.
- **Committed in:** `35afe89` (Task 1 commit)

### Tracer feedback gate interpretation

Task 1 is a `type="tracer"` slice whose `<verify>` carries only `<automated>`; it has no `gate="blocking-human"`. Interactive mode with `human_verify_mode=end-of-phase` therefore takes row 3 of the tracer precedence chain: re-run the automated gate, halt on failure, continue on success without a checkpoint. The first run failed, was fixed, and was re-run green before expansion; the `⚡ Tracer verified end-to-end — expanding` transition was earned, not assumed. No blocking-human gate was bypassed.

---

**Total deviations:** 3 auto-fixed (Rule 1, one verification cycle) + 1 documented tracer-gate interpretation.
**Impact on plan:** no scope creep outside the nine planned files; no new dependency, credential, network endpoint or authority field. Production code itself followed the plan on the first pass.

## Issues Encountered

- Flutter/Dart are not installed, so `flutter analyze`, `flutter test` and all six builds could not run. Plugin API spellings in `local_platform.dart` follow the pinned research examples (flagged `[ASSUMED]` there) and must be compiled on a toolchain-equipped host; no build command was invented or emitted as runnable here.
- The Firestore/Functions emulators ran under Node 26 with a non-blocking warning that the configured Node 24 runtime differs; `firebase-tools@15.37.0` and the test both exited 0. `firestore-debug.log` is covered by the existing `*.log` ignore rule and was not committed.
- `gsd_run` is available only via the node shim; the protected-branch probe reports `master`, but this is the explicit sequential executor dispatch on the main working tree (`branching_strategy: none`, all prior plans committed here), so task commits proceeded on `master` with hooks enabled.
- Pre-existing untracked `.planning/research/.cache/*.json`, `.planning/state.json` and the orchestrator's uncommitted `.planning/config.json` edit were left untouched as out of scope.

## User Setup Required

None - no new external service or credential is introduced. End-of-phase UAT needs a toolchain-equipped desktop host with a user who is a recipient of a newly written event and the app open to see the local notification and the in-app limitation note.

## Known Stubs

| File | Detail | Resolution |
|------|--------|-----------|
| `app/test/desktop_notifications_test.dart` | Five named cases carry MISSING sentinels; `flutter test` not runnable here | Execute on a toolchain-equipped host at end-of-phase UAT |
| `app/lib/core/notifications/local_platform.dart` | Task 3 human-check: runtime presentation and platform guard cannot be exercised here | Verify on a toolchain-equipped desktop host with a recipient UID and the app running |

Recorded in `.planning/WINDOWS.md` alongside the pre-existing stubs.

## Threat Flags

None. All new surface (server event write, recipient-only collection, whitelisted payload rendering, desktop platform selection, local notification presentation) is already in the plan's `<threat_model>` register T-03-12 through T-03-15 and T-03-SC. No new endpoint, auth path, credential or client write path was added, and `notification_events` is server-written only.

## Next Phase Readiness

- Ready for end-of-phase UAT: all four plan gates pass locally (27 unit tests, rules static gate, emulator integration, desktop source gate); only the genuine human judgment items above remain.
- Phase 4 can consume `notification_events` as the stable server-written event source; the facade's platform seam is unchanged for mobile/Web push.
- Blockers in code: none. Runtime desktop presentation and non-recipient rule denial remain UAT/Phase 5 items, not code defects.

---
*Phase: 03-flutter-core-auth-routing-push-client*
*Completed: 2026-11-25*

## Self-Check: PASSED

- All nine plan artifacts plus `03-04-SUMMARY.md` exist on disk.
- All three task commits (`35afe89`, `e57a397`, `954a11d`) are ancestors of HEAD.
- All four plan gates re-run green: 27/27 unit tests, `RULES_EVENT_SCAFFOLD_OK`, emulator integration exit 0, `DESKTOP_FALLBACK_OK`.
- `grep -c 'allow read: if false' firestore.rules` = 1; `notification_events` occurrences = 3; no `if true` and all five existing collection rules intact.
- No real credential, VAPID key or FCM token literal was introduced in any committed file.
