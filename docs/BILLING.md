# EduConnect — Blaze Cost Reality and Mandatory Guardrails (Phase 1)

This document is the operator-facing truth about money. Read it before linking a billing account.
It contains no real account data and authorizes no live resource creation.

## The six facts

1. **Blaze is mandatory for Gen 2 Functions.** Cloud Functions for Firebase 2nd gen requires the
   **Blaze** (pay-as-you-go) plan with a linked billing account; Spark cannot deploy functions.
   Linking a billing account auto-upgrades the project to Blaze. Blaze has **no hard spend cap by
   default**.

2. **A budget alert is NOT a spend cap.** It only sends notifications when a threshold is
   crossed; it does not pause usage, stop functions, or prevent charges. A "$0 budget alert" was
   never a protection mechanism.

3. **A spend cap on Cloud Run functions governs Cloud Functions for Firebase.** Both generations
   of Cloud Functions for Firebase rely on Cloud Run functions, so a Cloud Run functions spend
   cap is effectively a spend cap for our functions too. This is the mitigation the project
   relies on — but see fact 4.

4. **Even that spend cap is not a hard cap.** It is **Preview**: enforcement can be delayed by
   several minutes, and any spend during that delay is billed. Configure the budget slightly
   below your absolute limit. **No cap is instantaneous or hard.** The only true stop is
   **disabling billing**.

5. **Mandatory guardrails (all of them, not just the cap).**
   - **Spend-cap amount — Task 1 selection, verbatim: `smallest-positive-cap`** — configure the
     smallest positive Cloud Run functions spend cap the GCP console accepts, with low-threshold
     budget alerts below it. The exact console minimum cannot be verified in this environment
     (research assumption A3); the operator must confirm it in the console and keep the alerts
     beneath it. Remember fact 4: the cap is delayed and **not a hard cap**.
   - Low-threshold budget alerts (notify only — fact 2).
   - `maxInstances: 5` — already set in `functions/index.js`.
   - `256 MiB` memory — already set in `functions/index.js`.
   - Region pinning `us-central1` — already set in `functions/index.js`.
   - **emulator-first** development so live deploys are rare: use
     `firebase emulators:start --only auth,functions,firestore --project demo-educonnect`.
   - Note: function container storage incurs a small charge even inside the free invocation
     quota (Artifact Registry storage above the small free allowance).

6. **No-cost quota cycles differ.** Functions quotas reset **monthly**; Firestore quotas reset
   **daily** at `50K reads` / 20K writes / 20K deletes per day (they do not roll over). The main
   Firestore read-cost driver is realtime listeners plus security-rule `get()` lookups, which bill
   a read even on denial — paginate and cache rather than listening to whole collections.

## Blunt summary

A $0 budget alert alone never kept anything free.
