---
phase: "2"
slug: "cloud-functions-backend-contract"
status: verified
threats_open: 0
asvs_level: 1
created: "2026-11-25"
---

# Phase 2 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| client → Functions HTTPS | Public `/api/<role>/<resource>` routes receive untrusted bodies and bearer tokens | Tokens, role claims, exam answers, meeting metadata |
| Functions → Firebase Auth | Admin SDK verifies ID tokens and writes role claims / deletes Auth accounts | UIDs, emails, custom claims |
| Functions → Firestore | Admin SDK bypasses rules; server owns every authoritative write | Users, classes, meetings, exams, submissions |
| Functions → FCM | Multicast push with no emulator; sender is injected for tests | Device tokens, opaque notification payloads |
| Functions → Jitsi | Room names passed to clients; no server-side video | Unguessable room name, join URL |
| npm registry → checkout | Existing pins reused; no new packages installed | Package tarballs |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-02-01 | Spoofing | `authenticate` middleware | high | mitigate | Bearer token + `getAuth().verifyIdToken`, 401 envelope; uid never from headers | closed |
| T-02-02 | Elevation of privilege | `requireRole` + claims service | high | mitigate | Role only from decoded token; allowlisted body role via admin-only write | closed |
| T-02-03 | Tampering | `claimsService.setRole` | medium | mitigate | Merge existing custom claims before write | closed |
| T-02-04 | Information disclosure | error handler | medium | mitigate | Uniform `{error:{code,message}}`; generic 500 | closed |
| T-02-05 | Denial of service | notification fan-out | medium | mitigate | Chunk at 500, dedupe tokens, inherit `maxInstances:5` | closed |
| T-02-06 | Information disclosure | notification payload | medium | mitigate | Opaque data-only push; no exam answers | closed |
| T-02-07 | Tampering | dead-token prune | high | mitigate | Exact-index `arrayRemove` from ordered responses; no wholesale clear | closed |
| T-02-08 | Resource misuse | stale token accumulation | medium | mitigate | All documented `messaging/*` dead-token codes recognized | closed |
| T-02-09 | Elevation of privilege | meeting create input | high | mitigate | Client room-name ignored; `crypto.randomBytes(18).toString('base64url')` only | closed |
| T-02-10 | Information disclosure | room-name entropy | high | mitigate | 144-bit CSPRNG + prefix; never derived from ID/title; uniqueness asserted | closed |
| T-02-11 | Elevation of privilege | meeting join info | high | mitigate | Verified role + class ownership or `student_ids` membership | closed |
| T-02-12 | Tampering | notification timing | medium | mitigate | Notify only after Firestore commit; not inside a transaction | closed |
| T-02-13 | Information disclosure | exam projection | high | mitigate | Field-by-field whitelist; student raw-body assertion forbids answer key | closed |
| T-02-14 | Tampering | exam window | high | mitigate | Server `Timestamp.now()` millis + server-only 60s grace; client time ignored | closed |
| T-02-15 | Tampering / Repudiation | exam submission | high | mitigate | Deterministic `${examId}_${uid}` id in `runTransaction`, idempotent 200 replay, server-held answers | closed |
| T-02-16 | Elevation of privilege | exam routes | high | mitigate | `requireRole` + enrollment / teacher ownership checks | closed |
| T-02-17 | Elevation of privilege | admin router mount | high | mitigate | `requireRole(['admin'])` applied at mount before handlers | closed |
| T-02-18 | Tampering | admin PATCH | high | mitigate | Identity/role fields immutable; email mirrored to Auth via `updateAuthUser` | closed |
| T-02-19 | Denial of service | dashboard counts | medium | mitigate | Bounded Firestore aggregation API counts; no unbounded fan-out | closed |
| T-02-SC | Tampering (supply chain) | npm installs | high | mitigate | No new packages; reuse human-accepted Phase 1 SUS gate; existing modules only | closed |

*Status: open · closed · open — below high threshold (non-blocking)*

---

## Accepted Risks Log

No accepted risks. All 19 phase threats and the shared supply-chain entry are mitigated.

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-11-25 | 20 | 20 | 0 | gsd-secure-phase (orchestrator, ASVS L1 source/runtime checks) |

---

## Sign-Off

- [x] All threats have a disposition
- [x] Accepted risks documented (none)
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-11-25
