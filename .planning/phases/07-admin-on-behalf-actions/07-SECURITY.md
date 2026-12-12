---
phase: "7"
slug: "admin-on-behalf-actions"
status: verified
threats_open: 0
asvs_level: 1
created: "2026-12-12"
---

# Phase 7 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| admin client → Functions | Admin token + selected teacher target | Admin uid, target uid, form input |
| Functions → Firestore | Subject-derived ownership and audit | teacher_id, on_behalf_of, audit entries |
| Functions → FCM | Post-commit notifications | Opaque payload |
| rules → client | meetings/exams Admin-SDK-only; audit deny-all | None directly |
| client screens → admin UI | Read-only projections | Metadata, submissions, audit rows |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-07-01 | Elevation of privilege | on-behalf context/routes | high | mitigate | Target must exist and be a teacher; fresh caller role; admin mount; 404/422/403 tests | closed |
| T-07-02 | Tampering | ownership split-brain | high | mitigate | Class ownership checked in the create transaction; mismatch 409 writes nothing | closed |
| T-07-03 | Repudiation | silent attribution | high | mitigate | Actor from caller, on_behalf_of from subject, co-written transactionally; both asserted | closed |
| T-07-04 | Tampering / DoS | duplicate audit/push on retry | medium | mitigate | Claim pattern; notifier only for winner; retry tests | closed |
| T-07-05 | Information disclosure | audit summary secrets | medium | mitigate | SUMMARY_KEYS whitelist (class_id, status); exact-key test | closed |
| T-07-06 | Elevation of privilege | exam on-behalf impersonation | high | mitigate | Target validated; admin mount; ownership from ctx; emulator test | closed |
| T-07-07 | Tampering | spoofed body teacher_id | high | mitigate | Owner from exam doc; mismatch 409 before writes; status unchanged asserted | closed |
| T-07-08 | Denial of service | in-window close voids attempts | high | mitigate | 409 EXAM_WINDOW_ACTIVE; emulator proves student read succeeds while close refused | closed |
| T-07-09 | Information disclosure | answer key via metadata/audit | high | mitigate | Fixed metadata whitelist; summaries class_id/status only; raw-body absence asserted | closed |
| T-07-10 | Repudiation | duplicate audit/push | medium | mitigate | Winning-claim-only audit; post-commit notifier; repeat tests | closed |
| T-07-11 | Information disclosure | all results non-admin | high | mitigate | Admin mount + ownership re-check; 403 screen renders no rows; widget test | closed |
| T-07-12 | Information disclosure | on_behalf_of PII | medium | mitigate | Projection adds exactly one uid field; no secret; rendered once | closed |
| T-07-13 | Tampering / Repudiation | Dart constant drift | medium | mitigate | Dart mirror test asserts all five action codes | closed |
| T-07-14 | Elevation of privilege | client filters as authz | medium | mitigate | Filters narrow only; server mount/ownership authoritative | closed |
| T-07-15 | Elevation of privilege | picker repoints identity | high | mitigate | Local Riverpod state only; widget test asserts teacherUidProvider untouched | closed |
| T-07-16 | Spoofing | stale picker target | medium | mitigate | 409/404 typed; UI fixed copy refreshes lists and clears selection | closed |
| T-07-17 | Information disclosure | non-admin screens | medium | mitigate | Pushed only from admin Overview; 403 shows no data; routes admin-guarded | closed |
| T-07-18 | Repudiation | hidden attribution | medium | mitigate | Pinned banner on every on-behalf screen; audit chip is durable record | closed |
| T-07-SC | Tampering (supply chain) | package installs | high | mitigate | No new packages; any install passes the legitimacy gate | closed |

---

## Accepted Risks Log

No accepted risks. All 18 phase threats and the shared supply-chain entry are mitigated.

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|--------------|--------|------|--------|
| 2026-12-12 | 19 | 19 | 0 | gsd-secure-phase (orchestrator, ASVS L1 source checks) |

---

## Sign-Off

- [x] All threats have a disposition
- [x] Accepted risks documented (none)
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-12-12
