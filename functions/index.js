'use strict';

// EduConnect Cloud Functions — Gen 2 Express-style skeleton.
//
// Phase 1 ships only the deployment boundary: one `onRequest(app)` function
// with the $0 spend guardrails baked into its runtime options. HTTP routes and
// RBAC middleware are owned by Phase 2 — do not add them here.
//
// Every require stays at module scope so `node --check` succeeds with zero
// installed packages. A fresh checkout can therefore prove the backend
// contract before any toolchain or credentials exist.

const { onRequest } = require('firebase-functions/https');
const { createApp } = require('./app.js');

// Routes and RBAC live in app.js / src/ so this file stays only the
// deployment boundary. createApp() is called at module scope: no network call,
// just Express assembly.
const app = createApp();

// Deliberate $0 spend controls (and blast-radius limits): region pin, capped
// concurrency, low memory, bounded request time. A GCP budget alert only
// NOTIFIES — it is not a cap; see docs/BILLING.md. Development stays
// emulator-first so live deploys are rare. timeoutSeconds is the one Phase 2
// addition (D-10); the three Phase 1 guardrails are unchanged.
exports.api = onRequest(
  { region: 'us-central1', maxInstances: 5, memory: '256MiB', timeoutSeconds: 60 },
  app
);
