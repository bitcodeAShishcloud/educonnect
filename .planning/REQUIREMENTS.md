# Requirements: EduConnect

**Defined:** 2026-12-22
**Core Value:** A teacher can run a live class and an exam for their students, and every student can join and be graded, on any device, without the platform costing a cent to operate.

## v1 Requirements

Requirements for milestone v1.2 Deploy & Scale. Each maps to roadmap phases.

### Altare Deployment

- [ ] **DEPLOY-01**: The API is live on Altare App Hosting (Always Free) with `/health` answering and startup validation that fails loudly on a missing/mangled service-account secret
- [ ] **DEPLOY-02**: The Flutter web build is served from the same Altare app with correct cache headers and an SPA fallback that never swallows `/api`
- [ ] **DEPLOY-03**: The web bundle is built against the Altare API origin (never localhost), and a user can sign in and load data from the deployed site
- [ ] **DEPLOY-04**: The Altare host is an authorized Firebase domain, and a documented rollback keeps Vercel available until Altare is verified

### Google Social Login

- [ ] **GOOGLE-01**: A user can sign in with Google on web (popup) and on Android/iOS/macOS (native SDK); Linux/Windows show honest email/password copy instead of a broken button
- [ ] **GOOGLE-02**: A first-time Google user gets exactly one least-privilege profile via a server bootstrap route (never a privileged default role), and duplicate emails are refused with a typed conflict
- [ ] **GOOGLE-03**: A signed-in user without a role sees a terminal pending-access screen with Retry and Sign out (no endless spinner)
- [ ] **GOOGLE-04**: A user whose email already has a password account can resolve the conflict by signing in with the existing method and linking Google
- [ ] **GOOGLE-05** (P2): A signed-in user can link Google from their profile and see which providers are linked

### Valkey Caching

- [x] **CACHE-01**: Allow-listed non-authoritative reads are served cache-aside from Valkey with TTLs and delete-on-write invalidation; a structural test proves the caller profile and exam authority are never cached
- [x] **CACHE-02**: A cache outage or slow cache never fails an API request (fail-open with a bounded command timeout)
- [x] **CACHE-03**: Cache hit/miss/error counters are recorded and the hit ratio is documented from a stated measurement window
- [x] **CACHE-04** (P2): Cache hardening: single-flight on misses, negative caching, and per-route metrics

### Read/Write Hot-Path Fixes

- [x] **HOTPATH-01**: The student exam list is bounded by the student's enrolled class ids instead of scanning every published exam
- [x] **HOTPATH-02**: Draft autosave is debounced and coalesced (2 s trailing, 5 s max wait, in-flight coalescing, unchanged skip, flush on submit)
- [x] **HOTPATH-03**: Admin users/classes/teachers lists are cursor-paginated with bounded page reads

## v2 Requirements

Deferred to a future release. Tracked but not in the current roadmap.

### Capacity & Operations

- **CAPACITY-01**: A 100-user capacity model with a reproducible scenario, headroom %, binding constraint and a documented max-load estimate (deferred by the user on 2026-12-22 — the analysis was a one-off question, answered in conversation)
- **LOAD-01**: Automated load harness with per-route instrumentation
- **CI-01**: CI build/deploy pipeline with preview deployments and uptime alerts
- **PERF-01**: `--web-content-hash` immutable asset names

### Identity & Platform

- **IOS-01**: Sign in with Apple if Google login ships on iOS (App Store review may require an equivalent option)
- **IDENT-01**: Blocking `beforeSignIn` to reject unknown users at the auth layer (requires Identity Platform)
- **SOCIAL-01**: Additional social providers or SSO
- **HOST-01**: Multi-region or paid hosting when the free tier stops fitting
- **CACHE-05**: Cache warmer and wider cache-aside coverage once invalidation discipline is proven

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| Moving Firebase Auth/Firestore/FCM off Google (e.g., to Altare Postgres) | Weeks-long rewrite of the data layer, security rules and 279 backend tests; loses managed auth and rules. Altare hosts the API only. |
| Caching the caller profile/permissions or any exam authority (attempts, submissions, answer key, window, room names, drafts, audit, rate-limit docs, tokens) | Reverses v1.1's instant-revocation decision and risks leaking answer keys or Jitsi room secrets. |
| Default teacher/admin role for social sign-ups, or role inferred from email domain | Privilege escalation; roles stay admin-assigned. |
| Client-created `users` documents | `users/{uid}` stays Admin-SDK-only; the server bootstrap is the only self-service path. |
| Write-behind caching or Valkey as durable storage | A cache loss must never lose data. |
| Load testing against the real Firebase project | Burns the daily free quota; the emulator plus a counting proxy is the method. |
| Runtime configuration of `API_BASE_URL` | It is a compile-time `--dart-define`; a runtime env var does nothing. |
| Offset/increasing-limit pagination | Reads grow with data; cursor pagination is the shipped pattern. |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| DEPLOY-01 | Phase 12 — Altare Deployment Foundation | Pending |
| DEPLOY-02 | Phase 12 — Altare Deployment Foundation | Pending |
| DEPLOY-03 | Phase 12 — Altare Deployment Foundation | Pending |
| DEPLOY-04 | Phase 12 — Altare Deployment Foundation | Pending |
| GOOGLE-01 | Phase 13 — Google Social Login | Pending |
| GOOGLE-02 | Phase 13 — Google Social Login | Pending |
| GOOGLE-03 | Phase 13 — Google Social Login | Pending |
| GOOGLE-04 | Phase 13 — Google Social Login | Pending |
| GOOGLE-05 | Phase 13 — Google Social Login | Pending |
| HOTPATH-01 | Phase 14 — Read/Write Hot-Path Fixes | Complete |
| HOTPATH-02 | Phase 14 — Read/Write Hot-Path Fixes | Complete |
| HOTPATH-03 | Phase 14 — Read/Write Hot-Path Fixes | Complete |
| CACHE-01 | Phase 15 — Valkey Caching Layer | Complete |
| CACHE-02 | Phase 15 — Valkey Caching Layer | Complete |
| CACHE-03 | Phase 15 — Valkey Caching Layer | Complete |
| CACHE-04 | Phase 15 — Valkey Caching Layer | Complete |

**Coverage:**
- v1 requirements: 16 total
- Mapped to phases: 16 (12 → 4, 13 → 5, 14 → 3, 15 → 4)
- Unmapped: 0 ✓

---
*Requirements defined: 2026-12-22*
*Last updated: 2026-12-23 after Phase 15 completion (live Altare/Valkey UAT remains operator-deferred)*
