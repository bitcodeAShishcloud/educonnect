'use strict';

// Announcement service (Phase 10, plan 10-01). One place owns the audience
// resolution, the fixed-window rate limit, the announcement write with its
// exactly-once audit row, and the post-commit delivery. Firestore, the clock
// and the notifier are injectable so unit tests never touch live FCM or
// credentials. Implementation follows the RED tests in
// functions/test/announcement-service.test.js.

const { getFirestore } = require('../config/firebase');
const { ApiError } = require('../middleware');

let firestoreProvider = () => getFirestore();
let nowProvider = () => Date.now();
let notifierProvider = () => ({});

function __setFirestoreProvider(provider) {
  firestoreProvider = provider;
}

function __setNowProvider(provider) {
  nowProvider = provider;
}

function __setNotifierProvider(provider) {
  notifierProvider = provider;
}

function __resetProviders() {
  firestoreProvider = () => getFirestore();
  nowProvider = () => Date.now();
  notifierProvider = () => ({});
}

function notImplemented(name) {
  throw new ApiError('NOT_IMPLEMENTED', 500, `${name} is not implemented yet`);
}

function validateAnnouncement(_input) {
  notImplemented('validateAnnouncement');
}

function resolveAudience(_audience, _options) {
  notImplemented('resolveAudience');
}

function assertWithinRateLimit(_transaction, _firestore, _adminUid, _nowMs) {
  notImplemented('assertWithinRateLimit');
}

function sendAnnouncement(_caller, _input) {
  notImplemented('sendAnnouncement');
}

function estimateRecipients(_audience, _options) {
  notImplemented('estimateRecipients');
}

function listAnnouncements(_options) {
  notImplemented('listAnnouncements');
}

module.exports = {
  validateAnnouncement,
  resolveAudience,
  assertWithinRateLimit,
  sendAnnouncement,
  estimateRecipients,
  listAnnouncements,
  __setFirestoreProvider,
  __setNowProvider,
  __setNotifierProvider,
  __resetProviders,
};
