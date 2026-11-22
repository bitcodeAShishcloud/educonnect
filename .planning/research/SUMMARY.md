# Project Research Summary

**Project:** EduConnect
**Domain:** Cross-platform (6-target) Flutter ed-tech + Firebase Gen 2 serverless backend, free-tier-first — live Jitsi classes + server-graded MCQ exams
**Researched:** 2026-11-22
**Confidence:** MEDIUM

## Executive Summary

EduConnect is a role-based (admin/teacher/student) live-class + exam platform built from one Flutter codebase across Web PWA, Android, iOS, Linux, Windows, and macOS, backed entirely by Firebase's serverless stack. The expert pattern for this shape is a **split data path**: the untrusted Flutter client reads non-sensitive data directly from Firestore under Security Rules (realtime, cheap), while every privileged or authoritative operation — role assignment, room-name generation, exam timing/grading, notification fan-out — goes through a **single Cloud Functions Gen 2 Express app** using the Admin SDK (which bypasses Rules). The server is authoritative for roles, room names, exam windows, and grades; the client is trusted with nothing that matters. This is the architectural spine the roadmap must protect.

The recommended approach is Flutter 3.50 / Dart 3.14 + Riverpod 3 + Material 3, Firebase Auth/Firestore/FCM + Gen 2 Functions, public `meet.jit.si`, and emulator-first development inside a Blaze project guarded by real spend caps. Build backend-first in the user's five phases (P0→P1→P2→P3→P4): the client consumes the backend contract, so defining it first prevents insecure direct writes that would otherwise be torn out later. The brief's entire specified feature set is correctly treated as v1 — a working schedule → push → join → graded loop *is* the MVP.

Three risk clusters dominate and must be surfaced now, not at planning time. **(1) The brief is technically wrong in three places:** `jitsi_meet_flutter_sdk` has no Web support, public `meet.jit.si` cannot guarantee teacher admit/mute-others moderation, and a Blaze "$0 budget alert" is not a hard spend cap. **(2) Security-critical data paths:** Firestore Rules cannot hide fields, so an exam doc readable by students leaks the entire answer key; roles can be self-escalated; custom-claims propagate through cached ID tokens and cause false denials after promotion. **(3) Six-target delivery cost** is the real build/test burden. Mitigations: platform-strategy facade for Jitsi with honest documented fallbacks, deny-student-exam-reads plus a sanitized function, server-time grading with idempotency, Admin-SDK-only role writes with `getIdToken(true)` + Riverpod rebuild, emulator-first development, and a six-target build matrix every phase.

## Key Findings

### Recommended Stack

Single codebase, mature stable versions, nothing exotic. Full detail in `STACK.md`. **Version policy:** every pin below was verified on pub.dev / official docs on 2026-11-22; use `flutter pub add <pkg>` to resolve compatible versions and re-check at Phase 0 — never literal `latest_version`, never hand-typed stale pins.

**Core technologies:**
- **Flutter 3.50 / Dart 3.14** — six targets from one codebase; stable channel only; satisfies floors for Jitsi (≥3.38) and local-notifications (≥3.44).
- **Riverpod 3.5.0** (`flutter_riverpod`; optional `hooks_riverpod`) — locked by brief; native loading/error state, testable without `BuildContext`.
- **FlutterFire set** — `firebase_core 5.2.0`, `firebase_auth 7.1.0`, `cloud_firestore 7.1.0`, `firebase_messaging 17.1.0`; upgrade as a set; realtime listeners double as the desktop notification fallback.
- **Cloud Functions Gen 2** — `firebase-functions ^7.4.0`, `firebase-admin ^14.5.0`, `express ^5`, `cors`, **Node 22**; one `onRequest(app)` Express deployment hosts all routes (no separate server).
- **Jitsi** — `jitsi_meet_flutter_sdk 13.2.0` on Android/iOS **only** (see pitfalls); Jitsi IFrame API for Web, webview on macOS, external `url_launcher` on Linux/Windows.
- **Support** — `flutter_local_notifications 23.0.3` (desktop fallback), `webview_flutter 4.14.1` (macOS), `url_launcher`, emulator suite + Firebase/FlutterFire CLI.

**Avoid:** Gen 1 Functions, Node 18/20 (deprecated/decommissioned), Firestore field-level assumptions, self-hosted/JaaS video, paid CPaaS, Firebase Extensions (shut down 2027-03-31), Realtime Database.

### Expected Features

Full landscape in `FEATURES.md`. The brief's v1 scope is the right MVP; shed order under pressure is fixed.

