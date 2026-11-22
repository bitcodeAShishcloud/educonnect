# Feature Research

**Domain:** Cross-platform, free-tier Ed-Tech (live class + MCQ exam) — EduConnect
**Researched:** 2026-11-22
**Confidence:** MEDIUM overall. Product features are taken from the authoritative `PROJECT.md` brief (high-trust source of truth). Platform constraints were verified against current official docs (FCM Web, `jitsi_meet_flutter_sdk` pub.dev, Jitsi IFrame API). Competitor comparisons and some exam-integrity conventions come from domain knowledge because search providers (Brave/WebSearch) were unavailable this run — those claims are tagged in the Confidence Assessment.
**Scope:** Features dimension only. Stack, architecture, and pitfalls are researched by separate agents.

## Feature Landscape

### Table Stakes (Users Expect These)

Features users assume exist. Missing these = the product feels broken. Complexity ratings assume the specified stack (Flutter + Riverpod + Firestore + Cloud Functions Gen 2 + FCM + Jitsi).

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **Auth & shell** |||
| Email/password sign-in with server-issued role claims | No entry point otherwise; role must be trustworthy | MED | Custom claims set only by backend; client never self-assigns a role. |
| Role-aware routing + three distinct shells | Users expect to see only their own tools | MED | Admin desktop/web-first, teacher panel, student mobile-first. NOT one shared dashboard re-skinned. |
| Responsive Material 3 UI with adaptive navigation | Explicit cross-platform promise | MED | Bottom bar on mobile, navigation rail on desktop/web; phone/tablet/desktop breakpoints. |
| **Admin** |||
| Teacher & student CRUD | Admin's primary job | MED | `users` collection; decide early: deactivate flag vs hard delete (affects history). |
| Class/batch creation + teacher & student assignment | Without grouping, nothing can be targeted | MED | `classes.student_ids`; prerequisite for every meeting and exam feature. |
| Assign digital products to a student by email | Explicit brief; the admin's "grant access" action | MED | Push-only confirmation — no email (see Anti-Features). |
| Monitoring dashboard: total users, active meetings, scheduled exams | Admins expect an at-a-glance overview | LOW–MED | Keep to three aggregate counters to stay inside free quota; avoid live-firehose dashboards. |
| **Teacher** |||
| View assigned classes and students | Teacher's home surface | LOW | Firestore queries filtered by `teacher_id`. |
| Schedule meeting with server-generated unguessable room name | Core value + access control | MED–HIGH | `jitsi_room_name` generated in a Cloud Function, never client-side. |
| One-tap push with direct join link to all class students | Core value: teacher runs class, students arrive | MED | FCM multicast; link carries room name only, not credentials. |
| Embedded Jitsi join inside the app | Students expect to join where they got the invite | HIGH | Android/iOS via `jitsi_meet_flutter_sdk`; **Web is NOT supported by that SDK (verified v13.3.4)** → Web/desktop via Jitsi IFrame API. |
| Teacher moderator controls (admit, mute, screen share) | Teachers expect classroom control | HIGH — FLAGGED | SDK exposes only LOCAL mute/screen-share; mute-others/admit need moderator privileges not confirmed on public `meet.jit.si`. See focus area. |
| Create & publish MCQ exams (question, options, correct index, marks, start time, duration) | Teacher's assessment tool | MED | `draft → published` transition is the push trigger. |
| View exam results/submissions | Closes the assessment loop | LOW–MED | Query `submissions` by `exam_id`. |
| **Student** |||
| Aggregated home: enrolled classes, products, upcoming meetings, scheduled exams | Student orientation surface | MED | Role-aware dashboard over four collections. |
| Timed exam attempt: countdown, per-student shuffle, auto-submit at zero | Expected of any exam product | MED | Shuffle is UX/deterrence only; timing and grading are server-enforced. |
| Immediate graded result after submission | Instant feedback is the baseline | LOW–MED | Score computed server-side at submit time — no polling. |
| **Cross-cutting** |||
| FCM token lifecycle (register on login, remove current device on logout, prune invalid tokens) | Push that silently fails is worse than no push | MED | Multi-device `fcm_tokens` array; web needs VAPID + service worker (verified). |
| Three notification triggers: product assigned, meeting created/started, exam published | The product's heartbeat | MED | `sendEachForMulticast()` + automatic invalid-token cleanup. |
| Desktop push fallback (Firestore listener + local notification) | "Works on all six targets" promise | MED | Honest, documented limitation — not native push. |
| Server-enforced exam window + auto-grading (client never authoritative) | The entire basis for trusting an exam result | HIGH | Cloud Function checks `start_time` + `duration_minutes` + 1-min grace, grades against `correct_option_index`. |

