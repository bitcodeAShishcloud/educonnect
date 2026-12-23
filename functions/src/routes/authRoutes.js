'use strict';

// Auth route group. Internal paths are role-relative; the onRequest function
// named `api` supplies the public `/api` prefix (D-01):
//   GET  /api/auth/me     → /auth/me
//   POST /api/auth/claims → /auth/claims
// The caller's identity/role comes only from req.user (verified token). The
// body role is the TARGET of an admin-only write, never an authority source.

const express = require('express');
const { FieldValue } = require('firebase-admin/firestore');
const {
  requireRole,
  authorizePrivileged,
  sanitizePermissions,
  ApiError,
  ALLOWED_ROLES,
} = require('../middleware');
const { setRole } = require('../services/claimsService');
const {
  getDocument,
  getAuthUser,
  buildUserDoc,
  db,
  adminRoleQuery,
} = require('../services/firestoreService');
const { buildEntry, recordWithin, record, runAuditedTransaction } = require('../services/auditService');
const { AUDIT_ACTIONS } = require('../constants/auditActions');
const { invalidateUserCaches, invalidateDashboard } = require('../services/cacheService');

function callerOf(req) {
  return req.caller ?? {
    uid: req.user.uid,
    role: req.user.role,
    email: null,
    permissions: {},
  };
}

// The only provider ids the client may ever see. The Account screen renders
// exactly these two rows; anything else (facebook.com, apple.com, …) stays
// server-side. Canonical order is the render order.
const ALLOWED_PROVIDER_IDS = Object.freeze(['password', 'google.com']);

// Projects an Auth record's providerData onto the allow-list: unknown ids are
// dropped and duplicates collapse. Pure and exported for unit tests.
function projectProviders(authUser) {
  const ids = new Set((authUser?.providerData ?? []).map((entry) => entry?.providerId));
  return ALLOWED_PROVIDER_IDS.filter((id) => ids.has(id));
}

