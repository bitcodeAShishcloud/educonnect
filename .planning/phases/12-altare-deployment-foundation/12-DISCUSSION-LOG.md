# Phase 12: Altare Deployment Foundation - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-22
**Phase:** 12-altare-deployment-foundation
**Areas discussed:** Deploy shape & build delivery

---

## Deploy shape & build delivery

| Option | Description | Selected |
|--------|-------------|----------|
| `functions/` as deploy root | Existing lockfile, Procfile, `FIREBASE.md §10`; bundle copied into `functions/public/` | |
| Repo root as deploy root | Root `package.json` gets the runtime deps; bundle lives in repo-root `public/` | ✓ |

**User's choice:** Change Q1 → repo root as deploy root
**Notes:** User explicitly changed the recommended `functions/` root to the repo root.

### Root dependency mechanics

| Option | Description | Selected |
|--------|-------------|----------|
| Same deps in root package.json | Root `package-lock.json` too; `functions/` lock stays for Firebase tooling; exact version floor asserted by test | ✓ |
| npm workspaces | Single root lockfile, hoisted deps; Firebase CLI compatibility would need re-verification | |
| You decide | Agent chooses the root dependency approach | |

**User's choice:** Same deps in root package.json
**Notes:** None.

### Web bundle delivery

| Option | Description | Selected |
|--------|-------------|----------|
| Local build + commit `public/` | Flutter 3.50 SDK available here; `scripts/build-web.sh` builds with required URL; artifact committed to git | ✓ |
| Altare build step | Altare downloads Flutter SDK and builds on deploy; slow/unsupported risk | |
| GitHub Actions artifact | CI builds and publishes; pipeline was deferred earlier | |

**User's choice:** Local build + commit `public/`
**Notes:** User chose "Discuss deeper" on bundle size in git, then confirmed: "ab clear hai isr git me hi dalo" — commit the full bundle to git (no `--web-resources-cdn`, no Altare-side build).

### Altare app status

**User's response:** "Abhi create karna hai" — the Altare app has not been created yet; the deployed URL is not known.

---

## Decided autonomously

[auto] [Static dir] — Q: "Where does Express serve the committed web bundle from?" → Selected: "Repo-root `public/` (served via `path.join(__dirname, '..', 'public')` from `functions/server.js`)" (reversible technical — decided autonomously: moving a directory and one path constant is local)
[auto] [API base] — Q: "What is `API_BASE_URL` compiled to?" → Selected: "Altare origin only, never localhost, no `/api` suffix" (reversible technical — decided autonomously: rebuild and redeploy fixes it)
[auto] [Build script] — Q: "How is the web build invoked?" → Selected: "`scripts/build-web.sh` requires `API_BASE_URL`, runs Flutter 3.50 web release build, syncs to `public/`, stamps version" (reversible technical — decided autonomously: script edit)
[auto] [Secrets] — Q: "Which service-account formats are accepted and what happens on a bad value?" → Selected: "Accept raw JSON or base64; validate at startup; fail startup loudly, never silent ADC" (reversible technical — decided autonomously: code/config edit)
[auto] [Static headers] — Q: "What cache headers do static assets get?" → Selected: "Hashed assets long-lived immutable; index.html, main.dart.js and service workers revalidate" (reversible technical — decided autonomously: header edit)
[auto] [Routing] — Q: "How is the SPA fallback ordered in Express 5?" → Selected: "`/health` → API → static → `app.get('/{*splat}')`; unknown `/api/*` JSON 404" (reversible technical — decided autonomously: code edit)
[auto] [Health] — Q: "What does `/health` check?" → Selected: "Liveness only, before auth, no Firebase/Valkey dependency" (reversible technical — decided autonomously: code edit)
[auto] [Rollback] — Q: "What happens to the Vercel deployment?" → Selected: "Keep it as documented rollback with `API_BASE_URL` pointed at the Altare origin" (reversible technical — decided autonomously: env edit)
[auto] [COOP] — Q: "Should a strict COOP header be set?" → Selected: "No strict COOP (or `same-origin-allow-popups`) for the Phase 13 popup" (reversible technical — decided autonomously: header edit)
[auto] [Root start] — Q: "How does Altare start the repo-root app?" → Selected: "Root `npm start` = `node functions/server.js`; add root `Procfile` (`web: npm start`)" (reversible technical — decided autonomously: file edit)
[auto] [Runtime] — Q: "Which Node runtime?" → Selected: "Node 24, matching engines" (reversible technical — decided autonomously: console setting)

## the agent's Discretion

The user did not explicitly delegate any area with "You decide"; the agent's Discretion block in CONTEXT.md covers low-level details (validation messages, exact header values, build-stamp format, parity test placement).

## Deferred Ideas

- `--web-resources-cdn` to shrink the committed bundle (considered, parked)
- GitHub Actions build/artifact pipeline (CI deferred)
- Capacity validation `CAPACITY-01` / `LOAD-01` (v2)
