'use strict';

// Exam submission group. Mounted role-relative at /exams on the shared app
// with requireRole(['student']) applied BEFORE this router. The `api` function
// name supplies the public /api prefix:
//   POST /exams/submit => /api/exams/submit (D-01, locked).
//
// Only `examId` and `answers` are forwarded to the service. Any client-supplied
// timestamp, role, or score field is deliberately ignored (T-02-14/15): the
// body is never an authority source for identity, timing, or marks.

const express = require('express');
const { submitExam } = require('../services/examService');

function createExamRouter() {
  const router = express.Router();

  router.post('/submit', async (req, res, next) => {
    try {
      const body = req.body ?? {};
      const examId = body.examId ?? body.exam_id;
      const result = await submitExam(req.user.uid, examId, body.answers);
      // A duplicate is an idempotent replay of the saved grade, not a 409 (D-09).
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createExamRouter };
