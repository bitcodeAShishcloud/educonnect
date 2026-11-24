'use strict';

// Auth route group. Internal paths are role-relative; the onRequest function
// named `api` supplies the public `/api` prefix (D-01):
//   GET  /api/auth/me     → /auth/me
//   POST /api/auth/claims → /auth/claims
// The caller's identity/role comes only from req.user (verified token). The
// body role is the TARGET of an admin-only write, never an authority source.

const express = require('express');
const { requireRole, ApiError } = require('../middleware');
const { setRole } = require('../services/claimsService');

function createAuthRouter() {
  const router = express.Router();

  router.get('/auth/me', requireRole(['admin', 'teacher', 'student']), (req, res) => {
    res.status(200).json({ uid: req.user.uid, role: req.user.role });
  });

  router.post('/auth/claims', requireRole(['admin']), async (req, res, next) => {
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
