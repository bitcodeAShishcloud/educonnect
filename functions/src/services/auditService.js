'use strict';

// The only writer and reader of `audit_logs`. Entries are server-written with a
// fixed schema, a whitelisted summary and a 180-day expiry; clients can never
// read or write the collection (firestore.rules denies it), so the admin API
// projection is the sole read path.
//
// Summary safety is enforced here, not at call sites: a per-action key
// allow-list plus scalar-only values (with the single nested `changed` map for
// permission updates) keeps secrets, answer keys, room names, FCM tokens,
// grades and document snapshots out of a long-lived collection.

const { FieldValue, Timestamp } = require('firebase-admin/firestore');
const { ApiError } = require('../middleware');
const { db } = require('./firestoreService');
const { isPermissionKey } = require('../constants/permissions');
const { AUDIT_ACTIONS, AUDIT_ACTION_CODES } = require('../constants/auditActions');

const RETENTION_MS = 180 * 24 * 60 * 60 * 1000;
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;
const MAX_CURSOR_LENGTH = 512;
const OUTCOMES = Object.freeze(['success', 'failure']);

// Per-action allow-list. A summary key outside its action's list is a
// programmer error and fails closed before anything is written.
const SUMMARY_KEYS = Object.freeze({
  [AUDIT_ACTIONS.PERMISSION_UPDATE]: Object.freeze(['changed']),
  [AUDIT_ACTIONS.ROLE_CHANGE]: Object.freeze(['from', 'to']),
  [AUDIT_ACTIONS.USER_CREATE]: Object.freeze(['role']),
  [AUDIT_ACTIONS.USER_UPDATE]: Object.freeze(['fields']),
  [AUDIT_ACTIONS.USER_DELETE]: Object.freeze(['role']),
  [AUDIT_ACTIONS.CLASS_CREATE]: Object.freeze(['class_id']),
  [AUDIT_ACTIONS.CLASS_UPDATE]: Object.freeze(['fields']),
  [AUDIT_ACTIONS.CLASS_DELETE]: Object.freeze(['class_id']),
  [AUDIT_ACTIONS.PRODUCT_ASSIGN]: Object.freeze(['product']),
});

function auditError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function assertScalar(value, label) {
  if (value === null) return;
  const type = typeof value;
  if (type !== 'string' && type !== 'number' && type !== 'boolean') {
    throw auditError('UNSAFE_AUDIT_SUMMARY', `summary value '${label}' must be a scalar`);
  }
}

// `permission.update` is the one action allowed a nested map: exactly
// changed = { <PERMISSION_KEY>: { from: boolean, to: boolean } }.
function assertChangedMap(changed) {
  if (!isPlainObject(changed)) {
    throw auditError('UNSAFE_AUDIT_SUMMARY', "summary 'changed' must be an object");
  }
  for (const [key, value] of Object.entries(changed)) {
    if (!isPermissionKey(key)) {
      throw auditError('UNSAFE_AUDIT_SUMMARY', `unknown permission key '${key}'`);
    }
    if (!isPlainObject(value)) {
      throw auditError('UNSAFE_AUDIT_SUMMARY', `changed '${key}' must be an object`);
    }
    const fields = Object.keys(value).sort();
    if (fields.length !== 2 || fields[0] !== 'from' || fields[1] !== 'to') {
      throw auditError('UNSAFE_AUDIT_SUMMARY', `changed '${key}' must contain exactly from/to`);
    }
    if (typeof value.from !== 'boolean' || typeof value.to !== 'boolean') {
      throw auditError('UNSAFE_AUDIT_SUMMARY', `changed '${key}' from/to must be booleans`);
    }
  }
}

function assertSafeSummary(action, summary) {
  if (!AUDIT_ACTION_CODES.includes(action)) {
    throw auditError('INVALID_AUDIT_ACTION', `unknown audit action '${action}'`);
  }
  const input = summary === undefined ? {} : summary;
  if (!isPlainObject(input)) {
    throw auditError('UNSAFE_AUDIT_SUMMARY', 'summary must be a plain object');
  }
  const allowed = SUMMARY_KEYS[action] ?? [];
  for (const [key, value] of Object.entries(input)) {
    if (!allowed.includes(key)) {
      throw auditError('UNSAFE_AUDIT_SUMMARY', `summary key '${key}' is not allowed for ${action}`);
    }
    if (action === AUDIT_ACTIONS.PERMISSION_UPDATE && key === 'changed') {
      assertChangedMap(value);
    } else {
      assertScalar(value, key);
    }
  }
  return { ...input };
}

function buildEntry({
  actor,
  action,
  targetType,
  targetId,
  summary,
  outcome,
  onBehalfOf,
} = {}) {
  if (!AUDIT_ACTION_CODES.includes(action)) {
    throw auditError('INVALID_AUDIT_ACTION', `unknown audit action '${action}'`);
  }
  if (!actor || typeof actor.uid !== 'string' || actor.uid.length === 0) {
    throw auditError('INVALID_AUDIT_ACTOR', 'actor uid is required');
  }
  if (typeof targetType !== 'string' || targetType.length === 0) {
    throw auditError('INVALID_AUDIT_TARGET', 'target type is required');
  }
  if (typeof targetId !== 'string' || targetId.length === 0) {
    throw auditError('INVALID_AUDIT_TARGET', 'target id is required');
  }
  if (!OUTCOMES.includes(outcome)) {
    throw auditError('INVALID_AUDIT_OUTCOME', `outcome must be one of: ${OUTCOMES.join(', ')}`);
  }

  return {
    actor_uid: actor.uid,
    // The actor identity is copied from the caller profile read by
    // authorizePrivileged; the request body is never an actor source.
    actor_role: actor.role ?? null,
    // Denormalized at write time (CONTEXT decision): one email, no joins,
    // immutable history. The sole PII in the entry.
    actor_label: actor.email ?? null,
    action,
    target_type: targetType,
    target_id: targetId,
    on_behalf_of: onBehalfOf ?? null,
    summary: assertSafeSummary(action, summary),
    outcome,
    created_at: FieldValue.serverTimestamp(),
    // TTL is a deploy-time policy on this field (docs/BUILD.md). It cannot be
    // derived from serverTimestamp() in the same write, so it uses server time.
    expire_at: Timestamp.fromMillis(Date.now() + RETENTION_MS),
  };
}

