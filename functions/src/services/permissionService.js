'use strict';

// The only writer of `users.permissions`. The admin route is the only caller;
// the field is server-owned (never in MUTABLE_USER_FIELDS and never in the
// owner update rule), so a teacher can never grant themselves a flag.
//
// The permission write and its audit entry share one Firestore transaction:
// the callback may be retried on contention but commits exactly once, so a
// retry cannot duplicate the audit row.

const { FieldValue } = require('firebase-admin/firestore');
const { ApiError } = require('../middleware');
const { db } = require('./firestoreService');
const { isPermissionKey } = require('../constants/permissions');
const { AUDIT_ACTIONS } = require('../constants/auditActions');
const { buildEntry, recordWithin } = require('./auditService');

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function validatePatch(patch) {
  if (!isPlainObject(patch)) {
    throw new ApiError(
      'INVALID_PERMISSION',
      422,
      'permissions must be an object of boolean flags'
    );
  }
  const keys = Object.keys(patch);
  if (keys.length === 0) {
    throw new ApiError('EMPTY_UPDATE', 422, 'no permission fields supplied');
  }
  for (const key of keys) {
    if (!isPermissionKey(key)) {
      throw new ApiError('INVALID_PERMISSION', 422, `unknown permission '${key}'`);
    }
    if (typeof patch[key] !== 'boolean') {
      throw new ApiError('INVALID_PERMISSION', 422, `permission '${key}' must be a boolean`);
    }
  }
  return keys;
}

async function setPermissions(actor, targetUid, patch) {
  // Validate before touching Firestore: a rejected patch writes nothing.
  const keys = validatePatch(patch);
  if (!actor || typeof actor.uid !== 'string' || actor.uid.length === 0) {
    throw new Error('setPermissions requires the caller context');
  }

  const firestore = db();
  return firestore.runTransaction(async (transaction) => {
    const ref = firestore.collection('users').doc(targetUid);
    const snap = await transaction.get(ref);
    if (!snap.exists) {
      throw new ApiError('NOT_FOUND', 404, 'user not found');
    }
    const user = snap.data() ?? {};
    // Only teachers carry permissions: no grant-to-student "for later".
    if (user.role !== 'teacher') {
      throw new ApiError('INVALID_TEACHER_ID', 422, 'target is not a teacher');
    }

    const before = isPlainObject(user.permissions) ? user.permissions : {};
    const after = { ...before, ...patch };

    // Only changed keys are recorded; `from` is normalized to the
    // default-deny boolean so a non-boolean stored value can never leak into
    // the summary.
    const changed = {};
    for (const key of keys) {
      if (before[key] !== after[key]) {
        changed[key] = { from: before[key] === true, to: after[key] };
      }
    }

    transaction.update(ref, {
      permissions: after,
      permissions_updated_at: FieldValue.serverTimestamp(),
      permissions_updated_by: actor.uid,
    });
    recordWithin(
      transaction,
      firestore,
      buildEntry({
        actor,
        action: AUDIT_ACTIONS.PERMISSION_UPDATE,
        targetType: 'user',
        targetId: targetUid,
        summary: { changed },
        outcome: 'success',
      })
    );

    return after;
  });
}

module.exports = { setPermissions };
