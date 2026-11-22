# Pitfalls Research

**Domain:** Cross-platform Flutter / Firebase / Jitsi / FCM Ed-Tech (EduConnect)
**Researched:** 2026-11-22
**Confidence:** MEDIUM (most findings cross-checked against official Firebase/pub.dev docs; community-only findings tagged LOW inline)

> Scope: greenfield, free-tier-only, Flutter (Web PWA + Android + iOS + Linux + Windows + macOS), Riverpod, Firebase Auth/Firestore/Cloud Functions Gen 2, custom-claims RBAC, Jitsi on public `meet.jit.si`, FCM + web push, server-enforced timed exams. Phase references map to the project's Phase 1–4.

---

## Critical Pitfalls

### Pitfall 1: Custom-claims propagation race — role assigned but token/UI stale

**What goes wrong:**
An admin creates a teacher via a Cloud Function that calls `setCustomUserClaims`. The Admin SDK write succeeds, but the user's existing ID token still carries the old (or no) `role` claim. For up to an hour the new teacher sees the student dashboard, Firestore rules reject their writes, and "the system is broken." Worse variants: a second `setCustomUserClaims` call with a partial object silently wipes the first claim (the API **overwrites all** existing claims); a developer reads `role` from the client request body instead of the verified token, handing every student a one-line privilege escalation.

**Why it happens:**
Claims are embedded in the ID token, not the Auth profile. Official docs list only three propagation paths: (a) sign-in/re-authentication after the claim change, (b) routine ID-token refresh on expiry, (c) explicit force refresh via `getIdToken(true)`. Developers assume the Admin SDK write is immediately visible. The lure of "just trust `request.data.role`" in an Express route is strong.

**How to avoid:**
- Phase 2 backend: after `setCustomUserClaims`, return success and provide a refresh mechanism. Use the official metadata-channel pattern — a `metadata/{uid}/refreshTime` doc the client listens to, triggering `getIdToken(true)` — or simply require the client to force-refresh after a successful provisioning call.
- Phase 3 client: on auth state change and on any role-provisioning success, call `FirebaseAuth.instance.currentUser!.getIdToken(true)` then **rebuild the Riverpod auth/role provider** (do not cache the old token). Gate UI on the decoded claim.
- Always read the role from `verifyIdToken(idToken)` in functions and `request.auth.token.role` in rules. Never accept a role/uid from a client payload.
- Read existing claims and merge before writing: `const current = (await auth.getUser(uid)).customClaims ?? {}; await auth.setCustomUserClaims(uid, {...current, role: 'teacher'});`. Keep payload < 1000 bytes and avoid reserved keys.

**Warning signs:**
- "I just promoted X but they still see the student UI"; role changes take effect only after sign-out/sign-in.
- Intermittent `permission-denied` immediately after provisioning.
- Any function doing `const role = req.body.role` or `request.data['role']`.
- Two `setCustomUserClaims` calls in a row; second claim missing.

**Phase to address:** Phase 2 (claims endpoint + refresh channel + token verification), Phase 3 (client force-refresh + Riverpod rebuild), re-verified Phase 5. **HIGH priority.**

---

### Pitfall 2: Firestore rules leak exam answers or allow role escalation via `users/{uid}`

**What goes wrong:**
The `exams` doc specified in PROJECT.md contains `questions[].correct_option_index`. Students **must** read that doc to see questions — so a readable exam doc also hands them the entire answer key; server auto-grading becomes theatre. Companion failures: a rule like `allow update: if request.auth.uid == uid` lets a student edit their own `users/{uid}.role` to `admin`; `allow read: if request.auth != null` on `submissions` exposes every student's answers and scores; role is duplicated in both `users.role` and the token, so rules and functions disagree. A forgotten dev rule `match /{document=**} { allow read, write: if true; }` exposes the whole DB.

