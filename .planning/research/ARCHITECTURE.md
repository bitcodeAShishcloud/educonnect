# Architecture Research

**Domain:** EdTech multi-role platform (Flutter 6-target client + one Express API) — v1.2 "Deploy & Scale" integration
**Researched:** 2026-12-22
**Confidence:** MEDIUM (repo code read directly = HIGH; Altare platform facts from live docs = MEDIUM; capacity numbers are an illustrative model until the load harness measures them)

> Scope: this document covers ONLY what the v1.2 features need: Google social login, a Valkey cache layer, 100-user capacity validation, full Altare hosting, and the three read/write hot-path fixes. It supersedes the v1.0 architecture research for this milestone; v1.1's `v1.1-ARCHITECTURE.md` remains the reference for the admin control plane.

---

## Standard Architecture

### System Overview (target after v1.2)

```
┌────────────────────────────────────────────────────────────────────────┐
│                              Clients                                    │
│  Flutter Web (PWA)      Android / iOS / macOS           Linux / Windows  │
│  Google popup           Google native SDK               email+password    │
│  + email/password       + email/password               (no Google SDK)   │
└───────────────┬──────────────────────┬────────────────────────┬─────────┘
                │ Firebase ID token (Bearer)                     │ Firestore
                │                                                │ direct reads
┌───────────────▼────────────────────────────────────────────────▼─────────┐
│                    Altare App Hosting (Always Free)                       │
│  ┌──────────────────────────────┐   ┌────────────────────────────────┐   │
│  │ Frontend app (Static site)   │   │ Backend app (Node 24, Express) │   │
│  │ Flutter web build            │   │ functions/server.js → app.js   │   │
│  │ <name>.go.altare.global      │   │ /health, /api/* (prefix strip)  │   │
│  └──────────────┬───────────────┘   └──────┬───────────────┬─────────┘   │
│                 │ API_BASE_URL (origin)    │               │             │
│                 └──────────────────────────┘               │ REDIS_URL   │
│  ┌─────────────────────────────────────────────────────────▼─────────┐   │
│  │ Altare Valkey 8 (Always Free, 64 MB, TLS rediss://, 128 clients)  │   │
│  │  non-authoritative read projections only + hit/miss counters      │   │
│  └───────────────────────────────────────────────────────────────────┘   │
└───────────────────────────────┬───────────────────────────────────────────┘
                                │ Admin SDK (service account JSON)
┌───────────────────────────────▼───────────────────────────────────────────┐
│                     Google Firebase (free tier)                           │
│  Auth (email/password + Google)   Firestore (authority + projections)      │
│  FCM (push; web VAPID + service worker)                                    │
└───────────────────────────────────────────────────────────────────────────┘
```

### Change inventory (new vs modified, explicit)

| ID | Component | Change | Notes |
|----|-----------|--------|-------|
| N1 | `functions/src/config/cache.js` | **New** | Lazy single Valkey client from `REDIS_URL`; null when unset |
| N2 | `functions/src/services/cacheService.js` | **New** | read-through, delete-on-write, counters, single-flight, fail-open |
| N3 | `functions/src/constants/cacheKeys.js` | **New** | The closed allow-list of cacheable key builders |
| N4 | `functions/src/services/sessionBootstrapService.js` | **New** | First Google sign-in: exactly one `users/{uid}` + merged claim |
| N5 | `POST /auth/bootstrap` in `functions/src/routes/authRoutes.js` | **New route** | `authenticate` only (no role guard yet) |
| N6 | `GET /admin/cache/stats` in `functions/src/routes/adminRoutes.js` | **New route** | Admin-only counters + hit ratio |
| N7 | `app/lib/core/auth/google_sign_in.dart` | **New** | Platform-branched Google credential → Firebase sign-in |
| N8 | `app/lib/core/auth/session_bootstrap.dart` | **New** | One bootstrap call when signed in with no role; pending/retry state |
| N9 | `app/lib/features/auth/pending_access_screen.dart` | **New** | No-role terminal state instead of an endless spinner |
| N10 | `scripts/loadtest/` | **New** | Seed, token minting, counting Firestore proxy, scenarios, report |
| N11 | `docs/CAPACITY.md`, `docs/CACHING.md` (or sections of BUILD/FIREBASE) | **New** | Operational documentation |
| M1 | `functions/server.js` | Modified | Graceful Valkey shutdown; nothing else |
| M2 | `functions/app.js` | Modified | Bootstrap route rides the existing auth router mount; no new chain |
| M3 | `functions/src/services/examService.js` | Modified | Bounded `listStudentExams`; cache/invalidate list projection |
| M4 | `functions/src/services/meetingService.js` | Modified | Cache/invalidate student meeting list |
| M5 | `functions/src/services/classService.js` | Modified | Invalidate on reassign / archive / membership |
| M6 | `functions/src/services/permissionService.js` | Modified | Invalidate on permission revoke and cascade |
| M7 | `functions/src/routes/adminRoutes.js` | Modified | Cursor pagination for users/classes/teachers |
| M8 | `functions/src/services/firestoreService.js` | Modified | Cursor listing helpers; pagination for `users`/`classes` |
| M9 | `app/lib/core/auth/auth_providers.dart` | Modified | Bootstrap participates in role resolution |
| M10 | `app/lib/core/auth/auth_gate.dart` | Modified | Distinguish "resolving" from "no role" |
| M11 | `app/lib/features/auth/sign_in_screen.dart` | Modified | Google button (hidden on Linux/Windows) |
| M12 | `app/lib/features/student/exam_attempt_screen.dart` | Modified | Debounce + max wait + in-flight coalescing + unchanged skip |
| M13 | `app/lib/features/admin/*` + `students/users/classes` list providers | Modified | Consume paginated responses |
| M14 | `app/lib/features/teacher/roster_screen.dart` | Modified | Paginated/API-backed if the class list moves behind the API |
| M15 | `vercel.json` / `.altareignore` / root `package.json` | Modified | Frontend deploy target + build script |
| U1 | `authorizePrivileged` fresh caller read, exam attempt window, answer key, meeting room name, submission grading | **Unchanged — never cached** | See authority boundary |

