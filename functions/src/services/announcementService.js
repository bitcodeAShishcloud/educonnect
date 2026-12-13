'use strict';

// Announcement service (Phase 10). One place owns the audience resolution, the
// fixed-window rate limit, the announcement write with its exactly-once audit
// row, and the post-commit delivery. Firestore, the clock and the notifier are
// injectable so unit tests never touch live FCM or credentials.
//
// The send path follows the Phase 4 product-assignment shape: state (the
// announcement, the rate-limit counter and the audit row) commits in one
// transaction, and every external side effect (FCM, desktop event) runs after
// it with a guard, so a delivery failure can never turn a committed
// announcement into a 500 (Pattern 1, Pitfall 6).

const { getFirestore } = require('../config/firebase');
const { FieldValue } = require('firebase-admin/firestore');
const { ApiError } = require('../middleware');
const { buildEntry, runAuditedTransaction } = require('./auditService');
const { AUDIT_ACTIONS } = require('../constants/auditActions');
const {
  ANNOUNCEMENT_AUDIENCES,
  ANNOUNCEMENT_BODY_MAX,
  ANNOUNCEMENT_EVENT_KIND,
  ANNOUNCEMENT_RATE_LIMIT,
  ANNOUNCEMENT_REQUEST_ID_MAX,
  ANNOUNCEMENTS_TOPIC,
} = require('../constants/announcements');

// Production defaults resolve lazily through the config accessor; importing
// this module performs no network work.
let firestoreProvider = () => getFirestore();
let nowProvider = () => Date.now();
let notifierProvider = () => defaultNotifier();

function defaultNotifier() {
  // Lazy require: notificationService has no cycle with this module, but the
  // accessor keeps importing announcements free of transport setup.
  const notificationService = require('./notificationService');
  return {
    notifyUser: (uid, payload) => notificationService.notifyUser(uid, payload),
  };
}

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
  notifierProvider = () => defaultNotifier();
}

// The only body keys the send route accepts. Recipients, counts, the actor and
// timestamps are server-resolved, so naming them here is refused, not ignored
// (T-10-02).
const ALLOWED_INPUT_FIELDS = Object.freeze([
  'audience',
  'class_id',
  'uid',
  'body',
  'request_id',
]);

// One canonical content rule (Pitfall 12): a string, trimmed, 1..500 UTF-16
// code units. The client counter mirrors this for UX only; the server decides.
function validateAnnouncement(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new ApiError('INVALID_ANNOUNCEMENT', 422, 'announcement must be an object');
  }
  for (const key of Object.keys(input)) {
    if (!ALLOWED_INPUT_FIELDS.includes(key)) {
      throw new ApiError('INVALID_ANNOUNCEMENT_FIELD', 422, `unknown field '${key}'`);
    }
  }
  if (typeof input.body !== 'string') {
    throw new ApiError('INVALID_ANNOUNCEMENT', 422, 'body must be a string');
  }
  const body = input.body.trim();
  if (body.length < 1 || body.length > ANNOUNCEMENT_BODY_MAX) {
    throw new ApiError(
      'INVALID_ANNOUNCEMENT',
      422,
      `body must be 1..${ANNOUNCEMENT_BODY_MAX} characters`
    );
  }
  if (!ANNOUNCEMENT_AUDIENCES.includes(input.audience)) {
    throw new ApiError('INVALID_AUDIENCE', 422, 'audience must be all, class or user');
  }
  let classId = null;
  let uid = null;
  if (input.audience === 'class') {
    classId = input.class_id;
    if (typeof classId !== 'string' || classId.length === 0) {
      throw new ApiError('INVALID_CLASS_ID', 422, 'class_id is required for a class announcement');
    }
  }
  if (input.audience === 'user') {
    uid = input.uid;
    if (typeof uid !== 'string' || uid.length === 0) {
      throw new ApiError('INVALID_USER_ID', 422, 'uid is required for a user announcement');
    }
  }
  // Optional client retry token: a repeat from the same admin returns the
  // existing announcement instead of a second fan-out.
  let requestId = null;
  if (input.request_id !== undefined && input.request_id !== null) {
    if (
      typeof input.request_id !== 'string' ||
      input.request_id.length < 1 ||
      input.request_id.length > ANNOUNCEMENT_REQUEST_ID_MAX
    ) {
      throw new ApiError(
        'INVALID_REQUEST_ID',
        422,
        `request_id must be 1..${ANNOUNCEMENT_REQUEST_ID_MAX} characters`
      );
    }
    requestId = input.request_id;
  }
  return { body, audience: input.audience, classId, uid, requestId };
}

