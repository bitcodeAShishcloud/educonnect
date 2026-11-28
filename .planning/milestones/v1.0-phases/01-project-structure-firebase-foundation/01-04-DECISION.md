# Plan 01-04 — Resolved Decision: Cloud Run functions spend-cap amount

**Resolved:** 2026-11-24
**Source:** `checkpoint:decision` "Cloud Run functions spend-cap amount" — Task 1 of `01-04-PLAN.md`
**User response (verbatim):** `smallest-positive-cap`

## Selection

`smallest-positive-cap`

Full option name: **Smallest accepted positive cap, with alerts below it (recommended)**.

## Operator instruction carried into `docs/BILLING.md`

Configure the smallest positive Cloud Run functions spend cap the GCP console accepts, with low-threshold budget alerts below it. The exact console minimum is not verifiable in this environment (research assumption A3), so the operator must confirm the accepted value in the console. This instruction is reproduced verbatim in the `docs/BILLING.md` guardrail section.

## Non-negotiable caveats (preserved with the selection)

- A budget alert is notification-only — it never pauses usage or charges.
- The Cloud Run functions spend cap is **Preview**: enforcement can be delayed by several minutes, overages during that delay are billed, and the budget should be set slightly below the absolute limit.
- **No cap is instantaneous or hard.** The only true stop is disabling billing.
- `maxInstances: 5`, `256 MiB`, region `us-central1`, and emulator-first development remain mandatory regardless of the chosen cap amount.

This record is deliberately placeholder-only: it contains no real Firebase project ID, API key, service-account content, or private key.
