# Phase 01: User Setup Required

**Generated:** 2026-11-24
**Phase:** 01-project-structure-firebase-foundation
**Status:** Incomplete

Complete these items before the committed placeholder config can point at a real Firebase project. The agent automated everything possible (committed `.env.example`, `.gitignore`, `firebase.json`, `.firebaserc`); these items require human access to the Firebase/GCP dashboards. No real credentials exist in this environment, and none may be committed.

## Environment Variables

| Status | Variable | Source | Add to |
|--------|----------|--------|--------|
| [ ] | `GOOGLE_APPLICATION_CREDENTIALS` | Firebase Console → Project settings → Service accounts → Generate new private key (JSON). Point this var at the local path of that JSON. | local `.env` (gitignored) |
| [ ] | `VAPID_PUBLIC_KEY` | Firebase Console → Cloud Messaging → Web Push certificates → Generate key pair → copy the **public** key only. The private key must never be committed. | local `.env` / runtime `--dart-define` |
| [ ] | `API_BASE_URL` | Local value: emulator host (`http://localhost:5001` for web/desktop, `http://10.0.2.2:5001` from the Android emulator). | local `.env` (gitignored) |

## Account Setup

- [ ] **Create the Firebase project** (the committed alias `demo-educonnect` is a placeholder; it is not a real project)
  - URL: https://console.firebase.google.com/ → Add project
  - Skip if: A dedicated fresh project already exists for EduConnect

## Dashboard Configuration

- [ ] **Enable Blaze (pay-as-you-go) with a billing account**
  - Location: Firebase Console → Upgrade (Blaze) → link billing account
  - Gen 2 Functions require Blaze; Spark cannot deploy functions
  - Note: Blaze has no hard spend cap by default — see the budget items below

- [ ] **Enable Email/Password authentication**
  - Location: Firebase Console → Authentication → Sign-in method → Email/Password → Enable

- [ ] **Configure low-threshold budget alerts**
  - Location: GCP Console → Billing → Budgets & alerts
  - Set alerts at low thresholds; a budget alert only **notifies** — it is not a spend cap

- [ ] **Configure a Cloud Run functions spend cap and instance limit**
  - Location: GCP Console → Cloud Run functions → spend cap; function config `maxInstances`
  - This is the mitigation that governs Cloud Functions for Firebase, but it is Preview and enforcement is delayed — overages during the delay are billed. The only true stop is disabling billing. Full contract is owned by `docs/BILLING.md` in plan 04.

- [ ] **Generate a Web Push (VAPID) key pair**
  - Location: Firebase Console → Cloud Messaging → Web Push certificates
  - Commit only the public key placeholder; keep the private key local

## Verification

The toolchain-free skeleton is already verifiable locally with no credentials:

```bash
node --check functions/index.js
npm --prefix functions test
```

Expected: `node --check` exits 0; `npm --prefix functions test` reports `# pass 4` / `# fail 0`.

Credential-dependent verification requires your own toolchain and project (not available in this environment):

```bash
export GOOGLE_APPLICATION_CREDENTIALS=/secure/path/to/service-account.json
firebase emulators:start --only auth,functions,firestore --project <your-project-id>
```

Expected: Auth on 9099, Functions on 5001, Firestore on 8080, Emulator UI on 4000; no live spend.

---

**Once all items complete:** Mark status as "Complete" at top of file.
