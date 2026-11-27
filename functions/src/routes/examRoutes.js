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
const { submitExam, saveDraft } = require('../services/examService');

function createExamRouter() {
  const router = express.Router();

  // POST /api/exams/draft — server-written autosave (D-01). Only examId and
  // answers are forwarded; identity comes from the verified token. No marks,
  // role, timestamp or answer key from the body can reach the draft.
  router.post('/draft', async (req, res, next) => {
    try {
      const body = req.body ?? {};
      const examId = body.examId ?? body.exam_id;
      const saved = await saveDraft(req.user.uid, examId, body.answers);
      res.status(200).json({ ...saved, saved: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/submit', async (req, res, next) => {
    try {
      const body = req.body ?? {};
      const examId = body.examId ?? body.exam_id;
      // autoSubmitted is a non-authoritative hint; the service copies it only
      // after the server window check and it never changes marks or the deadline.
      const result = await submitExam(
        req.user.uid,
        examId,
        body.answers,
        body.autoSubmitted === true
      );
      // A duplicate is an idempotent replay of the saved grade, not a 409 (D-09).
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createExamRouter };
