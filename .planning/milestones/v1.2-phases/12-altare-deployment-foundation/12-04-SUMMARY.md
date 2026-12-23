---
phase: 12-altare-deployment-foundation
plan: 04
subsystem: deploy
tags: [flutter-web, altare, bundle, build-info, uat-deferred]

# Dependency graph
requires:
  - phase: 12-altare-deployment-foundation
    provides: single-origin Express host (12-01), repo-root deploy manifest (12-02), fail-loud web build script and runbook (12-03)
provides:
  - Committed repo-root public/ Flutter 3.50.1 web release bundle compiled against https://educonnect.go.altare.global with public/build-info.json stamp
affects: [phase-13, phase-14, phase-15]

# Actuals (#2632)
actuals:
  tokens: 0
  tasks: 1
  commits: 1

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Flutter 3.50.1 web release build via scripts/build-web.sh with FLUTTER_BIN override
    - Generated Flutter web bundle committed wholesale under public/ with build-info.json origin/commit/time stamp

key-files:
  created:
    - public/index.html
    - public/main.dart.js
    - public/flutter_bootstrap.js
    - public/flutter_service_worker.js
    - public/firebase-messaging-sw.js
    - public/manifest.json
    - public/version.json
    - public/build-info.json
  modified: []

key-decisions:
  - "Built and committed the bundle against https://educonnect.go.altare.global (the documented FIREBASE.md example host) per the user's instruction to run plan 12-04 and continue while the Altare app is not yet created; if the operator's real app origin differs, rerun scripts/build-web.sh with that origin and commit the regenerated public/."
  - "Live Altare deploy, authorized Firebase domain, Vercel rollback verification and operator UAT (Tasks 1 and 3) remain deferred; no DEPLOY requirement is claimed live-verified until the operator confirms the deployed origin."

patterns-established:
  - "Operator build gate executed end-to-end on Flutter 3.50.1: pre-flight origin validation -> build -> post-build bundle guards -> wholesale public/ sync -> build-info.json stamp"

requirements-completed: []

coverage:
  - id: D1
    description: "Flutter web release bundle built against https://educonnect.go.altare.global with build-info.json stamp and committed under public/"
    requirement: DEPLOY-03
    verification:
      - kind: command
        ref: "API_BASE_URL=https://educonnect.go.altare.global FLUTTER_BIN=/home/oncehuman/flutter-350/bin/flutter scripts/build-web.sh (exit 0); bundle/stamp/loopback/key scans"
        status: pass
    human_judgment: false
  - id: D2
    description: "Live Altare app settings, authorized domain, deployed /health, /api 404, deep-link refresh, cache headers, sign-in + data load and Vercel rollback UAT"
    requirement: DEPLOY-01, DEPLOY-02, DEPLOY-03, DEPLOY-04
    verification:
      - kind: manual
        ref: "12-04-PLAN.md Task 1 and Task 3 checkpoints — pending operator Altare console/push/UAT"
        status: pending
    human_judgment: true

# Metrics
duration: 8min
completed: 2026-12-22
status: complete
---

# Phase 12: Altare Deployment Foundation — Plan 04 Summary

**Flutter web release bundle built against the Altare origin and committed to `public/`; live Altare deploy and operator UAT remain deferred**

## Performance

- **Duration:** 8 min (Flutter web release compile ~227 s)
- **Completed:** 2026-12-22T03:25Z
- **Tasks:** 1 of 3 executed (Task 2); Task 1 and Task 3 are blocking operator checkpoints and remain open
- **Files:** 39 generated bundle files committed

## Accomplishments

- Ran `API_BASE_URL=https://educonnect.go.altare.global FLUTTER_BIN=/home/oncehuman/flutter-350/bin/flutter scripts/build-web.sh` from the repo root; script exited 0 with Flutter 3.50.1 / Dart 3.14.0 and synced/ stamped repo-root `public/`.
- `public/build-info.json`: `api_base_url` `https://educonnect.go.altare.global`, `commit` `1dab3e0`, `built_at` `2026-12-22T03:24:58Z`, `app_version` `0.1.0+1`, `bundle` `flutter-web-release`.
- Verified the full bundle exists (`index.html`, `main.dart.js`, `flutter_bootstrap.js`, `flutter_service_worker.js`, `firebase-messaging-sw.js`, `manifest.json`, `version.json`, `assets/`, `canvaskit/`, `icons/`); `main.dart.js` contains the origin string (2 matches); no `localhost:5001`, `127.0.0.1:5001` or `BEGIN PRIVATE KEY` anywhere under `public/`.
- Committed the generated bundle with `5877c26 feat(12): commit Flutter web bundle built against Altare origin` (39 files); `git status --short public` is empty, `app/build/web` remains ignored, and `.gitignore`, `.altareignore` and `vercel.json` were not modified.

## Task Status

| Task | Status | Notes |
|------|--------|-------|
| Task 1: `checkpoint:human-action` (Altare app, authorized domain, Vercel env, slot count) | Deferred | No Altare console access or app in this environment; user instructed to run plan 12-04 and continue using the documented example origin. |
| Task 2: build bundle against origin + verify + commit `public/` | Complete | Commit `5877c26`; all plan verify commands pass. |
| Task 3: `checkpoint:human-verify` (live UAT) | Pending operator | At 2026-12-22T03:25Z `GET https://educonnect.go.altare.global/health` returned HTTP 404 (Cloudflare "This domain isn't set up"); branch not pushed (operator controls push/deploy). |

## Verification Evidence

```
bundle ok https://educonnect.go.altare.global 1dab3e0 0.1.0+1
scan clean
app/build/web ignored
public/ not ignored
```

`git log --oneline -2` after commit:

```
5877c26 feat(12): commit Flutter web bundle built against Altare origin
1dab3e0 docs(12): pause at 12-04 operator checkpoint (Altare app + origin needed)
```

## Deviations from Plan

- **Task 1 blocking checkpoint not satisfied:** no Altare app exists yet and no console credentials are available. Per user instruction ("phase 12 4/4 run kro then aage"), the bundle was built against the documented example origin `https://educonnect.go.altare.global`. This is recorded as a placeholder origin; if the operator's actual Altare app origin differs, rebuild with the real origin and commit the regenerated `public/`.
- **Task 3 not executed:** live deployment/UAT cannot be run before the Altare app exists and the branch is pushed. No live verification is claimed.

## Next Phase Readiness

Operator follow-up (when the Altare app is created):
1. Create/configure the Altare app per `FIREBASE.md` §10 (root `.`, Node 24, `npm start`, `/health`, `FIREBASE_SERVICE_ACCOUNT_JSON`) and add the host to Firebase Auth Authorized domains.
2. If the real origin differs from `https://educonnect.go.altare.global`, rebuild with `API_BASE_URL=<real-origin> FLUTTER_BIN=/home/oncehuman/flutter-350/bin/flutter scripts/build-web.sh` and commit `public/`.
3. Push `master`, run the Task 3 UAT checklist (`/health`, `/api/does-not-exist` JSON 404, deep-link refresh, cache headers, both workers `Service-Worker-Allowed: /`, sign-in + data load, Vercel rollback), then run `/gsd-verify-work 12`.

---
*Phase: 12-altare-deployment-foundation*
*Completed: 2026-12-22*