**Why it happens:**
Rules are written last (Phase 5) against a schema designed for UI convenience, not for data classification. The answer key and questions live in the same document. "Owner can update own user doc" is a sensible-looking rule with a dangerous hole. Server Admin SDK bypasses rules, so rules alone are never the whole defense. Official docs confirm `get()` role lookups carry read charges and that any logged-in user matching `auth != null` gets full access.

**How to avoid:**
- Design the split in Phase 2: store the answer key in a separate `exam_keys/{examId}` doc that **denies all client reads/writes** (Admin SDK only). Students read a questions-only projection (either a callable that strips `correct_option_index`, or a separate `exam_questions` doc). Grading callable reads the key server-side.
- Make role immutable to clients: `allow update: if request.resource.data.role == resource.data.role` (or deny client role writes entirely); only Admin SDK changes roles. Use `request.auth.token.role` as the single source of truth in rules.
- Lock down `submissions`: students read/write only their own (`request.auth.uid == resource.data.student_id`), teachers read their classes', nobody reads others'.
- Never ship `if true` / blanket `auth != null` rules. Write emulator unit tests as a malicious student: try to read the key doc, escalate own role, read another submission. Use Rules Playground before deploy.

**Warning signs:**
- A student's `onSnapshot('exams/...')` payload contains `correct_option_index`.
- Rules file has `match /{document=**}` with `allow read, write: if request.auth != null` or `if true`.
- Changing your own `users/{uid}.role` succeeds.
- Role stored in two places; function checks token, rules check doc.

**Phase to address:** Schema decision in Phase 2; rules finalized and tested in Phase 5. **HIGHEST-RISK area — flag for deeper research at Phase 5.**

---

### Pitfall 3: Jitsi SDK has NO Web support, and public `meet.jit.si` caps moderation