function notFound(what) {
  return new ApiError('AUDIENCE_NOT_FOUND', 404, `${what} not found`);
}

// Server-side audience resolution. When a transaction is supplied the
// membership read is part of the send transaction, so the stored recipient
// list matches membership at commit time; the estimate path omits it because
// its answer is advisory.
async function resolveAudience(audience, { classId = null, uid = null, transaction = null } = {}) {
  const firestore = firestoreProvider();
  const read = async (ref) => (transaction ? transaction.get(ref) : ref.get());

  if (audience === 'user') {
    const snap = await read(firestore.collection('users').doc(uid));
    if (!snap.exists) throw notFound('user');
    return { recipientUids: [uid], recipientCount: 1, classId: null };
  }

  if (audience === 'class') {
    const snap = await read(firestore.collection('classes').doc(classId));
    if (!snap.exists) throw notFound('class');
    const data = snap.data() ?? {};
    // Any non-null archived_at marks a class archived (Phase 9 convention).
    if (data.archived_at !== undefined && data.archived_at !== null) {
      throw notFound('class');
    }
    const recipientUids = [];
    const seen = new Set();
    for (const id of Array.isArray(data.student_ids) ? data.student_ids : []) {
      if (typeof id === 'string' && id.length > 0 && !seen.has(id)) {
        seen.add(id);
        recipientUids.push(id);
      }
    }
    // A class audience is enrolled students plus the assigned teacher
    // (10-CONTEXT [Class audience]), deduplicated.
    if (
      typeof data.teacher_id === 'string' &&
      data.teacher_id.length > 0 &&
      !seen.has(data.teacher_id)
    ) {
      recipientUids.push(data.teacher_id);
    }
    return { recipientUids, recipientCount: recipientUids.length, classId };
  }

  // The everyone send is planned in 10-02; refusing loudly beats a silent
  // empty fan-out. The estimate path counts directly instead of calling here.
  throw new ApiError('NOT_IMPLEMENTED', 500, 'all-audience send is planned in 10-02');
}

// Post-commit delivery through the injected notifier seam. The payload stays
// opaque: only the kind, the announcement id and (for a class) the class id
// cross into FCM or a notification_events document, never the operator text
// (T-10-03, A-10-01).
async function deliverAnnouncement(audience, announcementId, delivery) {
  const notifier = notifierProvider();
  const payload = { kind: ANNOUNCEMENT_EVENT_KIND, announcementId };
  if (audience === 'user') {
    return notifier.notifyUser(delivery.recipientUids[0], payload);
  }
  // The uid fan-out and topic transports arrive with their helpers in 10-02;
  // the dispatch shape stays here so delivery stays one guarded step.
  if (audience === 'class' && typeof notifier.notifyUids === 'function') {
    return notifier.notifyUids(delivery.recipientUids, { ...payload, classId: delivery.classId });
  }
  if (audience === 'all' && typeof notifier.notifyTopic === 'function') {
    return notifier.notifyTopic(ANNOUNCEMENTS_TOPIC, payload);
  }
  return undefined;
}

