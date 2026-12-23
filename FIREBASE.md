# Firebase.md — EduConnect Firebase Setup Checklist

> **EduConnect ke liye Firebase par jo jo chahiye, sab is ek file mein.**
> Step-by-step follow karo, order mein. Koi bhi real credential is repo mein **kabhi commit nahi karna** — sab values tumhare local system / Vercel env mein hi rahenge.
>
> Related docs: [docs/SETUP.md](docs/SETUP.md) · [docs/BILLING.md](docs/BILLING.md) · [docs/BUILD.md](docs/BUILD.md)

---

## 0. Pehle samjho — 3 cheezein ready karni hain

| # | Cheez | Kahan banegi | Repo mein commit? |
|---|-------|--------------|-------------------|
| 1 | **Firebase project** (Blaze plan) | console.firebase.google.com | ❌ Sirf project ID local `.firebaserc` mein |
| 2 | **Web app config** (apiKey etc.) | Project settings → Your apps | ❌ Local `firebase_options.dart` / env |
| 3 | **Service account JSON** | Project settings → Service accounts | ❌ Kabhi nahi |

**Toolchain (tumhare machine par):**

```bash
# Flutter 3.50.0 (Dart 3.14.0), Node.js 24, Firebase CLI 15.37.0
npm install -g firebase-tools@15.37.0
dart pub global activate flutterfire_cli   # phir ~/.pub-cache/bin ko PATH mein add karo
firebase login
```

---

## 1. Naya Firebase project banao

1. https://console.firebase.google.com → **Add project** → naam do (e.g. `educonnect-prod`)
2. Google Analytics **OFF** rakho (is app ko nahi chahiye)
3. Project ban jaaye to **Upgrade to Blaze** karo (billing account link karo) —
   ⚠️ Gen 2 Cloud Functions Spark plan par deploy **nahi** hote. Budget/safety steps `docs/BILLING.md` mein hain — pehle wo padho.
4. Local repo mein project set karo:

```bash
firebase use --add educonnect-prod   # ye .firebaserc update karega — personal use ke liye theek hai
# dhyaan do: real project ID publicly commit karne se pehle socho; private repo hai to theek hai
```

---

## 2. Web app register karo (Vercel/hosting ke liye zaroori)

1. Project overview → **`</>` (Web)** icon → app nickname `EduConnect Web`
2. Firebase config values milegi: `apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`
3. Inhe apni local `app/lib/firebase_options.dart` mein daalo (ya `flutterfire configure` chala ke generate karo — neeche step 7 dekho)
4. ⚠️ **Web apiKey secret nahi hota** (app identity hai), lekin service-account JSON **hamesha secret** hai — usey kabhi repo mein mat daalana.

---

## 3. Authentication ON karo

Firebase Console → **Authentication** → **Sign-in method** → **Email/Password** aur **Google** dono **Enable** karo → Save. Google provider ke liye **Project support email** set karna zaroori hai.

- **Pehla admin user:** Authentication → **Users** → Add user (example: `admin@your-domain.com`).
- **One account per email:** Authentication → **Settings** mein "One account per email address" **enabled hi rakho** — email/password aur Google dono ek hi uid par link hote hain.

### Google provider setup (web + mobile)

- **Authorized domains:** Firebase Console → **Authentication → Settings → Authorized domains** mein deployed Altare host add karo — sirf host, koi scheme/path nahi (e.g. `educonnect.go.altare.global`; Altare deploy steps §10 mein hain). Ye domain web Google popup ke liye zaroori hai; bina iske popup `unauthorized-domain` par fail hoga.
- **Web client ID:** Web OAuth client Firebase Console → **Project settings → General → Your apps → Web app** se milta hai; web popup ise automatically use karta hai — alag se kuch pass karne ki zaroorat nahi.
- **Android:** native `google_sign_in` ko Firebase-compatible ID token ke liye **Web OAuth client ID** chahiye. Build ke waqt do: `--dart-define=GOOGLE_SERVER_CLIENT_ID=<web client id>` — app ise `String.fromEnvironment('GOOGLE_SERVER_CLIENT_ID')` se padhta hai.
- **iOS / macOS:** native SDK apna client ID `GoogleService-Info.plist` ke reversed client ID se padhta hai — alag `--dart-define` ki zaroorat nahi.
- **Linux / Windows:** in par Google sign-in **nahi** hai; UI sirf email/password copy dikhati hai.
- ⚠️ **Client secret, OAuth secret, service-account JSON ya koi real credential kabhi commit nahi karna.** Docs mein sirf public client IDs placeholders (`<web client id>`) ke roop mein hain — real values local config/console mein hi rahengi.

