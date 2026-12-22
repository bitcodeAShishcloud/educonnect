'use strict';

// Modular Firebase Admin SDK wiring (firebase-admin 14 removed the legacy
// root auth()/firestore()/messaging() namespaces). Importing this module must
// never perform a network call: initializeApp() only registers the app, and
// the service accessors stay lazy so nothing is constructed until a route or
// a test actually asks for it. Emulator hosts are honoured automatically via
// the FIREBASE_*_EMULATOR_HOST environment variables set by emulators:exec.
//
// A present FIREBASE_SERVICE_ACCOUNT_JSON must be valid (raw or base64 JSON).
// A mangled secret fails startup loudly instead of silently falling back to
// ADC behind a green /health.

const { cert, getApps, initializeApp } = require('firebase-admin/app');

const { getAuth: adminGetAuth } = require('firebase-admin/auth');
const { getFirestore: adminGetFirestore } = require('firebase-admin/firestore');
const { getMessaging: adminGetMessaging } = require('firebase-admin/messaging');

const SERVICE_ACCOUNT_ENV = 'FIREBASE_SERVICE_ACCOUNT_JSON';

function invalidServiceAccount(reason) {
  // Only the env var name and a reason are named — never the raw value or key.
  return new Error(`${SERVICE_ACCOUNT_ENV} is invalid: ${reason}`);
}

// Pure parser for FIREBASE_SERVICE_ACCOUNT_JSON. Returns null when the env var
// is absent (Cloud Functions / emulators keep the ADC path). Accepts raw JSON
// and base64-encoded JSON, and normalizes literal "\n" escapes in private_key.
function parseServiceAccountEnv(raw) {
  if (raw === undefined || raw === null) {
    return null;
  }
  if (typeof raw !== 'string') {
    throw invalidServiceAccount('expected a JSON string');
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    throw invalidServiceAccount('value is empty');
  }

  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch (_rawJsonError) {
    let decoded = '';
    try {
      decoded = Buffer.from(trimmed, 'base64').toString('utf8');
    } catch (_decodeError) {
      throw invalidServiceAccount('not valid JSON or base64-encoded JSON');
    }
    try {
      parsed = JSON.parse(decoded);
    } catch (_base64JsonError) {
      throw invalidServiceAccount('not valid JSON or base64-encoded JSON');
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw invalidServiceAccount('must be a JSON object');
  }
  if (parsed.type !== 'service_account') {
    throw invalidServiceAccount('type must be "service_account"');
  }
  if (typeof parsed.project_id !== 'string' || parsed.project_id.trim().length === 0) {
    throw invalidServiceAccount('project_id is missing');
  }
  if (typeof parsed.client_email !== 'string' || parsed.client_email.trim().length === 0) {
    throw invalidServiceAccount('client_email is missing');
  }
  const privateKey = typeof parsed.private_key === 'string'
    ? parsed.private_key.replace(/\\n/g, '\n')
    : '';
  if (
    !privateKey.includes('-----BEGIN PRIVATE KEY-----') ||
    !privateKey.includes('-----END PRIVATE KEY-----')
  ) {
    throw invalidServiceAccount('private_key is missing PEM markers');
  }

  return { ...parsed, private_key: privateKey };
}

const serviceAccount = parseServiceAccountEnv(process.env[SERVICE_ACCOUNT_ENV]);

// A real service account and an emulator host variable are contradictory
// credential paths; fail loudly instead of silently redirecting auth/Firestore.
if (
  serviceAccount &&
  (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST)
) {
  throw new Error(
    `${SERVICE_ACCOUNT_ENV} cannot be combined with FIRESTORE_EMULATOR_HOST or FIREBASE_AUTH_EMULATOR_HOST`
  );
}

if (getApps().length === 0) {
  if (serviceAccount) {
    // Altare App Hosting (and similar plain Node hosts) cannot rely on ADC
    // files, so the parsed service account is the only configured credential.
    initializeApp({ credential: cert(serviceAccount) });
  } else {
    // Cloud Functions / emulators: the variable is absent, keep the plain ADC
    // default (and honour FIREBASE_*_EMULATOR_HOST automatically).
    initializeApp();
  }
}

const serviceAccountConfigured = serviceAccount !== null;
const serviceAccountProjectId = serviceAccount ? serviceAccount.project_id : null;

function getAuth() {
  return adminGetAuth();
}

function getFirestore() {
  return adminGetFirestore();
}

function getMessaging() {
  return adminGetMessaging();
}

module.exports = {
  getAuth,
  getFirestore,
  getMessaging,
  parseServiceAccountEnv,
  serviceAccountConfigured,
  serviceAccountProjectId,
};