### Differentiators (Competitive Advantage)

Features/properties where this product can genuinely compete. These align with the Core Value: *live class + exam for students, join and be graded, on any device, without costing a cent to operate.*

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| One Flutter codebase → six targets (Web PWA, Android, iOS, Linux, Windows, macOS) | Rare in ed-tech; most rivals are web-only or mobile-only | HIGH | The real moat AND the biggest build/test cost. PWA install support required. |
| Zero-cost operation (public Jitsi + Firebase free quota + Blaze $0 cap) | Competes on price where incumbents charge per seat | LOW–MED (ops) | Not a code feature — a product property. Needs budget alerts + quota discipline, documented honestly in Phase 0. |
| Zero server-side video persistence (P2P only) | Privacy-by-design; no storage bill, no compliance archive | LOW | Explicit out-of-scope rule, but a strong trust story worth surfacing in UI/docs. |
| Seamless teacher → student live-class flow (schedule → push → in-app join) | Removes app-switching friction that plagues "link in email" workflows | HIGH | This is the Core Value expressed as one flow; depends on meeting + notification + embed features together. |
| Server-generated hard-to-guess room names | Free "good enough" access control without paid JWT/SSO | LOW | Obscurity, not authentication — document that it is a deterrent, not a security boundary. |
| Free-tier exam-integrity stack (shuffle + server window + countdown + auto-submit + server grading) | Credible exams with no proctoring vendor | MED | Deterrence, not cheat-proof. See focus area. |
| Multi-device FCM token array with auto-cleanup | Notifications keep working as students change phones/add browsers | MED | Reduces silent delivery failures — a quiet differentiator users notice. |
| Honest, documented platform limitations | Trust with technical buyers/admins | LOW | Desktop fallback and no-recording stated plainly instead of faked. |

### Anti-Features (Commonly Requested, Often Problematic)

Deliberately NOT built. Everything here either violates the brief, breaks the free-tier constraint, or is scope creep.

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Server-side / cloud video recording & playback archives | Let absent students review lectures | Explicit zero-storage requirement; storage cost; privacy/compliance burden | Live P2P only; absentees get notes or an externally hosted resource (out of app). |
| Self-hosted Jitsi / custom-branded meetings | Control and branding | Server cost + ops burden; breaks free-tier | Public `meet.jit.si`; configurable self-host URL only as a later option. |
| Paid/AI remote proctoring (webcam monitoring, browser lockdown, keystroke analysis) | "Real" exam integrity | Paid service, invasive, false positives, heavy client complexity | Question shuffle + server-enforced window + countdown/auto-submit + server grading. |
| Email notifications | Familiar and "reliable" | Brief explicitly says push-only; email service cost + deliverability | FCM push + in-app notification center/fallback. |
| Native push on Linux/Windows/macOS | Platform parity | FCM has no native desktop path; faking it destroys trust | Firestore listeners + local notifications, with the limitation documented. |
| `jitsi_meet_flutter_sdk` on Web | One embed API everywhere | v13.3.4 lists Web as unsupported (verified 2026-11-19) | Jitsi IFrame API for Web/desktop webview; native SDK only on Android/iOS. |
| Rich exam types (essay, coding, file upload, image answer) | "Complete" assessment product | Manual grading, storage, scope explosion; brief specifies MCQ only | MCQ with `correct_option_index` auto-grading. |
| Payments / paid-course marketplace / subscriptions | Monetization | Out of scope; cost and compliance burden | Free product assignment by admin. |
| General-purpose in-app chat/messaging | Communication | Moderation burden and scope creep | Jitsi meeting chat (built-in) + push deep links. |
| Real-time presence / live attendance / streaming results | Engagement | Firestore read/write cost, battery drain, complexity | Refresh-on-open; listeners only where genuinely needed (desktop fallback, meeting status). |
| Client-side trust for exam timing or grading | Faster to implement | Trivially bypassed; destroys exam credibility | Server-enforced window + server-side grading. |
| JWT-based moderator privileges on public `meet.jit.si` | True admit/mute-others control | Authorization semantics on the public instance are unverified and may be unavailable without a self-hosted deployment | First-participant-as-moderator + `configOverrides`; revisit only if self-hosting is approved. |