---

## 4. Firestore database banao

1. Console → **Firestore Database** → **Create database**
2. Location: **asia-south1 (Mumbai)** ya jo tumhare users ke najdeek ho
3. Mode: **Production mode** (rules repo wali `firestore.rules` se deploy honge — step 8)
4. Indexes aur rules repo ki files se deploy honge — console mein haath se edit mat karna, deploy overwrite kar dega.

---

## 5. Cloud Messaging (FCM) ON karo

1. Console → **Cloud Messaging** → Web app ke liye push enable
2. **Web Push certificates** → **Generate key pair** → **public key** copy karo
3. Public key ko `.env` mein daalo (repo mein sirf `.env.example` hai, `.env` gitignored hai):

```bash
VAPID_PUBLIC_KEY=<your-public-key>
API_BASE_URL=https://<your-region>-<project>.cloudfunctions.net/api
GOOGLE_APPLICATION_CREDENTIALS=/secure/path/serviceAccount.json
```

- ⚠️ **VAPID private key kabhi commit nahi karna.**
- Android app ke liye: Play Console se SHA-1/SHA-256 fingerprint Firebase mein add karna padega (mobile build ke time).

---

## 6. Service account JSON download karo

1. Console → **Project settings** → **Service accounts** → **Generate new private key**
2. JSON file download hogi — use repo ke **bahar** rakho, jaisi:

```
/home/you/secure/educonnect-serviceAccount.json
```

3. `.gitignore` pehle se `*serviceAccount*.json` exclude karta hai — phir bhi dhyaan rakho.
4. Local shell mein point karo:

```bash
export GOOGLE_APPLICATION_CREDENTIALS=/home/you/secure/educonnect-serviceAccount.json
```

---

## 7. Pehle admin ko admin banao (claims script)

Pehle **users.role = admin** document bane ya claims script chale — dono zaroori hain. Order:

```bash
# 1) Role claim set karo (script existing claims merge karti hai, overwrite nahi)
GOOGLE_APPLICATION_CREDENTIALS=/secure/path/sa.json node scripts/setClaims.js <uid> admin

# 2) Firestore users/{uid} document banao:
#    { uid, name, email, role: "admin", fcm_tokens: [], assigned_products: [], created_at: <timestamp> }
#    (Console → Firestore → users → Add document, ya app ke pehle login ke baad Admin SDK se)
```

- Allowed roles sirf: `admin`, `teacher`, `student`
- User ko app mein **sign-out/sign-in** (ya token refresh) karna padega taaki naya claim mile.
- Flutter side config generate karne ke liye:

```bash
cd app
flutterfire configure   # tumhara project select karo — firebase_options.dart ban jayega
flutter pub get
```

---

## 8. Backend deploy karo (Functions + Rules + Indexes)

```bash
# Pehle ek baar functions dependencies install karo (Node 24 host par, engine-strict hai)
npm --prefix functions install

# Firestore rules + indexes
firebase deploy --only firestore:rules,firestore:indexes

# Gen 2 Functions (ek hi 'api' function, poora Express app)
firebase deploy --only functions

# Sab ek saath:
firebase deploy
```

Deploy ke baad function URL milega, kuch is tarah:

```
https://api-<hash>-uc.a.run.app/
```

`API_BASE_URL` sirf Altare origin only hota hai (koi `/api` suffix nahi) aur build ke waqt `scripts/build-web.sh` ke `--dart-define` se compile hota hai — Altare deploy steps §10 mein, Vercel rollback §11 mein.

**Guardrails pehle se code mein set hain** (`functions/index.js`): region `us-central1`, `maxInstances: 5`, memory `256MiB`, timeout 60s.

---

## 9. Local testing pehle, live baad mein

