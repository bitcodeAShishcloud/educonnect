---
phase: "6"
slug: "permission-model-audit-foundation"
status: verified
threats_open: 0
asvs_level: 1
created: "2026-12-12"
---

# Phase 6 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| client → Functions | Bearer tokens, teacher actions, admin permission writes | ID token, permission target, filters |
| Functions → Firestore | Admin SDK owns users.permissions and audit_logs | Permission flags, audit entries, role |
| rules → client | audit_logs deny-all; users self-update only fcm_tokens | FCM tokens only |
| client → admin screens | Rendered projections only; 403 fails closed | Audit rows (projection), permission state |
| operator → Firestore TTL | Deploy-time TTL policy | expire_at |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-06-01 | Elevation of privilege | users.permissions write paths | high | mitigate | Admin mount only; owner rule `hasOnly(['fcm_tokens'])`; adversarial denial test | closed |
| T-06-02 | Spoofing / Elevation | demoted admin stale claim | high | mitigate | `authorizePrivileged` compares fresh doc role vs token role → 401 TOKEN_STALE; one client refresh | closed |
| T-06-03 | Information disclosure | audit_logs reads | high | mitigate | Deny-all rules; admin-only API; projection drops expire_at; adversarial contexts | closed |
| T-06-04 | Information disclosure | audit summaries | high | mitigate | `assertSafeSummary` allow-list; no spreads; enumerated action test | closed |
| T-06-05 | Repudiation | duplicate audit on retry | medium | mitigate | Audit write inside the same transaction; retry test asserts one row | closed |
| T-06-06 | Denial of service | last admin removal | high | mitigate | Transactional admin-count guard on claims + delete; rules delete closed; 409 | closed |
| T-06-07 | Elevation / Spoofing | role doc/claim divergence | high | mitigate | Claims route converges users.role transactionally; mismatch fails closed | closed |
| T-06-08 | Injection | audit query params | medium | mitigate | Typed validation; action allow-list; `limit+1` bounded read | closed |
| T-06-09 | Repudiation | mutation without audit | high | mitigate | `runAuditedTransaction` co-writes audit; side effects post-commit | closed |
| T-06-10 | Elevation of privilege | UI-only enforcement | high | mitigate | Server `requirePermission` is the control; UI advisory only; direct-call 403 test | closed |
| T-06-11 | Session / DoS | stale state / retry loop | medium | mitigate | Exactly one forced refresh + retry; invalidation on 403/resume | closed |
| T-06-12 | Information disclosure | raw 403 message | medium | mitigate | Fixed client copy by status code; server string never rendered | closed |
| T-06-13 | Information disclosure | admin screens on 403 | high | mitigate | Fail-closed body with zero rows; mount guard + `authorizePrivileged` | closed |
| T-06-14 | Tampering | optimistic switch state | medium | mitigate | Revert on failure; switches disabled during write; widget test | closed |
| T-06-15 | Information disclosure / Injection | UI filters / unprojected fields | medium | mitigate | Client date validation; server validates all params; projection-only render | closed |
| T-06-SC | Tampering (supply chain) | package installs | high | mitigate | No new packages; any future install passes the legitimacy gate | closed |

---

## Accepted Risks Log

No accepted risks. All 15 phase threats and the shared supply-chain entry are mitigated.

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-12-12 | 16 | 16 | 0 | gsd-secure-phase (orchestrator, ASVS L1 source checks) |

---

## Sign-Off

- [x] All threats have a disposition
- [x] Accepted risks documented (none)
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-12-12