## Feature Dependencies

```
Firebase project + Email/Password Auth
  └── Cloud Function: set custom claims (role)
        ├── Firestore Security Rules (role gates)
        ├── Cloud Functions RBAC middleware
        └── Role-aware routing + 3 dashboards
              │
              ├── ADMIN DASHBOARD
              │     ├── User CRUD ──requires──> Class/batch creation
              │     │                              └──requires──> teacher_id + student_ids assignment
              │     │                                                  ├──requires──> Teacher "assigned classes/students"
              │     │                                                  ├──requires──> Meeting scheduling
              │     │                                                  └──requires──> Exam creation/publish
              │     ├── Product assignment ──enhances──> Student "assigned products"
              │     └── Monitoring dashboard ──requires──> meetings + exams + users collections
              │
              ├── TEACHER DASHBOARD
              │     ├── Meeting scheduling ──requires──> Server-generated jitsi_room_name
              │     │                              └──requires──> FCM multicast + direct join link
              │     │                                                └──requires──> Embedded Jitsi join
              │     │                                                      ├── mobile: jitsi_meet_flutter_sdk
              │     │                                                      └── web/desktop: Jitsi IFrame API
              │     ├── Exam create/publish ──requires──> FCM "exam published" trigger
              │     └── Results view ──requires──> Server grading ──requires──> Exam attempt/submission
              │
              └── STUDENT DASHBOARD
                    ├── Upcoming meetings ──requires──> Class assignment + meeting docs
                    ├── Exam attempt ──requires──> Server-enforced window (start_time + duration)
                    │                └──requires──> Countdown + auto-submit ──requires──> submissions doc
                    └── Immediate result ──requires──> Server grading

CROSS-CUTTING DEPENDENCIES
  FCM token lifecycle ──requires──> All three notification triggers
  Notification triggers ──requires──> FCM token for every targeted student
  Desktop fallback ──requires──> Firestore listeners + local notifications plugin
  Security rules finalization ──requires──> Stable Firestore schema + claims
  Per-platform builds/docs ──requires──> Feature code complete on each target
```

### Dependency Notes

- **Class/batch assignment → everything:** It is the single prerequisite for targeting any meeting or exam at students. Build it before meeting or exam scheduling.
- **Server-generated room name → join link:** The push link is only useful if the room name exists and is stored in Firestore first. Generate server-side, then notify.
- **Embedded join splits by platform:** The Flutter SDK cannot satisfy Web (verified). Budget for two embed implementations; this is the highest-risk dependency in the tree.
- **Server grading → results → dashboard:** Results are read-only projections of server-graded submissions; never compute results client-side.
- **FCM tokens → notifications:** Every notification feature is blocked until token registration and cleanup work. This is why token lifecycle lands in Flutter core (Phase 2), before feature screens.
- **Moderator controls conflict with the "public Jitsi" decision:** Do not promise true admit/mute-others in v1 UI copy until the public-instance permission model is verified.

