'use strict';

// The single shared authorization chain. Every route group inherits it from
// app.js, so no privileged handler can forget to authenticate. Identity and
// role come ONLY from the verified ID token — never from the request body.

const { getAuth } = require('./config/firebase');

// Locked by PROJECT.md / CONTEXT.md: role is one of exactly these three values.
const ALLOWED_ROLES = ['admin', 'teacher', 'student'];

class ApiError extends Error {
  constructor(code, status, message) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

async function authenticate(req, _res, next) {
  const header = req.get('Authorization') || '';
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  if (!match) {
    return next(new ApiError('UNAUTHENTICATED', 401, 'Missing or malformed Bearer token'));
  }

  try {
    const decoded = await getAuth().verifyIdToken(match[1]);
    req.user = { uid: decoded.uid, role: decoded.role };
    return next();
  } catch (_err) {
    // Invalid, expired, or emulator-unknown tokens are all simply unauthenticated.
    // Do not forward SDK internals to the client (T-02-04).
    return next(new ApiError('UNAUTHENTICATED', 401, 'Invalid or expired token'));
  }
}

function requireRole(roles) {
  const allowed = Array.isArray(roles) ? roles : [roles];
  if (!allowed.every((role) => ALLOWED_ROLES.includes(role))) {
    // A misconfigured guard is closed, not open.
    return (_req, _res, next) =>
      next(new ApiError('FORBIDDEN', 403, 'Invalid role configuration'));
  }

  return (req, _res, next) => {
    const role = req.user && req.user.role;
    if (!allowed.includes(role)) {
      return next(new ApiError('FORBIDDEN', 403, 'Insufficient role'));
    }
    return next();
  };
}

function errorHandler(err, _req, res, _next) {
  const owned = err instanceof ApiError;
  const status = owned ? err.status : 500;
  const code = owned ? err.code : 'INTERNAL';
  const message = owned ? err.message : 'Internal server error';
  res.status(status).json({ error: { code, message } });
}

module.exports = { authenticate, requireRole, ApiError, errorHandler, ALLOWED_ROLES };
