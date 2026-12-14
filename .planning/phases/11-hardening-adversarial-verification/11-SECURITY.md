---
phase: "11"
slug: "hardening-adversarial-verification"
status: verified
threats_open: 0
asvs_level: 1
created: "2026-12-13"
---

# Phase 11 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| admin client → Functions | Permission changes, claims role changes | Admin token, target uid |
| Functions → Firestore | Fresh permission reads, transactional mutations + audit | Permissions, audit rows, quotas |
| destructive client → rules | Audit/announcement/attempt documents | No client writes allowed |
| docs → operator | Honest test/billing truth | Commands, exit codes, quota estimate |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-11-01 | Elevation of privilege | revoked teacher cached token | high | mitigate | Server-side fresh read + 403 PERMISSION_REQUIRED proven on the very next request (same token, no re-sign-in) | closed |
| T-11-02 | Elevation of privilege | demoted admin stale claim | high | mitigate | 401 TOKEN_STALE on privileged mounts; /auth/me 200 asserted only as documented recovery read | closed |
| T-11-03 | Information disclosure | closed-exam content / cancelled room secret | high | mitigate | Non-holder 404; outsider 403 before status; room-field absence parsed-body asserted on 403 and 409 | closed |
| T-11-04 | Tampering / Elevation | audit tamper / permission self-grant | high | mitigate | Deny-all rules checks stay green; new assertFails for permissions-only and fcm_tokens+permissions updates | closed |
| T-11-05 | Denial of service | crafted oversized cursor | medium | mitigate | Millis cap 253402300799999 in both decoders → INVALID_CURSOR 422; page-2 document-id order proven | closed |
| T-11-06 | Tampering | side effects in retried transactions (publish/archive/reassign) | high | mitigate | Forced-retry fake tests assert exactly one notifier set and one audit row from store contents | closed |
| T-11-07 | Repudiation | sequential repeat duplication | medium | mitigate | Emulator repeat-call counts scoped by action/target/request_id | closed |
| T-11-08 | Tampering (evidence integrity) | overclaimed concurrency proof | medium | accept | Accepted residual: true interleaving unforceable in fake/emulator seams; scope stated explicitly, left as operator UAT (A-11-05) | closed (accepted) |
| T-11-09 | Tampering | misleading quota/billing claims | high | mitigate | Verbatim estimate-status line, unsoftened caveat cross-link, inputs beside totals, aggregation footnote | closed |
| T-11-10 | Repudiation | fake green results | high | mitigate | In-place recording with exact commands/exit codes from this run; one file per fresh session; gated targets UAT | closed |
| T-11-SC | Tampering (supply chain) | package installs | high | mitigate | No packages installed; rules-unit-testing already legitimacy-verified; future installs gated | closed |

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-01 | T-11-08 | True concurrent-transaction interleaving cannot be forced in fake-Firestore or emulator seams; proofs use callback-retry + repeat-call and the boundary is documented as operator UAT (A-11-05), consistent with Phases 8–10. | Phase 11 plan set (research + user-approved context) | 2026-12-13 |

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|--------------|--------|------|--------|
| 2026-12-13 | 11 | 11 | 0 | gsd-secure-phase (orchestrator, ASVS L1 + adversarial emulator evidence) |

---

## Sign-Off

- [x] All threats have a disposition
- [x] Accepted risks documented
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-12-13
