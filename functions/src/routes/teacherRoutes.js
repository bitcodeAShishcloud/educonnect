'use strict';

// Teacher route group. Mounted role-relative at /teacher on the shared app
// with requireRole(['teacher', 'admin']) applied BEFORE this router, so a new
// handler cannot forget the role guard. The `api` function name supplies the
// public /api prefix: POST /teacher/meetings => /api/teacher/meetings (D-01).
//
// Identity is read only from req.user (verified token). Class ownership is
// enforced inside meetingService, never from a body-supplied teacher id.

const express = require('express');
const { createMeeting } = require('../services/meetingService');

function createTeacherRouter() {
  const router = express.Router();

  // POST /api/teacher/meetings — server generates the unguessable room name.
  router.post('/meetings', async (req, res, next) => {
    try {
      const meeting = await createMeeting(req.user.uid, req.body ?? {});
      res.status(200).json(meeting);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createTeacherRouter };
