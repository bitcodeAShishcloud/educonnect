'use strict';

// RED-phase scaffold only. The module is deliberately loadable so the target
// tests fail on the *planned behavior* (an assertion/exception inside the
// test body) rather than on a MODULE_NOT_FOUND load error, which the strict
// RED-evidence classifier rejects. GREEN replaces `notify` with the real
// multicast + ordered prune implementation.

let messagingProvider = () => {
  throw new Error('messaging provider unavailable in RED scaffold');
};
let firestoreProvider = () => {
  throw new Error('firestore provider unavailable in RED scaffold');
};

function notify() {
  throw new Error('notificationService.notify: not implemented yet (RED phase)');
}

// Test seams — these are real injection points, kept by GREEN.
function __setMessagingProvider(provider) {
  messagingProvider = provider;
}

function __setFirestoreProvider(provider) {
  firestoreProvider = provider;
}

function __resetProviders() {
  messagingProvider = () => {
    throw new Error('messaging provider unavailable in RED scaffold');
  };
  firestoreProvider = () => {
    throw new Error('firestore provider unavailable in RED scaffold');
  };
}

module.exports = {
  notify,
  __setMessagingProvider,
  __setFirestoreProvider,
  __resetProviders,
};
