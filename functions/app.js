'use strict';

// Single Express assembly for the one Gen 2 onRequest(app) deployment.
// Later phase plans mount their routers here so they inherit authenticate()
// and the error envelope structurally instead of duplicating middleware.

const express = require('express');
const cors = require('cors');

const {
  authenticate,
  requireRole,
  errorHandler,
  ALLOWED_ROLES,
} = require('./src/middleware');

function createApp() {
  const app = express();

  app.use(cors({ origin: true }));
  app.use(express.json());
  app.use(authenticate);

  // Thinnest authenticated probe: the whole point of the tracer slice.
  // The function is named `api`, so onRequest(app) already supplies the
  // public `/api` prefix. Internal paths are role-relative (`/auth/...`);
  // the public URL is therefore `/api/auth/me` (D-01), not a doubled `/api`.
  const auth = express.Router();
  auth.get('/auth/me', requireRole(ALLOWED_ROLES), (req, res) => {
    res.status(200).json({ uid: req.user.uid, role: req.user.role });
  });
  app.use(auth);

  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
