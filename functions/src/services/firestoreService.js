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
const {
  invalidateForUsers,
  invalidateTeacherClasses,
  invalidateAllClassAdminCache,
  invalidateUserCaches,
  invalidateDashboard,
} = require('./cacheService');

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

// The Auth record for a signed-in uid (email, emailVerified, providerData,
// displayName). The raw record stays server-side: routes project only the
// fields they need. An unknown uid surfaces the Admin SDK's
// `auth/user-not-found` error unchanged so callers can map it.
async function getAuthUser(uid) {
  return authProvider().getUser(uid);
}

// Exact email lookup for the admin create precheck. An unknown email is a
// normal miss (null); every other Auth failure propagates.
async function findAuthUserByEmail(email) {
  try {
    return await authProvider().getUserByEmail(email);
  } catch (err) {
    if (err?.code === 'auth/user-not-found') return null;
    throw err;
  }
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
  const created = await createDocument('users', uid, buildUserDoc(uid, email, role, name));
  await invalidateUserCaches(uid);
  await invalidateDashboard();
  return created;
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
  const created = await createDocument(
    'classes',
    classId,
    buildClassDoc(classId, batchName, teacherId, studentIds)
  );
  await invalidateTeacherClasses([teacherId]);
  await invalidateAllClassAdminCache();
  return created;
}

// --- Class assignment helpers (04-03, A-02/A-03, T-04-07) ------------------

async function listClasses() {
  return listDocuments('classes');
}

async function getClass(classId) {
  return getDocument('classes', classId);
}

// No bare deleteClass: classes are archived (classService.archiveClass), never
// hard-deleted, so results stay preserved ([Class delete], 09-02).

// Membership edits are explicit add/remove DELTAS computed against the fresh
// transaction read (09-01, CLAS-02) — never a client-sent final array, so two
// concurrent admins' adds both survive and the same add issued twice is
// idempotent (A-09-06). Firestore re-runs the callback on contention, so each
// attempt re-reads the current document (A-03). Only `batch_name`,
// `add_student_ids` and `remove_student_ids` may be patched: `teacher_id`
// changes exclusively through classService.reassignClass and a bare
// `student_ids` replace is refused. Added uids are validated against live
// users documents before any write (404 unknown, 422 wrong role); removing a
// non-member is a no-op for that uid and audit counts report only ids
// actually added/removed (A-09-03). Archived classes refuse edits (409).
// The transaction touches only the class document and its co-written audit
// entry — no meeting, exam, draft, attempt or submission is ever read for
// mutation or written, so a recorded attempt can never be corrupted.
const CLASS_PATCH_FIELDS = new Set(['batch_name', 'add_student_ids', 'remove_student_ids']);

function validateStudentDelta(value) {
  if (
    !Array.isArray(value) ||
    !value.every((id) => typeof id === 'string' && id.length > 0)
  ) {
    throw new ApiError(
      'INVALID_STUDENT_IDS',
      422,
      'add_student_ids/remove_student_ids must be arrays of UIDs'
    );
  }
  return [...new Set(value)];
}

// `auditEntry` is either a prebuilt entry or a factory receiving the
// transaction-computed `{ students_added, students_removed }` counts and
// returning the entry to co-write (the route uses the factory so the
// class.students summary reports actual changes, never requested ones).
async function patchClassInTransaction(classId, patch, auditEntry) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    throw new ApiError('INVALID_FIELD', 422, 'patch must be an object');
  }
  const keys = Object.keys(patch);
  const invalid = keys.filter((key) => !CLASS_PATCH_FIELDS.has(key));
  if (invalid.length > 0) {
    throw new ApiError('INVALID_FIELD', 422, `unknown field(s): ${invalid.join(', ')}`);
  }
  if (keys.length === 0) {
    throw new ApiError('EMPTY_UPDATE', 422, 'no updatable fields supplied');
  }
  const hasAdd = Object.prototype.hasOwnProperty.call(patch, 'add_student_ids');
  const hasRemove = Object.prototype.hasOwnProperty.call(patch, 'remove_student_ids');
  const adds = hasAdd ? validateStudentDelta(patch.add_student_ids) : [];
  const removes = hasRemove ? validateStudentDelta(patch.remove_student_ids) : [];
  if (adds.some((uid) => removes.includes(uid))) {
    throw new ApiError(
      'INVALID_STUDENT_IDS',
      422,
      'the same uid cannot be in both add_student_ids and remove_student_ids'
    );
  }

  const firestore = db();
  let affected = null;
  const result = await firestore.runTransaction(async (transaction) => {
    const ref = firestore.collection('classes').doc(classId);
    const snap = await transaction.get(ref);
    if (!snap.exists) {
      throw new ApiError('NOT_FOUND', 404, 'class not found');
    }
    const current = snap.data() ?? {};
    if (current.archived_at !== undefined && current.archived_at !== null) {
      throw new ApiError('CLASS_ARCHIVED', 409, 'class is archived');
    }

    // Every added uid is validated against its live users document before
    // any write (all transaction reads precede all writes).
    for (const uid of adds) {
      const userSnap = await transaction.get(firestore.collection('users').doc(uid));
      if (!userSnap.exists) {
        throw new ApiError('TARGET_NOT_FOUND', 404, 'target user not found');
      }
      if ((userSnap.data() ?? {}).role !== 'student') {
        throw new ApiError('INVALID_STUDENT_ID', 422, 'target is not a student');
      }
    }

    const existing = Array.isArray(current.student_ids) ? current.student_ids : [];
    const removeSet = new Set(removes);
    const afterRemoval = existing.filter((uid) => !removeSet.has(uid));
    const studentsRemoved = existing.length - afterRemoval.length;
    const mergedStudents = [...afterRemoval];
    let studentsAdded = 0;
    for (const uid of adds) {
      if (!mergedStudents.includes(uid)) {
        mergedStudents.push(uid);
        studentsAdded += 1;
      }
    }

    const updateFields = {};
    if (Object.prototype.hasOwnProperty.call(patch, 'batch_name')) {
      updateFields.batch_name = patch.batch_name;
    }
    if (hasAdd || hasRemove) {
      updateFields.student_ids = mergedStudents;
    }
    transaction.update(ref, updateFields);

    const entry =
      typeof auditEntry === 'function'
        ? auditEntry({ students_added: studentsAdded, students_removed: studentsRemoved })
        : auditEntry;
    if (entry) {
      // Lazy require: auditService imports this module, so a load-time require
      // here would be a partial-export cycle.
      const { recordWithin } = require('./auditService');
      recordWithin(transaction, firestore, entry);
    }
    affected = {
      teacherId: current.teacher_id ?? null,
      oldStudentIds: existing,
      newStudentIds: mergedStudents,
    };
    return { ...current, ...updateFields };
  });

  if (affected) {
    const allStudents = [
      ...new Set(
        [...affected.oldStudentIds, ...affected.newStudentIds].filter(
          (uid) => typeof uid === 'string' && uid.length > 0
        )
      ),
    ];
    await invalidateTeacherClasses([affected.teacherId]);
    await invalidateAllClassAdminCache();
    await invalidateForUsers(allStudents, ['student-exams', 'student-meetings']);
  }
  return result;
}

module.exports = {
  db,
  createAuthUser,
  deleteAuthUser,
  updateAuthUser,
  getAuthUser,
  findAuthUserByEmail,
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
  patchClassInTransaction,
  __setFirestoreProvider,
  __resetFirestoreProvider,
  __setAuthProvider,
  __resetAuthProvider,
};