## MVP Definition

The brief defines v1 as the entire specified feature set — and that is the right call for the Core Value (a working class + exam loop is the minimum viable product). The lists below make the cut explicit and identify what to shed if scope pressure arrives.

### Launch With (v1)

- [ ] Role-aware auth + three dashboards — no cross-role leakage
- [ ] Admin: user CRUD, class/batch + assignment, product assignment, 3-metric monitoring dashboard
- [ ] Teacher: assigned classes/students, meeting scheduling + server room name, push join link, exam create/publish, results view
- [ ] Student: aggregated home, in-app Jitsi join, timed exam attempt (shuffle/countdown/auto-submit), immediate result
- [ ] FCM: token lifecycle, web service worker + VAPID, three triggers, multi-device cleanup, desktop fallback
- [ ] Server-enforced exam window + auto-grading (client never authoritative)
- [ ] Six-target build/run docs + installable PWA
- [ ] Firestore rules final + basic tests

**If scope pressure hits, shed in this order:** (1) teacher moderator controls beyond Jitsi defaults, (2) desktop local-notification polish (keep the listener), (3) monitoring dashboard refinement beyond three counters. Never shed server-side exam enforcement or token cleanup.

### Add After Validation (v1.x)

- [ ] Refined moderator controls once public-instance permissions are verified (or self-host is approved)
- [ ] Configurable self-hosted Jitsi URL
- [ ] Exam question reuse / question banks (trigger: teachers creating repeat exams)
- [ ] Attendance / participation summary (trigger: teachers asking who attended)
- [ ] Notification dedupe + in-app notification center (trigger: toast-storm complaints)

### Future Consideration (v2+)

- [ ] Payments or paid course marketplace — only with a monetization decision and budget for compliance
- [ ] Rich exam types (essay, file upload, coding) — only with a grading-capacity plan
- [ ] Offline exam caching — conflicts with server-authoritative timing; needs careful design
- [ ] Self-hosted Jitsi — only if branding/control becomes a paying requirement
- [ ] Recording/archives — only if the explicit no-storage constraint is formally reversed
- [ ] AI proctoring — only with a paid-services budget and explicit student consent/legal review

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Role-aware auth + 3 dashboards | HIGH | MED | P1 |
| Class/batch + teacher/student assignment | HIGH | MED | P1 |
| Server-enforced exam window + grading | HIGH | HIGH | P1 |
| Exam create/publish + student timed attempt + auto-submit | HIGH | MED | P1 |
| Meeting scheduling + server room name + push join link | HIGH | MED–HIGH | P1 |
| Embedded Jitsi join (mobile SDK + web IFrame) | HIGH | HIGH | P1 |
| FCM token lifecycle + 3 triggers | HIGH | MED | P1 |
| Admin user CRUD + product assignment | HIGH | MED | P1 |
| Monitoring dashboard (3 counters) | MED | LOW–MED | P1 |
| Immediate graded result | HIGH | LOW–MED | P1 |
| Desktop notification fallback | MED | MED | P1 (parity promise) |
| Teacher moderator controls | MED | HIGH | P2 (verify feasibility first) |
| PWA install polish / platform docs | MED | LOW–MED | P1 |
| Question banks / attendance / notification center | MED | MED | P2 |
| Rich exam types / payments / proctoring / recording | LOW–MED | HIGH | P3 / excluded |

**Priority key:** P1 = must have for launch · P2 = should have / validate feasibility first · P3 = future or explicitly excluded.

## Competitor Feature Analysis

