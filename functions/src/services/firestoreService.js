'use strict';

// Shared Admin SDK access for privileged writes. Every handle is resolved
// lazily through the config accessor from Plan 02-01 (modular firebase-admin
// 14 subpaths only — never a legacy root-namespace Firestore accessor).
// Keeping every Admin SDK call in this one injectable service lets the route
// handlers stay thin and lets the unit tests drive a fake Firestore double
// with no network or credentials.

const { getAuth, getFirestore } = require('../config/firebase');
const { FieldValue } = require('firebase-admin/firestore');
const { ApiError } = require('../middleware');

// Injectable only for unit tests; production always resolves lazily.
let firestoreProvider = () => getFirestore();

function __setFirestoreProvider(provider) {
  firestoreProvider = provider;
}

function __resetFirestoreProvider() {
  firestoreProvider = () => getFirestore();
}

function db() {
  return firestoreProvider();
}

// --- Auth (Admin SDK) -----------------------------------------------------

// Injectable only for unit tests; production always resolves lazily through
// the config accessor.
let authProvider = () => getAuth();

function __setAuthProvider(provider) {
  authProvider = provider;
}

function __resetAuthProvider() {
  authProvider = () => getAuth();
}

async function createAuthUser(email, name) {
  // Admin creates the Auth account; no client-supplied uid/role is honoured.
  // An optional operator-entered display name is mirrored to Auth (WR-08).
  return authProvider().createUser({
    email,
    ...(typeof name === 'string' && name.length > 0 ? { displayName: name } : {}),
  });
}

// Deleting a user must revoke the credential, not just the Firestore doc.
// `deleteUser` throws auth/user-not-found if the account is already gone; the
// caller treats that as a failure so deletion fails closed.
async function deleteAuthUser(uid) {
  await authProvider().deleteUser(uid);
}

// The Auth account is the sign-in identity, so an email patch must mirror to
// it before the Firestore copy is written (WR-04). An invalid/duplicate email
// throws here and leaves the Firestore doc untouched.
async function updateAuthUser(uid, fields) {
  await authProvider().updateUser(uid, fields);
}

// --- Firestore document helpers (all document-level, no collection scans) --

async function createDocument(collection, docId, data) {
  await db().collection(collection).doc(docId).set(data);
  return data;
}

async function getDocument(collection, docId) {
  const snap = await db().collection(collection).doc(docId).get();
  return snap.exists ? snap.data() : null;
}

async function listDocuments(collection) {
  // Ordered where ordering is implied (assumption A-PLAT-03-ORDER).
  const snap = await db().collection(collection).orderBy('created_at', 'desc').get();
  return snap.docs.map((doc) => doc.data());
}

async function updateDocument(collection, docId, patch) {
  await db().collection(collection).doc(docId).update(patch);
}

async function deleteDocument(collection, docId) {
  await db().collection(collection).doc(docId).delete();
}

// Bounded count via the Firestore aggregation API: the server counts without
// streaming document snapshots to the client, so there is no unbounded fan-out
// (T-02-19). Verified against the bundled Firestore emulator (demo project).
async function countCollection(collection) {
  const snap = await db().collection(collection).count().get();
  return snap.data().count;
}

// The admin set as a plain query so a transaction can read it with
// `tx.get(adminRoleQuery())`: aggregation count() is not a transaction read
// (A-06), and a shared helper keeps the query shape in one place (06-02).
function adminRoleQuery() {
  return db().collection('users').where('role', '==', 'admin');
}

// --- Domain-specific schema writers --------------------------------------

function buildUserDoc(uid, email, role, name) {
  // Exact locked users schema (PROJECT.md) plus server time — never client time.
  const doc = {
    uid,
    email,
    role,
    fcm_tokens: [],
    assigned_products: [],
    created_at: FieldValue.serverTimestamp(),
  };
  // The field is additive and only present when supplied, so existing docs and
  // the locked-schema shape stay unchanged (WR-08).
  if (typeof name === 'string' && name.length > 0) doc.name = name;
  return doc;
}

async function createUserDocument(uid, email, role, name) {
  return createDocument('users', uid, buildUserDoc(uid, email, role, name));
}

function buildClassDoc(classId, batchName, teacherId, studentIds) {
  // Exact locked classes schema (PROJECT.md) plus server time.
  return {
    class_id: classId,
    batch_name: batchName,
    teacher_id: teacherId,
    student_ids: studentIds,
    created_at: FieldValue.serverTimestamp(),
  };
}

async function createClassDocument(classId, batchName, teacherId, studentIds) {
  return createDocument('classes', classId, buildClassDoc(classId, batchName, teacherId, studentIds));
}

// --- Class assignment helpers (04-03, A-02/A-03, T-04-07) ------------------

async function listClasses() {
  return listDocuments('classes');
}

async function getClass(classId) {
  return getDocument('classes', classId);
}

async function deleteClass(classId) {
  return deleteDocument('classes', classId);
}

// Membership is merged, never replaced, inside a transaction. Firestore
// re-runs the callback on contention, so each attempt re-reads the current
// document: a student committed by a concurrent writer survives our write
// (A-03). `created_at` is carried over from the stored doc — client time is
// never accepted (D-06). An optional prebuilt audit entry is written in the
// same transaction, after the update, so the mutation and its audit row are
// exactly-once under retry (06-02).
async function patchClassInTransaction(classId, patch, auditEntry) {
  const firestore = db();
  return firestore.runTransaction(async (transaction) => {
    const ref = firestore.collection('classes').doc(classId);
    const snap = await transaction.get(ref);
    if (!snap.exists) {
      throw new ApiError('NOT_FOUND', 404, 'class not found');
    }
    const current = snap.data() ?? {};
    const merged = { ...current };

    if (Object.prototype.hasOwnProperty.call(patch, 'batch_name')) {
      merged.batch_name = patch.batch_name;
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'teacher_id')) {
      merged.teacher_id = patch.teacher_id;
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'student_ids')) {
      const existing = Array.isArray(current.student_ids) ? current.student_ids : [];
      merged.student_ids = [...new Set([...existing, ...patch.student_ids])];
    }

    transaction.update(ref, merged);
    if (auditEntry) {
      // Lazy require: auditService imports this module, so a load-time require
      // here would be a partial-export cycle.
      const { recordWithin } = require('./auditService');
      recordWithin(transaction, firestore, auditEntry);
    }
    return merged;
  });
}

module.exports = {
  db,
  createAuthUser,
  deleteAuthUser,
  updateAuthUser,
  createDocument,
  getDocument,
  listDocuments,
  updateDocument,
  deleteDocument,
  countCollection,
  adminRoleQuery,
  buildUserDoc,
  createUserDocument,
  buildClassDoc,
  createClassDocument,
  listClasses,
  getClass,
  deleteClass,
  patchClassInTransaction,
  __setFirestoreProvider,
  __resetFirestoreProvider,
  __setAuthProvider,
  __resetAuthProvider,
};