### Component Responsibilities

| Component | Responsibility | Typical implementation |
|-----------|----------------|------------------------|
| `AuthGate` + `roleProvider` | Decide which role shell renders; UX only, never authority | Riverpod `StreamProvider` + `FutureProvider` (existing) |
| `sessionBootstrap` | Ensure a signed-in user has exactly one profile and a converged claim, then force one token refresh | New Riverpod `FutureProvider` watching auth state |
| `POST /auth/bootstrap` | Server-side identity reconciliation: create-or-repair `users/{uid}`, never trust body/profile fields for role | Express route behind `authenticate()` only |
| `claimsService.setRole` | Merge-safe custom-claim write (existing) | Admin SDK `setCustomUserClaims` with read-merge |
| `cacheService` | Read-through cache with TTL, delete-on-write, counters, fail-open | Valkey client wrapper + injectable seam |
| `cacheKeys` | Closed allow-list of what may be cached | Pure functions returning namespaced keys |
| Domain services (`examService`, `meetingService`, `classService`, `permissionService`, …) | Own Firestore reads/writes and emit invalidation after commit | Existing services + `invalidate*` calls |
| Load harness | Measure Firestore operations per scenario without billing | Counting Proxy over the Firestore client injected through existing `__setFirestoreProvider` seams |
| Altare frontend app | Serve the Flutter web build over HTTPS | App Hosting "Static site" runtime (or Express static fallback) |
| Altare Valkey | Cache storage + server-side hit-rate metrics | Managed Valkey 8, 64 MB, TLS |

---

## The Authority Boundary (cache may / must never)

This is the single most important architectural constraint of the milestone, and it must be enforced structurally, not by review.

| Data | Cache? | Why |
|------|--------|-----|
| `users/{uid}` caller profile (role, permissions) used by `authorizePrivileged` | **NEVER** | v1.1 locked decision: a warm instance must not keep a revoked permission alive. A cached "allowed" outliving revocation is a security bug. |
| `exams/{id}` questions, `correct_option_index`, `start_time`, `duration_minutes`, `status` used by gates | **NEVER** | Exam authority + answer-key disclosure. The client is never authoritative; a stale window or key is a breach. |
| `exam_attempts/*` (deadline, started_at) | **NEVER** | The mid-exam authorization fact. |
| `submissions/*` (marks) | **NEVER** | Grading authority. |
| `meetings.jitsi_room_name` / `join_url` | **NEVER** | Bearer capability for a public Jitsi room. |
| `exam_drafts/*` | **No** | Owner content with no repeat-read benefit; privacy exposure for nothing. |
| `audit_logs/*`, `rate_limits/*` | **NEVER** | Privileged/append-only and rate-limiting correctness. |
| Verified ID token or its claims | **NEVER** | The Firebase Admin SDK already caches public verification keys internally; token results must not be stored. |
| Sanitized exam list metadata per student | **Yes** | Post-authorization projection, already whitelisted, repeat-read heavy. TTL 30 s. |
| Student meeting list metadata per student | **Yes** | Post-authorization, room-name-free projection. TTL 30 s. |
| Teacher class list per teacher | **Yes** | Post-authorization, ownership-scoped. TTL 60 s. |
| Admin dashboard counts | **Yes** | Aggregations, not authority. TTL 60 s. |
| Admin paginated list pages | **Optional** | Only if invalidation on every user/class write is wired; otherwise leave uncached. |

**Structural enforcement:** every cache key must be produced by a builder in `cacheKeys.js`, and a unit test asserts that the exported set of builders is exactly the allow-list above. A future service that tries to cache an exam document must add a builder to that file and fail that test on purpose.

---

## Recommended Project Structure

```
functions/
├── server.js                        # M1: SIGTERM → cache.destroy(), then exit
├── app.js                           # M2: unchanged route chain; /health already before auth
└── src/
    ├── config/
    │   ├── firebase.js              # unchanged (service-account JSON / ADC)
    │   └── cache.js                 # N1: lazy client, TLS, error listener, null when unset
    ├── constants/
    │   └── cacheKeys.js             # N3: closed allow-list + namespaces
    ├── services/
    │   ├── cacheService.js          # N2: get/set/del/readThrough/invalidate + counters
    │   ├── sessionBootstrapService.js # N4: transaction + merged claim
    │   ├── claimsService.js         # existing; reused by bootstrap
    │   ├── examService.js           # M3: bounded list + cache + invalidate
    │   ├── meetingService.js        # M4
    │   ├── classService.js          # M5
    │   ├── permissionService.js     # M6
    │   └── firestoreService.js      # M8
    └── routes/
        ├── authRoutes.js            # N5: POST /auth/bootstrap (authenticate only)
        └── adminRoutes.js           # M7 + N6

app/lib/
├── core/auth/
│   ├── auth_providers.dart          # M9
│   ├── auth_gate.dart               # M10
│   ├── google_sign_in.dart          # N7
│   └── session_bootstrap.dart       # N8
├── features/
│   ├── auth/sign_in_screen.dart     # M11
│   ├── auth/pending_access_screen.dart # N9
│   ├── student/exam_attempt_screen.dart # M12
│   ├── admin/                       # M13
│   └── teacher/roster_screen.dart    # M14

scripts/
└── loadtest/                        # N10
    ├── seed.js                      #   users/classes/exams/meetings via emulator
    ├── tokens.js                    #   Auth emulator REST sign-in (same pattern as integration tests)
    ├── counting-firestore.js        #   Proxy counting get/set/update/delete/tx ops
    ├── scenarios.js                 #   baseline-day / exam-day / announcement / admin-pages
    ├── run.js                       #   single-process app + N virtual users + report
    └── report.js                    #   ops → quota % → max-load

docs/
├── CAPACITY.md                      # N11: measured scenario table + max-load
└── CACHING.md                       # N11: keys, TTLs, invalidation, metrics
```

### Structure rationale

