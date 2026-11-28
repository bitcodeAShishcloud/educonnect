---
phase: "5"
slug: "rules-final-build-docs-tests"
status: verified
threats_open: 0
asvs_level: 1
created: "2026-11-28"
---

# Phase 5 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| Client → Firestore rules | Finalized rules gate every direct client read/write | Uid claims, class membership, FCM tokens |
| Emulator harness → rules | Credential-free adversarial checks against `demo-educonnect` | Synthetic student/teacher identities, rule outcomes |
| Functions integration → emulator | One file per fresh emulator session | Notification events, count assertions |
| Docs → operator | Build/test results and limitation copy drive real decisions | Commands, exit codes, artifact paths, cost caveats |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-05-01 | Elevation of privilege | `users/{uid}.role` | high | mitigate | Role immutable to clients; `hasOnly(['fcm_tokens'])` + `roleUnchanged()`; harness denies student role writes | closed |
| T-05-02 | Information disclosure | exam answer key | high | mitigate | `exams` read/write deny-all; harness denies student exam read | closed |
| T-05-03 | Information disclosure | class roster | medium | mitigate | Membership-scoped read on verified uid; unfiltered list and other-teacher reads denied; both shipped query shapes proven by `assertSucceeds` | closed |
| T-05-04 | Tampering | submissions | high | mitigate | `submissions` deny-all; harness denies client create and reads | closed |
| T-05-05 | Tampering | integration test state | medium | mitigate | One integration file per fresh emulator session; exact command recorded | closed |
| T-05-06 | Repudiation | build claims | medium | mitigate | Exact command, exit code and artifact path recorded; only Web executed, Linux toolchain-gated UAT | closed |
| T-05-07 | Misleading cost truth | `docs/BUILD.md` | medium | mitigate | No-hard-cap caveat retained and cross-linked to `docs/BILLING.md`; exact phrase grep-gated; provenance corrected to 05-UI-SPEC | closed |
| T-05-08 | Repudiation | PWA claims | medium | mitigate | Icon binaries and SW pin listed as prerequisites; Lighthouse marked operator UAT; no unrun audit claimed | closed |
| T-05-09 | Repudiation | build matrix | low | mitigate | `TEST-RESULTS.md` cites Web only as built here; other targets toolchain-gated UAT | closed |
| T-05-SC | Tampering (supply chain) | package installs | high | mitigate | No new app packages installed; approved dependencies reused; CMake/ninja from system package manager; future installs gated | closed |

---

## Accepted Risks Log

No accepted risks. All nine phase threats and the shared supply-chain entry are mitigated.

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-11-28 | 10 | 10 | 0 | gsd-secure-phase (orchestrator, ASVS L1 + adversarial emulator evidence) |

---

## Sign-Off

- [x] All threats have a disposition
- [x] Accepted risks documented (none)
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-11-28