| Feature | Google Classroom | Moodle | Zoom (Education) | Our Approach |
|---------|------------------|--------|------------------|--------------|
| Live classes | Links out to Google Meet | External/self-hosted integration | Native, strong | Native in-app embedded Jitsi on mobile; IFrame on web/desktop |
| Exams/quizzes | Assignments + Forms (basic) | Strong quizzes (shuffle, timers, question banks) | Polls/quizzes, not full exams | Focused MCQ exam with countdown, shuffle, auto-submit, instant grading |
| In-app join experience | App switch to Meet | Usually browser | Native app | Single app: push → tap → join, no switch on mobile |
| Cost to operator/vendor | Free tier for schools | Free software, you host | Paid for scale/hosting | Free-tier infra; zero video storage; public Jitsi |
| Cross-platform (6 targets) | Web + mobile apps | Web (+ mobile apps) | Web + desktop/mobile apps | One Flutter codebase across web/mobile/desktop incl. Linux |
| RBAC (admin/teacher/student) | Yes (Google ecosystem) | Yes (roles/capabilities) | Host/co-host | Custom-claims RBAC verified in rules + every function |
| Proctoring / recording | Limited / Meet recording | Plugins (paid/free mix) | Cloud recording (paid) | Explicitly none — P2P live only, no persistence |
| Server-side grading authority | Yes (Forms) | Yes | N/A | Yes — Cloud Functions, client never authoritative |

**Positioning:** compete on *free + all-in-one + in-app live/exam loop on every device*, not on proctoring depth, hosting control, or brand. Moodle is the closest feature rival but requires hosting; Google Classroom is free but splits live class and exams across products.

## Focus Area Deep Dives

### 1. Role-aware dashboard UX (three different information architectures, not three skins)

- **Admin (desktop/web-first, dense):** Landing = three KPI cards (total users, active meetings, scheduled exams) + management tables (users, classes, products) + quick actions (add user, new class, assign product). Keep aggregate reads cheap.
- **Teacher (panel, tablet/desktop-friendly):** Landing = "My classes," "Upcoming meetings," "My exams," "Recent results." Primary CTAs: *Schedule class*, *Create exam*. Students list is scoped to assigned classes only.
- **Student (mobile-first, glanceable):** Single "Today / Next" surface: next class with a prominent *Join* button (enabled at/near start), assigned products, upcoming exams, latest result. Minimal text, large tap targets; countdown visible on exam cards.
- **Governing rule:** one navigation surface per role; no cross-role leakage; adaptive nav (rail on desktop/web, bottom bar on mobile). Treating the three dashboards as distinct IAs — not a shared widget set with role-gated buttons — is the main UX work of Phase 2.

### 2. Exam integrity feasible without paid services

**Free, in-scope stack (build these):**
- **Server-enforced access window** — reject submissions before `start_time` and after `start_time + duration_minutes + 1 minute grace`. This is the integrity backbone; it is the reason grading lives in a Cloud Function.
- **Per-student question shuffle** — deters casual copying. UX/deterrence only; a motivated student can reorder, so never describe it as "secure."
- **Countdown + auto-submit at zero** — prevents "extra time" by leaving a tab open; server still validates the timestamp.
- **Server-side grading** against `correct_option_index`; the client never sends a score.
- **Hard-to-guess server-generated room names** — same deterrence philosophy applied to meetings.

**Explicitly out (paid/invasive/unavailable on free tier):** webcam/AI proctoring, browser lockdown/secure browser, keystroke analysis, IP allow-listing (fragile on mobile), plagiarism detection.

**Honest limitation to document:** no identity verification — one student can share answers with another. The stack is *deterrence, not prevention*. Say this plainly to stakeholders so the product isn't over-trusted.

### 3. Notification UX across platforms

- **Permission timing:** request on login (not cold splash) with a one-line rationale; must follow a user gesture and HTTPS on web (verified). Handle "denied" gracefully with an in-app badge rather than dead buttons.
- **Token lifecycle:** append on login, remove only the current device's token on logout, prune tokens that fail delivery. Web requires VAPID keys + `firebase-messaging-sw.js` at domain root (verified). Note: registration-token APIs are deprecated in favor of Firebase Installation IDs — account for this when implementing.
- **Payload design:** consistent title/body/action per trigger; deep-link payload carries `meeting_id` / `exam_id` / product ID so the tap opens the in-app screen, not a bare URL.
- **Foreground vs background:** web foreground `onMessage` toast, background via service worker; mobile FCM system tray. Same visual language everywhere.
- **Desktop:** no native FCM — Firestore listener + local notification; document that the app must be running. Keep styling consistent so the fallback doesn't feel broken.
- **Avoid toast storms:** meeting *created* and *started* are two events minutes apart — dedupe/batch to avoid double-notifying.
- **Test matrix:** Android, iOS, Chrome/Firefox web, installed PWA, and each desktop OS.