- **Cache beside the Firebase config:** `config/cache.js` mirrors `config/firebase.js` (lazy accessor, injectable for tests, no network at import). `cacheService` mirrors `firestoreService` so every service treats both dependencies the same way.
- **Key builders in `constants/`:** the authority boundary becomes a testable artifact instead of a code-review convention.
- **Bootstrap in `services/`, route in `authRoutes.js`:** matches the existing route → service split and keeps `app.js` a pure assembly of routers.
- **Load harness under `scripts/`:** uses the existing injectable `__setFirestoreProvider` seams; no production code changes just for measurement.

---

## Architectural Patterns

### Pattern 1: Derive-claim-from-profile bootstrap (idempotent)

**What:** On every first sign-in (any provider), the client calls one server route. The server reads `users/{uid}`; if missing, it creates exactly one document (least privilege); if present, it repairs a missing/mismatched claim; then it writes the merged custom claim and tells the client to force-refresh its token once.
**When to use:** Any time a provider can create an Auth user without an app profile (Google, and later Apple/anonymous).
**Trade-offs:** One extra API call per cold start with no role; in exchange, role assignment stays server-only and the client never writes `users`. The claim write cannot be atomic with the Firestore write (different systems), so the existing "document first, claim second, TOKEN_STALE surfaces the mismatch" ordering must be reused.

```js
// functions/src/routes/authRoutes.js (shape)
router.post('/auth/bootstrap', async (req, res, next) => {
  try {
    // req.user came from a verified ID token; body carries NOTHING.
    const result = await bootstrapSession(req.user.uid);
    res.status(200).json(result); // { role, created, tokenRefreshRequired }
  } catch (err) {
    next(err);
  }
});
```

```js
// functions/src/services/sessionBootstrapService.js (shape)
async function bootstrapSession(uid) {
  const auth = getAuth();
  const record = await auth.getUser(uid);           // email/emailVerified/provider from Auth
  if (!record.email || record.emailVerified !== true) {
    throw new ApiError('EMAIL_NOT_VERIFIED', 403, 'verified email required');
  }

  let outcome;
  await db().runTransaction(async (tx) => {
    const ref = db().collection('users').doc(uid);
    const snap = await tx.get(ref);
    if (snap.exists) {
      outcome = { role: snap.data().role ?? null, created: false };
      return;
    }
    // Duplicate-email guard: never create a second identity for one person.
    const dup = await tx.get(db().collection('users').where('email', '==', record.email).limit(1));
    if (!dup.empty) {
      throw new ApiError('ACCOUNT_EXISTS', 409, 'use your existing sign-in method');
    }
    // Least privilege. Admin/teacher are assigned only by an admin afterwards.
    tx.set(ref, buildUserDoc(uid, record.email, 'student', record.displayName));
    outcome = { role: 'student', created: true };
  });

  if (outcome.role) {
    await setRole(uid, outcome.role); // merge-safe; no-op rewrite is acceptable
  }
  return { ...outcome, tokenRefreshRequired: outcome.role !== null };
}
```

**Client flow:** Google sign-in → Firebase user exists → `POST auth/bootstrap` (Bearer) → `getIdToken(true)` via the existing `refreshRole()` → `roleProvider` re-decodes → `AuthGate` routes. On 409/403, show fixed copy and a sign-out button. Never route on a body-supplied role.

### Pattern 2: Cache-aside behind the authority boundary

**What:** Read through `cacheService.readThrough(key, ttl, loader)` only AFTER all authorization checks have passed. Cache the already-sanitized projection, never a raw Firestore document. Writes delete affected keys after commit; TTL is the backstop.
**When to use:** Repeat reads of presentation data (lists, counts, rosters) where a ≤60 s staleness is acceptable.
**Trade-offs:** Cuts Firestore reads but adds one network hop (Valkey) to every cached path; on a cache miss it is strictly more work. At 100 users the win is real only on list endpoints called repeatedly.

```js
// functions/src/services/cacheService.js (shape)
let clientProvider = getCacheClient;             // injectable for tests
const counters = { hits: 0, misses: 0, errors: 0, sets: 0, invalidations: 0 };

async function getJson(key) {
  try {
    const client = await clientProvider();
    if (!client) return null;
    const raw = await client.get(key);
    if (raw == null) { counters.misses += 1; return null; }
    try { counters.hits += 1; return JSON.parse(raw); }
    catch { await client.del(key); counters.errors += 1; return null; }
  } catch { counters.errors += 1; return null; }   // fail-open, never fail the request
}

async function readThrough(key, ttlSeconds, loader) {
  const hit = await getJson(key);
  if (hit !== null) return hit;
  const fresh = await loader();
  await setJson(key, fresh, ttlSeconds);
  return fresh;
}
```

### Pattern 3: Delete-on-write invalidation with a bounded staleness contract

**What:** Every mutating service calls `invalidateUser(uid)` / `invalidateClassMembers(classId)` AFTER its transaction commits. Keys are deterministic per user and namespace, so invalidation is a pipelined `DEL` of a known list. TTL bounds any missed invalidation.
**When to use:** Always, for anything cached.
**Trade-offs:** A missed hook means at most TTL seconds of stale UI (never authority). Invalidation must never run inside the Firestore transaction (it could be retried or rolled back).

```js
// After commit, best-effort:
await invalidateUser(targetUid);        // permission revoke / role change / user delete
await invalidateClassMembers(classId); // exam publish/close, meeting create/cancel, membership edit
```

**Revocation specifically:** `permissionService.setPermissions` already cancels meetings, drafts exams and closes attempted exams on a true→false revoke. Caching any teacher/student list makes invalidation mandatory at the end of that same call, after the cascade passes commit.

### Pattern 4: Instrumented Firestore proxy for capacity measurement

**What:** A `Proxy` around the emulator Firestore instance counts document reads/writes/deletes (including transaction gets and writes). The load harness injects it through each service's existing `__setFirestoreProvider`.
**When to use:** Whenever quota math must be exact without touching the billed project.
**Trade-offs:** Counts SDK operations, not the emulator's internal billing; aggregation `count()` queries need an explicit weight convention (the repo already treats one aggregation as one query with an assumption note).

```js
function countingFirestore(db, counters) {
  return new Proxy(db, {
    get(target, prop, receiver) {
      if (prop === 'runTransaction') {
        return (fn) => target.runTransaction((tx) => fn(countingTransaction(tx, counters)));
      }
      const value = Reflect.get(target, prop, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}
// collection(...).doc(...).get()  → counters.reads += 1
// .set/.update/.delete           → counters.writes/deletes += 1
```

