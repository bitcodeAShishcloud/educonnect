---
phase: "8"
slug: "exam-continuity-cancel-unpublish"
status: verified
threats_open: 0
asvs_level: 1
created: "2026-12-12"
---

# Phase 8 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| student client → Functions | Exam fetches, autosave and submits (client time never trusted) | Answers, attempt holder identity |
| Functions → Firestore | Admin SDK writes attempts, meeting/exam states, submissions | started_at/deadline snapshots, statuses |
| rules → client | exam_attempts deny-all; meetings/exams/submissions Admin-SDK-only | None directly |
| Functions → FCM | Secret-free cancellation payloads post-commit | classId, meetingId |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-08-01 | Tampering | forged exam_attempts | high | mitigate | Rules deny all client access; id/fields derive from verified uid and server-held exam; adversarial harness | closed |
| T-08-02 | Information disclosure | attempt IDOR | high | mitigate | No direct client read; API uses `req.user.uid` only; rules deny reads | closed |
| T-08-03 | Tampering | deadline re-stamp | high | mitigate | Write-once transaction; second-fetch timestamps unchanged asserted; client sends no time | closed |
| T-08-04 | Tampering | unpublish bypass with attempts | high | mitigate | Attempt-existence check in transaction; 409 EXAM_HAS_ATTEMPTS | closed |
| T-08-05 | Elevation of privilege | unpublish route guard | high | mitigate | Inside admin mount; target validated; owner check before writes | closed |
| T-08-06 | Information disclosure | cancelled meeting room secret | high | mitigate | Status gate after membership; 409 body with no room fields; emulator absence asserted | closed |
| T-08-07 | Information disclosure | cancel push carries room | high | mitigate | Dedicated payload {kind, classId, meetingId}; exact key-set test | closed |
| T-08-08 | Repudiation | duplicate push/audit on retry | medium | mitigate | Claim transaction; winner-only post-commit notify; repeat test | closed |
| T-08-09 | Elevation of privilege | cross-teacher cancel / spoofed picker | high | mitigate | Ownership branch in transaction; TARGET_MISMATCH 409; admin mount | closed |
| T-08-10 | Elevation of privilege | unaudited cascade bulk mutation | high | mitigate | Admin mount; target validated; actor + counts in audit | closed |
| T-08-11 | Tampering / Repudiation | retry duplicates | high | mitigate | State + audit in transaction only; pushes post-commit; forced-retry test | closed |
| T-08-12 | Denial of service | revoke destroys attempt | high | mitigate | Attempt-aware cascade: draft only with zero attempts, closed otherwise; submit-after-revoke proof | closed |
| T-08-13 | Denial of service | cascade truncation | medium | mitigate | Limit+1 truncation detection, bounded follow-ups, composite indexes | closed |
| T-08-14 | Information disclosure | event copy renders room link | high | mitigate | Copy branch reads only the kind; joinUrl test asserts fixed body | closed |
| T-08-15 | Tampering | injected event payload | medium | mitigate | `knownDesktopEventKinds` whitelist and fixed copy from kind only | closed |
| T-08-16 | Information disclosure | cancelled meeting offers Join | medium | mitigate | CTA suppressed from server status; 409 remains authority; widget test | closed |
| T-08-SC | Tampering (supply chain) | package installs | high | mitigate | No new packages; any future install passes the legitimacy gate | closed |

---

## Accepted Risks Log

No accepted risks. All 16 phase threats and the shared supply-chain entry are mitigated.

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-12-12 | 17 | 17 | 0 | gsd-secure-phase (orchestrator, ASVS L1 source checks) |

---

## Sign-Off

- [x] All threats have a disposition
- [x] Accepted risks documented (none)
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-12-12