**Must have (table stakes):**
- Role-aware auth + three *distinct* dashboards (not one re-skinned shell) with adaptive nav.
- Admin user CRUD, class/batch + teacher/student assignment, product assignment by email (push-only), 3-counter monitoring dashboard.
- Teacher: assigned rosters, meeting scheduling with **server-generated** room name + push join link, MCQ exam create/publish, results view.
- Student: aggregated home, in-app Jitsi join, timed attempt (shuffle/countdown/auto-submit), immediate grade.
- Server-enforced exam window + auto-grading; FCM token lifecycle + all three triggers; desktop fallback; installable PWA + six-target docs.

**Should have (differentiators):**
- One codebase → six targets; zero-cost operation; zero server-side video; seamless teacher→student live-class flow; hard-to-guess server room names; free-tier exam-integrity stack; multi-device FCM cleanup; honest documented platform limits.

**Defer (v1.x / v2+):** refined moderator controls, self-host URL, question banks, attendance, notification center (v1.x); payments, rich exam types, offline caching, recording/archives, AI proctoring (v2+/excluded). Never shed server-side exam enforcement or token cleanup.

### Architecture Approach

The defining decision is the split data path (client reads Firestore directly under Rules; all authority in one Gen 2 Express app via Admin SDK). `JitsiMeetingRoom` is a platform-strategy facade, not a single plugin. Full detail in `ARCHITECTURE.md`.

**Major components:**
1. **Flutter client (UI + Riverpod)** — adaptive shell, feature UIs, client-side shuffle/countdown, FCM token registration, deep links, Jitsi facade.
2. **Firestore Security Rules** — gate direct client reads; deny student exam reads; role from `request.auth.token.role`; Admin SDK bypasses them.
3. **Cloud Functions Express app** — `verifyIdToken` + `requireRole` on every route; owns claims, room names, exam grading, FCM fan-out, all privileged writes.
4. **Data layer (Firestore)** — `users`, `classes`, `meetings`, `exams`, `submissions` (exact brief schema).
5. **FCM + Jitsi** — delivery-only push; P2P video with zero server-side persistence.

**Rule of thumb:** if a write changes someone else's data, sets a role/mark, generates a secret, or sends a notification → Cloud Function. If it's an owner-authorized read of non-sensitive data → direct Firestore under Rules.

### Critical Pitfalls

Top five from `PITFALLS.md` (seven documented total):

1. **Claims propagation race** — Admin SDK `setCustomUserClaims` succeeds but the cached ID token still carries the old role → false `permission-denied` after promotion. `setCustomUserClaims` also **overwrites all** claims; merging is mandatory. Fix: client `getIdToken(true)` + rebuild Riverpod role provider after provisioning; read role only from `verifyIdToken`/`request.auth.token.role`, never the request body; Admin SDK only for role writes (<1000 bytes).
2. **Exam answer-key leak / role escalation** — Firestore Rules cannot hide `correct_option_index`; a student-readable exam doc leaks the whole key. A `me == uid` update rule lets students self-promote `users.role`. Fix: deny student reads of `exams`; serve sanitized questions via `getExamForStudent`; grade server-side; make role immutable to clients; lock `submissions` to owner; never ship `if true` / blanket `auth != null`. Emulator adversarial tests are mandatory.
3. **Jitsi SDK has no Web support; public moderation is capped** — v13.3.4 supports Android (min API 26) / iOS (15.1+) only; Web ❌, desktop none. Public `meet.jit.si` cannot do lobby/JWT/admit-mute-others (maintainer-confirmed); first joiner becomes moderator. Fix: platform-strategy facade (native SDK mobile / iframe Web / webview macOS / external Linux-Windows); teacher pre-joins; moderator controls are best-effort and documented. Server-generate `crypto.randomBytes(...)` room names; `welcomePageEnabled: false`.
4. **Exam integrity gaps** — client `DateTime.now()`, client-side grace, client-submitted `submitted_at`, in-memory answers, duplicate submissions. Fix: server-time window (`start_time ≤ now ≤ start_time + duration + 1 min grace`), offset-corrected countdown resynced on reconnect, incremental autosave, deterministic `submission_id = examId + '_' + uid` for idempotency, `auto_submitted: true`; never trust client time or marks.
5. **Blaze billing surprise + FCM token lifecycle** — Gen 2 requires a billing account; a budget alert does **not** stop charges; a real Cloud Run functions spend cap + `maxInstances` + 256 MiB + emulator-first development are required to honor $0. Separately, appended tokens duplicate/rotated tokens leak after logout and dead tokens waste sends. Fix: keyed token store with device ID + timestamp, `onTokenRefresh`, delete invalid tokens from `sendEachForMulticast.responses[]`, prune >30-day tokens; VAPID + root-served service worker + iOS Home-Screen PWA.