### Pattern 5: Cursor pagination (reuse the shipped pattern)

**What:** `limit + 1` read, opaque base64url cursor of `(created_at millis, document id)`, `startAfter(ts, id)`, response `{ items, next_cursor, has_more }`.
**When to use:** Every admin list that can grow (`users`, `classes`, `teachers`).
**Trade-offs:** Already proven twice in this repo (`announcements`, `audit_logs`), so it should be copied, not reinvented. Client screens need incremental loading.

### Pattern 6: Debounced coalesced autosave

**What:** Trailing debounce plus a maximum wait, an in-flight lock that merges pending answers into the next save, and a "skip if unchanged since last successful save" check.
**When to use:** Exam draft autosave (already 250 ms trailing) where each save costs 2 reads + 1 write.
**Trade-offs:** A longer debounce risks losing more answers on a crash; the max wait bounds it. Submit always flushes.

```dart
// ExamAttemptController (shape)
Timer? _debounce;
Timer? _maxWait;
bool _inFlight = false;
bool _pending = false;
Map<String, int> _lastSaved = {};

void answer(String id, int index) {
  answers[id] = index;
  _debounce?.cancel();
  _debounce = Timer(const Duration(seconds: 2), saveNow);
  _maxWait ??= Timer(const Duration(seconds: 5), saveNow);
}

Future<void> saveNow() async {
  _debounce?.cancel();
  _maxWait?.cancel();
  _maxWait = null;
  if (_inFlight) { _pending = true; return; }
  if (mapEquals(answers, _lastSaved)) return;      // no write for no change
  _inFlight = true;
  try {
    await apiClient.postJson('exams/draft', {'examId': examId, 'answers': answers});
    _lastSaved = Map.of(answers);
  } finally {
    _inFlight = false;
    if (_pending) { _pending = false; await saveNow(); }
  }
}
```

---

## Data Flow

### Flow 1: First Google sign-in (new user)

```
Google button
  → google_sign_in / signInWithPopup
  → Firebase Auth user (uid, email, emailVerified, provider)
  → POST /api/auth/bootstrap   Bearer token
  → authenticate() verifies token (no role needed)
  → bootstrapSession(uid)
       tx: users/{uid} read
           ├─ exists → role from document (repair claim if needed)
           └─ missing → duplicate-email query
                         ├─ found → 409 ACCOUNT_EXISTS (no second doc)
                         └─ none  → create users/{uid} role=student
       → setRole(uid, role)  (merge-safe custom claim)
  → response { role, created, tokenRefreshRequired }
  → client getIdToken(true)  (existing refreshRole)
  → roleProvider re-decodes the signed claim
  → AuthGate routes to the role shell
```

Invariants: the body carries no role/uid; `email` and `emailVerified` come from the Auth record, not the Google profile; a failed claim write leaves a document that the next bootstrap repairs (never a permanent lockout).

### Flow 2: Cache read and invalidation

```
GET /api/student/exams
  → authenticate → requireRole(student)          (authority)
  → listStudentExams(uid)
        readThrough('...:student-exams:{uid}', 30s, async () => {
            classes array-contains uid        (authority-adjacent: enrollment)
            exams class_id in chunks + status published
            projectExamMetadata
        })
  → JSON projection

POST /api/teacher/exams/:id/publish (or admin)
  → ... transaction commits (exam status) ...
  → invalidateClassMembers(class_id)  → DEL student-exams:{uid} for each student
  → invalidateUser(teacher uid)       → DEL teacher-classes:{uid}
  → notifyClass(...)                 (after commit, unchanged)
```

### Flow 3: Draft autosave (after fix)

```
answer tap
  → local answers map
  → trailing 2 s timer + 5 s max-wait timer
  → saveNow()
       in-flight? queue one pending save
       unchanged since last success? skip
       POST /api/exams/draft
         → exam read (authority) + attempt read (authority)
         → project answers by question id/option count
         → exam_drafts/{examId_uid} write
  → timer never fires a second overlapping request
```

### Flow 4: Student exam list (before / after)

```
BEFORE: classes(array-contains uid) → exams(status == published) ALL → in-memory class filter
        1 class query + every published exam in the project

AFTER:  classes(array-contains uid) → for each ≤10 class chunk:
          exams(class_id in chunk).where(status == published)
        → in-memory sort
        uses the existing composite index exams(class_id, status)
```

### Flow 5: Admin paginated list

```
GET /api/admin/users?limit=25&cursor=<opaque>
  → limit + 1 documents ordered by created_at DESC
  → items (25) + next_cursor(base64url(ts:docId)) + has_more
Flutter provider appends the next page, de-duplicates by id, keeps loaded rows on failure
```

---

## Feature Integration Deep Dives

### 1. Google social login

**Platform matrix** (google_sign_in 7.2.0 supports Android, iOS, macOS, web; [MEDIUM] pub.dev):

| Target | Flow | Operator setup |
|--------|------|----------------|
| Web (Altare or Vercel) | `FirebaseAuth.instance.signInWithPopup(GoogleAuthProvider())`; fallback `signInWithRedirect` when the popup is blocked | Add the serving host to Firebase Auth **Authorized domains**; enable Google provider (already enabled per PROJECT.md) |
| Android | `GoogleSignIn.instance.initialize(serverClientId: <web client id>)` → `authenticate()` → `GoogleAuthProvider.credential(idToken:)` → `signInWithCredential` | SHA-1 + SHA-256 fingerprints in Firebase/Google Cloud console |
| iOS / macOS | Same google_sign_in flow | Reversed client ID URL scheme in Info.plist; GoogleService-Info.plist |
| Linux / Windows | **Not supported** by google_sign_in | Keep email/password; hide or disable the Google button with honest copy |

Firebase's docs note that a Google sign-in can change the provider of an existing same-email account ("trusted providers"). Therefore the bootstrap must handle all three outcomes and never assume a fresh uid:

1. Same uid, document exists → repair/return existing role.
2. `account-exists-with-different-credential` from Firebase → fixed copy: "Use the sign-in method you registered with" (optionally link after re-authentication).
3. New uid but a `users` document already has that email → `409 ACCOUNT_EXISTS`, create nothing.

**Role policy (opinionated):** auto-provision as `student` (least privilege) on the first verified Google sign-in. Any Google account can become a student, but a student sees nothing without class enrollment, and admin/teacher still require an admin claim change. If the product wants closed registration, add an invite/allow-list check by verified email before creating the document; that is a small server-side branch, not an architecture change.

**AuthGate change (M10):** today a signed-in user with no role renders `_pending()` forever (`auth_gate.dart:97-99`). Introduce a three-state bootstrap (`idle → running → done/failed`) and render `PendingAccessScreen` (Retry / Sign out) when bootstrap finished without a role. Claims refresh on resume already exists (`claims_refresh_observer.dart`).

**Cost:** one bootstrap call per cold start with no role: 1 `users` read (+1 duplicate-email query only when the doc is missing), 0 Firestore writes for existing users; one Auth claim write for new users. Negligible.

**Tests:** unit-test `bootstrapSession` with injected Firestore/Auth doubles: creates once, idempotent repeat, duplicate email 409, unverified email 403, claim merge preserves other claims. Integration: Auth emulator user with no document → bootstrap → `/auth/me` 200 with role; second call creates nothing. Flutter: widget test for the Google button visibility per platform and the pending/retry screen.

### 2. Valkey cache layer

**Client (N1):**

```js
const { createClient } = require('redis');
let clientPromise = null;

function getCacheClient() {
  if (!process.env.REDIS_URL) return null;          // cache disabled in tests/emulator
  if (!clientPromise) {
    const client = createClient({
      url: process.env.REDIS_URL,                  // rediss://default:<pw>@host:port
      socket: { tls: true, rejectUnauthorized: false }, // or CA from Altare Download certificate
    });
    client.on('error', (err) => console.error('[cache] client error', err.message));
    clientPromise = client.connect().then(() => client);
  }
  return clientPromise;
}
```

Notes [MEDIUM] Altare docs + node-redis README: `REDIS_URL` (plus `REDIS_HOST/PORT/PASSWORD/TLS`) is injected by Altare's Connect-to-app; TLS is mandatory; node-redis exits the process on an unhandled `error` event, so the listener is required; one long-lived client (128-client limit on the 64 MB instance), never one per request.

**Instance settings:** memory-only persistence (48 MB usable instead of 38 MB), eviction `allkeys-lru` (the default `noeviction` makes writes fail when full), same region as the backend app. `maxmemory` is managed by Altare; do not attempt `CONFIG`.

**What gets cached (start small):**

| Key | Value | TTL | Invalidated by |
|-----|-------|-----|----------------|
| `edu:v1:<project>:student-exams:{uid}` | sanitized metadata list | 30 s | exam create/publish/close/unpublish, class membership/reassign/archive, permission revoke |
| `edu:v1:<project>:student-meetings:{uid}` | room-name-free metadata list | 30 s | meeting create/status/cancel, class membership/reassign/archive, permission revoke |
| `edu:v1:<project>:teacher-classes:{uid}` | class projections | 60 s | class create/reassign/archive/membership |
| `edu:v1:<project>:dashboard:admin` | three counts | 60 s | user/class/exam/meeting writes (or leave at TTL only) |

**Memory budget:** the largest value is an exam list (~10 × ~200 B ≈ 2 KB). A few thousand keys stay far below 48 MB; TTLs bound growth. LRU protects against a pathological key space.

**Metrics (hit ratio):**
- App counters in `cacheService` → `GET /api/admin/cache/stats` (admin + fresh-read middleware) returning `{ enabled, hits, misses, hitRatio, errors, sets, invalidations, byNamespace }`. One Altare app process means the counters are global; they reset on deploy (document that).
- Server-side: Altare console → Valkey → **Metrics** shows hit rate; `INFO stats` exposes `keyspace_hits`/`keyspace_misses`.
- Definition to document: `hit_ratio = hits / (hits + misses)` per scenario window, plus `errors` reported separately so a failing cache cannot masquerade as misses only.
- Test: a scripted sequence of repeated reads against a fake client asserts the ratio and invalidation counts; a capacity scenario records the live ratio.

**Failure modes:** cache down → every request is a miss and reads Firestore (correct, slower); corrupt JSON → delete key and miss; memory full → writes throw, caught and counted. Never throw from cache into a request path.

**Single-flight (optional but cheap):** an in-process `Map<key, Promise>` coalesces concurrent misses for the same key (one Firestore read instead of N) with TTL jitter (±10%) to avoid synchronized expiry.

**Tests:** fake client unit tests for hit/miss/TTL/invalidations/fail-open/corrupt values; the authority allow-list test; an emulator integration test that publishes an exam and observes the student key deleted; admin stats route RBAC test.

### 3. 100-user capacity validation

**What "100 users" means:** the Firestore free quota is *per day*, not concurrent connections. Capacity therefore means: for a defined usage profile, how many Firestore reads/writes/deletes does 100 users consume, what headroom remains, and at what user count the quota binds. The Altare single Node process comfortably handles 100 concurrent HTTP requests (I/O-bound), and Valkey allows 128 clients; Firestore is the constraint.

**Harness (N10):**
1. `seed.js` creates 100 users (89 students / 10 teachers / 1 admin), 10 classes, 50 published exams, meetings, announcements in the emulator.
2. `tokens.js` mints ID tokens through the Auth emulator REST API (the exact pattern of `functions/test/integration/rbac.integration.test.js`).
3. `counting-firestore.js` wraps the emulator Firestore instance and counts document reads/writes/deletes, including transaction operations.
4. `run.js` starts `createApp({stripApiPrefix:true})` on a port (Valkey disabled or a fake client), injects the counting Firestore into every service, runs a scenario at a configurable concurrency (100 VUs), and records HTTP latency/errors plus operation counters.
5. `report.js` prints operations per action, daily totals, % of the free quota and `max_users = floor(quota / ops_per_user)`.