function createAuthRouter() {
  const router = express.Router();

  // POST /auth/bootstrap — first-sign-in provisioning (GOOGLE-02).
  //
  // Runs behind `authenticate` ONLY: a first-time user has no role claim yet,
  // so requireRole would lock them out of the one route that can give them a
  // profile. The request body is ignored entirely; eligibility and role come
  // from the server-side Auth record and a fixed least-privilege policy.
  //
  // Only a verified Google-provider user is auto-provisioned, always as
  // `student`. Other verified users stay pending for an admin to assign a
  // role. The profile + its USER_CREATE audit row commit in one transaction;
  // the claim is written after commit (document-first, claim-second).
  router.post('/auth/bootstrap', async (req, res, next) => {
    const uid = req.user.uid;
    try {
      let authUser;
      try {
        authUser = await getAuthUser(uid);
      } catch (err) {
        if (err?.code === 'auth/user-not-found') {
          throw new ApiError('UNAUTHENTICATED', 401, 'Account not found');
        }
        throw err;
      }
      const email = typeof authUser.email === 'string' ? authUser.email : '';
      const providerIds = (authUser.providerData ?? []).map((entry) => entry?.providerId);
      const isGoogle = providerIds.includes('google.com');
      if (isGoogle && authUser.emailVerified !== true) {
        throw new ApiError('EMAIL_NOT_VERIFIED', 403, 'Google email is not verified');
      }

      const actor = callerOf(req);
      const outcome = await runAuditedTransaction(async (transaction) => {
        const firestore = db();
        const ref = firestore.collection('users').doc(uid);
        const snap = await transaction.get(ref);
        if (snap.exists) {
          // Idempotent: an existing profile is returned untouched, whatever
          // its role. Bootstrap can never promote or demote anyone.
          return {
            result: { role: snap.data()?.role ?? null, provisioned: false },
            audit: null,
          };
        }
        if (!isGoogle) {
          return { result: { role: null, provisioned: false }, audit: null };
        }
        if (email.length === 0) {
          throw new ApiError('INVALID_EMAIL', 422, 'Google account has no email');
        }
        const duplicates = await transaction.get(
          firestore.collection('users').where('email', '==', email)
        );
        if ((duplicates.docs ?? []).length > 0) {
          throw new ApiError('USER_EXISTS', 409, 'An account already exists for this email');
        }
        transaction.set(ref, buildUserDoc(uid, email, 'student', authUser.displayName));
        return {
          result: { role: 'student', provisioned: true },
          audit: buildEntry({
            actor,
            action: AUDIT_ACTIONS.USER_CREATE,
            targetType: 'user',
            targetId: uid,
            summary: { role: 'student' },
            outcome: 'success',
          }),
        };
      });

      if (!outcome.provisioned) {
        res.status(200).json({ uid, role: outcome.role, provisioned: false });
        return;
      }
      await setRole(uid, 'student');
      await invalidateUserCaches(uid);
      await invalidateDashboard();
      res.status(200).json({
        uid,
        role: 'student',
        provisioned: true,
        tokenRefreshRequired: true,
      });
    } catch (err) {
      next(err);
    }
  });

  // A read, not a privileged action: it must still answer when the document
  // role diverges from the token (the client needs the fresh state to recover),
  // so it never raises TOKEN_STALE. Only the fixed projection is returned.
  router.get('/auth/me', requireRole(['admin', 'teacher', 'student']), async (req, res, next) => {
    try {
      const doc = await getDocument('users', req.user.uid);
      // Providers are read live from Auth (never cached in the token or the
      // profile). A token whose Auth account was deleted still answers with
      // an empty provider list instead of a 500.
      let authUser = null;
      try {
        authUser = await getAuthUser(req.user.uid);
      } catch (err) {
        if (err?.code !== 'auth/user-not-found') throw err;
      }
      const profileEmail =
        typeof doc?.email === 'string' && doc.email.length > 0 ? doc.email : null;
      res.status(200).json({
        uid: req.user.uid,
        role: req.user.role,
        email: profileEmail ?? authUser?.email ?? null,
        providers: projectProviders(authUser),
        permissions: sanitizePermissions(doc?.permissions),
      });
    } catch (err) {
      next(err);
    }
  });

  // The role document and the role claim must converge. The Firestore write and
  // its audit entry commit in one transaction BEFORE the claim is written, so a
  // claim failure leaves a document/claim mismatch that surfaces as
  // TOKEN_STALE until the change is retried idempotently (never a permanent
  // lockout, because the document now carries the new role).
  router.post(
    '/auth/claims',
    requireRole(['admin']),
    authorizePrivileged,
    async (req, res, next) => {
      const { uid, role } = req.body ?? {};
      let attemptedFrom = null;
      try {
        if (typeof uid !== 'string' || uid.length === 0) {
          throw new ApiError('INVALID_UID', 422, 'uid must be a non-empty string');
        }
        if (typeof role !== 'string' || role.length === 0) {
          throw new ApiError('INVALID_ROLE', 422, 'role is required');
        }
        // Validate BEFORE the transaction: an invalid role must never be
        // committed to the user document (the token would then be stale
        // forever) and must never be audited as a successful role change.
        // setRole validates again as defense in depth.
        if (!ALLOWED_ROLES.includes(role)) {
          throw new ApiError(
            'INVALID_ROLE',
            422,
            `invalid role '${role}'; allowed roles: ${ALLOWED_ROLES.join(', ')}`
          );
        }

        // The Auth account is the source for a missing profile's email/name.
        // An unknown uid is a typed 404 before any transaction or audit write.
        let targetAuthUser;
        try {
          targetAuthUser = await getAuthUser(uid);
        } catch (err) {
          if (err?.code === 'auth/user-not-found') {
            throw new ApiError('NOT_FOUND', 404, 'user not found');
          }
          throw err;
        }
        if (
          typeof targetAuthUser.email !== 'string' ||
          targetAuthUser.email.length === 0
        ) {
          throw new ApiError('INVALID_EMAIL', 422, 'target account has no email');
        }

        const actor = callerOf(req);
        const firestore = db();
        let created = false;
        await firestore.runTransaction(async (transaction) => {
          const ref = firestore.collection('users').doc(uid);
          const snap = await transaction.get(ref);
          if (!snap.exists) {
            // uid-only recovery (13-CONTEXT): the admin assigned a role to a
            // signed-in account that was never provisioned. Create the locked
            // schema from the Auth record and audit the create; there is no
            // previous admin role, so the last-admin guard does not apply.
            created = true;
            transaction.set(
              ref,
              buildUserDoc(uid, targetAuthUser.email, role, targetAuthUser.displayName)
            );
            recordWithin(
              transaction,
              firestore,
              buildEntry({
                actor,
                action: AUDIT_ACTIONS.USER_CREATE,
                targetType: 'user',
                targetId: uid,
                summary: { role },
                outcome: 'success',
              })
            );
            return;
          }
          created = false;
          const user = snap.data() ?? {};
          const from = user.role ?? null;
          attemptedFrom = from;

          if (from === 'admin' && role !== 'admin') {
            // count() is not a transaction read (A-06): read the admin set.
            const admins = await transaction.get(adminRoleQuery());
            if ((admins.docs ?? []).length <= 1) {
              throw new ApiError('LAST_ADMIN', 409, 'cannot remove the last admin');
            }
          }

          const update = { role };
          // A teacher's permissions are meaningless on another role: clear
          // them in the same transaction. A change TO teacher preserves the map.
          if (from === 'teacher' && role !== 'teacher') {
            update.permissions = FieldValue.delete();
          }
          transaction.update(ref, update);
          recordWithin(
            transaction,
            firestore,
            buildEntry({
              actor,
              action: AUDIT_ACTIONS.ROLE_CHANGE,
              targetType: 'user',
              targetId: uid,
              summary: { from, to: role },
              outcome: 'success',
            })
          );
        });

        // Only after the document transaction resolves.
        const result = await setRole(uid, role);
        if (created) {
          await invalidateDashboard();
        }
        res.status(200).json({ ...result, created });
      } catch (err) {
        // A refused last-admin action audits best-effort: an audit failure can
        // never replace the typed 409 (A-15).
        if (err instanceof ApiError && err.code === 'LAST_ADMIN') {
          try {
            await record(
              buildEntry({
                actor: callerOf(req),
                action: AUDIT_ACTIONS.ROLE_CHANGE,
                targetType: 'user',
                targetId: uid,
                summary: { from: attemptedFrom, to: role },
                outcome: 'failure',
              })
            );
          } catch (_auditError) {
            // best-effort only
          }
        }
        next(err);
      }
    }
  );

  return router;
}

module.exports = { createAuthRouter, ALLOWED_PROVIDER_IDS, projectProviders };
