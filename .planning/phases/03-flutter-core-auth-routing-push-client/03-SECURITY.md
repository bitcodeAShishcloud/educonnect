---
phase: "3"
slug: "flutter-core-auth-routing-push-client"
status: verified
threats_open: 0
asvs_level: 1
created: "2026-11-25"
---

# Phase 3 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| user → Flutter auth screen | Credentials entered by the user | Email, password (never stored/logged) |
| Flutter client → Firebase Auth | ID tokens carry the authoritative role claim | ID token, `role` claim |
| Flutter client → Firestore | Owner-only token writes and recipient-only event reads under rules | `fcm_tokens`, `notification_events` |
| browser → service worker | Root-scoped SW handles background push | FCM payload, placeholder config |
| Cloud Functions → Firestore | Server writes notification events alongside FCM fan-out | Whitelisted event fields, recipient UIDs |
| desktop client → local notifications | Platform facade presents only known event kinds | Plain-text payload fields |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-03-01 | Spoofing | sign-in screen | high | mitigate | Credentials only via `signInWithEmailAndPassword`; no storage/logging/prefill; UI-SPEC generic error copy | closed |
| T-03-02 | Elevation of privilege | auth providers | high | mitigate | Role decoded only from Firebase ID token; allowlist; unknown → no role | closed |
| T-03-03 | Information disclosure | role router | high | mitigate | Three separate dashboards, no cross-role imports; CR-01 fix removed cached nested Navigator so refresh re-routes | closed |
| T-03-04 | Tampering | error banner | medium | mitigate | Plain-text `{error:{code,message}}`; no HTML rendering | closed |
| T-03-05 | Elevation of privilege | token refresh hook | high | mitigate | Only boolean `tokenRefreshRequired` consumed; role always re-decoded from forced token | closed |
| T-03-06 | Tampering / Repudiation | claims refresh observer | high | mitigate | Foreground resume forces `getIdToken(true)`; WR-03 fix retains last role on transient failure and clears fail-closed | closed |
| T-03-07 | Information disclosure | adaptive shell destinations | high | mitigate | Destinations from rebuilt claim only; server rules/requireRole authoritative | closed |
| T-03-08 | Information disclosure | token logout path | high | mitigate | Exact presenting token removed with `arrayRemove([token])`, never whole array | closed |
| T-03-09 | Tampering | token write | high | mitigate | Owner-only `arrayUnion` after dedupe; `roleUnchanged()` rules prevent role edit | closed |
| T-03-10 | Spoofing / Tampering | service worker | high | mitigate | Root-scoped, one pinned compat SDK, `PLACEHOLDER_*` only, official background handler | closed |
| T-03-11 | Tampering | foreground toast | medium | mitigate | Plain-text body, three-line clamp, latest-wins | closed |
| T-03-12 | Information disclosure | desktop event persistence | high | mitigate | Field-by-field whitelist; no payload spread; no answer-key field | closed |
| T-03-13 | Elevation of privilege | event Firestore rules | high | mitigate | Recipient-only `arrayContains` read, `write: if false`, no catch-all; CR-02 fix added composite index and structured error logging | closed |
| T-03-14 | Tampering | desktop local notification kind switch | high | mitigate | Only three known kinds rendered as plain text; unknown kinds ignored | closed |
| T-03-15 | Spoofing | platform selection | high | mitigate | `kIsWeb`/`defaultTargetPlatform` guard; no FCM calls on desktop, fallback labeled honestly | closed |
| T-03-SC | Tampering (supply chain) | package installs | high | mitigate | No new packages; existing pins reused; future installs gated by legitimacy checkpoint | closed |

---

## Accepted Risks Log

No accepted risks. All 15 phase threats and the shared supply-chain entry are mitigated.

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-11-25 | 16 | 16 | 0 | gsd-secure-phase (orchestrator, ASVS L1 checks + code-review fixes) |

---

## Sign-Off

- [x] All threats have a disposition
- [x] Accepted risks documented (none)
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-11-25
