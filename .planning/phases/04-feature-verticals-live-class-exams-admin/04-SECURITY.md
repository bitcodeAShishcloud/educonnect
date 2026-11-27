---
phase: "4"
slug: "feature-verticals-live-class-exams-admin"
status: verified
threats_open: 0
asvs_level: 1
created: "2026-11-28"
---

# Phase 4 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| Flutter client → Functions HTTPS | Bearer tokens + untrusted bodies | ID token, role, exam answers, meeting fields |
| Functions → Firestore | Admin SDK bypasses rules; server owns authoritative writes | Users, classes, meetings, exams, drafts, submissions |
| Rules → client | Exams/meetings/submissions are Admin-SDK-only; drafts owner-only | Room secrets, answer keys, grades |
| Client → Jitsi | Room name/join URL only from authorized route | Unguessable room name |
| pub.dev → checkout | Two human-approved exact pins | http 1.6.0, url_launcher 6.3.3 |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-04-01 | Spoofing | ApiClient bearer header | high | mitigate | Read the token from FirebaseAuth only; never accept a token or role from a widget field, and never persist it to disk. | closed |
| T-04-02 | Tampering | Request body | high | mitigate | GET sends no body; write tasks in later plans forward only whitelisted fields; assert in api_client_test.dart that no role/uid/marks/timestamp key is sent. | closed |
| T-04-03 | Information disclosure | Error envelope | medium | mitigate | Render code and message as plain text with clamped lines; never surface stack traces or credential text. | closed |
| T-04-04 | Elevation of privilege | section provider | low | accept | The index chooses which screen to show; server requireRole and rules remain the authority, so a forged index reveals no privileged data. | closed |
| T-04-05 | Denial of service | Failed dashboard fetch | medium | mitigate | Canonical error copy plus Retry and a bounded single request; no unbounded retry loop. | closed |
| T-04-06 | Elevation of privilege | POST auth/claims called from admin UI | high | mitigate | Route stays admin-only; client sends only the target uid and role; role is never accepted on the user PATCH route. | closed |
| T-04-07 | Tampering | Class PATCH | high | mitigate | runTransaction re-reads current membership and server time; no client-created_at or teacher_id from another caller is trusted. | closed |
| T-04-08 | Information disclosure | Email-to-uid lookup | high | mitigate | Resolve on the server; return 404 for unknown email and never expose the full users collection to a student. | closed |
| T-04-09 | Information disclosure | Desktop event payload | high | mitigate | Copy only EVENT_FIELD_WHITELIST string values; unknown keys and authority fields are dropped before the write. | closed |
| T-04-10 | Denial of service (silent) | New notification kind | medium | mitigate | Add product-assigned to server payload and client kind set plus title/body in one task; test asserts a visible event. | closed |
| T-04-11 | Elevation of privilege | Roster and exam ownership | high | mitigate | Filter by req.user.uid or class.teacher_id from the verified token; a teacher cannot list another teacher's classes or exams. | closed |
| T-04-12 | Tampering | Schedule request body | high | mitigate | Forward only class_id, title, and scheduled_time; ignore every room-name-like key so no client value reaches the stored secret. | closed |
| T-04-13 | Information disclosure | Exam create response cached on device | high | mitigate | Extract the exam id only, never persist the create response, and reload through the metadata projection. | closed |
| T-04-14 | Information disclosure | GET teacher/exams projection | high | mitigate | Build a new object field by field; assert in teacher-exams.test.js that no question or answer-key field appears. | closed |
| T-04-15 | Denial of service (silent) | Missing Start class affordance | medium | mitigate | Keep the visible status PATCH action so the meeting-status push fires; test asserts the call. | closed |
| T-04-16 | Tampering | Countdown offset | high | mitigate | Compute remaining from serverTime offset from the sanitized projection; resync on reconnect; never trust device now alone. | closed |
| T-04-17 | Elevation of privilege | Draft document | high | mitigate | Deterministic examId_uid id, owner-only read rule, no client write path, server re-check of enrollment on every write. | closed |
| T-04-18 | Information disclosure | Exam list and draft payload | high | mitigate | Field-by-field projections; no question or answer-key field in list, no marks in draft; assert both in tests. | closed |
| T-04-19 | Tampering | autoSubmitted hint | high | mitigate | Copy only after the server window check passes; marks are computed solely from server-held correct indices. | closed |
| T-04-20 | Denial of service | Autosave write storm | medium | mitigate | Debounce writes and write only on answer change; last-writer-wins on a single doc id. | closed |
| T-04-21 | Spoofing | OUTSIDE_WINDOW display | medium | mitigate | Render the server error code copy; do not compute a client grace window that could accept a late answer. | closed |
| T-04-22 | Information disclosure | Room link as bearer capability | high | mitigate | Take room name and join URL only from the authorized join route; never log, cache, or construct them on the client. | closed |
| T-04-23 | Tampering | IFrame postMessage | medium | mitigate | Accept messages only from meet.jit.si and ignore unknown commands; executeCommand failures degrade silently. | closed |
| T-04-24 | Tampering | External launch URL | high | mitigate | Validate the URL starts with the locked meet.jit.si base before launching; never accept an arbitrary room string from a widget field. | closed |
| T-04-25 | Repudiation | Moderator promise | medium | mitigate | Persistent best-effort copy and local-only controls; remote moderation is opportunistic and never asserted by a test. | closed |
| T-04-26 | Information disclosure | Server-side video storage | high | mitigate | No recording code path is added; persistent P2P no-recording notice and a source gate keep the guarantee visible. | closed |
| T-04-27 | Tampering | pub.dev installs | high | mitigate | Blocking human package-legitimacy checkpoint on http 1.6.0 and url_launcher 6.3.3 before any install. | closed |
| T-04-28 | Tampering | url_launcher install | high | mitigate | Blocking human approval of the exact 6.3.3 pin recorded in Plan 01; precondition asserted before install. | closed |
| T-04-29 | Information disclosure | 403 join response | high | mitigate | Render the fail-closed access copy only; no room name or join URL widget after a 403 and no role/uid in the request body. | closed |
| T-04-30 | Tampering | Publish gating and results mutability | medium | mitigate | Keep Publish disabled until every question validates and results rows read-only; tests assert both. | closed |

*Status: open · closed — only open threats at or above workflow.security_block_on count toward threats_open*

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-01 | T-04-04 | Section index selects UI only; server requireRole and rules remain the authority | Plan 04-02 (planner) | 2026-11-27 |

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-11-28 | 30 | 30 | 0 | gsd-secure-phase (orchestrator, ASVS L1 + code-review fixes) |

---

## Sign-Off

- [x] All threats have a disposition
- [x] Accepted risks documented
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-11-28
