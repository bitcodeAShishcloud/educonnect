'use strict';

// Cursor-paginated admin list reads (Phase 14, HOTPATH-03). Users, classes and
// teachers share one bounded read path: newest-first by (created_at, document
// id), one extra row as the has_more probe, and the shipped
// `{ items, has_more, next_cursor }` envelope. The cursor codec mirrors
// auditService/announcementService so a tie on created_at stays unambiguous
// through startAfter(Timestamp, docId).

const { FieldPath, Timestamp } = require('firebase-admin/firestore');
const { ApiError, sanitizePermissions } = require('../middleware');
const { db } = require('./firestoreService');

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;
const MAX_CURSOR_LENGTH = 512;
// Firestore Timestamp range in millis. A hostile oversized cursor must fail
// typed 422 INVALID_CURSOR, never as a bare Timestamp.fromMillis 500.
const MAX_TIMESTAMP_MS = 253402300799999;

function normalizeLimit(limit) {
  if (limit === undefined || limit === null) return DEFAULT_LIMIT;
  const value = typeof limit === 'string' && /^\d+$/.test(limit) ? Number(limit) : limit;
  if (!Number.isInteger(value) || value < 1 || value > MAX_LIMIT) {
    throw new ApiError(
      'INVALID_QUERY',
      422,
      `limit must be an integer between 1 and ${MAX_LIMIT}`
    );
  }
  return value;
}

// Opaque cursor: base64url of `<created_at millis>:<document id>`.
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
  const millis = Number(match[1]);
  if (!Number.isInteger(millis) || millis < 0 || millis > MAX_TIMESTAMP_MS) {
    throw new ApiError('INVALID_CURSOR', 422, 'invalid cursor');
  }
  return { millis, docId: match[2] };
}

async function listPage({ collection, limit, cursor, teacherOnly = false, project }) {
  const pageSize = normalizeLimit(limit);
  const boundary =
    cursor === undefined || cursor === null ? null : decodeCursor(cursor);

  let query = db().collection(collection);
  if (teacherOnly) {
    query = query.where('role', '==', 'teacher');
  }
  // The explicit document-id orderBy is required for the two-value startAfter
  // cursor and makes created_at ties deterministic (descending doc id).
  query = query
    .orderBy('created_at', 'desc')
    .orderBy(FieldPath.documentId(), 'desc');
  if (boundary) {
    query = query.startAfter(Timestamp.fromMillis(boundary.millis), boundary.docId);
  }

  // Read one extra row: its presence is has_more, its absence is the last page.
  const snap = await query.limit(pageSize + 1).get();
  const docs = snap.docs ?? [];
  const page = docs.slice(0, pageSize);
  const hasMore = docs.length > pageSize;
  const last = page[page.length - 1];

  return {
    items: page.map(project),
    has_more: hasMore,
    next_cursor:
      hasMore && last ? encodeCursor(last, last.data()?.created_at) : null,
  };
}

async function listUsersPage({ limit, cursor } = {}) {
  return listPage({
    collection: 'users',
    limit,
    cursor,
    project: (doc) => doc.data(),
  });
}

async function listClassesPage({ limit, cursor } = {}) {
  return listPage({
    collection: 'classes',
    limit,
    cursor,
    project: (doc) => doc.data(),
  });
}

function projectTeacher(doc) {
  const data = doc.data() ?? {};
  return {
    uid: data.uid ?? doc.id,
    email: data.email ?? null,
    name: data.name ?? null,
    permissions: sanitizePermissions(data.permissions),
  };
}

async function listTeachersPage({ limit, cursor } = {}) {
  return listPage({
    collection: 'users',
    limit,
    cursor,
    teacherOnly: true,
    project: projectTeacher,
  });
}

module.exports = {
  listUsersPage,
  listClassesPage,
  listTeachersPage,
  DEFAULT_LIMIT,
  MAX_LIMIT,
};
