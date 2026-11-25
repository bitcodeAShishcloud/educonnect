'use strict';

// Reusable FCM fan-out service. It owns the only send path to FCM and the
// narrow cleanup of invalid registration tokens. The sender and Firestore
// accessor are injectable so unit/emulator tests never call live FCM and never
// need credentials (T-02-SC, D-04, D-07).

const { getMessaging, getFirestore } = require('../config/firebase');
const { FieldValue } = require('firebase-admin/firestore');

const MAX_TOKENS = 500;
// Verified against firebase-admin 14: FirebaseMessagingError.code is always a
// lowercase `messaging/<code>` string. The uppercase/underscore literals never
// matched, and a substring match would over-prune on unrelated errors (WR-05).
const DEAD_TOKEN_CODES = Object.freeze([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

// Production defaults resolve lazily through the config accessor. Importing
// this module performs no network work; only an actual send/prune does.
let messagingProvider = () => getMessaging();
let firestoreProvider = () => getFirestore();

function __setMessagingProvider(provider) {
  messagingProvider = provider;
}

function __setFirestoreProvider(provider) {
  firestoreProvider = provider;
}

function __resetProviders() {
  messagingProvider = () => getMessaging();
  firestoreProvider = () => getFirestore();
}

// Exact match only: unrelated failures such as messaging/quota-exceeded and
// messaging/invalid-argument (a message-shape error, not a dead device) must
// never prune a healthy registration token (T-02-08, WR-05).
function isDeadTokenError(error) {
  const code = typeof error?.code === 'string' ? error.code : '';
  return DEAD_TOKEN_CODES.includes(code);
}

// Prune by exact token, never by clearing the array. The array-contains
// lookup finds the owning user document(s); arrayRemove removes only the one
// dead token so healthy devices on the same account keep receiving pushes
// (T-02-07). Iteration order follows the ordered send responses.
async function pruneDeadTokens(tokens) {
  if (tokens.length === 0) {
    return [];
  }
  const db = firestoreProvider();
  const pruned = [];
  for (const token of tokens) {
    const snapshot = await db
      .collection('users')
      .where('fcm_tokens', 'array-contains', token)
      .get();
    for (const doc of snapshot.docs) {
      await doc.ref.update({ fcm_tokens: FieldValue.arrayRemove(token) });
      pruned.push({ uid: doc.id, token });
    }
  }
  return pruned;
}

// `payload` is opaque data-only content; the service never inspects exam or
// meeting internals and never accepts a client-supplied authority field
// (T-02-06). Chunk at 500 and dedupe so fan-out cannot amplify send quota.
async function notify(tokens, payload, send) {
  const unique = [...new Set(tokens)];
  const sender =
    send || ((message) => messagingProvider().sendEachForMulticast(message));
  const deadTokens = [];

  for (let i = 0; i < unique.length; i += MAX_TOKENS) {
    const chunk = unique.slice(i, i + MAX_TOKENS);
    const response = await sender({ tokens: chunk, data: payload });
    const responses = Array.isArray(response?.responses)
      ? response.responses
      : [];
    responses.forEach((result, index) => {
      const token = chunk[index];
      if (
        token !== undefined &&
        result &&
        result.success !== true &&
        isDeadTokenError(result.error)
      ) {
        deadTokens.push(token);
      }
    });
  }

  return pruneDeadTokens(deadTokens);
}

// Class fan-out resolves class.student_ids to their current fcm_tokens, then
// hands the union to notify exactly once. The class and user reads go through
// the injectable Firestore accessor, so the emulator test uses real documents
// while unit callers can supply a fake. A missing class or user contributes no
// tokens (A-PLAT-03-EMPTY) rather than throwing.
async function notifyClass(classId, payload, send) {
  const db = firestoreProvider();
  const classSnap = await db.collection('classes').doc(classId).get();
  const studentIds = classSnap.exists
    ? classSnap.data()?.student_ids ?? []
    : [];

  const tokens = [];
  for (const uid of new Set(studentIds)) {
    const userSnap = await db.collection('users').doc(uid).get();
    if (!userSnap.exists) {
      continue;
    }
    tokens.push(...(userSnap.data()?.fcm_tokens ?? []));
  }

  return notify(tokens, payload, send);
}

module.exports = {
  notify,
  notifyClass,
  __setMessagingProvider,
  __setFirestoreProvider,
  __resetProviders,
  MAX_TOKENS,
  DEAD_TOKEN_CODES,
};
