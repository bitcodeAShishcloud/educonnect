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
  initializeApp();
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