## Implications for Roadmap

The user's five phases (P0–P4) are confirmed as the correct order by dependency analysis — backend-first, rules drafted early but finalized last. Keep phase-gated execution (ask before starting the next phase).

### Phase 0: Structure & Firebase Setup
**Rationale:** Establishes repo layout, schema/API contract, and tooling before code; no real credentials needed.
**Delivers:** `/app` + `/functions` layout, placeholder `firebase_options.dart`, root Firebase config, Firestore rules **draft**, VAPID + service-account guidance, `scripts/setClaims.js`.
**Addresses:** all cross-cutting foundation; six-target build matrix scaffolding.
**Avoids:** Blaze billing surprise — document *bluntly* that Gen 2 needs a billing account, a budget alert is not a cap, and a Cloud Run spend cap + `maxInstances` + emulator-first dev are mandatory (Pitfall 5).
**Research flag:** billing/quota specifics and Jitsi dependency decision need verification.

### Phase 1: Cloud Functions (backend contract)
**Rationale:** Owns every authoritative write; defines the HTTPS API the client consumes. Sequential before Flutter.
**Delivers:** `onRequest(app)` Express app, global auth + `requireRole` middleware, claims service + refresh channel, notification service, meeting/exam services, **all** routes.
**Addresses:** server-enforced exam window/grading, server room-name generation, FCM fan-out, claims.
**Avoids:** answer-key leak (design sanitized projection + deny-student-reads schema now), claims race (merge claims + refresh channel), client-trust pitfalls; test with emulator only.
**Research flag:** deeper research on Gen 2 cold-start/billing controls + emulator setup; validate sanitization design against the fixed schema.

### Phase 2: Flutter Core
**Rationale:** Can now call real endpoints; lays navigation/state groundwork for features.
**Delivers:** bootstrap, auth screen, `auth_provider`, role router + adaptive shell/dashboards, FCM token handler, web `manifest.json` + `firebase-messaging-sw.js`.
**Addresses:** role-aware auth + three distinct shells, token lifecycle, web push + PWA install.
**Avoids:** claims race (force `getIdToken(true)` + rebuild Riverpod role here), FCM web pitfalls (VAPID, SW scope, background + foreground handlers), platform guards.
**Research flag:** mostly standard patterns — skip research-phase, but smoke-test web push/VAPID end-to-end.

### Phase 3: Jitsi + Exams + Admin Management
**Rationale:** Vertical features plug into the finished shell and backend; highest-value functional work, built last among features.
**Delivers:** `JitsiMeetingRoom` facade + scheduling flow, Exam Portal (offset timer, shuffle, autosave, auto-submit), admin user/class CRUD + monitoring.
**Addresses:** embedded live-class flow, timed exam attempt, immediate results, admin management.
**Avoids:** Jitsi Web/moderation pitfalls (facade + honest fallbacks; teacher pre-joins), exam integrity gaps (server offset + autosave + idempotency).
**Research flag:** **highest-priority spike** — validate Jitsi web iframe / desktop embed and confirm public-instance moderator ceiling before promising admit/mute; validate desktop webview. This is where the brief correction lands.

### Phase 4: Rules Final + Build Docs + Tests
**Rationale:** Rules correctness requires knowing every read/write path; validation closes the system.
**Delivers:** finalized `firestore.rules` against real access patterns, per-platform build/run docs, unit/widget/integration tests, six-target build matrix green.
**Addresses:** security hardening, delivery docs, quality gate.
**Avoids:** answer leak / role escalation (adversarial malicious-student emulator tests), cross-platform build failures (Lighthouse PWA audit, desktop min window size, all six targets compile).
**Research flag:** rules finalization + adversarial test design need deeper research.

### Phase Ordering Rationale

- **Backend-first is non-negotiable:** exam integrity, RBAC, room-name secrecy, and notification fan-out are server-authoritative; client-first would invite insecure writes.
- **P1→P2 sequential:** client consumes the backend's HTTPS contract. P3's meetings/exams/admin are independent verticals buildable in any sub-order.
- **Rules drafted in P0, finalized in P4:** the schema contract is pinned early, but correct rules require all access paths to be known.
- **Pitfalls are phased:** billing/claims/token groundwork in P0–P2; platform and exam-timer spikes in P3; adversarial verification in P4.

### Research Flags

**Needs deeper research / spike during planning:**
- **Phase 0:** Gen 2 billing/quota specifics; confirm Cloud Run spend cap actually governs Functions.
- **Phase 1:** Gen 2 cold-start + billing controls, emulator setup; sanitized-exam design vs. fixed schema.
- **Phase 3 (critical):** Jitsi web IFrame API + desktop webview embedding; public `meet.jit.si` moderator ceiling — decide whether to document a limitation or escalate self-hosting (currently Out of Scope).
- **Phase 4:** Firestore rules finalization + adversarial emulator test design.

