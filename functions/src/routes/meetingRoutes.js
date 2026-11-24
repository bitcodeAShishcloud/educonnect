'use strict';

// Meetings route group: per-route role + class-membership checks. It is
// mounted at /meetings on the shared app, which already ran authenticate().
// The `api` function name supplies the public /api prefix, so
// GET /meetings/:meetingId/join => /api/meetings/:meetingId/join (D-01).
//
// This router deliberately has NO mount-time requireRole: both teachers and
// students are legitimate callers, and the correct authorization is per-class.
// getJoinInfo reads the role from req.user (the verified token) and enforces
// teacher ownership or student membership inside the service.

const express = require('express');
const { getJoinInfo } = require('../services/meetingService');

function createMeetingRouter() {
  const router = express.Router();

  router.get('/:meetingId/join', async (req, res, next) => {
    try {
      const user = req.user ?? {};
      const info = await getJoinInfo(user.uid, req.params.meetingId, user.role);
      res.status(200).json(info);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createMeetingRouter };
