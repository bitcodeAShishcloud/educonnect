'use strict';

// Announcements route group (Phase 10). Mounted at /announcements on the
// shared app after authenticate(); the Web topic subscription route lives here
// because any signed-in student or teacher may manage their own tokens. The
// admin send/estimate/history routes stay under the /admin mount.
//
// The `api` function name supplies the public /api prefix, so
// POST /announcements/subscribe => /api/announcements/subscribe (D-01).

const express = require('express');

function createAnnouncementRouter() {
  const router = express.Router();
  return router;
}

module.exports = { createAnnouncementRouter };
