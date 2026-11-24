'use strict';

// Admin route group. It is mounted role-relative at /admin on the shared
// Express app with requireRole(['admin']) applied BEFORE this router, so every
// handler here inherits the guard structurally (T-02-17) — a new route cannot
// accidentally omit its role check. The `api` onRequest function name supplies
// the public /api prefix, so the locked public URL is /api/admin/* (D-01).
//
// Identity and role come ONLY from req.user (verified token). A body `role` is
// the TARGET's new role under an admin-only write; it is never an authority
// source for the caller (T-02-17 / T-02-18).

const express = require('express');
const { ApiError, ALLOWED_ROLES } = require('../middleware');
const { setRole } = require('../services/claimsService');
const {
  createAuthUser,
  createUserDocument,
} = require('../services/firestoreService');

function createAdminRouter() {
  const router = express.Router();

  // POST /api/admin/users — create an Auth user, delegate the target-role
  // claim to the merge-safe claims service, then persist the locked schema.
  router.post('/users', async (req, res, next) => {
    try {
      const { email, role } = req.body ?? {};

      if (typeof email !== 'string' || email.length === 0) {
        throw new ApiError('INVALID_EMAIL', 422, 'email is required');
      }
      if (!ALLOWED_ROLES.includes(role)) {
        throw new ApiError(
          'INVALID_ROLE',
          422,
          `invalid role '${role}'; allowed roles: ${ALLOWED_ROLES.join(', ')}`
        );
      }

      // All Admin SDK access lives in the services; the handler stays thin.
      const userRecord = await createAuthUser(email);
      const uid = userRecord.uid;
      // setRole validates the role again and merges existing claims (D-05).
      const claim = await setRole(uid, role);
      await createUserDocument(uid, email, role);

      res.status(200).json({ ...claim, email });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createAdminRouter };
