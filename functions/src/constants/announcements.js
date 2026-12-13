'use strict';

// Canonical announcement constants (Phase 10). One home for the audience enum,
// the topic name, the content bound, the rate limit, the desktop event kind and
// the history page bounds so the service, the routes and the tests can never
// disagree about a limit. Transport chunk sizes (tokens per FCM message, event
// recipients, topic tokens) stay in notificationService where the send path
// lives.

const ANNOUNCEMENT_AUDIENCES = Object.freeze(['all', 'class', 'user']);

// The FCM topic every student/teacher installation subscribes to for the
// everyone audience. Valid under the FCM topic regex [a-zA-Z0-9-_.~%]{1,900}.
const ANNOUNCEMENTS_TOPIC = 'announcements-all';

// Plain text, trimmed, 1..500 UTF-16 code units (10-CONTEXT [Content]).
const ANNOUNCEMENT_BODY_MAX = 500;

// Fixed window per admin: the sixth send inside one window is 429.
const ANNOUNCEMENT_RATE_LIMIT = Object.freeze({ max: 5, windowMs: 60000 });

// The desktop-event kind mirrored in notificationService's whitelists.
const ANNOUNCEMENT_EVENT_KIND = 'announcement';

// Admin history page bounds.
const ANNOUNCEMENT_PAGE_SIZE = 25;
const ANNOUNCEMENT_MAX_LIMIT = 100;

// Optional client retry token carried on the create request.
const ANNOUNCEMENT_REQUEST_ID_MAX = 128;

module.exports = {
  ANNOUNCEMENT_AUDIENCES,
  ANNOUNCEMENTS_TOPIC,
  ANNOUNCEMENT_BODY_MAX,
  ANNOUNCEMENT_RATE_LIMIT,
  ANNOUNCEMENT_EVENT_KIND,
  ANNOUNCEMENT_PAGE_SIZE,
  ANNOUNCEMENT_MAX_LIMIT,
  ANNOUNCEMENT_REQUEST_ID_MAX,
};
