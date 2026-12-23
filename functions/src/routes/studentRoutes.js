'use strict';

// Student route group. Mounted role-relative at /student on the shared app
// with requireRole(['student']) applied BEFORE this router, so a student-only
// route cannot forget its guard. The `api` function name supplies the public
// /api prefix: GET /student/exams/:examId => /api/student/exams/:examId (D-01).
//
// Identity is read only from req.user (verified token); no body field can
// establish enrollment, role, or timing.

const express = require('express');
const { getExamForStudent, listStudentExams } = require('../services/examService');
const { listStudentMeetings } = require('../services/meetingService');
const { getOrLoad } = require('../services/cacheService');

function createStudentRouter() {
  const router = express.Router();

  // GET /api/student/meetings — room-name-free metadata for meetings in classes
  // the verified uid is enrolled in. The room secret is only released by the
  // authorized /api/meetings/:id/join route (CR-02/WR-03). Cache-aside is
  // scoped to the verified uid and only after the mount role guard.
  router.get('/meetings', async (req, res, next) => {
    try {
      const meetings = await getOrLoad({
        namespace: 'student-meetings',
        scope: req.user.uid,
        route: 'student.meetings',
        loader: () => listStudentMeetings(req.user.uid),
      });
      res.status(200).json(meetings);
    } catch (err) {
      next(err);
    }
  });

  // GET /api/student/exams — metadata-only list of published exams for classes
  // the verified uid is enrolled in (G8). Identity comes only from req.user.
  router.get('/exams', async (req, res, next) => {
    try {
      const exams = await getOrLoad({
        namespace: 'student-exams',
        scope: req.user.uid,
        route: 'student.exams',
        loader: () => listStudentExams(req.user.uid),
      });
      res.status(200).json(exams);
    } catch (err) {
      next(err);
    }
  });

  // GET /api/student/exams/:examId — sanitized projection only, gated by
  // enrollment and server time in examService.
  router.get('/exams/:examId', async (req, res, next) => {
    try {
      const exam = await getExamForStudent(req.user.uid, req.params.examId);
      res.status(200).json(exam);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createStudentRouter };