### 4. What a realistic v1 intentionally excludes

Recording/archives · self-hosted or JaaS Jitsi · payments and paid courses · email notifications · rich exam types · AI/paid proctoring · general in-app chat · real-time presence/attendance · native desktop push · client-side exam authority · offline mode · JWT-moderator privileges on public Jitsi. Each has a concrete alternative above; the common thread is protecting the free-tier constraint, the no-storage rule, and the server-authoritative exam model.

## Confidence Assessment

| Area | Level | Reason |
|------|-------|--------|
| Product feature set (table stakes / MVP) | HIGH | Directly from authoritative `PROJECT.md` brief — the source of truth for this project. |
| Jitsi platform split (mobile SDK vs web IFrame) | MEDIUM | Verified from current official sources (pub.dev v13.3.4, Jitsi Handbook IFrame API, both updated 2026-11-19). Seam's provider tier is LOW (no package-legitimacy data), but these are primary official docs. |
| Notification/platform constraints | MEDIUM | Verified from official Firebase FCM Web docs (HTTPS, VAPID, service worker, token deprecation). iOS 16.4 home-screen push detail comes from the brief, not independently re-verified. |
| Exam-integrity approach | MEDIUM | Well-established convention + consistent with the brief's server-enforcement requirement; no external source re-verification this run. |
| Competitor feature comparison | LOW–MEDIUM | Domain knowledge; web search providers (Brave/WebSearch) unavailable in this environment, so no live competitor-doc cross-check. |
| Moderator-control feasibility on public Jitsi | LOW | Deliberately flagged: SDK API exposes only local controls; public-instance JWT/moderator semantics unverified. Treat as a research item, not a fact. |

**Gaps to resolve in later phases:** (a) verify public `meet.jit.si` moderator/admit capabilities before promising them; (b) confirm iOS 16.4+ home-screen web-push behavior in the target PWA; (c) re-run competitor feature check when search tooling is available.

## Sources

- **Primary (project):** `/home/oncehuman/Ashish/teaching_app/.planning/PROJECT.md` — authoritative feature brief, schema, constraints, out-of-scope list.
- **Official docs (fetched 2026-11-22):** Firebase Cloud Messaging Web client guide — https://firebase.google.com/docs/cloud-messaging/js/client (HTTPS/service-worker requirement, VAPID keys, permission flow, token API deprecation).
- **Official package (fetched 2026-11-22):** `jitsi_meet_flutter_sdk` v13.3.4 on pub.dev — https://pub.dev/packages/jitsi_meet_flutter_sdk (platform support table: Android ✅ / iOS ✅ / Web ❌; API surface).
- **Official docs (fetched 2026-11-22):** Jitsi Handbook, IFrame API — https://jitsi.github.io/handbook/docs/dev-guide/dev-guide-iframe/ (web embed path, `JitsiMeetExternalAPI`, JWT/config override options).
- **Domain knowledge (unverified this run):** LMS/exam product conventions (Google Classroom, Moodle, Zoom Education) and exam-integrity patterns; tagged LOW–MEDIUM above.
- **Tooling note:** Brave search (`BRAVE_API_KEY not set`) and built-in WebSearch (no results) were unavailable; official-doc webfetch was used instead. Search-provider confidence tier returned LOW by the classify-confidence seam.

---
*Feature research for: EduConnect — cross-platform free-tier ed-tech*
*Researched: 2026-11-22*
