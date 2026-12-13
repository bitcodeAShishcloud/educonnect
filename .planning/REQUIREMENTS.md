# Requirements: EduConnect v1.1 — Admin Control Center

**Defined:** 2026-12-11
**Core Value:** A teacher can run a live class and an exam for their students, and every student can join and be graded, on any device, without the platform costing a cent to operate.

## v1 Requirements

Requirements for milestone v1.1. Each maps to roadmap phases.

### Permission Control

- [x] **PERM-01**: Admin can allow or block each teacher's class scheduling (default blocked; every existing teacher is blocked at rollout)
- [x] **PERM-02**: Admin can allow or block each teacher's exam creation and publishing (default blocked)
- [x] **PERM-03**: A blocked teacher sees the affected actions disabled with accessible labels, and the server rejects them regardless of the client
- [x] **PERM-04**: Admin sees every teacher's current permission state in one place

### Admin Authority

- [x] **BHLF-01**: Admin can schedule or end a meeting for any teacher
- [x] **BHLF-02**: Admin can create, publish or close an exam for any teacher's class
- [x] **BHLF-03**: Admin can view all submissions and results
- [x] **BHLF-04**: Every on-behalf action records the admin actor and the target teacher in the audit log

### Class Overrides

- [x] **CLAS-01**: Admin can reassign a class's teacher
- [x] **CLAS-02**: Admin can add or remove students from a class
- [x] **CLAS-03**: Admin can archive/delete a class; its meetings are cancelled, its exams closed, and existing submissions and results are preserved

### Cancel / Unpublish

- [x] **CANC-01**: Admin can cancel any meeting; a cancelled meeting no longer releases the Jitsi room secret
- [x] **CANC-02**: Admin can unpublish/close any exam; attempts already started can finish and be graded
- [x] **CANC-03**: Revoking a permission blocks future scheduling/creation, unpublishes not-started exams, and leaves in-progress attempts finishable

### Announcements

- [x] **ANNC-01**: Admin can send a plain-text announcement to one user, one class, or all users
- [x] **ANNC-02**: Announcements deliver as push and as a desktop-fallback event
- [x] **ANNC-03**: Announcements are rate-limited and recorded in the audit log

### Audit Log

- [x] **AUDT-01**: Every privileged admin action records actor, action, target, summary, outcome, and server timestamp
- [x] **AUDT-02**: Admin can browse a paginated, filterable audit log
- [x] **AUDT-03**: Audit entries are server-written only, client-immutable, free of secrets or answer keys, and expire after 180 days

## Future Requirements

Deferred to a later release. Tracked but not in this milestone.

### Admin Extras

- **PERM-05**: Optional reason field per permission change
- **AUDT-04**: Audit log export (CSV/JSON)
- **ANNC-04**: In-app announcement inbox for recipients
- **EXAM-05**: Re-publish a closed exam and a dedicated close-exam screen
- **PERM-06**: Per-class permission scoping instead of global flags
- **AUDT-05**: Claims mirror for permission state in the UI (currently `/api/auth/me` only)

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| Admin impersonation (signing in as a teacher) | Security liability; admin-on-behalf with explicit actor/target auditing achieves the same goals |
| Hard-deleting exam results or submissions | Destroys student records; class delete archives instead |
| Client-side permission enforcement | Client is untrusted; the server and rules are the authority |
| Accepting late answers after unpublish | Would weaken the server-enforced exam window |
| Storing announcements as one giant recipient event document | Violates Firestore 1 MiB/index limits and inflates quota |
| Paid tooling for admin, audit or analytics | Free-tier-only constraint remains in force |
| Native desktop push | Still a platform limitation; the documented local-notification fallback stays |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| PERM-01 | Phase 6 | Complete |
| PERM-02 | Phase 6 | Complete |
| PERM-03 | Phase 6 | Complete |
| PERM-04 | Phase 6 | Complete |
| AUDT-01 | Phase 6 | Complete |
| AUDT-02 | Phase 6 | Complete |
| AUDT-03 | Phase 6 | Complete |
| BHLF-01 | Phase 7 | Complete |
| BHLF-02 | Phase 7 | Complete |
| BHLF-03 | Phase 7 | Complete |
| BHLF-04 | Phase 7 | Complete |
| CANC-01 | Phase 8 | Complete |
| CANC-02 | Phase 8 | Complete |
| CANC-03 | Phase 8 | Complete |
| CLAS-01 | Phase 9 | Complete |
| CLAS-02 | Phase 9 | Complete |
| CLAS-03 | Phase 9 | Complete |
| ANNC-01 | Phase 10 | Complete |
| ANNC-02 | Phase 10 | Complete |
| ANNC-03 | Phase 10 | Complete |

**Coverage:**
- v1 requirements: 20 total (PERM 4, BHLF 4, CLAS 3, CANC 3, ANNC 3, AUDT 3)
- Mapped to phases: 20
- Unmapped: 0 ✓

Per-phase: Phase 6 → 7 requirements, Phase 7 → 4, Phase 8 → 3, Phase 9 → 3, Phase 10 → 3. Phase 11 is the release gate re-verifying all 20.

---
*Requirements defined: 2026-12-11*
*Last updated: 2026-12-12 after roadmap creation*
