'use strict';

// Merge-safe custom-claims provisioning. The Admin SDK overwrites the entire
// claims object, so unrelated claims must be read and spread back on every
// write (T-02-03). Role values are validated before any write (T-02-02).

const { getAuth } = require('../config/firebase');
const { ApiError, ALLOWED_ROLES } = require('../middleware');
const { invalidateUserCaches } = require('./cacheService');

// Injectable only for unit tests; production always resolves through the
// config accessor, lazily, so importing this module does no network work.
let authProvider = () => getAuth();

function __setAuthProvider(provider) {
  authProvider = provider;
}

function __resetAuthProvider() {
  authProvider = () => getAuth();
}

async function setRole(uid, role) {
  if (!ALLOWED_ROLES.includes(role)) {
    throw new ApiError(
      'INVALID_ROLE',
      422,
      `invalid role '${role}'; allowed roles: ${ALLOWED_ROLES.join(', ')}`
    );
  }
  if (typeof uid !== 'string' || uid.length === 0) {
    throw new ApiError('INVALID_UID', 422, 'uid must be a non-empty string');
  }

  const auth = authProvider();
  const user = await auth.getUser(uid);
  const current = user.customClaims ?? {};
  // MERGE — a second write must not silently drop unrelated claims.
  await auth.setCustomUserClaims(uid, { ...current, role });

  // Post-commit, best-effort: role changes can alter what list scopes apply
  // to this uid; disabled cache makes this a synchronous no-op.
  await invalidateUserCaches(uid);

  return { uid, role, tokenRefreshRequired: true };
}

module.exports = { setRole, __setAuthProvider, __resetAuthProvider };
