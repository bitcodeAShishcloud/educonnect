# Roadmap: EduConnect

## Completed Milestones

- [v1.0 — EduConnect MVP](milestones/v1.0-ROADMAP.md) — shipped 2026-11-28; 5 phases, 26 plans, 62 tasks; 38/38 requirements satisfied. Full details and phase artifacts are in `.planning/milestones/`.

## v1.1 Admin Control Center (In Progress)

**Milestone Goal:** Give admins complete operational control over the platform: grant or revoke each teacher's ability to schedule classes and create exams, act on any teacher's behalf, override any class, cancel or unpublish anything, broadcast announcements, and audit every privileged action.

**Phase numbering:** continues from v1.0 (which ended at Phase 5) and never resets within the project.

## Phases

- [x] **Phase 6: Permission Model & Audit Foundation** - Per-teacher schedule/exam permissions enforced server-side, plus the append-only audit log. (completed 2026-12-12)
- [x] **Phase 7: Admin-on-Behalf Actions** - Admin acts for any teacher with explicit actor and on-behalf attribution. (completed 2026-12-12)
- [x] **Phase 8: Exam Continuity & Cancel/Unpublish** - Cancel meetings and unpublish exams while in-progress attempts still finish and grade. (completed 2026-12-13)
- [x] **Phase 9: Class Overrides & Safe Cascades** - Reassign teachers, manage students, and delete classes without orphans or broken attempts. (completed 2026-12-13)
- [x] **Phase 10: Broadcast Announcements** - Announcements to a user, a class, or everyone, delivered as push and desktop fallback. (completed 2026-12-13)
- [x] **Phase 11: Hardening & Adversarial Verification** - Adversarial proof, retry/idempotency checks, and the free-tier quota estimate. (completed 2026-12-14)

## Phase Details

### Phase 6: Permission Model & Audit Foundation
**Goal**: Admins can grant or revoke each teacher's scheduling and exam permissions, and every privileged action is recorded in a tamper-resistant audit log.
**Depends on**: Nothing (first phase of v1.1; builds on the shipped v1.0 backend)
**Requirements**: PERM-01, PERM-02, PERM-03, PERM-04, AUDT-01, AUDT-02, AUDT-03
**Success Criteria** (what must be TRUE):
  1. Admin can grant or revoke each teacher's class-scheduling and exam-creation permission, and sees every teacher's current permission state in one place.
  2. A teacher without a permission sees the affected actions disabled with an accessible label, and the server rejects the action with a typed 403 even when the client is bypassed.
  3. Every privileged admin action writes an audit entry carrying actor, action, target, summary, outcome and a server timestamp.
  4. Admin can browse the audit log with pagination and filters by actor, action, target and date.
  5. Audit entries are server-written only, client-immutable, free of secrets and answer keys, and carry an expiry at 180 days.
**Plans**: 4/4 plans complete
- [x] 06-01-PLAN.md
- [x] 06-02-PLAN.md
- [x] 06-03-PLAN.md
- [x] 06-04-PLAN.md
**UI hint**: yes

### Phase 7: Admin-on-Behalf Actions
**Goal**: An admin can perform any teacher's core actions with explicit attribution, and the teacher's ownership stays coherent.
**Depends on**: Phase 6
**Requirements**: BHLF-01, BHLF-02, BHLF-03, BHLF-04
**Success Criteria** (what must be TRUE):
  1. Admin can select a teacher and schedule or end a meeting on their behalf, with a persistent "Acting as <teacher>" indicator.
  2. Admin can create, publish or close an exam for any teacher's class.
  3. Admin can view every teacher's submissions and results.
  4. Every on-behalf action records both the admin actor and the target teacher in the audit log, and the subject's ownership is written to the teacher, never silently to the admin.
**Plans**: 4/4 plans complete
- [x] 07-01-PLAN.md
- [x] 07-02-PLAN.md
- [x] 07-03-PLAN.md
- [x] 07-04-PLAN.md
**UI hint**: yes

### Phase 8: Exam Continuity & Cancel/Unpublish
**Goal**: An admin can cancel any meeting or unpublish any exam without destroying in-progress attempts, drafts or grades.
**Depends on**: Phase 7
**Requirements**: CANC-01, CANC-02, CANC-03
**Success Criteria** (what must be TRUE):
  1. Admin can cancel any meeting; a cancelled meeting no longer releases the Jitsi room secret and students cannot join it.
  2. Admin can unpublish or close any exam; a student who already started can finish and be graded, while new starts are blocked.
  3. Revoking a teacher's permission blocks future scheduling/creation, unpublishes not-started exams, and leaves in-progress attempts finishable.
  4. Cancel and unpublish are soft state transitions: no submission, draft or grade is ever deleted.
