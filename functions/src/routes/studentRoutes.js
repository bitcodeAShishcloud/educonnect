'use strict';

// Student route group. Mounted role-relative at /student on the shared app
// with requireRole(['student']) applied BEFORE this router, so a student-only
// route cannot forget its guard. The `api` function name supplies the public
// /api prefix: GET /student/exams/:examId => /api/student/exams/:examId (D-01).
//
// Identity is read only from req.user (verified token); no body field can
// establish enrollment, role, or timing.

const express = require('express');
const { getExamForStudent } = require('../services/examService');

function createStudentRouter() {
  const router = express.Router();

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