```bash
# Emulator (free, $0) — development ke liye hamesha yahi use karo
firebase emulators:start --only auth,functions,firestore --project demo-educonnect

# Flutter app emulator se jodo:
#   Web/Desktop:  API_BASE_URL=http://localhost:5001
#   Android emu:  API_BASE_URL=http://10.0.2.2:5001
flutter run -d chrome --dart-define=API_BASE_URL=http://localhost:5001 --dart-define=VAPID_PUBLIC_KEY=<public-key>
```

---

## 10. Backend host karo — Altare (Always Free, NO billing) ⭐

Cloud Functions Gen 2 ko Blaze chahiye hota hai. **Bina billing ke backend chalane ke liye Altare App Hosting (Always Free) use karo** — poora Express API (`functions/src`), committed Flutter web bundle (`public/`) aur `/health` ek hi Node server se serve hote hain.

**Altare par kya set hai (repo mein ready):**
- Root `package.json` + `package-lock.json` — wahi four exact runtime pins jo `functions/package.json` mein hain (`cors 2.8.6`, `express 5.3.0`, `firebase-admin 14.5.1`, `firebase-functions 7.4.0`), `start` = `node functions/server.js`
- Root `Procfile` — `web: npm start` (fallback start command)
- `functions/server.js` — `0.0.0.0:$PORT` par listen karta hai, `STATIC_DIR` default repo-root `public/`, credential missing ho to boot hi nahi karta
- `functions/app.js` — ek hi origin par `/health`, `/api/*` (unknown API path par JSON 404), static bundle aur SPA fallback; har API group par `authenticate`
- `public/` — committed Flutter web bundle + `public/build-info.json` build stamp
- `.altareignore` — sirf local sources/caches exclude; `public/` aur `functions/` upload hote hain

**Altare console mein steps:**
1. https://console.altare.gg → **Apps → New app → GitHub repository** → `bitcodeAShishcloud/educonnect` connect karo
2. **Root directory:** `.` (repo root — `functions/` backend aur committed `public/` bundle dono upload hote hain)
3. **Build and run** check karo: Runtime **Node 24**, Start command `npm start` (root `Procfile` mein `web: npm start` fallback hai)
4. **Deployments → Settings → Health and caching** mein **Health check path:** `/health` set karo
5. **Variables** mein ye daalo:
   - `FIREBASE_SERVICE_ACCOUNT_JSON` = service account JSON ka poora content — raw JSON ya base64-encoded JSON (dono accepted). Startup par strictly validate hota hai; galat ya missing value par server loudly fail hota hai (koi silent ADC fallback nahi). Secret rakho.
   - *(optional, Phase 15)* `REDIS_URL` = Valkey 8 Always Free ka TLS URL (`rediss://...`, same region, 64 MB). Absent/blank ho to caching silently disabled rehti hai; invalid value par safe warning (value kabhi log nahi hoti). *(optional)* `REDIS_TLS_CA` = private CA PEM text (literal `\n` allowed). Real URL/password/CA kabhi commit ya docs mein nahi — setup, TTLs, stats aur operator UAT: [docs/CACHING.md](docs/CACHING.md)
   - *(optional)* `PORT` Altare khud set karta hai, mat chhedo
6. **Firebase Auth authorized domain:** Firebase Console → **Authentication → Settings → Authorized domains** mein `<app-name>.go.altare.global` add karo — sirf host, koi scheme/path nahi (e.g. `educonnect.go.altare.global`). Ye web Google sign-in popup ke liye bhi zaroori hai (details §3 mein).
7. **Flutter web bundle** apni machine par `scripts/build-web.sh` se banao: `API_BASE_URL` = Altare origin only (`https://<app-name>.go.altare.global` — koi `/api` suffix nahi, kabhi localhost nahi), phir resulting `public/` commit/push karo. `ApiClient.buildUri` khud `/api/` append karta hai. Runtime env var is compiled URL ko nahi badal sakta — ye build ke waqt `--dart-define` se bake hota hai.
8. Deploy hone ke baad URL milega: `https://<app-name>.go.altare.global`

**Firestore access Altare se:** `functions/src/config/firebase.js` `FIREBASE_SERVICE_ACCOUNT_JSON` ko raw JSON ya base64-encoded JSON dono form mein parse karta hai (literal `\n` wali private key bhi) aur startup par loudly validate karta hai. Altare par ye secret **zaroori** hai — plain-Node server bina `FIREBASE_SERVICE_ACCOUNT_JSON` ya emulator host variable ke boot hi nahi karta (koi silent ADC fallback nahi).

