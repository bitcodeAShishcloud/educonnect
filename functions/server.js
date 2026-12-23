'use strict';

// Altare App Hosting entry point (plain Node server).
//
// The Gen 2 Cloud Function mounts this same Express app under the `api`
// function name, so public paths already carry `/api` (e.g. /api/auth/me).
// On Altare there is no function-name prefix, so createApp strips an
// optional leading `/api` segment before routing (see app.js). The same
// server also serves the committed Flutter web bundle from the repo-root
// public/ directory (STATIC_DIR overrides it for local checks).

const path = require('path');
const { serviceAccountConfigured, serviceAccountProjectId } = require('./src/config/firebase');
const { closeCache } = require('./src/config/cache');
const { createApp } = require('./app.js');

// The plain-Node entry refuses to boot without a credential source: either a
// valid FIREBASE_SERVICE_ACCOUNT_JSON (validated when the config module loads
// above) or the emulator hosts used by local development. Never bind port 0.0.0.0
// with an unconfigured ADC fallback.
const hasEmulatorHost = Boolean(
  process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST
);
if (!serviceAccountConfigured && !hasEmulatorHost) {
  throw new Error(
    'FIREBASE_SERVICE_ACCOUNT_JSON is required to start the server (or set FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST for local emulators)'
  );
}

const staticDir = process.env.STATIC_DIR || path.join(__dirname, '..', 'public');
const app = createApp({ stripApiPrefix: true, staticDir });

const port = Number(process.env.PORT) || 8080;
const server = app.listen(port, '0.0.0.0', () => {
  const projectSuffix = serviceAccountProjectId ? `, project: ${serviceAccountProjectId}` : '';
  console.log(
    `educonnect-api listening on 0.0.0.0:${port} (static: ${staticDir}${projectSuffix})`
  );
});

const SHUTDOWN_BOUND_MS = 5000;

function bounded(promise, ms) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(resolve, ms);
    if (timer && typeof timer.unref === 'function') timer.unref();
  });
  return Promise.race([Promise.resolve(promise).catch(() => {}), timeout]).finally(() => {
    clearTimeout(timer);
  });
}

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  // Best-effort bounded shutdown: stop accepting connections, then close the
  // lazy Redis/Valkey client if one was created. Never hang the process on a
  // wedged socket; the TTLs are the cache backstop either way.
  await bounded(
    new Promise((resolve) => {
      server.close(() => resolve());
    }),
    SHUTDOWN_BOUND_MS
  );
  await bounded(closeCache(), SHUTDOWN_BOUND_MS);
  process.exit(0);
}

process.once('SIGTERM', () => {
  shutdown();
});
process.once('SIGINT', () => {
  shutdown();
});
