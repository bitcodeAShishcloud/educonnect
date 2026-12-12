'use strict';

// The single shared authorization chain. Every route group inherits it from
// app.js, so no privileged handler can forget to authenticate. Identity and
// role come ONLY from the verified ID token — never from the request body.

const { getAuth } = require('./config/firebase');
const { isPermissionKey } = require('./constants/permissions');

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

// --- Fresh-read caller context (Phase 6) ----------------------------------
//
// The token carries only the role claim. Permissions are revocable and live in
// users/{uid}, so every privileged request re-reads the profile instead of
// trusting the token or any cached value. A module-scope cache is forbidden:
// a warm Cloud Run instance would keep a revoked permission alive.

// Injectable for unit tests only; production resolves the users/{uid}
// document through the shared firestore service on each request.
let callerProfileReader = null;

function __setCallerProfileReader(reader) {
  callerProfileReader = reader;
}

function __resetCallerProfileReader() {
  callerProfileReader = null;
}

function defaultCallerProfileReader(uid) {
  // Lazy require: firestoreService imports ApiError from this module, so a
  // load-time require here would be a partial-export cycle.
  const { getDocument } = require('./services/firestoreService');
  return getDocument('users', uid);
}

// A permission map is data, never a promise: anything but a plain object is
// replaced by the empty default-deny map.
function sanitizePermissions(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {};
  return { ...value };
}

async function authorizePrivileged(req, _res, next) {
  try {
    const reader = callerProfileReader ?? defaultCallerProfileReader;
    const profile = await reader(req.user.uid);
    if (!profile) {
      throw new ApiError('FORBIDDEN', 403, 'caller profile missing');
    }
    if (profile.role !== req.user.role) {
      // A demoted admin keeps the admin claim until token expiry: fail closed.
      throw new ApiError('TOKEN_STALE', 401, 'role changed; refresh the token');
    }
    req.caller = {
      uid: req.user.uid,
      role: profile.role,
      email: profile.email ?? null,
      permissions: sanitizePermissions(profile.permissions),
    };
    return next();
  } catch (err) {
    return next(err);
  }
}

function requirePermission(name) {
  if (!isPermissionKey(name)) {
    // Misconfiguration fails at construction, never as an open guard.
    throw new ApiError('FORBIDDEN', 403, `invalid permission configuration: ${name}`);
  }

  return (req, _res, next) => {
    if (req.caller?.role === 'admin') return next(); // the one documented bypass
    // Default-deny: only a literal boolean true allows.
    if (req.caller?.permissions?.[name] === true) return next();
    return next(new ApiError('PERMISSION_REQUIRED', 403, `missing permission: ${name}`));
  };
}

function errorHandler(err, _req, res, _next) {
  const owned = err instanceof ApiError;
  const status = owned ? err.status : 500;
  const code = owned ? err.code : 'INTERNAL';
  const message = owned ? err.message : 'Internal server error';
  res.status(status).json({ error: { code, message } });
}

module.exports = {
  authenticate,
  requireRole,
  authorizePrivileged,
  requirePermission,
  sanitizePermissions,
  ApiError,
  errorHandler,
  ALLOWED_ROLES,
  __setCallerProfileReader,
  __resetCallerProfileReader,
};
