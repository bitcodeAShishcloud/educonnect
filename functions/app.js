'use strict';

// Single Express assembly for the one Gen 2 onRequest(app) deployment.
// Later phase plans mount their routers here so they inherit authenticate()
// and the error envelope structurally instead of duplicating middleware.

const express = require('express');
const cors = require('cors');

const { authenticate, errorHandler } = require('./src/middleware');
const { createAuthRouter } = require('./src/routes/authRoutes');

function createApp() {
  const app = express();

  app.use(cors({ origin: true }));
  app.use(express.json());
  app.use(authenticate);

  // The function is named `api`, so onRequest(app) already supplies the
  // public `/api` prefix. Internal paths are role-relative (`/auth/...`);
  // the public URL is therefore `/api/auth/me` (D-01), not a doubled `/api`.
  // Later plans mount their routers here and inherit this chain automatically.
  app.use(createAuthRouter());

  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
