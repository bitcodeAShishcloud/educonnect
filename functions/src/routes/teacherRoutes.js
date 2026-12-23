'use strict';

// Teacher route group. Mounted role-relative at /teacher on the shared app
// with requireRole(['teacher', 'admin']) applied BEFORE this router, so a new
// handler cannot forget the role guard. The `api` function name supplies the
// public /api prefix: POST /teacher/meetings => /api/teacher/meetings (D-01).
//
// Identity is read only from req.user (verified token). Class ownership is
// enforced inside meetingService, never from a body-supplied teacher id.

const express = require('express');
const { requirePermission, resolveActionContext } = require('../middleware');
const { createMeeting, setStatus, listTeacherMeetings } = require('../services/meetingService');
const { listTeacherClasses } = require('../services/classReadService');
const {
  createExam,
  publishExam,
  listSubmissions,
  listTeacherExams,
} = require('../services/examService');
const { getOrLoad } = require('../services/cacheService');

function createTeacherRouter() {
  const router = express.Router();

  // GET /api/teacher/classes — bare-array roster projection for the teacher's
  // own classes, or every class for an admin scope. Mount guards already
  // enforce teacher/admin; the loader filters from the verified actor only.
  router.get('/classes', async (req, res, next) => {
    try {
      const classes = await getOrLoad({
        namespace: 'teacher-classes',
        scope: req.user.role === 'admin' ? 'admin' : req.user.uid,
        route: 'teacher.classes',
        loader: () => listTeacherClasses(req.user),
      });
      res.status(200).json(classes);
    } catch (err) {
      next(err);
    }
  });

  // GET /api/teacher/meetings — room-name-free metadata for the teacher's
  // meetings. Raw /meetings reads are denied by firestore.rules (CR-02/WR-03).
  router.get('/meetings', async (req, res, next) => {
    try {
      res.status(200).json(await listTeacherMeetings(req.user));
    } catch (err) {
      next(err);
    }
  });

  // POST /api/teacher/meetings — server generates the unguessable room name.
  // Gated by the per-teacher scheduleClasses permission (admin bypass).
  // The self-context keeps the teacher's own behavior unchanged; an admin
  // mutation without an on-behalf target is deliberately 422 INVALID_TEACHER_ID
  // because the admin surface is /admin/on-behalf (admin reads stay unchanged).
  router.post('/meetings', requirePermission('scheduleClasses'), async (req, res, next) => {
    try {
      const ctx = await resolveActionContext(req, null);
      const meeting = await createMeeting(ctx, req.body ?? {});
      res.status(200).json(meeting);
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/teacher/meetings/:meetingId/status — only the locked statuses
  // are accepted. The self-context keeps teacher behavior unchanged; an admin
  // mutation without an on-behalf target is deliberately 422 INVALID_TEACHER_ID
  // (the admin surface is /admin/on-behalf) while admin reads stay unchanged.
  // Starting (ongoing) is gated by scheduleClasses; ending is never gated so a
  // revoked teacher can always end a live class.
  router.patch(
    '/meetings/:meetingId/status',
    (req, res, next) => {
      if (req.body?.status !== 'ongoing') return next();
      return requirePermission('scheduleClasses')(req, res, next);
    },
    async (req, res, next) => {
      try {
        const status = req.body?.status;
        const ctx = await resolveActionContext(req, null);
        const result = await setStatus(req.params.meetingId, status, undefined, ctx);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/teacher/exams — metadata-only reload after a restart. Additive
  // route inside this router so the mount-time requireRole guard applies; the
  // projection and ownership filter live in examService (D-06, T-04-14).
  router.get('/exams', async (req, res, next) => {
    try {
      res.status(200).json(await listTeacherExams(req.user));
    } catch (err) {
      next(err);
    }
  });

  // POST /api/teacher/exams — create a draft with the full server-held
  // question set (including correct_option_index). Ownership of the class is
  // checked in examService from the action context, never from a body field.
  // Gated by the per-teacher createExams permission. The self-context keeps
  // the teacher's own behavior unchanged; an admin calling this teacher route
  // without an on-behalf target is deliberately 422 INVALID_TEACHER_ID (the
  // admin surface is /admin/on-behalf) while admin reads stay unchanged.
  router.post('/exams', requirePermission('createExams'), async (req, res, next) => {
    try {
      const ctx = await resolveActionContext(req, null);
      const exam = await createExam(ctx, req.body ?? {});
      res.status(200).json(exam);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/teacher/exams/:examId/publish — commit status, then push an
  // answer-free notification to the class through the injected notifier.
  // Gated by the per-teacher createExams permission. The self-context keeps
  // teacher behavior unchanged; an admin mutation without an on-behalf target
  // is deliberately 422 INVALID_TEACHER_ID (admin surface: /admin/on-behalf).
  router.post(
    '/exams/:examId/publish',
    requirePermission('createExams'),
    async (req, res, next) => {
      try {
        const ctx = await resolveActionContext(req, null);
        const result = await publishExam(req.params.examId, undefined, ctx);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/teacher/exams/:examId/submissions — teacher/admin only (mount
  // guard) and ownership-scoped in the service. Students are rejected with 403.
  router.get('/exams/:examId/submissions', async (req, res, next) => {
    try {
      const submissions = await listSubmissions(req.params.examId, req.user);
      res.status(200).json(submissions);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createTeacherRouter };