// Co-write inside the caller's Firestore transaction: the transaction body is
// retried on contention but commits exactly once, so the audit row is
// exactly-once. External side effects (FCM, Auth) stay outside the callback.
function recordWithin(transaction, firestore, entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    throw auditError('INVALID_AUDIT_ENTRY', 'audit entry must be an object');
  }
  const ref = firestore.collection('audit_logs').doc();
  transaction.set(ref, entry);
  return ref.id;
}

// Runs a mutation callback in one Firestore transaction and co-writes its
// audit entry (one entry, or an array) in the same commit. `work` receives the
// transaction and the resolved firestore handle and returns `{ result, audit }`;
// the resolved `result` is returned to the caller. Because Firestore retries
// the callback on contention but commits once, the audit row is exactly-once.
// Auth/claims/FCM side effects stay outside the callback and after commit.
async function runAuditedTransaction(work) {
  if (typeof work !== 'function') {
    throw auditError('INVALID_TRANSACTION_WORK', 'work must be a function');
  }
  const firestore = db();
  return firestore.runTransaction(async (transaction) => {
    const outcome = await work(transaction, firestore);
    const audit = outcome?.audit;
    const entries =
      audit === undefined || audit === null ? [] : Array.isArray(audit) ? audit : [audit];
    for (const entry of entries) {
      recordWithin(transaction, firestore, entry);
    }
    return outcome?.result;
  });
}

// Best-effort write outside a transaction (e.g. a refused action's failure
// entry). Callers must guard it: an audit failure never replaces the real
// response.
async function record(entry) {
  const firestore = db();
  const ref = firestore.collection('audit_logs').doc();
  await ref.set(entry);
  return ref.id;
}

// --- admin-only read projection ------------------------------------------

function normalizeLimit(limit) {
  if (limit === undefined || limit === null) return DEFAULT_LIMIT;
  const value = typeof limit === 'string' && /^\d+$/.test(limit) ? Number(limit) : limit;
  if (!Number.isInteger(value) || value < 1 || value > MAX_LIMIT) {
    throw new ApiError(
      'INVALID_LIMIT',
      422,
      `limit must be an integer between 1 and ${MAX_LIMIT}`
    );
  }
  return value;
}

// Opaque cursor: base64url of `<created_at millis>:<document id>`. The document
// id makes ties on created_at unambiguous (startAfter(ts, docId)).
function encodeCursor(doc, createdAt) {
  const millis =
    createdAt && typeof createdAt.toMillis === 'function'
      ? createdAt.toMillis()
      : Number(createdAt);
  return Buffer.from(`${millis}:${doc.id}`, 'utf8').toString('base64url');
}

function decodeCursor(cursor) {
  if (typeof cursor !== 'string' || cursor.length === 0 || cursor.length > MAX_CURSOR_LENGTH) {
    throw new ApiError('INVALID_CURSOR', 422, 'invalid cursor');
  }
  const raw = Buffer.from(cursor, 'base64url').toString('utf8');
  const match = /^(\d{1,15}):(.+)$/.exec(raw);
  if (!match) {
    throw new ApiError('INVALID_CURSOR', 422, 'invalid cursor');
  }
  return { millis: Number(match[1]), docId: match[2] };
}

function toIsoString(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value;
  if (typeof value.toDate === 'function') return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  return null;
}

// Deliberately omits expire_at and any raw Timestamp object.
function projectEntry(doc) {
  const data = doc.data() ?? {};
  return {
    id: doc.id,
    actor_uid: data.actor_uid ?? null,
    actor_label: data.actor_label ?? null,
    actor_role: data.actor_role ?? null,
    action: data.action ?? null,
    target_type: data.target_type ?? null,
    target_id: data.target_id ?? null,
    summary: data.summary ?? {},
    outcome: data.outcome ?? null,
    created_at: toIsoString(data.created_at),
  };
}

async function listAudit({ limit, cursor } = {}) {
  const pageSize = normalizeLimit(limit);
  let query = db().collection('audit_logs').orderBy('created_at', 'desc');
  if (cursor !== undefined && cursor !== null) {
    const { millis, docId } = decodeCursor(cursor);
    query = query.startAfter(Timestamp.fromMillis(millis), docId);
  }

  // Read one extra row: its presence is has_more, its absence is the last page.
  const snap = await query.limit(pageSize + 1).get();
  const docs = snap.docs ?? [];
  const page = docs.slice(0, pageSize);
  const hasMore = docs.length > pageSize;
  const last = page[page.length - 1];

  return {
    entries: page.map(projectEntry),
    has_more: hasMore,
    next_cursor: hasMore && last ? encodeCursor(last, last.data().created_at) : null,
  };
}

module.exports = {
  buildEntry,
  recordWithin,
  runAuditedTransaction,
  record,
  listAudit,
  assertSafeSummary,
  RETENTION_MS,
};
