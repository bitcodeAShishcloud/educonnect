'use strict';

// Single Express assembly for the one Gen 2 onRequest(app) deployment.
// Later phase plans mount their routers here so they inherit authenticate()
// and the error envelope structurally instead of duplicating middleware.
//
// The same assembly is also the plain-Node Altare origin (functions/server.js):
// when stripApiPrefix is true the /api prefix is removed before routing, and
// when staticDir is set the Express app serves the committed Flutter web bundle
// with an SPA fallback that never swallows /api paths.

const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');

const {
  authenticate,
  requireRole,
  authorizePrivileged,
  ApiError,
  errorHandler,
} = require('./src/middleware');
const { createAuthRouter } = require('./src/routes/authRoutes');
const { createAdminRouter } = require('./src/routes/adminRoutes');
const { createTeacherRouter } = require('./src/routes/teacherRoutes');
const { createStudentRouter } = require('./src/routes/studentRoutes');
const { createExamRouter } = require('./src/routes/examRoutes');
const { createMeetingRouter } = require('./src/routes/meetingRoutes');
const { createAnnouncementRouter } = require('./src/routes/announcementRoutes');

// Cache policy for the Flutter web bundle. Flutter's default web build does
// not content-hash assets (v2 PERF-01 owns --web-content-hash), so only
// content-hashed basenames may be immutable; everything else revalidates.
const REVALIDATE_FILES = new Set([
  'index.html',
  'main.dart.js',
  'flutter_bootstrap.js',
  'flutter_service_worker.js',
  'firebase-messaging-sw.js',
  'version.json',
  'manifest.json',
]);
const SERVICE_WORKERS = new Set(['flutter_service_worker.js', 'firebase-messaging-sw.js']);
const REVALIDATE_CACHE_CONTROL = 'public, max-age=0, must-revalidate';
const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
const HASHED_ASSET_RE = /[.-][0-9a-f]{8,}\.[a-z0-9]+$/i;

function setStaticHeaders(res, filePath) {
  const basename = path.basename(filePath);
  if (REVALIDATE_FILES.has(basename)) {
    res.setHeader('Cache-Control', REVALIDATE_CACHE_CONTROL);
  } else if (HASHED_ASSET_RE.test(basename)) {
    res.setHeader('Cache-Control', IMMUTABLE_CACHE_CONTROL);
  } else {
    res.setHeader('Cache-Control', REVALIDATE_CACHE_CONTROL);
  }
  // Root scope so the Flutter service worker and Firebase messaging worker can
  // control the whole origin. No COOP header is set: the Phase 13 Google
  // sign-in popup needs its opener.
  if (SERVICE_WORKERS.has(basename)) {
    res.setHeader('Service-Worker-Allowed', '/');
  }
}

function createApp(options = {}) {
  const { stripApiPrefix = false, staticDir = null } = options;
  const app = express();

  // Plain-server hosts (Altare App Hosting) have no function-name prefix, so
  // callers built for the Gen 2 /api/* URLs need the prefix removed before
  // routing. The default (Cloud Function) path keeps requiresApiPrefix=false
  // semantics: onRequest already supplies /api, nothing is stripped.
  if (stripApiPrefix) {
    app.use((req, _res, next) => {
      if (req.url === '/api' || req.url.startsWith('/api?')) {
        req.isApiRequest = true;
      } else if (req.url.startsWith('/api/')) {
        req.isApiRequest = true;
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

  if (stripApiPrefix) {
    // The API router only handles /api* requests (the middleware above marked
    // them). Everything else — static files, the SPA shell and non-API deep
    // links such as /student/exams/42 or /admin/users — leaves the router via
    // next('router') and never enters authenticate.
    const api = express.Router();
    api.use((req, _res, next) => (req.isApiRequest ? next() : next('router')));

    // Auth routes carry their own bearer-token gate. Non-/auth API requests
    // leave this sub-router untouched so they can reach their own API group.
    const authGroup = express.Router();
    authGroup.use((req, _res, next) =>
      req.path === '/auth' || req.path.startsWith('/auth/') ? next() : next('router')
    );
    authGroup.use(authenticate);
    authGroup.use(createAuthRouter());
    api.use(authGroup);

    // Every API group authenticates before its existing mount-time guards, so
    // a tokenless request to any /api/* route is still 401 while unmatched
    // /api* paths fall through to the JSON 404 guard below.
    api.use('/admin', authenticate, requireRole(['admin']), authorizePrivileged, createAdminRouter());
    api.use(
      '/teacher',
      authenticate,
      requireRole(['teacher', 'admin']),
      authorizePrivileged,
      createTeacherRouter()
    );
    api.use('/student', authenticate, requireRole(['student']), createStudentRouter());
    api.use('/exams', authenticate, requireRole(['student']), createExamRouter());
    api.use('/meetings', authenticate, createMeetingRouter());
    api.use('/announcements', authenticate, authorizePrivileged, createAnnouncementRouter());
    app.use(api);

    // Unmatched /api paths answer JSON (never the SPA HTML below).
    app.use((req, _res, next) => {
      if (req.isApiRequest) {
        return next(new ApiError('NOT_FOUND', 404, 'Route not found'));
      }
      return next();
    });
  } else {
    // Cloud Function path: onRequest(app) supplies the /api function prefix.
    // Internal paths are role-relative (`/auth/...`); the public URL is
    // therefore `/api/auth/me` (D-01), not a doubled `/api`. This chain must
    // stay behaviorally unchanged for the deployed function and its tests.
    app.use(authenticate);

    app.use(createAuthRouter());

    // Admin group: the role guard is applied at mount time, before any admin
    // handler, so no route in this group can forget it (T-02-17).
    app.use('/admin', requireRole(['admin']), authorizePrivileged, createAdminRouter());

    // Teacher group: teacher or admin only. Class ownership is checked in
    // meetingService.
    app.use(
      '/teacher',
      requireRole(['teacher', 'admin']),
      authorizePrivileged,
      createTeacherRouter()
    );

    // Student group: students only. getExamForStudent enforces class enrollment
    // and the server-time window from the verified token (T-02-16).
    app.use('/student', requireRole(['student']), createStudentRouter());

    // Exam submission group: students only. submitExam owns the window check,
    // grading and the idempotent per-student write; the request body supplies
    // no authority.
    app.use('/exams', requireRole(['student']), createExamRouter());

    // Meetings group: both teachers and students are legitimate callers, so
    // meetingService.getJoinInfo performs the per-class ownership / student_ids
    // membership check from the verified token (T-02-11).
    app.use('/meetings', createMeetingRouter());

    // Announcements group: any authenticated caller may manage their own topic
    // subscription; authorizePrivileged supplies the fresh role used to refuse
    // an admin subscribe (A-10-05).
    app.use('/announcements', authorizePrivileged, createAnnouncementRouter());
  }

  // Static Flutter web bundle + SPA fallback for the plain-Node Altare origin.
  // Mounted after the API + JSON 404 guard so a deep link or refresh returns
  // the shell while unknown /api paths never reach it.
  if (staticDir) {
    app.use(express.static(staticDir, { setHeaders: setStaticHeaders }));
    app.get('/{*splat}', (req, res, next) => {
      const indexFile = path.join(staticDir, 'index.html');
      if (!fs.existsSync(indexFile)) {
        return next(new ApiError('NOT_FOUND', 404, 'Web bundle not built'));
      }
      res.setHeader('Cache-Control', REVALIDATE_CACHE_CONTROL);
      return res.sendFile(indexFile);
    });
  }

  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