**Scenarios:** baseline day, exam day (100 students × one 50-question exam), announcement burst, admin paging. Cross-check a short live run against the Altare deployment with Firebase console / Cloud Monitoring usage (operator step; no credentials in this environment).

**Illustrative model (assumptions must be replaced by measured counts):**

Assumptions: 100 accounts; each student in 3 classes (20 students each), 10 published exams in their classes but 50 published globally; 10 home loads per student per day (Riverpod caches within a session, so this models app launches/refreshes); one exam day where all 100 students take one 50-question exam; 50 autosaves per student today vs 12 after coalescing; 200 privileged requests/day.

| Daily operation | Before | After hot-path fixes | After fixes + 70% cache hit |
|-----------------|--------|----------------------|----------------------------|
| Home exam list (100 × 10 loads) | 53,000 reads (every published exam scanned) | 13,000 | 3,900 |
| Home meeting list | 8,000 | 8,000 | 2,400 |
| Home class list (direct client reads) | 3,000 | 3,000 | 3,000 (not cached server-side) |
| Products (user doc) | 1,000 | 1,000 | 1,000 |
| Exam fetch | 300 | 300 | 300 |
| Draft autosave | 10,000 reads / 5,000 writes | 2,400 / 1,200 | 2,400 / 1,200 |
| Submit + result | 500 / 200 | 500 / 200 | 500 / 200 |
| Privileged caller reads | 200 | 200 | 200 |
| Publish fan-out (2) | 48 / 6 | 48 / 6 | 48 / 6 |
| **Total per day** | **≈76,000 reads (152%) / 5,200 writes (26%)** | **≈28,400 reads (57%) / 1,400 writes (7%)** | **≈13,700 reads (27%) / 1,400 writes (7%)** |
| **Max users (reads bind)** | **≈66** | **≈176** | **≈363** |

The headline is robust even if the assumptions are off by 2×: the unbounded exam-list scan is the one operation that can exhaust a whole day's read quota by itself, and the write quota binds during exam day long before 100 users only because of autosave frequency. The harness replaces every assumption with a measured count; the table above is a planning model, not a measurement.

**Deliverable:** `docs/CAPACITY.md` with scenario inputs, per-action counts, totals, % of 50K reads / 20K writes / 20K deletes, max-load formula, and the exact command to reproduce. Update `docs/BUILD.md §10` to reference it rather than duplicating numbers.

### 4. Full Altare hosting

**Backend (already on Altare):**
- Keep root directory `functions/`, start `node server.js`, health path `/health` (exists in `app.js:41-43`).
- Add `REDIS_URL` through **Connect to app** on the Valkare instance; keep `FIREBASE_SERVICE_ACCOUNT_JSON` as a secret.
- Put app and Valkey in the same region (US regions on Altare are Ashburn/LA; the Firebase project is US-centric).
- Size the app from the pool (256–512 MB is plenty; the docs pool is 6 GB across apps).
- **Correct `API_BASE_URL`:** the client's `ApiClient.buildUri` appends `/api/` (`api_client.dart:81-87`), so `API_BASE_URL` must be the Altare **origin only** (`https://<app>.go.altare.global`), NOT `.../api` as currently written in `FIREBASE.md §10`. With `/api` the client requests `/api/api/...`; the server strips one prefix and returns 404.

**Frontend decision (opinionated): move it to Altare, with a fallback.**
- Altare App Hosting documents a **Static site** runtime (built with Node.js 24) alongside Node/Bun/Python/Go/Rust [MEDIUM]. That can serve `app/build/web`.
- Reuse the proven Vercel build recipe as a shared script: clone Flutter 3.50.1, `flutter pub get`, `flutter build web --release --dart-define=API_BASE_URL=...`; output `app/build/web`.
- The app uses no path-based routes (single widget switch, default hash URL strategy), so an SPA rewrite is not critical; still enable a fallback if the runtime offers one.
- Add the new host to Firebase Auth authorized domains before testing the Google popup.
- PWA/FCM: `firebase-messaging-sw.js` and `flutter_service_worker.js` must be served at the root. The Vercel config deliberately sets `Cache-Control: no-cache` for them; Altare static hosting may not expose header control, and its optional "Cache static files" setting caches until the next deploy. Prefer turning that setting off (or serving the frontend from Express where headers are controllable) so a deploy cannot leave a stale service worker.
- **Fallback if the static runtime is unavailable, the Flutter build does not fit the build environment, or the team only has one app slot:** either keep Vercel (frontend) or serve `app/build/web` from the existing Express app via `express.static` (same origin, controllable headers, but the API app now serves assets and `.altareignore` must stop excluding `app/`). Decide with a timeboxed spike; do not block the milestone on it.
- Custom domain: CNAME to the app address, HTTPS automatic on App Hosting. Authorized domains must include both the default `go.altare.global` host and any custom domain.

**Health check:** backend `/health` returns `{ok:true}` with no project/credential detail (already correct). There is no meaningful health check for a static frontend; use Altare's default 5-second check.

### 5. Read/write hot-path fixes

| Fix | File | Change | Verification |
|-----|------|--------|--------------|
| Student exam list scan | `examService.listStudentExams` (examService.js:203-228) | Replace `exams.where('status','==','published')` (all exams) with chunked `where('class_id','in',chunk).where('status','==','published')`; the composite index already exists (`firestore.indexes.json:120-127`). Sort in memory. | Unit test with a fake provider asserting every exam query carries a class constraint; emulator test seeds exams in foreign classes and asserts they are absent/not read |
| Draft autosave | `app/lib/features/student/exam_attempt_screen.dart` (controller ~line 189-330) | 2 s trailing debounce + 5 s max wait + in-flight coalescing + unchanged-skip + flush on submit; keep the server's exam/attempt authority reads untouched | Controller unit tests with a fake clock: 20 rapid answers → 1 save; max wait fires; failed save retries; submit flushes; unchanged answers write nothing |
| Admin list pagination | `adminRoutes.js:155-161` (`/users`), `:354-360` (`/classes`), `:652` (`/teachers`) | Cursor pagination copied from announcements/audit; `{items,next_cursor,has_more}`; client loads more | Service cursor tests (bad cursor 422, tie-break, empty page), Flutter provider append/de-dup/keep-on-failure tests |

