'use strict';

// Read-only teacher/admin class roster projection (Phase 15, CACHE-02).
//
// The /teacher mount guard already restricts callers to teacher/admin; this
// function still enforces the actor shape from the verified token and never
// trusts a body or query parameter. Projections are built field-by-field so
// no extra class document field can cross the API boundary, and ordering is
// deterministic by class_id for a stable cached payload.

const { ApiError } = require('../middleware');
const { db } = require('./firestoreService');

const PROJECTED_FIELDS = Object.freeze([
  'class_id',
  'batch_name',
  'teacher_id',
  'student_ids',
  'archived_at',
]);

function projectTeacherClass(klass) {
  const source = klass && typeof klass === 'object' ? klass : {};
  return {
    class_id: source.class_id ?? null,
    batch_name: source.batch_name ?? null,
    teacher_id: source.teacher_id ?? null,
    student_ids: Array.isArray(source.student_ids) ? [...source.student_ids] : [],
    archived_at: source.archived_at ?? null,
  };
}

async function listTeacherClasses(actor) {
  const isAdmin = Boolean(actor && actor.role === 'admin');
  if (!isAdmin && (!actor || actor.role !== 'teacher' || !actor.uid)) {
    throw new ApiError('FORBIDDEN', 403, 'only teachers and admins may list classes');
  }

  const firestore = db();
  let query = firestore.collection('classes');
  if (!isAdmin) {
    query = query.where('teacher_id', '==', actor.uid);
  }
  const snap = await query.get();
  const classes = (snap.docs ?? []).map((doc) => projectTeacherClass(doc.data()));
  classes.sort((a, b) => {
    const left = a.class_id === null ? '' : String(a.class_id);
    const right = b.class_id === null ? '' : String(b.class_id);
    return left.localeCompare(right);
  });
  return classes;
}

module.exports = {
  listTeacherClasses,
  projectTeacherClass,
  PROJECTED_FIELDS,
};
