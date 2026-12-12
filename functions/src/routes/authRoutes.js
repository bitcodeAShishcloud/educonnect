'use strict';

// Auth route group. Internal paths are role-relative; the onRequest function
// named `api` supplies the public `/api` prefix (D-01):
//   GET  /api/auth/me     → /auth/me
//   POST /api/auth/claims → /auth/claims
// The caller's identity/role comes only from req.user (verified token). The
// body role is the TARGET of an admin-only write, never an authority source.

const express = require('express');
const { requireRole, authorizePrivileged, sanitizePermissions, ApiError } = require('../middleware');
const { setRole } = require('../services/claimsService');
const { getDocument } = require('../services/firestoreService');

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

  router.post(
    '/auth/claims',
    requireRole(['admin']),
    authorizePrivileged,
    async (req, res, next) => {
    try {
      const { uid, role } = req.body ?? {};
      if (typeof uid !== 'string' || uid.length === 0) {
        throw new ApiError('INVALID_UID', 422, 'uid must be a non-empty string');
      }
      if (typeof role !== 'string' || role.length === 0) {
        throw new ApiError('INVALID_ROLE', 422, 'role is required');
      }

      const result = await setRole(uid, role);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createAuthRouter };