Server-side draft note: do not add a draft read just to skip an unchanged write; fixing the client's save frequency is strictly better (it removes the request, the two authority reads and the write).

---

## Scaling Considerations

| Scale | Architecture adjustments |
|-------|--------------------------|
| 100 users (this milestone) | Current single Express app + 64 MB Valkey + short-TTL caches on list endpoints. Firestore daily reads are the binding constraint; keep every list bounded and paginated. |
| 1k users | Valkey is still tiny but sufficient for small projections; the caller-profile read per privileged request becomes the dominant read (200 requests/user/day → 200k). Revisit the "never cache permissions" decision only with a revocation-push/invalidation design, not a plain TTL. Move direct client Firestore reads behind the API where possible. |
| 10k users | Firestore free tier is gone; Blaze is required. Shard/paginate everything, consider a dedicated read model, and expect the Jitsi/meeting fan-out and FCM writes to dominate. |

### Scaling priorities

1. **First bottleneck:** Firestore daily reads (exam-list scan, list endpoints, per-request caller reads, desktop listeners). Fix with bounded queries, pagination, caching of non-authoritative projections, and fewer requests per screen.
2. **Second bottleneck:** Firestore writes on exam day (autosave frequency, fan-out event documents). Fix with coalesced autosave and chunked fan-out.
3. **Not a bottleneck at 100 users:** Altare app CPU/memory, Valkey memory, FCM volume, Firebase Auth MAU.

---

## Anti-Patterns

### Anti-Pattern 1: Caching an authorization decision

**What people do:** Cache `users/{uid}` or the exam document to "save reads" for `authorizePrivileged`, the attempt window or the answer key.
**Why it's wrong:** A cached allow outliving a revoked permission or a closed exam window is a security breach, not a performance trade-off. v1.1 explicitly rejected module-scope permission caches.
**Do this instead:** Cache only post-authorization projections; keep authority reads fresh; invalidate aggressively.

### Anti-Pattern 2: Trusting the Google profile for role

**What people do:** Map `email.endsWith('@teacher.org')` or the Google display name to a role during bootstrap.
**Why it's wrong:** The profile is user-controlled and the client is untrusted; this recreates the exact privilege-escalation class the project's RBAC was built to stop.
**Do this instead:** Least-privilege default (`student`) plus admin-only claim changes; use the Auth record's verified email only for duplicate detection.

### Anti-Pattern 3: Creating a second user document for an existing email

**What people do:** On Google sign-in, blindly `set(users/{newUid})`, leaving two profiles for one person.
**Why it's wrong:** Role, classes and submissions attach to the old uid; the person now has two identities and support has to merge them.
**Do this instead:** Duplicate-email guard inside the transaction → 409, with fixed copy to use the existing method.

### Anti-Pattern 4: Popup-only web sign-in with no authorized domain

**What people do:** Ship the Google button and get `auth/unauthorized-domain` or a blocked popup in production.
**Why it's wrong:** The Altare/Vercel host is not in Firebase Auth authorized domains, and redirect fallback has known partitioned-storage issues.
**Do this instead:** Add every serving host (default + custom domain) to authorized domains; implement popup with a redirect fallback and fixed error copy.

### Anti-Pattern 5: A Valkey connection per request

**What people do:** `createClient().connect()` inside a handler.
**Why it's wrong:** The 64 MB instance allows 128 clients; per-request connections exhaust them and add a TLS handshake per request.
**Do this instead:** One lazy singleton client with an error listener, reused across requests.

### Anti-Pattern 6: Default Valkey settings for a cache

**What people do:** Leave `noeviction` and write keys with no TTL.
**Why it's wrong:** At 48 MB, writes start failing and (with a naive wrapper) could take the request down.
**Do this instead:** `allkeys-lru`, mandatory TTLs, memory-only persistence for disposable cache data, fail-open wrapper.

### Anti-Pattern 7: Reporting hit ratio from hits only

**What people do:** Log "cache hits: 1000" and call it a win.
**Why it's wrong:** Without misses and errors you cannot tell whether the cache did anything, and a broken cache looks like traffic.
**Do this instead:** `hits/(hits+misses)` plus errors and invalidations, cross-checked against the Altare Valkey Metrics hit rate.

### Anti-Pattern 8: Unbounded admin lists

**What people do:** `GET /admin/users` returns the whole collection.
**Why it's wrong:** Reads and payload grow with the tenant; one screen can exhaust a day's quota.
**Do this instead:** The shipped cursor pattern with `limit + 1`.

### Anti-Pattern 9: `API_BASE_URL` with an `/api` suffix

**What people do:** Set `API_BASE_URL=https://app.go.altare.global/api` (as FIREBASE.md currently instructs).
**Why it's wrong:** `ApiClient.buildUri` already appends `/api/`; the result is `/api/api/...`, which strips to `/api/...` and 404s.
**Do this instead:** Origin only; document it and add a startup assertion or test.

### Anti-Pattern 10: Load-testing the live project without cost controls

**What people do:** Run a 100-VU test against production Firestore to "see real numbers".
**Why it's wrong:** It consumes the exact free quota being validated and can trip a busy day into overage.
**Do this instead:** Emulator + counting proxy for operation counts; a short, budgeted live cross-check at most.

---

## Integration Points

### External Services

| Service | Integration pattern | Notes |
|---------|---------------------|-------|
| Altare App Hosting (backend) | GitHub repo, root `functions/`, `node server.js`, health `/health` | `$PORT` + `0.0.0.0` already implemented in `server.js` |
| Altare App Hosting (frontend) | Static site runtime or Express static fallback | Build needs the Flutter SDK; see hosting decision |
| Altare Valkey | Connect-to-app injects `REDIS_URL` + parts | TLS mandatory; same region as app; `allkeys-lru`; 128 clients |
| Firebase Auth | Client SDK sign-in (Google/email), Admin SDK claim writes | Authorized domains per web host; SHA fingerprints per Android app |
| Google Identity | `google_sign_in` on Android/iOS/macOS, Firebase popup on web | Not available on Linux/Windows |
| Cloud Firestore | Admin SDK from Altare (service-account JSON), client SDK under rules | Same project quota for both |
| FCM | Existing push triggers; web service worker + VAPID | Domain change requires re-testing the SW scope |
| Vercel | Current frontend host (fallback) | Keep until Altare frontend is green |

