'use strict';

// Modular Firebase Admin SDK wiring (firebase-admin 14 removed the legacy
// root auth()/firestore()/messaging() namespaces). Importing this module must
// never perform a network call: initializeApp() only registers the app, and
// the service accessors stay lazy so nothing is constructed until a route or
// a test actually asks for it. Emulator hosts are honoured automatically via
// the FIREBASE_*_EMULATOR_HOST environment variables set by emulators:exec.

const { getApps, initializeApp } = require('firebase-admin/app');

const { getAuth: adminGetAuth } = require('firebase-admin/auth');
const { getFirestore: adminGetFirestore } = require('firebase-admin/firestore');
const { getMessaging: adminGetMessaging } = require('firebase-admin/messaging');

if (getApps().length === 0) {
  // Altare App Hosting (and similar plain Node hosts) cannot rely on ADC
  // files, so allow the full service-account JSON via FIREBASE_SERVICE_ACCOUNT_JSON.
  // On Cloud Functions / emulators this branch stays the plain ADC default.
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (raw) {
    try {
      const serviceAccount = JSON.parse(raw);
      initializeApp({ credential: require('firebase-admin/app').cert(serviceAccount) });
    } catch {
      initializeApp();
    }
  } else {
    initializeApp();
  }
}

function getAuth() {
  return adminGetAuth();
}

function getFirestore() {
  return adminGetFirestore();
}

function getMessaging() {
  return adminGetMessaging();
}

module.exports = { getAuth, getFirestore, getMessaging };
