---
phase: "10"
slug: "broadcast-announcements"
status: verified
threats_open: 0
asvs_level: 1
created: "2026-12-13"
---

# Phase 10 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| admin client → Functions | Announcement send/estimate/history | Audience choice, plain text, request_id |
| Functions → Firestore | Server-resolved audiences, rate counter, announcement doc | recipient_uids, counts, announcement id |
| Functions → FCM | Topic/multicast pushes post-commit | Opaque kind payload |
| rules → client | announcements recipient-scoped; rate_limits deny-all | Announcement ids only |
| client → topic | Subscribe route (server) + guarded client call | Caller's own tokens |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-10-01 | Spoofing / Elevation | admin announcement routes | high | mitigate | Admin mount + authorizePrivileged; teacher 403; uid from req.caller | closed |
| T-10-02 | Tampering | body fields | high | mitigate | Body allow-list; server resolves audience/count; unknown keys 422 | closed |
| T-10-03 | Information disclosure | text/PII into audit/push | high | mitigate | Summary allow-list + payload whitelist; exact key-set tests | closed |
| T-10-04 | Denial of service | admin flooding | medium | mitigate | Transactional 5/min counter; 429; no writes on refusal | closed |
| T-10-05 | Repudiation | retried transaction/client | medium | mitigate | State-only transaction with co-written audit; delivery post-commit; request_id in-tx | closed |
| T-10-06 | Information disclosure | tokens/body into topic/events/audit | high | mitigate | Per-kind payload whitelist; audit allow-list; persisted event key tests | closed |
| T-10-07 | Tampering | class audience mix-ups | high | mitigate | Resolve from classes/{classId} in-tx; dedupe; read-set assertion | closed |
| T-10-08 | Elevation of privilege | subscribe for another uid / admin | high | mitigate | Fresh role; admin refused 403; only caller's doc read | closed |
| T-10-09 | Denial of service | unbounded fan-out | medium | mitigate | 500 recipients/event, 500 tokens/multicast, 1000/topic, 5/min | closed |
| T-10-10 | Repudiation | retry duplicate topic send | medium | mitigate | Delivery post-commit only; request_id replay skips delivery | closed |
| T-10-11 | Information disclosure | non-recipient reads | high | mitigate | Rule: audience all OR uid in recipient_uids; adversarial contexts + query shapes | closed |
| T-10-12 | Tampering | forged announcement/rate docs | high | mitigate | `write: if false`; deny-all rate_limits; four-context adversarial checks | closed |
| T-10-13 | Tampering (XSS) | operator text as markup | high | mitigate | Fixed plain-text copy keyed by kind; no HTML path; SW never reads payload body | closed |
| T-10-14 | Spoofing / Elevation | stale admin client topic subscribe | medium | mitigate | Server route authoritative with fresh role; client guarded; residual window documented | closed |
| T-10-15 | Information disclosure | privileged data after 403 | high | mitigate | Fail-closed status-keyed copy; stale entries cleared; tests | closed |
| T-10-16 | Tampering | client-computed count | medium | mitigate | Server value only; body never carries count; widget test | closed |
| T-10-17 | Repudiation | double tap / retry | medium | mitigate | In-flight lock; Retry reuses request_id; server idempotent 200 | closed |
| T-10-SC | Tampering (supply chain) | package installs | high | mitigate | No new packages; future installs pass the legitimacy gate | closed |

---

## Accepted Risks Log

No accepted risks beyond the documented stale-token window (A-10-05/A-10-09) already covered by T-10-14's mitigation note; no threat is left open.

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|--------------|--------|------|--------|
| 2026-12-13 | 18 | 18 | 0 | gsd-secure-phase (orchestrator, ASVS L1 source checks + adversarial emulator suite) |

---

## Sign-Off

- [x] All threats have a disposition
- [x] Accepted risks documented
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-12-13
