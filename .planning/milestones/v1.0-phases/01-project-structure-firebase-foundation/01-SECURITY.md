---
phase: "1"
slug: "project-structure-firebase-foundation"
status: verified
threats_open: 0
asvs_level: 1
created: "2026-11-24"
---

# Phase 1 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| developer checkout → npm registry | Dependencies installed from a public registry | Package tarballs, lockfile, npm scripts |
| CLI descriptor → Firebase project | Local config binds source to an external Firebase/GCP project | Project aliases, emulator ports, credential paths |
| local config files → git | Placeholder config must never carry real credentials | Email/Password Auth config, VAPID key, service-account JSON |
| web host → browser service worker | `firebase-messaging-sw.js` is root-served and executable | Browser push registration and message events |
| rules file → Firestore emulator/deploy | Rules decide what the untrusted client may read/write | Five collection documents and role claims |
| developer CLI → Firebase Auth | Admin SDK writes role claims that bypass Firestore Rules | User UIDs, role claims, ADC credentials |
| documentation → operator | Setup and billing prose drives real console configuration | Enablement steps, VAPID keys, billing guardrails |
| operator console → GCP billing | Documented spend controls govern real money | Budget alerts, Cloud Run spend cap, billing account |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-01-01 | Information disclosure | `.env.example`, `.gitignore`, `.firebaserc` | high | mitigate | Empty placeholder keys, `demo-educonnect` alias, service-account and `.env` gitignore patterns | closed |
| T-01-02 | Denial of wallet | `functions/index.js` `exports.api` | high | mitigate | `maxInstances: 5`, `memory: '256MiB'`, `region: 'us-central1'`, no routes in Phase 1 | closed |
| T-01-03 | Tampering (supply chain) | `functions/package.json` | medium | mitigate | Exact pins, no install scripts, `engine-strict=true`, blocking-human legitimacy gate before install | closed |
| T-01-04 | Information disclosure | `app/lib/firebase_options.dart`, `app/web/index.html` | high | mitigate | `demo-educonnect` / `PLACEHOLDER_*` committed; real output stays untracked via SETUP.md | closed |
| T-01-05 | Tampering | `app/web/firebase-messaging-sw.js` | low | accept | Inert stub: no `importScripts`, no SDK URL, no message handler; Phase 3 wires and reviews it | closed |
| T-01-06 | Information disclosure / Elevation | `firestore.rules` `exams` match | high | mitigate | All exam reads denied in draft; sanitized projection is a Phase 2 function; TODO marker prevents treating draft as final | closed |
| T-01-07 | Elevation | `firestore.rules` `users/{uid}` update | high | mitigate | Owner update requires `roleUnchanged()`; create/delete admin-only; role read from token claim | closed |
| T-01-08 | Elevation / Repudiation | `scripts/setClaims.js` | high | mitigate | Role allowlist, merge existing claims before write, ADC-only credentials, no client-callable route | closed |
| T-01-09 | Information disclosure | `scripts/setClaims.js` CLI arguments | low | accept | UIDs supplied at runtime, never committed; service-account JSON gitignored; ADC is the only credential path | closed |
| T-01-10 | Denial of wallet | `docs/BILLING.md` | high | mitigate | Six verified billing facts: alerts are notification-only, cap is delayed Preview, only disabling billing is a true stop; maxInstances/memory/emulator-first carried | closed |
| T-01-11 | Tampering (supply chain) | `firebase-admin`, `firebase-tools` install | high | mitigate | Blocking-human npm legitimacy check plus no-postinstall verification before exact-pin install | closed |

*Status: open · closed · open — below high threshold (non-blocking)*
*Severity: critical > high > medium > low — only open threats at or above workflow.security_block_on count toward threats_open*
*Disposition: mitigate (implementation required) · accept (documented risk) · transfer (third-party)*

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-01 | T-01-05 | Service worker is an inert stub with no importScripts, SDK URL, or message handler; real push wiring is reviewed in Phase 3 | GSD plan 01-02 (planner + user-approved plan) | 2026-11-24 |
| AR-02 | T-01-09 | UIDs are operator-supplied at runtime and never committed; service-account JSON is gitignored and ADC is the only credential path | GSD plan 01-03 (planner + user-approved plan) | 2026-11-24 |

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-11-24 | 11 | 11 | 0 | gsd-secure-phase (orchestrator, ASVS L1 source checks) |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-11-24
