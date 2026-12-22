'use strict';

// The single shared authorization chain. Every route group inherits it from
// app.js, so no privileged handler can forget to authenticate. Identity and
// role come ONLY from the verified ID token — never from the request body.

const { getAuth } = require('./config/firebase');
const { isPermissionKey } = require('./constants/permissions');

// Locked by PROJECT.md / CONTEXT.md: role is one of exactly these three values.
const ALLOWED_ROLES = ['admin', 'teacher', 'student'];

class ApiError extends Error {
  constructor(code, status, message, details) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    // Optional, explicitly supplied safe payload (e.g. the existing uid on a
    // USER_EXISTS conflict). Only errorHandler's owned branch may serialize it.
    this.details = details;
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

// --- Action context: actor vs. subject (Phase 7) --------------------------
//
// An on-behalf action has two identities: the admin who pressed the button
// (actor) and the teacher whose authority is exercised (subject). Services
// receive this immutable context instead of a bare uid so ownership is always
// written to the subject, never to the actor. The target profile is re-read on
// every request (A-01) and never cached in module scope.

// Injectable for unit tests only; production resolves users/{uid} through the
// shared firestore service on each request (same pattern as callerProfileReader).
let targetProfileReader = null;

function __setTargetProfileReader(reader) {
  targetProfileReader = reader;
}

function __resetTargetProfileReader() {
  targetProfileReader = null;
}

function defaultTargetProfileReader(uid) {
  // Lazy require: firestoreService imports ApiError from this module.
  const { getDocument } = require('./services/firestoreService');
  return getDocument('users', uid);
}

async function resolveActionContext(req, requestedTeacherId) {
  const caller = req.caller;
  if (!caller) {
    throw new ApiError('FORBIDDEN', 403, 'caller context missing');
  }

  if (caller.role === 'teacher') {
    // A teacher may only act as themselves; a body-supplied uid never widens
    // their authority.
    if (requestedTeacherId && requestedTeacherId !== caller.uid) {
      throw new ApiError('FORBIDDEN', 403, 'teachers may only act as themselves');
    }
    return {
      actorUid: caller.uid,
      actorRole: 'teacher',
      actorEmail: caller.email ?? null,
      teacherUid: caller.uid,
      override: false,
    };
  }

  if (caller.role !== 'admin') {
    throw new ApiError('FORBIDDEN', 403, 'insufficient role');
  }

  if (typeof requestedTeacherId !== 'string' || requestedTeacherId.length === 0) {
    throw new ApiError(
      'INVALID_TEACHER_ID',
      422,
      'teacher_id is required for on-behalf actions'
    );
  }

  const reader = targetProfileReader ?? defaultTargetProfileReader;
  const target = await reader(requestedTeacherId);
  if (!target) {
    // Distinct from a missing class/meeting/exam: the client clears the teacher
    // selection only when the TARGET itself is gone (WR-03).
    throw new ApiError('TARGET_NOT_FOUND', 404, 'teacher not found');
  }
  if (target.role !== 'teacher') {
    throw new ApiError('INVALID_TEACHER_ID', 422, 'target is not a teacher');
  }

  // The admin bypasses the TARGET's permission flags (they are never read
  // here); the action is attributed in the audit log instead (A-06).
  return {
    actorUid: caller.uid,
    actorRole: 'admin',
    actorEmail: caller.email ?? null,
    teacherUid: requestedTeacherId,
    override: true,
  };
}

function errorHandler(err, _req, res, _next) {
  const owned = err instanceof ApiError;
  const status = owned ? err.status : 500;
  const code = owned ? err.code : 'INTERNAL';
  const message = owned ? err.message : 'Internal server error';
  const payload = { code, message };
  // Additive only: an ApiError that supplied details gets them nested under
  // `error.details`; every other response keeps the exact legacy envelope and
  // a non-ApiError can never leak an arbitrary `details` property.
  if (owned && err.details !== undefined) {
    payload.details = err.details;
  }
  res.status(status).json({ error: payload });
}

module.exports = {
  authenticate,
  requireRole,
  authorizePrivileged,
  requirePermission,
  resolveActionContext,
  sanitizePermissions,
  ApiError,
  errorHandler,
  ALLOWED_ROLES,
  __setCallerProfileReader,
  __resetCallerProfileReader,
  __setTargetProfileReader,
  __resetTargetProfileReader,
};