**Standard patterns (skip research-phase):**
- **Phase 2:** auth UI, Riverpod state, adaptive routing, FCM client handler are well-documented — plan directly, but smoke-test web push.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | MEDIUM | Versions verified directly on pub.dev / official docs (2026-11-22); websearch partially unavailable, so classify-confidence rates findings MEDIUM. No Context7 MCP; greenfield — no implementation to validate against. |
| Features | MEDIUM | Feature set HIGH (verbatim from authoritative `PROJECT.md`); platform constraints MEDIUM (official pub.dev/Jitsi/FCM docs); moderator feasibility LOW (flagged, unverified). |
| Architecture | MEDIUM | Official Firebase/pub.dev docs cross-checked; greenfield project means no codebase to validate. |
| Pitfalls | MEDIUM | Most findings cross-checked against official docs; community-only items (iOS PWA push, server-timer patterns) tagged LOW inline. |

**Overall confidence:** MEDIUM — conclusions are actionable and consistent across four independent research files; the honest ceiling is set by a greenfield project, partially unavailable websearch, and two genuinely unresolved platform questions (Jitsi web embed, public moderation).

### Gaps to Address

- **Jitsi moderator feasibility on public `meet.jit.si`** — admit/mute-others is unverified and likely unavailable; spike in Phase 3, document as best-effort, or escalate the self-host decision. Do not promise it in v1 UI copy.
- **Jitsi web/desktop embedding** — validate IFrame API (Web) + webview (macOS) + external launch (Linux/Windows) with room-name passing; Phase 3 spike, with external-link fallback.
- **Exam answer-key no-leak** — confirm deny-student-reads + sanitized function against the fixed `exams` schema; prove via emulator tests that no path exposes `correct_option_index` (Phase 1/4).
- **Blaze $0 enforcement** — confirm budget alert + Cloud Run spend cap + `maxInstances` behavior; verify in console; emulator-first throughout (Phase 0/1).
- **Claims propagation UX** — decide where the client calls `getIdToken(true)` (after provisioning response vs. auth listener); implement in Phase 2.
- **Lower priority:** re-verify iOS 16.4+ Home-Screen web-push behavior in the target PWA; re-run competitor feature check when search tooling is available.

## Sources

Websearch (Brave/WebSearch) was **partially unavailable** this run; findings lean on official docs fetched directly, and version numbers were **verified directly on pub.dev / official package and Firebase docs pages on 2026-11-22**. Confidence seam: official docs cross-checked = MEDIUM; community-only = LOW; no HIGH tier claimed because the project is greenfield.

### Primary (HIGH-trust project source)
- `PROJECT.md` — authoritative brief: schema, features, constraints, out-of-scope, five phases (source of truth for feature set).

### Secondary (MEDIUM confidence — official docs / pub.dev, verified 2026-11-22)
- Flutter 3.50 / Dart 3.14 — flutter.dev blog + release notes; dart.dev announcement (2026-11-11).
- FlutterFire versions (firebase_core 5.2.0, firebase_auth 7.1.0, cloud_firestore 7.1.0, firebase_messaging 17.1.0) and Riverpod 3.5.0 — pub.dev package/version pages, publisher `firebase.google.com`.
- `jitsi_meet_flutter_sdk` 13.2.0/13.3.4 platform table — pub.dev + jitsi.github.io/handbook; maintainer comment on GitHub issue #42 (public-instance moderation ceiling).
- Jitsi IFrame API — jitsi.github.io/handbook/docs/dev-guide/dev-guide-iframe.
- `flutter_local_notifications` 23.0.3, `webview_flutter` 4.14.1 — pub.dev version pages.
- Firebase Functions Gen 2 (Node runtimes, `onRequest(app)`, quotas, billing) — firebase.google.com/docs/functions/* and pricing/FAQ.
- Firebase Auth custom claims, Firestore Rules conditions/insecure rules, FCM send + token management + web client — firebase.google.com/docs/{auth,firestore,cloud-messaging}/*.

### Tertiary (LOW confidence — community / inference, validate in implementation)
- iOS 16.4+ Home-Screen web-push behavior and duplicate-push reports — community guides.
- Server-authoritative exam timer / clock-skew offset / autosave patterns — community posts.
- LMS competitor feature comparison (Google Classroom, Moodle, Zoom Education) — domain knowledge; not live cross-checked.

---
*Research completed: 2026-11-22*
*Ready for roadmap: yes*
