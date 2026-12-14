---
phase: "9"
slug: "class-overrides-safe-cascades"
status: verified
threats_open: 0
asvs_level: 1
created: "2026-12-13"
---

# Phase 9 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| admin client → Functions | Reassign/membership/archive requests | Target uids, class id, deltas |
| Functions → Firestore | Transactions own class ownership, membership, archive cascade | teacher_id, student_ids, archived_at, statuses |
| rules → client | classes membership-scoped; meetings/exams/submissions/attempts Admin-SDK-only | Membership-derived reads |
| Functions → FCM | Post-commit secret-free pushes | kind, classId, meetingId |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-09-01 | Elevation of privilege | teacher self-reassignment | high | mitigate | Reassign on admin mount only; generic PATCH drops teacher_id (422); 403 asserted | closed |
| T-09-02 | Tampering | bare teacher flip | high | mitigate | Single reassign claim+drain path; all live exams/meetings aligned; closed history untouched | closed |
| T-09-03 | Information disclosure | old teacher retains access | high | mitigate | Drain transfers live exams and flips teacher_id; next-request denial asserted | closed |
| T-09-04 | Elevation of privilege | forged target uid/role | high | mitigate | Fresh user read in transaction: 404/422; body role never consulted | closed |
| T-09-05 | Tampering | full-array replace | high | mitigate | Explicit add/remove deltas on fresh read; added uids validated as existing students | closed |
| T-09-06 | Information disclosure | audit/push leaks | medium | mitigate | Scalar summary allow-lists; per-kind payload whitelists; exact key-set tests | closed |
| T-09-07 | Tampering | hard deletion on archive | high | mitigate | Archive writes only a marker + soft transitions; preserved artifacts deep-equal tested | closed |
| T-09-08 | Repudiation | duplicate audit/push | high | mitigate | Claim transaction; winner-only post-commit pushes; concurrent tests assert one set | closed |
| T-09-09 | Denial of service | unbounded cascade | medium | mitigate | Limit+1 truncation probe, pass cap with loud stop, 120/120 scale proof | closed |
| T-09-10 | Tampering | writes into archived class | high | mitigate | 409 CLASS_ARCHIVED inside create/publish transactions; publish re-reads in-tx | closed |
| T-09-11 | Information disclosure | ongoing meeting joinable after archive | medium | accept | Accepted per never-force-end lock; membership/teacher gates remain; documented A-09-04; admin can still end it | closed (accepted) |
| T-09-12 | Denial of service | missing production indexes | medium | mitigate | `meetings(class_id,status)`, `exams(class_id,status)` declared + parsing test; deploy is operator handoff | closed |
| T-09-13 | Elevation of privilege | client-only disabling | high | mitigate | UI is presentation; emulator proves 409/403 server-side | closed |
| T-09-14 | Information disclosure | raw message/room leak | medium | mitigate | Fixed status-keyed copy; desktop branches never read room fields; contract test | closed |
| T-09-15 | Tampering | optimistic mutation/double submit | medium | mitigate | Reload-only, screen lock, double-tap test asserts one request | closed |
| T-09-16 | Information disclosure | archived card edit controls | low | mitigate | Archived card builds no edit widgets; absence asserted by key/label | closed |
| T-09-SC | Tampering (supply chain) | package installs | high | mitigate | No packages installed; future installs pass the legitimacy gate | closed |

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-01 | T-09-11 | An ongoing meeting is never force-ended (locked Phase 8 decision); it stays member-gated and an admin can end it manually. Documented as A-09-04. | Phase 9 plan set (user-locked never-force-end) | 2026-12-13 |

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|--------------|--------|------|--------|
| 2026-12-13 | 17 | 17 | 0 | gsd-secure-phase (orchestrator, ASVS L1 source checks) |

---

## Sign-Off

- [x] All threats have a disposition
- [x] Accepted risks documented
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-12-13
