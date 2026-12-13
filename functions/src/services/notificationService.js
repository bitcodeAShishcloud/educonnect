'use strict';

// Reusable FCM fan-out service. It owns the only send path to FCM and the
// narrow cleanup of invalid registration tokens. The sender and Firestore
// accessor are injectable so unit/emulator tests never call live FCM and never
// need credentials (T-02-SC, D-04, D-07).

const { getMessaging, getFirestore } = require('../config/firebase');
const { FieldValue } = require('firebase-admin/firestore');

const MAX_TOKENS = 500;
// One notification_events document never names more than 500 recipients, and
// one Admin SDK topic call never carries more than 1000 tokens (T-10-09).
const MAX_EVENT_RECIPIENTS = 500;
const MAX_TOPIC_TOKENS = 1000;
// A hung FCM call must never hold an HTTP response until the function timeout:
// delivery is post-commit and best-effort, so the real sender is bounded and
// its failure is logged by the caller's guard. (Emulator runs have no FCM
// credentials, and the Application Default Credentials metadata lookup can
// block for the whole request otherwise.)
const SEND_TIMEOUT_MS = 5000;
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

// `fcm_tokens` is client-writable and firestore.rules only constrains the
// affected KEY (an owner may set it to any value), so every server read
// validates the stored shape. A malformed value contributes no tokens instead
// of throwing a spread error that would abort a whole fan-out (WR-01).
function storedTokens(data) {
  const stored = data?.fcm_tokens;
  if (stored === undefined || stored === null) {
    return [];
  }
  if (!Array.isArray(stored)) {
    console.warn('[notifications] ignoring non-array fcm_tokens', {
      type: typeof stored,
    });
    return [];
  }
  const tokens = stored.filter(
    (token) => typeof token === 'string' && token.length > 0
  );
  if (tokens.length !== stored.length) {
    console.warn('[notifications] ignoring malformed fcm_tokens entries', {
      stored: stored.length,
      valid: tokens.length,
    });
  }
  return tokens;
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

// D-07 / T-03-12: the desktop delivery event is built field-by-field from a
// strict whitelist. The payload is never spread, so an answer-key field, a
// role, a uid or any other client-supplied authority field cannot reach the
// client-readable collection. Only plain-text string values are copied.
const EVENT_FIELD_WHITELIST = Object.freeze([
  'kind',
  'classId',
  'meetingId',
  'examId',
  'joinUrl',
  'announcementId',
]);

// The complete set of desktop event kinds (D-07, A-24, T-04-10). A payload
// whose kind is not here never reaches the client-readable collection, even
// if a future caller passes an unexpected value — unknown kinds are silent on
// both sides of the boundary (T-04-09).
const EVENT_KIND_WHITELIST = Object.freeze([
  'product-assigned',
  'meeting-created',
  'meeting-status',
  // A cancelled class is a terminal, secret-free event: the payload carries
  // only kind/classId/meetingId, never the room capability (08-02).
  'meeting-cancelled',
  'exam-published',
  // A class reassignment names only kind/classId to each teacher (09-01):
  // never who the other teacher is beyond the recipient's own identity.
  'teacher-reassigned',
  // An archived class is read-only: the payload names only kind/classId, no
  // membership, batch or result data (09-02).
  'class-archived',
  // An announcement push is opaque: kind/announcementId/classId only, never
  // the operator text (10-01, A-10-01).
  'announcement',
]);

// WR-04: secret-freedom is enforced per kind at this service boundary, not
// by caller discipline. EVENT_FIELD_WHITELIST above stays as the union of
// everything any kind may persist (existing consumers read it that way);
// EVENT_FIELDS_BY_KIND is the stricter per-kind allowance actually applied
// by persistDesktopEvent — meeting-cancelled can never copy joinUrl, so a
// mistaken or future caller smuggling the room capability into a cancelled
// payload cannot persist it into the client-readable collection.
const EVENT_FIELDS_BY_KIND = Object.freeze({
  'product-assigned': Object.freeze(['kind']),
  'meeting-created': Object.freeze(['kind', 'classId', 'meetingId', 'joinUrl']),
  'meeting-status': Object.freeze(['kind', 'classId', 'meetingId', 'joinUrl']),
  'meeting-cancelled': Object.freeze(['kind', 'classId', 'meetingId']),
  'exam-published': Object.freeze(['kind', 'classId', 'examId']),
  'teacher-reassigned': Object.freeze(['kind', 'classId']),
  'class-archived': Object.freeze(['kind', 'classId']),
  'announcement': Object.freeze(['kind', 'announcementId', 'classId']),
});

// The same per-kind discipline for the FCM data payload in notify(). The
// live-meeting kinds legitimately carry the room capability (and title /
// status) to enrolled devices; the cancelled kind never does.
const FCM_FIELDS_BY_KIND = Object.freeze({
  'product-assigned': Object.freeze(['kind']),
  'meeting-created': Object.freeze([
    'kind',
    'classId',
    'meetingId',
    'title',
    'roomName',
    'joinUrl',
  ]),
  'meeting-status': Object.freeze([
    'kind',
    'classId',
    'meetingId',
    'status',
    'roomName',
    'joinUrl',
  ]),
  'meeting-cancelled': Object.freeze(['kind', 'classId', 'meetingId']),
  'exam-published': Object.freeze(['kind', 'classId', 'examId']),
  'teacher-reassigned': Object.freeze(['kind', 'classId']),
  'class-archived': Object.freeze(['kind', 'classId']),
  'announcement': Object.freeze(['kind', 'announcementId', 'classId']),
});

// Build a NEW payload carrying only `allowedFields` present on `payload`.
// Unknown kinds return the payload unchanged at the FCM layer (their FCM
// delivery contract is untouched), while persistDesktopEvent below still
// refuses to persist them at all.
function projectPayloadForKind(payload, allowedFields) {
  if (!allowedFields || !payload || typeof payload !== 'object') {
    return payload;
  }
  const projected = {};
  for (const key of allowedFields) {
    if (payload[key] !== undefined) {
      projected[key] = payload[key];
    }
  }
  return projected;
}

function areRecipientsValid(recipientUids) {
  return (
    Array.isArray(recipientUids) &&
    recipientUids.length > 0 &&
    recipientUids.every((uid) => typeof uid === 'string' && uid.length > 0)
  );
}

// Bound one real FCM call at SEND_TIMEOUT_MS. The race settles once; a late
// rejection from the abandoned request stays handled so it cannot surface as
// an unhandled rejection, and the timer never keeps a process alive.
function withSendTimeout(promise, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${SEND_TIMEOUT_MS} ms`)),
      SEND_TIMEOUT_MS
    );
    if (typeof timer.unref === 'function') timer.unref();
  });
  const bounded = Promise.race([promise, timeout]);
  bounded.finally(() => clearTimeout(timer)).catch(() => {});
  return bounded;
}

// Persist exactly one client-readable event alongside an FCM fan-out. The doc
// ID is generated by Firestore, the timestamp is server time, and recipients
// are the deduplicated UIDs that notifyClass resolved from existing users —
// never a client body value (D-07, T-03-12/13).
async function persistDesktopEvent(recipientUids, payload) {
  if (!areRecipientsValid(recipientUids)) {
    return null;
  }
  if (!EVENT_KIND_WHITELIST.includes(payload?.kind)) {
    return null;
  }
  // WR-04: per-kind allowance, not the global union — a meeting-cancelled
  // payload can never persist joinUrl/roomName, whatever the caller sent.
  const allowedFields = EVENT_FIELDS_BY_KIND[payload.kind];
  if (!allowedFields) {
    return null;
  }
  const db = firestoreProvider();
  const ref = db.collection('notification_events').doc();
  const event = {
    recipient_uids: [...recipientUids],
    created_at: FieldValue.serverTimestamp(),
  };
  for (const key of allowedFields) {
    const value = payload?.[key];
    if (typeof value === 'string') {
      event[key] = value;
    }
  }
  await ref.set(event);
  return ref;
}

// `payload` is opaque data-only content; the service never inspects exam or
// meeting internals and never accepts a client-supplied authority field
// (T-02-06). Chunk at 500 and dedupe so fan-out cannot amplify send quota.
// The optional fourth argument supplies desktop recipients; three-argument
// callers keep their prior behaviour exactly (D-07).
async function notify(tokens, payload, send, recipientUids) {
  const unique = [...new Set(tokens)];
  const sender =
    send || ((message) => withSendTimeout(messagingProvider().sendEachForMulticast(message), 'fcm multicast'));
  const deadTokens = [];
  // WR-04: the same per-kind filter on the FCM data payload — a
  // meeting-cancelled push carries only kind/classId/meetingId even if the
  // caller smuggled joinUrl/roomName in. Unknown kinds keep their existing
  // verbatim FCM delivery (and are still never persisted below).
  const data = projectPayloadForKind(payload, FCM_FIELDS_BY_KIND[payload?.kind]);

  for (let i = 0; i < unique.length; i += MAX_TOKENS) {
    const chunk = unique.slice(i, i + MAX_TOKENS);
    const response = await sender({ tokens: chunk, data });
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
    // A chunk that reached no device resolved the same way as a delivered
    // one; make that visible instead of counting it as a success (WR-01).
    if (
      responses.length > 0 &&
      responses.every((result) => !result || result.success !== true)
    ) {
      console.warn('[notifications] multicast chunk delivered to no tokens', {
        tokens: chunk.length,
      });
    }
  }

  const pruned = await pruneDeadTokens(deadTokens);

  // D-07: desktop has no native FCM path, so a server-written event accompanies
  // the fan-out when (and only when) concrete recipients were resolved. An
  // absent/invalid fourth argument means no event and no behaviour change.
  if (areRecipientsValid(recipientUids)) {
    await persistDesktopEvent(recipientUids, payload);
  }

  return pruned;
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
  const recipientUids = [];
  for (const uid of new Set(studentIds)) {
    const userSnap = await db.collection('users').doc(uid).get();
    if (!userSnap.exists) {
      continue;
    }
    // The same resolved, deduplicated, existing users receive both the FCM
    // tokens and the desktop event recipient list; no client value reaches
    // either path (D-07, T-03-12).
    recipientUids.push(uid);
    tokens.push(...storedTokens(userSnap.data()));
  }

  return notify(tokens, payload, send, recipientUids);
}

// UID fan-out for a server-resolved recipient list (Phase 10 announcements).
// The same N+1 style as notifyClass reads each user document once; every slice
// of at most MAX_EVENT_RECIPIENTS uids is handed to notify() exactly once, so
// each call writes exactly one event document bounded at 500 recipients and
// chunks its multicast at MAX_TOKENS (T-10-09, A-10-03). A missing user
// contributes no token and no recipient rather than throwing.
async function notifyUids(uids, payload, send) {
  const unique = [
    ...new Set(
      (Array.isArray(uids) ? uids : []).filter(
        (uid) => typeof uid === 'string' && uid.length > 0
      )
    ),
  ];
  const db = firestoreProvider();
  const pruned = [];
  let slices = 0;
  let failedSlices = 0;
  for (let i = 0; i < unique.length; i += MAX_EVENT_RECIPIENTS) {
    slices += 1;
    const slice = unique.slice(i, i + MAX_EVENT_RECIPIENTS);
    const tokens = [];
    const recipients = [];
    for (const uid of slice) {
      const snap = await db.collection('users').doc(uid).get();
      if (!snap.exists) {
        continue;
      }
      recipients.push(uid);
      tokens.push(...storedTokens(snap.data()));
    }
    // One slice's transport failure must not abort the remaining slices: a
    // later slice can still deliver to its recipients (WR-01).
    try {
      pruned.push(...(await notify(tokens, payload, send, recipients)));
    } catch (err) {
      failedSlices += 1;
      console.error('[notifications] recipient slice delivery failed', {
        slice: slices,
        recipients: recipients.length,
        error: err && err.message ? err.message : String(err),
      });
    }
  }
  // Every slice failed: report it so the caller does not treat the send as a
  // plain success. Partial failures stay non-fatal (they were logged above).
  if (slices > 0 && failedSlices === slices) {
    throw new Error(`delivery failed for all ${slices} recipient slices`);
  }
  return pruned;
}

// One FCM topic message (the everyone audience). The payload passes through
// the same per-kind FCM whitelist as notify(), so only kind/announcementId can
// ever cross into the topic data (T-10-06, A-10-01). The sender is injectable
// so tests never reach FCM.
async function notifyTopic(topic, payload, send) {
  const sender = send || ((message) => withSendTimeout(messagingProvider().send(message), 'fcm topic'));
  const data = projectPayloadForKind(payload, FCM_FIELDS_BY_KIND[payload?.kind]);
  return sender({ topic, data });
}

// Manage topic membership for caller-owned tokens (the Web path: Flutter Web
// cannot subscribe to a topic). Chunks at MAX_TOPIC_TOKENS and swallows a
// per-chunk messaging failure after logging only the chunk size and error
// message, so a topic outage degrades delivery and never fails the request
// (A-10-09). Returns the number of tokens in successful chunks.
async function subscribeTokensToTopic(tokens, topic, subscribe) {
  const unique = [
    ...new Set(
      (Array.isArray(tokens) ? tokens : []).filter(
        (token) => typeof token === 'string' && token.length > 0
      )
    ),
  ];
  let subscribed = 0;
  for (let i = 0; i < unique.length; i += MAX_TOPIC_TOKENS) {
    const chunk = unique.slice(i, i + MAX_TOPIC_TOKENS);
    try {
      const messaging = messagingProvider();
      if (subscribe) {
        await messaging.subscribeToTopic(chunk, topic);
      } else {
        await messaging.unsubscribeFromTopic(chunk, topic);
      }
      subscribed += chunk.length;
    } catch (err) {
      console.error('[notifications] topic subscription failed', {
        tokens: chunk.length,
        error: err && err.message ? err.message : String(err),
      });
    }
  }
  return subscribed;
}

// Single resolved recipient for an admin-triggered assignment (04-04, D-07).
// The uid comes from a server-side email lookup in the admin router — a
// client-supplied uid is never accepted. The user's current tokens feed the
// SAME notify() path as the class fan-out, so all four kinds share one
// whitelist, one sender and one desktop-event writer (A-24). A missing user
// yields no send and no event rather than a phantom recipient.
async function notifyUser(uid, payload, send) {
  if (typeof uid !== 'string' || uid.length === 0) {
    return [];
  }
  const db = firestoreProvider();
  const snap = await db.collection('users').doc(uid).get();
  if (!snap.exists) {
    return [];
  }
  const tokens = storedTokens(snap.data());
  return notify(tokens, payload, send, [uid]);
}

module.exports = {
  notify,
  notifyClass,
  notifyUids,
  notifyTopic,
  subscribeTokensToTopic,
  notifyUser,
  persistDesktopEvent,
  __setMessagingProvider,
  __setFirestoreProvider,
  __resetProviders,
  MAX_TOKENS,
  MAX_EVENT_RECIPIENTS,
  MAX_TOPIC_TOKENS,
  DEAD_TOKEN_CODES,
  EVENT_FIELD_WHITELIST,
  EVENT_KIND_WHITELIST,
  EVENT_FIELDS_BY_KIND,
  FCM_FIELDS_BY_KIND,
};
