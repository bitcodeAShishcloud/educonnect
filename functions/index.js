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
const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors({ origin: true }));
app.use(express.json());
// Phase 2: app.use(authMiddleware); then requireRole([...]) per route group.

// Deliberate $0 spend controls (and blast-radius limits): region pin, capped
// concurrency, low memory. A GCP budget alert only NOTIFIES — it is not a cap;
// see docs/BILLING.md. Development stays emulator-first so live deploys are rare.
exports.api = onRequest(
  { region: 'us-central1', maxInstances: 5, memory: '256MiB' },
  app
);
