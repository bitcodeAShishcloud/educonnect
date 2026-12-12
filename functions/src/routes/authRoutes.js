'use strict';

// Auth route group. Internal paths are role-relative; the onRequest function
// named `api` supplies the public `/api` prefix (D-01):
//   GET  /api/auth/me     → /auth/me
//   POST /api/auth/claims → /auth/claims
// The caller's identity/role comes only from req.user (verified token). The
// body role is the TARGET of an admin-only write, never an authority source.

const express = require('express');
const { FieldValue } = require('firebase-admin/firestore');
const {
  requireRole,
  authorizePrivileged,
  sanitizePermissions,
  ApiError,
  ALLOWED_ROLES,
} = require('../middleware');
const { setRole } = require('../services/claimsService');
const { getDocument, db, adminRoleQuery } = require('../services/firestoreService');
const { buildEntry, recordWithin, record } = require('../services/auditService');
const { AUDIT_ACTIONS } = require('../constants/auditActions');

function callerOf(req) {
  return req.caller ?? {
    uid: req.user.uid,
    role: req.user.role,
    email: null,
    permissions: {},
  };
}

function createAuthRouter() {
  const router = express.Router();

  // A read, not a privileged action: it must still answer when the document
  // role diverges from the token (the client needs the fresh state to recover),
  // so it never raises TOKEN_STALE. Only the fixed projection is returned.
  router.get('/auth/me', requireRole(['admin', 'teacher', 'student']), async (req, res, next) => {
    try {
      const doc = await getDocument('users', req.user.uid);
      res.status(200).json({
        uid: req.user.uid,
        role: req.user.role,
        permissions: sanitizePermissions(doc?.permissions),
      });
    } catch (err) {
      next(err);
    }
  });

  // The role document and the role claim must converge. The Firestore write and
  // its audit entry commit in one transaction BEFORE the claim is written, so a
  // claim failure leaves a document/claim mismatch that surfaces as
  // TOKEN_STALE until the change is retried idempotently (never a permanent
  // lockout, because the document now carries the new role).
  router.post(
    '/auth/claims',
    requireRole(['admin']),
    authorizePrivileged,
    async (req, res, next) => {
      const { uid, role } = req.body ?? {};
      let attemptedFrom = null;
      try {
        if (typeof uid !== 'string' || uid.length === 0) {
          throw new ApiError('INVALID_UID', 422, 'uid must be a non-empty string');
        }
        if (typeof role !== 'string' || role.length === 0) {
          throw new ApiError('INVALID_ROLE', 422, 'role is required');
        }
        // Validate BEFORE the transaction: an invalid role must never be
        // committed to the user document (the token would then be stale
        // forever) and must never be audited as a successful role change.
        // setRole validates again as defense in depth.
        if (!ALLOWED_ROLES.includes(role)) {
          throw new ApiError(
            'INVALID_ROLE',
            422,
            `invalid role '${role}'; allowed roles: ${ALLOWED_ROLES.join(', ')}`
          );
        }

        const actor = callerOf(req);
        const firestore = db();
        await firestore.runTransaction(async (transaction) => {
          const ref = firestore.collection('users').doc(uid);
          const snap = await transaction.get(ref);
          if (!snap.exists) {
            throw new ApiError('NOT_FOUND', 404, 'user not found');
          }
          const user = snap.data() ?? {};
          const from = user.role ?? null;
          attemptedFrom = from;

          if (from === 'admin' && role !== 'admin') {
            // count() is not a transaction read (A-06): read the admin set.
            const admins = await transaction.get(adminRoleQuery());
            if ((admins.docs ?? []).length <= 1) {
              throw new ApiError('LAST_ADMIN', 409, 'cannot remove the last admin');
            }
          }

          const update = { role };
          // A teacher's permissions are meaningless on another role: clear
          // them in the same transaction. A change TO teacher preserves the map.
          if (from === 'teacher' && role !== 'teacher') {
            update.permissions = FieldValue.delete();
          }
          transaction.update(ref, update);
          recordWithin(
            transaction,
            firestore,
            buildEntry({
              actor,
              action: AUDIT_ACTIONS.ROLE_CHANGE,
              targetType: 'user',
              targetId: uid,
              summary: { from, to: role },
              outcome: 'success',
            })
          );
        });

        // Only after the document transaction resolves.
        const result = await setRole(uid, role);
        res.status(200).json(result);
      } catch (err) {
        // A refused last-admin action audits best-effort: an audit failure can
        // never replace the typed 409 (A-15).
        if (err instanceof ApiError && err.code === 'LAST_ADMIN') {
          try {
            await record(
              buildEntry({
                actor: callerOf(req),
                action: AUDIT_ACTIONS.ROLE_CHANGE,
                targetType: 'user',
                targetId: uid,
                summary: { from: attemptedFrom, to: role },
                outcome: 'failure',
              })
            );
          } catch (_auditError) {
            // best-effort only
          }
        }
        next(err);
      }
    }
  );

  return router;
}

module.exports = { createAuthRouter };