**Plans**: 4/4 plans complete
- [x] 08-01-PLAN.md
- [x] 08-02-PLAN.md
- [x] 08-03-PLAN.md
- [x] 08-04-PLAN.md

### Phase 9: Class Overrides & Safe Cascades
**Goal**: An admin can override any class without orphaning data, splitting ownership or corrupting an active exam attempt.
**Depends on**: Phase 8
**Requirements**: CLAS-01, CLAS-02, CLAS-03
**Success Criteria** (what must be TRUE):
  1. Admin can reassign a class's teacher, with the ownership policy stated and the change audited.
  2. Admin can add or remove students from a class without corrupting an in-progress attempt.
  3. Admin can delete/archive a class: its meetings are cancelled, its exams closed, and existing submissions and results stay readable.
  4. Repeating the delete cascade is idempotent: exactly one audit entry and one notification, and no orphaned meetings, exams or submissions.
**Plans**: 3/3 plans complete
- [x] 09-01-PLAN.md
- [x] 09-02-PLAN.md
- [x] 09-03-PLAN.md
**UI hint**: yes

### Phase 10: Broadcast Announcements
**Goal**: An admin can broadcast a plain-text announcement to one user, one class, or everyone, and it reaches each audience as push and as a desktop-fallback event.
**Depends on**: Phase 6 (audit and notification extensions); independent of Phases 7–9
**Requirements**: ANNC-01, ANNC-02, ANNC-03
**Success Criteria** (what must be TRUE):
  1. Admin can compose a plain-text announcement, choose one user, one class or everyone, and see a recipient estimate before sending.
  2. Recipients receive it as push on supported platforms and as a desktop-fallback event.
  3. Announcements are rate-limited, audiences are resolved server-side, and each send is recorded in the audit log with audience and recipient count.
  4. A global announcement is stored as a single readable document (no per-recipient fan-out writes), and non-recipients cannot read targeted announcements.
**Plans**: 4/4 plans complete
**Wave 1**
- [x] 10-01-PLAN.md

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 10-02-PLAN.md

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 10-03-PLAN.md

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 10-04-PLAN.md
**UI hint**: yes

### Phase 11: Hardening & Adversarial Verification
**Goal**: The admin control plane is proven safe under adversarial use and retries, and the milestone is release-ready.
**Depends on**: Phases 6–10
**Requirements**: None directly (release gate re-verifying all 20 v1.1 requirements)
**Success Criteria** (what must be TRUE):
  1. A revoked teacher is denied on the very next request, and a demoted admin's stale token is rejected server-side.
  2. A student who started an exam can submit and be graded after it is closed, but cannot read a closed exam or join a cancelled meeting.
  3. Audit entries cannot be altered or deleted by any client, announcement audiences are isolated, and removing the last admin is rejected.
  4. A forced transaction retry produces exactly one push notification and one audit row.
  5. The free-tier quota estimate for audit writes, permission reads and broadcasts is documented, and all Functions, rules and Flutter suites pass.
**Plans:** 3/3 plans complete
**Wave 1**
- [x] 11-01-PLAN.md — Adversarial HTTP/rules scenarios for SC-1..SC-3 plus IN-01/IN-03 cursor fixes

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 11-02-PLAN.md — Forced-retry gap-fill (publish, archive, reassign) plus emulator repeat-call exactly-once proofs for SC-4

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 11-03-PLAN.md — Free-tier quota estimate in docs/BUILD.md plus full-suite run recorded in docs/TEST-RESULTS.md for SC-5
**UI hint**: yes

## Progress

**Execution Order:**
Phases execute in numeric order: 6 → 7 → 8 → 9 → 10 → 11

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 6. Permission Model & Audit Foundation | 4/4 | Complete    | 2026-12-12 |
| 7. Admin-on-Behalf Actions | 4/4 | Complete    | 2026-12-12 |
| 8. Exam Continuity & Cancel/Unpublish | 4/4 | Complete    | 2026-12-13 |
| 9. Class Overrides & Safe Cascades | 3/3 | Complete    | 2026-12-13 |
| 10. Broadcast Announcements | 4/4 | Complete    | 2026-12-14 |
| 11. Hardening & Adversarial Verification | 3/3 | Complete    | 2026-12-14 |

## Notes

- v1.0 archive: `.planning/milestones/v1.0-ROADMAP.md`, `.planning/milestones/v1.0-REQUIREMENTS.md`, `.planning/milestones/v1.0-phases/`, `.planning/milestones/v1.0-MILESTONE-AUDIT.md`.
- Known limitations and operator UAT are recorded in `.planning/WINDOWS.md`, `docs/BUILD.md`, and `docs/TEST-RESULTS.md`.
