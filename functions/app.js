'use strict';

// Single Express assembly for the one Gen 2 onRequest(app) deployment.
// Later phase plans mount their routers here so they inherit authenticate()
// and the error envelope structurally instead of duplicating middleware.

const express = require('express');
const cors = require('cors');

const { authenticate, requireRole, authorizePrivileged, errorHandler } = require('./src/middleware');
const { createAuthRouter } = require('./src/routes/authRoutes');
const { createAdminRouter } = require('./src/routes/adminRoutes');
const { createTeacherRouter } = require('./src/routes/teacherRoutes');
const { createStudentRouter } = require('./src/routes/studentRoutes');
const { createExamRouter } = require('./src/routes/examRoutes');
const { createMeetingRouter } = require('./src/routes/meetingRoutes');
const { createAnnouncementRouter } = require('./src/routes/announcementRoutes');

function createApp(options = {}) {
  const { stripApiPrefix = false } = options;
  const app = express();

  // Plain-server hosts (Altare App Hosting) have no function-name prefix, so
  // callers built for the Gen 2 /api/* URLs need the prefix removed before
  // routing. The default (Cloud Function) path keeps requiresApiPrefix=false
  // semantics: onRequest already supplies /api, nothing is stripped.
  if (stripApiPrefix) {
    app.use((req, _res, next) => {
      if (req.url === '/api') {
        req.url = '/';
      } else if (req.url.startsWith('/api/')) {
        req.url = req.url.slice(4);
      }
      next();
    });
  }

  // Health check for deployment platforms (Altare App Hosting / Cloud Run).
  // Mounted before authenticate so probes need no token; returns only a
  // liveness flag — no project, version or credential detail leaks.
  app.get('/health', (req, res) => {
    res.status(200).json({ ok: true });
  });

  app.use(cors({ origin: true }));
  app.use(express.json());
  app.use(authenticate);

  // The function is named `api`, so onRequest(app) already supplies the
  // public `/api` prefix. Internal paths are role-relative (`/auth/...`);
  // the public URL is therefore `/api/auth/me` (D-01), not a doubled `/api`.
  // Later plans mount their routers here and inherit this chain automatically.
  app.use(createAuthRouter());

  // Admin group: the role guard is applied at mount time, before any admin
  // handler, so no route in this group can forget it (T-02-17). The public URL
  // is /api/admin/* because `api` is the function name; the internal mount is
  // role-relative /admin to avoid a doubled /api (the 02-01 proven pattern).
  app.use('/admin', requireRole(['admin']), authorizePrivileged, createAdminRouter());

  // Teacher group: teacher or admin only. The public URL is
  // /api/teacher/meetings because `api` is the function name; the internal
  // mount is role-relative /teacher to avoid a doubled /api (D-01, 02-01
  // proven pattern). Class ownership is checked in meetingService.
  app.use(
    '/teacher',
    requireRole(['teacher', 'admin']),
    authorizePrivileged,
    createTeacherRouter()
  );

  // Student group: students only. The public URL is
  // /api/student/exams/:examId because `api` is the function name; the internal
  // mount is role-relative /student (D-01). getExamForStudent enforces class
  // enrollment and the server-time window from the verified token (T-02-16).
  app.use('/student', requireRole(['student']), createStudentRouter());

  // Exam submission group: students only. POST /api/exams/submit is a locked
  // public URL (D-01). submitExam owns the window check, grading and the
  // idempotent per-student write; the request body supplies no authority.
  app.use('/exams', requireRole(['student']), createExamRouter());

  // Meetings group: no mount-time role guard — both teachers and students are
  // legitimate callers, so meetingService.getJoinInfo performs the per-class
  // ownership / student_ids membership check from the verified token (T-02-11).
  app.use('/meetings', createMeetingRouter());

  // Announcements group: no mount-time role guard. Any authenticated caller may
  // manage their own topic subscription; authorizePrivileged supplies the fresh
  // role used to refuse an admin subscribe (A-10-05). The admin send/estimate/
  // history routes remain behind the /admin mount above.
  app.use('/announcements', authorizePrivileged, createAnnouncementRouter());

  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
