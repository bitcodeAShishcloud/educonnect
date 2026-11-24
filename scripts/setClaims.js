// scripts/setClaims.js — Phase 1 developer-local claims bootstrap.
// Usage: GOOGLE_APPLICATION_CREDENTIALS=<your local path> node scripts/setClaims.js <uid> <role>
// Credentials come ONLY from Application Default Credentials in the operator's
// environment. No project id, UID, service-account path or private key lives here.
// This script is never imported by the Flutter client or by any Cloud Function route.
'use strict';

const ALLOWED_ROLES = ['admin', 'teacher', 'student'];

// Pure: accept only the exact role values fixed by the PROJECT.md schema.
function validateRole(role) {
  if (!ALLOWED_ROLES.includes(role)) {
    throw new Error(`invalid role '${role}'; allowed roles: ${ALLOWED_ROLES.join(', ')}`);
  }
  return role;
}

// Pure: setCustomUserClaims overwrites ALL claims, so preserve the existing ones.
// Returns a fresh object; the caller's object is never mutated.
function mergeClaims(currentClaims, role) {
  const validatedRole = validateRole(role);
  return { ...currentClaims, role: validatedRole };
}

// Async: require firebase-admin lazily so this module stays unit-testable with
// zero installed packages. Resolved from the pinned functions dependency set.
async function setClaim(uid, role) {
  const admin = require('../functions/node_modules/firebase-admin');
  admin.initializeApp({ credential: admin.credential.applicationDefault() });

  const user = await admin.auth().getUser(uid);
  const currentClaims = user.customClaims ?? {};
  const merged = mergeClaims(currentClaims, role);
  await admin.auth().setCustomUserClaims(uid, { ...currentClaims, ...merged });

  console.log(`role=${role} set for ${uid}; client must call getIdToken(true) to refresh (Phase 3).`);
  return merged;
}

if (require.main === module) {
  const [uid, role] = process.argv.slice(2);
  if (!uid || !role) {
    console.error('usage: node scripts/setClaims.js <uid> <role>');
    process.exit(1);
  }
  setClaim(uid, role).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { validateRole, mergeClaims, setClaim };