---

## 11. Vercel rollback (jab tak Altare verify na ho)

Vercel deployment tab tak **documented rollback** rahega jab tak Altare par live UAT verify na ho jaye.

Vercel → Project → **Settings → Environment Variables**:

| Variable | Value |
|----------|-------|
| `API_BASE_URL` | `https://<app-name>.go.altare.global` (Altare origin only — koi `/api` suffix nahi) |

`ApiClient.buildUri` khud `/api/` append karta hai, isliye env value sirf origin honi chahiye. Value badal kar **Redeploy** karo — rollback sirf ek env edit hai aur Vercel deployment free rehta hai. Firebase web config (`apiKey`, `appId`, etc.) Flutter app ke andar `firebase_options.dart` se aata hai — isliye step 2/7 zaroori hai build se pehle.

**Hosting note:** Jab tak Altare verified nahi, Vercel production rollback ke roop mein ready rakho; backend Altare par aur Firebase Auth/Firestore/FCM Firebase par — sab free-tier friendly.

---

## 12. Billing safety (zaroor padho)

- **Blaze plan zaroori hai** Gen 2 Functions ke liye — Spark par deploy nahi hoga.
- **Budget alert ≠ spend cap.** Alert sirf notify karta hai, kharcha nahi rokta.
- Console mein **$0 / $1 budget alerts** banao aur **Cloud Run functions spend cap** (sabse chhota positive) set karo — lekin ye bhi hard cap nahi hai, delay ho sakta hai. Asli stop = billing disable karna.
- Free quotas: Functions monthly reset; Firestore daily 50K reads / 20K writes / 20K deletes (rollover nahi).
- Poora sach: [docs/BILLING.md](docs/BILLING.md)

---

## 13. Checklist — sab tick ho jaye to app live hai

- [ ] Firebase project bana + Blaze upgrade + billing safety (step 12)
- [ ] Web app registered, config local `firebase_options.dart` mein (step 2)
- [ ] Email/Password auth ON (step 3)
- [ ] Google provider ON + support email set, Altare host Authorized domains mein, Android `GOOGLE_SERVER_CLIENT_ID` = web client ID (step 3, 10)
- [ ] Firestore database created (step 4)
- [ ] VAPID public key `.env` mein, private key kahin commit nahi (step 5)
- [ ] Service account JSON repo ke bahar, `GOOGLE_APPLICATION_CREDENTIALS` set (step 6)
- [ ] Pehla admin: claims script + `users.role` document (step 7)
- [ ] `firebase deploy --only firestore:rules,firestore:indexes,functions` successful (step 8)
- [ ] Altare app created: root directory `.`, runtime Node 24, start `npm start`, health check `/health` (step 10)
- [ ] `FIREBASE_SERVICE_ACCOUNT_JSON` Altare variables mein set (raw JSON ya base64, secret kabhi commit nahi) (step 10)
- [ ] Altare host `<app-name>.go.altare.global` Firebase Auth **Authorized domains** mein add (step 10)
- [ ] Web bundle `scripts/build-web.sh` se Altare origin only par build karke `public/` mein commit (step 10)
- [ ] `https://<app-name>.go.altare.global/health` `{"ok":true}` return karta hai (step 10)
- [ ] Deep-link refresh + sign-in + data load Altare origin par verified (step 10)
- [ ] Emulator par local test pass (step 9)
- [ ] Vercel rollback ready: env `API_BASE_URL` = Altare origin only, redeploy karke site load/login try (step 11)

---

## Kya kabhi commit NAHI karna

- `serviceAccount*.json` (gitignore mein hai, phir bhi check karo)
- `.env` (sirf `.env.example` commit hota hai)
- VAPID private key
- GCP billing account details
- Real `firebase_options.dart` agar repo public hai to soch ke commit karo — web keys app-identity hain, lekin hygiene ke liye placeholders hi rakho jab tak zaroorat na ho

---

*Last updated: 2026-12-22 — consolidated from docs/SETUP.md + docs/BILLING.md + docs/BUILD.md*
