'use strict';

// Announcements route group (Phase 10). Mounted at /announcements on the
// shared app after authenticate(); the Web topic subscription route lives here
// because any signed-in student or teacher may manage their own tokens. The
// admin send/estimate/history routes stay under the /admin mount.
//
// The `api` function name supplies the public /api prefix, so
// POST /announcements/subscribe => /api/announcements/subscribe (D-01).

const express = require('express');

const { ApiError } = require('../middleware');
const { getDocument } = require('../services/firestoreService');
const { subscribeTokensToTopic } = require('../services/notificationService');
const { ANNOUNCEMENTS_TOPIC } = require('../constants/announcements');

// The only body keys the subscription accepts. The uid is never a body field:
// the caller's own identity comes from the verified token / fresh profile.
const ALLOWED_SUBSCRIPTION_FIELDS = Object.freeze(['subscribe']);

function validateSubscription(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new ApiError('INVALID_SUBSCRIPTION', 422, 'subscription must be an object');
  }
  for (const key of Object.keys(input)) {
    if (!ALLOWED_SUBSCRIPTION_FIELDS.includes(key)) {
      throw new ApiError('INVALID_SUBSCRIPTION_FIELD', 422, `unknown field '${key}'`);
    }
  }
  if (typeof input.subscribe !== 'boolean') {
    throw new ApiError('INVALID_SUBSCRIPTION', 422, 'subscribe must be a boolean');
  }
  return input.subscribe;
}

function createAnnouncementRouter() {
  const router = express.Router();

  // POST /api/announcements/subscribe {subscribe: boolean} -> {topic,
  // subscribed_tokens}. Flutter Web cannot subscribe to an FCM topic
  // client-side (Pitfall 1), so the server manages the caller's OWN stored
  // tokens. An admin may never join the everyone topic (they read the history
  // instead) but may unsubscribe; a messaging failure degrades to zero
  // subscribed tokens instead of failing the request (A-10-05, A-10-09).
  router.post('/subscribe', async (req, res, next) => {
    try {
      const caller = req.caller;
      if (!caller) {
        throw new ApiError('FORBIDDEN', 403, 'caller context missing');
      }
      const subscribe = validateSubscription(req.body ?? {});
      if (subscribe && caller.role === 'admin') {
        throw new ApiError(
          'ADMIN_NOT_SUBSCRIBED',
          403,
          'admins cannot subscribe to the everyone topic'
        );
      }
      // Read only the caller's own document: the body can never choose whose
      // tokens are managed.
      const profile = await getDocument('users', caller.uid);
      const tokens = Array.isArray(profile?.fcm_tokens) ? profile.fcm_tokens : [];
      const subscribedTokens = await subscribeTokensToTopic(
        tokens,
        ANNOUNCEMENTS_TOPIC,
        subscribe
      );
      res.status(200).json({ topic: ANNOUNCEMENTS_TOPIC, subscribed_tokens: subscribedTokens });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createAnnouncementRouter };