**What goes wrong:**
The brief says `jitsi_meet_flutter_sdk` on Android/iOS/**Web**. Verified against pub.dev v13.3.4 (published 2026-11-19): supported platforms are **Android (min API 26) and iOS (15.1+) only — Web is explicitly ❌**, and it requires Flutter 3.38+. A web import/build fails or becomes a no-op; desktop has no plugin at all. Separately, the brief wants the teacher to "admit students, mute, screen share" as moderator on public `meet.jit.si`. A Jitsi maintainer states on the official SDK issue that authentication/moderation cannot be controlled on the public deployment — you need your own server. The SDK's `token` (JWT) option cannot be used against `meet.jit.si`; users report "unable to join without moderator," and whoever joins first effectively becomes moderator. Also: leaving `FeatureFlags.welcomePageEnabled` true means `readyToClose` never fires; iOS screen share needs a Broadcast Upload Extension; Android needs AGP 8.6+, compileSdk 35, `tools:replace="android:label"`, and ProGuard rules.

**Why it happens:**
The package is a thin wrapper over the **native** Jitsi mobile SDKs; it was never a cross-platform Flutter plugin. Older docs/version tables are cited. Public `meet.jit.si` is a shared deployment with fixed server config, so lobby/password/JWT gating is a server-side feature the app cannot toggle via `configOverrides`.

**How to avoid:**
- Treat `JitsiMeetingRoom` as a **platform-strategy interface**, not one plugin: mobile implementation uses the SDK; Web uses the Jitsi iframe API / embedded URL; desktop uses an external browser or a webview wrapper. Test each path — do not let the web path be an untested stub.
- Never promise JWT auth, lobby, or forced moderator on `meet.jit.si`. Have the teacher join first to claim moderator; document moderation as best-effort on the public instance. If real moderation becomes a requirement, that is a self-hosted-Jitsi decision (currently Out of Scope) — surface it, don't fake it.
- Generate room names server-side with `crypto.randomBytes(24).toString('base64url')`; never `Math.random()` or sequential IDs. Keep `welcomePageEnabled: false`.
- Keep the SDK version and platform matrix checked at Phase 4 start; this package changes fast.

**Warning signs:**
- `flutter build web` fails on a Jitsi import; a platform-support table claims Web ✅.
- Test plan assumes teacher can always mute/admit on `meet.jit.si`.
- Room names like `class10`, `math101`.
- `readyToClose` never fires; iOS screen share silently unavailable.

**Phase to address:** Phase 4 (widget + platform strategies), with room-name generation in Phase 2 and a Phase 1 dependency decision. **Needs deeper research at Phase 4 start.**

**Verbatim evidence (fenced, untrusted target text):**
DATA_7Kp2QzLm_START
"You cannot control authentication on meet.jit.si because that's a deployment we maintain. You should have your own deployment and then you can choose what type of auth you want." — Jitsi maintainer, issue #42
DATA_7Kp2QzLm_END

---

### Pitfall 4: Exam integrity gaps — clock skew, grace-window abuse, answer leakage via listeners

**What goes wrong:**
The countdown uses `DateTime.now()` on the student's device: changing the device clock opens the exam early or freezes the timer. Auto-submit at zero is client-only — close the app and answers vanish. The `+1 minute grace` is applied on the client, so a student submits late with a backdated `submitted_at`. Since Firestore `onSnapshot` streams every field the client can read, any answer key in a readable exam doc leaks instantly (see Pitfall 2). Re-submitting creates multiple `submissions` docs and ambiguous grades.

**Why it happens:**
The client is the natural place for a countdown, but it is untrusted. Server time is never threaded into the client, and grading is easiest to compute where the answers already are. Grace windows are tempting to implement as "let the client decide."

**How to avoid:**
- Server-enforced access: a callable `getExam` returns questions only when `admin.firestore.Timestamp.now() >= start_time`, and includes a `serverNow` value. Client computes `offset = serverNow - DateTime.now().millisecondsSinceEpoch`, drives the countdown from `DateTime.now() + offset`, and resyncs on reconnect. (Community-source pattern; LOW confidence on specifics, but the direction is unambiguous.)
- Server-enforced submission: the grading callable compares its **own** `FieldValue.serverTimestamp()` against `start_time + duration_minutes + 1min`. Never trust a client-provided timestamp. Return "outside window" with no score.
- Idempotency + durability: persist answers incrementally with a sequence number / deterministic `submission_id = examId + '_' + uid`, so reconnect and auto-submit cannot create duplicates; set `auto_submitted: true`. Store grace as a server window, never a client permission. Optionally flag large clock skew for review.

**Warning signs:**
- Timer code calls `DateTime.now()` with no offset.
- Function compares `submitted_at` from the request payload.
- Answers held only in memory; resubmit yields a second document.
- "Timer says 00:00 but I could still answer."

**Phase to address:** Phase 2 (server validation + grading callable), Phase 4 (offset-corrected timer, autosave, auto-submit), Phase 5 (adversarial tests). **HIGH priority.**

---

### Pitfall 5: FCM token lifecycle bugs (stale, multi-device, VAPID, service worker, iOS PWA)

**What goes wrong:**
The specified "append token to `fcm_tokens` array on login, remove only current device token on logout" is fragile in practice: tokens append on every login/restart without dedupe; if the token rotated before logout, the remembered token no longer matches and the device keeps receiving pushes after logout or account switch; dead tokens accumulate and `sendEachForMulticast` silently wastes sends; partial-failure responses are ignored so invalid tokens are never cleaned. On web: missing/wrong VAPID key makes `getToken()` fail silently; `firebase-messaging-sw.js` not served from the app root gets the wrong scope; only foreground `onMessage` is wired, so background pushes never show. On iOS, web push works **only** from a PWA added to Home Screen (iOS 16.4+) — in a Safari tab students get nothing. Duplicate iOS PWA pushes are a known report. Desktop has no native FCM; a fake fallback breaks trust.

**Why it happens:**
A token is treated as a permanent identity and a flat array as a registry. Platform-specific push setup (VAPID, SW scope, iOS installability) is deferred to "make it work later."

**How to avoid:**
- Store tokens in `users/{uid}/fcmTokens/{token}` subcollection (or dedupe array transactionally) with `platform`, `deviceId`, `updatedAt`; subscribe to `onTokenRefresh`, not a one-shot `getToken()`. On logout delete the exact current-device key; on account switch clear local token state.
- Backend `sendEachForMulticast`: inspect `responses[]`; on `messaging/registration-token-not-registered` / `UNREGISTERED` / `INVALID_ARGUMENT` delete those tokens; run a scheduled prune for `updatedAt` older than ~30 days (official FCM best practice; Android tokens expire after 270 days inactivity; FCM is migrating tokens to Installation IDs).
- Web: generate VAPID in Phase 1, pass to `getToken({ vapidKey })`; serve `firebase-messaging-sw.js` at root with correct scope; register background handler plus foreground `onMessage` toast. iOS: manifest with `display: standalone`, 192/512 icons, `start_url`; show in-app "Add to Home Screen" guidance. Desktop: real Firestore-listener + local-notification fallback, documented honestly.

**Warning signs:**
- `fcm_tokens` grows on every app start; duplicate notifications.
- "Works on Android, nothing on web/iOS."
- Service worker 404 / wrong scope; `sendEachForMulticast` successCount ignored.
- No token removed when switching accounts on one device.

**Phase to address:** Phase 1 (VAPID + SW scaffolding), Phase 2 (notification service + invalid-token cleanup), Phase 3 (client handler + manifest), verified Phase 5. **HIGH priority.**

---

### Pitfall 6: Gen 2 cold starts/timeouts and the Blaze billing surprise

**What goes wrong:**
With `min-instances = 0`, the first exam publish or class join after idle hits a cold start — multi-second latency or a 504. HTTP functions default to a 60s timeout; a heavy multicast/grading handler can exceed it. Large top-level imports lengthen cold starts. And the "free-tier" promise collides with reality: Cloud Functions Gen 2 **requires the Blaze (billing) plan**; deployments incur small container-storage charges even inside the free invocation/compute quota; and a **budget alert alone does not stop charges** — the official docs explicitly recommend a spend cap on **Cloud Run functions** (which governs Cloud Functions too). A team that only sets a "$0 budget alert" can still receive a bill.

**Why it happens:**
Gen 1 habits carried into Gen 2; "free" conflated with "no billing account"; no pre-exam load test or warm-up.

**How to avoid:**
- Phase 1 documentation must be blunt: enabling Blaze with a billing account is mandatory for Gen 2; set budget alerts **and** a Cloud Run functions spend cap; explain the small storage charge. This is a stated project constraint, not an optional footnote.
- Phase 2: lazy-load heavy modules, split handlers, set explicit timeouts (Gen 2 limits: 60 min HTTP / 1800s scheduled / 540s event-driven), keep `min-instances=0` by default for cost safety; only raise it for a latency-critical function with the idle cost documented. Batch FCM sends (≤500 per multicast). Pre-warm/call the function a few minutes before a scheduled exam; add a health/load test.

**Warning signs:**
- "We're on Spark"; no billing account; only a budget-email alert, no Cloud Run spend cap.
- First request after idle > 2s or 504; no timeout config; every function imports the entire Admin SDK at top level.

**Phase to address:** Phase 1 (billing setup docs), Phase 2 (function config/timeouts/lazy imports), revisited Phase 5. **HIGH priority — billing honesty is a quality-gate requirement.**

---

### Pitfall 7: Cross-platform Flutter build pitfalls (desktop plugins, webview, PWA installability)

**What goes wrong:**
Dependencies that work on mobile fail on desktop: a plugin without a Linux/Windows/macOS implementation causes build errors or `MissingPluginException` at runtime (the Jitsi SDK and FCM are prime candidates). `webview_flutter` desktop packages pull surprising native build dependencies and have platform quirks. The PWA is "done" when `manifest.json` exists — but installability requires a valid manifest **plus** a registered, controlling service worker; Safari on macOS does not support installability at all. Desktop windows without a minimum size produce broken layouts.

**Why it happens:**
`pubspec.yaml` dependencies are assumed universal; platform folders are generated once and never rebuilt; PWA is treated as a file, not a browser contract.

**How to avoid:**
- Use platform-strategy abstractions with guarded calls; on desktop route Jitsi to external/webview and FCM to the listener fallback. Add a build matrix that compiles all six targets every phase (`flutter build web`, `apk`, `ios`, `linux`, `windows`, `macos`).
- PWA checklist: manifest `name`/`short_name`/192+512 icons/`start_url`/`display: standalone`/theme colors; service worker registered and controlling the page; run Lighthouse PWA audit. Document Safari-macOS non-installability.
- Set desktop minimum window size; keep a per-platform setup checklist (VAPID, entitlements, `Info.plist` camera/mic, ProGuard, AGP) in Phase 5 docs.

**Warning signs:**
- `flutter build linux/windows/macos` fails on a plugin; `MissingPluginException` on desktop.
- "Works in Chrome but won't install"; manifest missing icons; no build matrix.
- `Info.plist` / ProGuard / AGP steps from the Jitsi docs skipped.

**Phase to address:** Phase 3 (platform guards, manifest + SW), Phase 5 (build instructions + matrix). **Needs deeper research for desktop Jitsi/webview.**

---

## Technical Debt Patterns

Shortcuts that seem reasonable but create long-term problems.

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Open Firestore rules during dev, "tighten later" | Fast UI iteration | Full DB exposure if forgotten; exam answers leaked | Only in the local emulator; never on a deployed project |
| Answer key stored inside `exams` doc | Trivial grading | Any student reading questions self-grades | **Never** — split into a deny-all `exam_keys` doc |
| Append FCM tokens to an array, cleanup "later" | Simple login code | Duplicates, dead tokens, privacy leak after logout | MVP only if dedupe + timestamps are in from day one |
| Client-only countdown / auto-submit | Fast to build | Cheating, lost answers on disconnect | Never for grading; fine for display with server offset |
| External Jitsi link on every platform | Zero embedding work | Poor UX on mobile/web | Acceptable on web/desktop if documented and tested |
| One Express app with per-route ad-hoc auth middleware | Faster initial routes | One forgotten route = role escalation | Never — apply `verifyIdToken` + RBAC at router level globally |

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| Firebase custom claims | Assume Admin SDK write is instantly visible to client | Force `getIdToken(true)` + rebuild Riverpod role; merge claims before writing; verify token server-side |
| Firestore rules | `auth != null` = "secure enough"; `get()` role lookups everywhere | Per-role, per-owner rules; token claim as source of truth; emulator tests; note `get()` read charges; Admin SDK bypasses rules |
| FCM web push | VAPID missing; SW at wrong path; only `onMessage` wired | VAPID from Phase 1; `firebase-messaging-sw.js` at root; background + foreground handlers; iOS needs Home-Screen PWA |
| `jitsi_meet_flutter_sdk` | Assume Web support; expect JWT/lobby on `meet.jit.si` | Web = iframe/external; desktop = external/webview; no auth controls on public instance; `welcomePageEnabled: false` |
| Cloud Functions Gen 2 | "Free tier" on Spark; no spend cap; no timeout config | Blaze + budget alerts + **Cloud Run spend cap**; explicit timeout; lazy imports; min-instances=0 default |
| Flutter web PWA | Manifest file alone = installable | Manifest + controlling service worker; Lighthouse check; Safari macOS cannot install |
| Multi-device tokens | Flat array, delete-by-value on logout | Keyed subcollection with device id + timestamp; refresh stream; prune + invalid-token cleanup |

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Cold functions (`min-instances=0`) | First publish/join after idle takes seconds or 504 | Lazy imports, pre-warm before scheduled exams, optional min-instances for one critical function | First request after any idle period |
| FCM multicast to stale tokens | Delivery-rate drop, wasted quota, ignored failures | Prune >30-day tokens; delete invalid tokens from `responses[]` | At a few hundred accumulated tokens |
| Full exam doc via `onSnapshot` | Answers leaked; large payloads per student | Questions-only projection; deny-all key doc | First student who opens the exam |
| `get()` role/membership lookups in rules | Latency + read charges per document | Use token claims; precompute membership arrays | Classes of a few dozen+ |
| Autosave on every keystroke | Firestore write storms on exam day | Debounce; write on answer change with sequence number | 100+ concurrent students |

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| Correct answers in a student-readable exam doc | Self-grading / full answer leak | Separate `exam_keys` doc, client reads denied; grade in a trusted function |
| Trusting role/uid from client payloads | Trivial role escalation | `verifyIdToken` + RBAC middleware on **every** route; claim from token only |
| Student can edit own `users/{uid}.role` | Self-promotion to admin | Role field immutable to clients; Admin SDK only; rules check token claim |
| Guessable Jitsi room names | Outsiders join class | Server-generated `randomBytes(24).toString('base64url')` |
| Grace window enforced on client | Late submissions accepted | Server `Timestamp.now()` validation against start + duration + 1min |
| Admin SDK used where rules expected | Rules silently bypassed | Remember server libraries ignore rules; enforce authorization in functions too |

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Countdown not resynced after offline | Student panic / false expiry | Resync server offset on reconnect; show connection state |
| Answers kept only in memory | Lost work on app close | Incremental autosave + "answers saved" indicator |
| iOS web push in a Safari tab | Exam notices silently missing | Detect installability, show Add-to-Home-Screen guidance |
| Desktop push "fallback" that is a stub | Missed class/exam alerts | Real Firestore listener + local notifications, documented limit |
| Teacher not moderator (student joined first) | Confusion, no admit/mute control | Teacher joins first; document public-instance limitation |
| Silent auto-submit at zero | Anxiety, perceived unfairness | Visible countdown, 30s warning, explicit submit affordance |

## "Looks Done But Isn't" Checklist

- [ ] **Custom claims:** "role assigned" but user's token is stale — verify `getIdToken(true)` runs and the decoded token contains the role.
- [ ] **Exam questions:** visible in UI but the Firestore payload still contains `correct_option_index` — inspect the raw snapshot.
- [ ] **Exam timing:** timer hits 00:00 but the function still accepts a submission — verify the server rejects `now > start + duration + 1min`.
- [ ] **FCM web:** token stored but VAPID/SW scope wrong — test an end-to-end push from install on Android, Chrome web, and an iOS Home-Screen PWA.
- [ ] **Jitsi:** widget works on mobile, but web/desktop paths untested — build all six targets and join a room on each.
- [ ] **PWA:** manifest exists but app is not installable — run Lighthouse PWA audit; check SW controls the page.
- [ ] **Billing:** "free tier" but no Cloud Run spend cap — verify in console; confirm budget alert + cap exist.
- [ ] **RBAC:** happy-path roles pass, but no 403 test matrix — assert every route rejects wrong roles and unauthenticated calls.

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Answers leaked via rules | HIGH | Move key to deny-all doc, redeploy rules immediately, review Firestore access logs, re-grade if needed |
| Stale custom claims | LOW | Client `getIdToken(true)` or sign-out/in; fix refresh channel |
| Unexpected Blaze charges | HIGH | Set Cloud Run spend cap now, tighten budgets, review billing export, disable function if needed |
| Accumulated stale FCM tokens | LOW/MED | Run prune function; delete invalid tokens on next send failure |
| Jitsi web/desktop path broken | MED | Ship external-link fallback; document platform matrix; embed later |
| Answers lost on disconnect | HIGH | Add incremental autosave; apply the documented grace to affected students; reschedule if needed |
| Jitsi moderator unavailable on public | MED | Teacher pre-joins; if hard requirement, escalate the self-host decision (currently Out of Scope) |

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| 1. Custom-claims propagation race | Phase 2 (backend refresh + token verify), Phase 3 (client refresh) | Promote a test user; confirm role in decoded token and routed UI without re-login |
| 2. Exam answer leakage / role escalation | Phase 2 (schema split), Phase 5 (rules) | Malicious-student emulator tests: read key, edit role, read other submissions all denied |
| 3. Jitsi Web unsupported / moderation ceiling | Phase 2/2 (decision + room names), Phase 4 (widget) | All six targets build; web/desktop join path tested; room names unguessable |
| 4. Exam clock skew / grace abuse | Phase 2 (server validation), Phase 4 (timer/autosave) | Tamper device clock and submit late; server rejects both |
| 5. FCM token lifecycle | Phase 1 (VAPID/SW), Phase 2 (cleanup), Phase 3 (client) | Multi-device login/logout test; invalid-token cleanup verified; iOS PWA + web push E2E |
| 6. Gen 2 cold starts / Blaze billing | Phase 1 (docs), Phase 2 (config) | Console shows spend cap + budget; cold-start latency measured; timeout set |
| 7. Cross-platform builds / PWA | Phase 3 (guards + manifest), Phase 5 (build matrix) | Six-target build matrix green; Lighthouse PWA pass; desktop min size set |

## Sources

- Firebase — Control Access with Custom Claims and Security Rules (official): https://firebase.google.com/docs/auth/admin/custom-claims — propagation paths, overwrite semantics, 1000-byte cap, token verification, metadata refresh pattern. **Confidence: MEDIUM (official docs; cross-checked).**
- Firebase — Fix Insecure Rules (official): https://firebase.google.com/docs/firestore/security/insecure-rules — `auth != null` pitfall, role via `get()`, Admin SDK bypass, emulator/Playground. **Confidence: MEDIUM.**
- pub.dev — `jitsi_meet_flutter_sdk` 13.3.4 (official package page, published 2026-11-19): https://pub.dev/packages/jitsi_meet_flutter_sdk — Web ❌, Android min API 26, iOS 15.1+, Flutter 3.38+, native setup, `welcomePageEnabled`. **Confidence: MEDIUM.**
- GitHub — jitsi/jitsi-meet-flutter-sdk issue #42 (maintainer comments): https://github.com/jitsi/jitsi-meet-flutter-sdk/issues/42 — no auth/moderation control on `meet.jit.si`; JWT cannot authenticate there. **Confidence: MEDIUM.**
- Firebase — Cloud Functions Quotas (official): https://firebase.google.com/docs/functions/quotas — Blaze requirement, storage charges, budget alerts + Cloud Run spend caps, Gen2 timeouts. **Confidence: MEDIUM.**
- Firebase — Best practices for FCM registration management (official): https://firebase.google.com/docs/cloud-messaging/manage-tokens — stale/expired registrations, UNREGISTERED/INVALID_ARGUMENT cleanup, timestamps + pruning, FID migration. **Confidence: MEDIUM.**
- Web search — iOS 16.4+ web push requires Home-Screen PWA; VAPID + `firebase-messaging-sw.js` setup: multiple community guides (rapidevelopers.com, coffeeinc.in, firebase.live). **Confidence: LOW.**
- Web search — server-authoritative exam timers, clock-skew offset pattern, autosave/sequence numbers, grace-window design: community posts (dev.to, completefrontend.com, Medium). **Confidence: LOW.**
- Flutter docs + community — desktop plugin support, webview desktop deps, PWA installability manifest + service worker, Safari macOS limitation: https://docs.flutter.dev/platform-integration/desktop, https://web.dev/learn/pwa/installation, https://developer.chrome.com/docs/lighthouse/pwa/installable-manifest. **Confidence: LOW–MEDIUM (official docs mixed with community reports).**

---
*Pitfalls research for: EduConnect (Flutter / Firebase / Jitsi / FCM ed-tech)*
*Researched: 2026-11-22*