// Fixed-window counter, read and written inside the send transaction so a
// concurrent pair cannot both slip past the limit (Pattern 2, A-10-04). The
// window anchors at the first send and resets once 60000 ms have elapsed; the
// fifth send in a window succeeds and the sixth is refused. A refused send
// throws before the announcement write, so it leaves no document, no audit row
// and no push.
async function assertWithinRateLimit(transaction, firestore, adminUid, nowMs) {
  const ref = firestore.collection('rate_limits').doc(adminUid);
  const snap = await transaction.get(ref);
  const data = snap.exists ? snap.data() : null;
  const inWindow =
    data !== null && nowMs - data.window_start_ms < ANNOUNCEMENT_RATE_LIMIT.windowMs;
  if (inWindow && data.count >= ANNOUNCEMENT_RATE_LIMIT.max) {
    throw new ApiError('RATE_LIMITED', 429, 'too many announcements; retry in a minute');
  }
  transaction.set(ref, {
    window_start_ms: inWindow ? data.window_start_ms : nowMs,
    count: inWindow ? data.count + 1 : 1,
  });
}

async function sendAnnouncement(caller, input) {
  const { body, audience, classId, uid, requestId } = validateAnnouncement(input);
  const nowMs = nowProvider();
  let delivery = null;

  const result = await runAuditedTransaction(async (transaction, firestore) => {
    // Retry idempotency first: a repeated request_id returns the existing
    // announcement before any audience resolution, rate-limit slot or write.
    if (requestId !== null) {
      const existingSnap = await transaction.get(
        firestore.collection('announcements').where('request_id', '==', requestId).limit(1)
      );
      const existing = (existingSnap.docs ?? [])[0];
      if (existing) {
        const data = existing.data() ?? {};
        if (data.created_by !== caller.uid) {
          throw new ApiError(
            'REQUEST_ID_CONFLICT',
            409,
            'request_id already used by another admin'
          );
        }
        return {
          result: {
            announcement_id: existing.id,
            audience: data.audience,
            recipient_count: data.recipient_count,
            duplicate: true,
          },
          audit: null,
        };
      }
    }

    // Membership is read inside the transaction so the stored recipients and
    // count match the audience at commit time (A-10-12).
    const resolved = await resolveAudience(audience, { classId, uid, transaction });
    await assertWithinRateLimit(transaction, firestore, caller.uid, nowMs);
    const ref = firestore.collection('announcements').doc();
    transaction.set(ref, {
      body,
      audience,
      class_id: resolved.classId,
      recipient_uid: audience === 'user' ? uid : null,
      recipient_uids: resolved.recipientUids,
      recipient_count: resolved.recipientCount,
      created_by: caller.uid,
      created_at: FieldValue.serverTimestamp(),
      request_id: requestId,
    });
    delivery = { recipientUids: resolved.recipientUids, classId: resolved.classId };
    return {
      result: {
        announcement_id: ref.id,
        audience,
        recipient_count: resolved.recipientCount,
        duplicate: false,
      },
      audit: buildEntry({
        actor: caller,
        action: AUDIT_ACTIONS.ANNOUNCEMENT_SEND,
        targetType: 'announcement',
        targetId: ref.id,
        summary: { audience, recipient_count: resolved.recipientCount },
        outcome: 'success',
      }),
    };
  });

  // Post-commit only, and never for a duplicate (it produced no new state and
  // must not push again). A delivery failure is logged, never rethrown.
  if (result.duplicate !== true) {
    try {
      await deliverAnnouncement(result.audience, result.announcement_id, delivery);
    } catch (err) {
      console.error('[announcements] delivery failed', {
        announcementId: result.announcement_id,
        error: err && err.message ? err.message : String(err),
      });
    }
  }

  return result;
}

function estimateRecipients(_audience, _options) {
  throw new ApiError('NOT_IMPLEMENTED', 500, 'estimateRecipients is planned in task 3');
}

function listAnnouncements(_options) {
  throw new ApiError('NOT_IMPLEMENTED', 500, 'listAnnouncements is planned in task 3');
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