### Internal Boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| Flutter AuthGate ↔ `POST /auth/bootstrap` | HTTPS + Bearer ID token | Body carries nothing; response role is advisory only |
| Flutter roleProvider ↔ bootstrap state | Riverpod providers | Pending state must be terminal (retry/sign-out), never an endless spinner |
| Domain services ↔ `cacheService` | Direct function calls | Cache only after authorization; invalidate after commit |
| `permissionService` → cache invalidation | Post-commit call | Revocation must delete the target's cached projections |
| Load harness ↔ services | `__setFirestoreProvider` injection seams | Already exported by every service |
| Admin UI ↔ paginated routes | `{items,next_cursor,has_more}` | Same contract as announcements/audit |
| Altare app ↔ Valkey | `REDIS_URL` env, TLS | Fail-open; never on the authority path |

---

## Suggested Build Order

Each step is independently shippable and testable; each later step measures or consumes the earlier ones.

1. **Altare foundation (backend finalize + Valkey provision + cache plumbing).**
   - Connect Valkey, set region/eviction/persistence, add `config/cache.js` + `cacheService` skeleton (disabled without `REDIS_URL`), graceful shutdown, fix the `API_BASE_URL` documentation.
   - Depends on: nothing. Exit: `/health` live, logs show cache connected/disabled, no behavior change.

2. **Google social login (server bootstrap + Flutter button + pending state).**
   - Bootstrap service/route/tests, authorized domains, platform matrix, AuthGate pending screen.
   - Depends on: step 1 only for live testing (emulator tests are independent). Exit: first sign-in creates exactly one profile and a converged claim; duplicate email is refused; all roles route.

3. **Hot-path fixes (student exam list, draft autosave, admin pagination).**
   - Depends on: nothing. Exit: before/after operation counts asserted in tests; the unbounded exam scan is gone.

4. **Valkey cache on the fixed paths (invalidation + metrics + hit-ratio proof).**
   - Depends on: step 1 (client) and step 3 (stable, bounded paths); include the revocation invalidation hook.
   - Exit: authority allow-list test green, invalidation matrix tests green, hit ratio recorded for a repeat-read scenario, admin stats endpoint live.

5. **Full Altare frontend cutover (static site or Express fallback; domain; authorized domains; PWA/SW; `API_BASE_URL`).**
   - Depends on: step 1 (backend URL) and step 2 (Google web login must be re-proven on the new domain). Do it before capacity validation so measurements reflect the final deployment.
   - Exit: live frontend on Altare, email + Google web sign-in, PWA install, FCM web token, no stale service worker after redeploy.

6. **100-user capacity validation + documentation.**
   - Depends on: steps 1–5. Exit: `docs/CAPACITY.md` with measured per-scenario operations, headroom, max-load, and a reproducible command; `BUILD.md §10` cross-linked.

Rationale for the order: authority-sensitive features (login, revocation hooks) come before caching so the cache is built around a correct boundary; the frontend cutover comes before measurement so numbers describe the shipped system; capacity validation is last because it is a measurement, not a feature.

---

## Open Questions / Research Gaps

- **App slots on Always Free:** `docs.altare.gg/platform/resources` says 4 servers and 6 GB/150%/10 GB, while some help pages still say 1 server slot and 4 GB/125%/15 GB for first teams. This decides whether frontend and backend can be two Altare apps or one. Check the console for this team.
- **Static site runtime details:** build command/output directory configuration, whether a static app consumes a server slot, and header control are not fully documented. Timebox a spike; keep Vercel as fallback.
- **Google sign-in with existing same-email accounts:** whether this project's "one account per email" setting links or throws `account-exists-with-different-credential` must be verified against the real Firebase project (no credentials here).
- **Valkey certificate:** Altare says most clients connect without checking the certificate; decide between `rejectUnauthorized:false` and pinning the downloaded CA.
- **Real quota usage:** only the Firebase console / Cloud Monitoring can show actual billed reads; the emulator model is an estimate.
- **Flutter toolchain:** not installed in this environment; the Google button and autosave changes need operator UAT on a device.
- **macOS Google sign-in** depends on the ios plugin (supported per pub.dev) but is unproven in this repo.

---

## Sources

| Source | What it established | Confidence |
|--------|--------------------|------------|
| Repo code: `functions/app.js`, `server.js`, `middleware.js`, services, `app/lib/...`, `firestore.rules`, `firestore.indexes.json`, `docs/BUILD.md §10`, `FIREBASE.md` | Existing architecture, authority reads, hot paths, quota baseline, `API_BASE_URL` conflict | **HIGH** (read directly) |
| `docs.altare.gg/apps` (App Hosting) | Runtimes incl. Static site, `$PORT`, health check, variables, domains, static caching | MEDIUM |
| `docs.altare.gg/databases/valkey` + `platform/plans` + `platform/resources` | 64 MB Always Free Valkey, TLS `rediss://`, injected variables, eviction, metrics, app pool | MEDIUM |
| `altare.gg` free plan/help/pricing pages | Always Free marketing numbers (with the noted discrepancy) | LOW–MEDIUM |
| `firebase.google.com/docs/auth/flutter/federated-auth` and `admin/custom-claims` | Google sign-in per platform, first-time user has no profile, claim overwrite/merge, force refresh | MEDIUM |
| pub.dev `google_sign_in` 7.2.0 | Supported platforms (Android/iOS/macOS/web), v7 API | MEDIUM |
| npm `redis` 6.4.0 README | node-redis API, error-event process exit, single client | MEDIUM |
| Community caching write-ups (Valkey/Redis cache-aside, revocation warnings) | Cache-aside + invalidation + "never cache an authorization decision without revocation" | LOW (corroborated by the project's own v1.1 decision) |

---

*Architecture research for: EduConnect v1.2 Deploy & Scale*
*Researched: 2026-12-22*
