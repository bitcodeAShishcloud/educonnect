'use strict';

// Admin route group. It is mounted role-relative at /admin on the shared
// Express app with requireRole(['admin']) applied BEFORE this router, so every
// handler here inherits the guard structurally (T-02-17) — a new route cannot
// accidentally omit its role check. The `api` onRequest function name supplies
// the public /api prefix, so the locked public URL is /api/admin/* (D-01).
//
// Identity and role come ONLY from req.user (verified token). A body `role` is
// the TARGET's new role under an admin-only write; it is never an authority
// source for the caller (T-02-17 / T-02-18). The immutable `role`/`uid` and
// `created_at` fields can never be patched here; role changes go exclusively
// through claimsService.setRole on the claims route.

const express = require('express');
const {
  ApiError,
  ALLOWED_ROLES,
  resolveActionContext,
} = require('../middleware');
const { setRole } = require('../services/claimsService');
const {
  db,
  createAuthUser,
  deleteAuthUser,
  updateAuthUser,
  findAuthUserByEmail,
  buildUserDoc,
  buildClassDoc,
  getDocument,
  listDocuments,
  countCollection,
  adminRoleQuery,
  getClass,
  patchClassInTransaction,
} = require('../services/firestoreService');
const { notifyUser } = require('../services/notificationService');
const { setPermissions } = require('../services/permissionService');
const { reassignClass, archiveClass } = require('../services/classService');
const {
  listAudit,
  buildEntry,
  runAuditedTransaction,
  record,
} = require('../services/auditService');
const { AUDIT_ACTIONS } = require('../constants/auditActions');
const { createMeeting, setStatus, cancelMeeting } = require('../services/meetingService');
const {
  createExam,
  publishExam,
  closeExam,
  unpublishExam,
} = require('../services/examService');
const { sendAnnouncement, estimateRecipients, listAnnouncements } = require('../services/announcementService');
const {
  listUsersPage,
  listClassesPage,
  listTeachersPage,
} = require('../services/adminListService');
const {
  getOrLoad,
  getCacheStats,
  invalidateUserCaches,
  invalidateDashboard,
  invalidateTeacherClasses,
  invalidateAllClassAdminCache,
} = require('../services/cacheService');

// Only these fields may be changed on an existing class. `class_id` and
// `created_at` are immutable. Teacher changes go exclusively through
// POST /classes/:classId/reassign (09-01), and membership changes are
// add/remove deltas computed inside the transaction — a client-sent final
// `student_ids` array or a bare `teacher_id` flip is refused 422 here.
const CLASS_MUTABLE_FIELDS = new Set([
  'batch_name',
  'add_student_ids',
  'remove_student_ids',
]);

const IMMUTABLE_USER_FIELDS = new Set(['uid', 'role', 'created_at']);
const MUTABLE_USER_FIELDS = new Set([
  'name',
  'email',
  'fcm_tokens',
  'assigned_products',
]);

// The audited actor comes only from the fresh caller profile attached by
// authorizePrivileged; the request body is never an actor source. The fallback
// only serves unit apps that mount this router without the middleware.
function callerOf(req) {
  return req.caller ?? {
    uid: req.user.uid,
    role: req.user.role,
    email: null,
    permissions: {},
  };
}

function sortedFieldNames(keys) {
  return keys.slice().sort().join(',');
}

function createAdminRouter() {
  const router = express.Router();

  // POST /api/admin/users — create an Auth user, delegate the target-role
  // claim to the merge-safe claims service, then persist the locked schema.
  router.post('/users', async (req, res, next) => {
    // Hoisted so the catch can map a create race back to the same typed 409.
    const { email, role, name } = req.body ?? {};
    try {
      if (typeof email !== 'string' || email.length === 0) {
        throw new ApiError('INVALID_EMAIL', 422, 'email is required');
      }
      // Optional display name: an operator-entered value must survive the
      // create request instead of being silently dropped (WR-08). Blank is
      // treated as absent; only a non-string is invalid.
      if (name !== undefined && typeof name !== 'string') {
        throw new ApiError('INVALID_NAME', 422, 'name must be a string');
      }
      const displayName =
        typeof name === 'string' && name.trim().length > 0 ? name.trim() : undefined;
      if (!ALLOWED_ROLES.includes(role)) {
        throw new ApiError(
          'INVALID_ROLE',
          422,
          `invalid role '${role}'; allowed roles: ${ALLOWED_ROLES.join(', ')}`
        );
      }

      // Auth is the sign-in identity: creating a second credential for one
      // email is refused before any write, with the existing uid so the admin
      // can recover by assigning a role to it instead (13-UI-SPEC copy).
      const existing = await findAuthUserByEmail(email);
      if (existing) {
        throw new ApiError(
          'USER_EXISTS',
          409,
          'An account already exists for this email',
          { uid: existing.uid }
        );
      }

      // All Admin SDK access lives in the services; the handler stays thin.
      const actor = callerOf(req);
      const userRecord = await createAuthUser(email, displayName);
      const uid = userRecord.uid;
      // setRole validates the role again and merges existing claims (D-05).
      const claim = await setRole(uid, role);
      // Auth creation and the claim are external steps that cannot join the
      // Firestore transaction. The document write and its audit row commit
      // atomically; a failed transaction returns 500 and leaves an orphaned
      // credential an operator can recover.
      await runAuditedTransaction(async (transaction) => {
        transaction.set(
          db().collection('users').doc(uid),
          buildUserDoc(uid, email, role, displayName)
        );
        return {
          result: null,
          audit: buildEntry({
            actor,
            action: AUDIT_ACTIONS.USER_CREATE,
            targetType: 'user',
            targetId: uid,
            summary: { role },
            outcome: 'success',
          }),
        };
      });

      await invalidateUserCaches(uid);
      await invalidateDashboard();

      res.status(200).json({ ...claim, email });
    } catch (err) {
      // The precheck is not atomic with createUser: a concurrent create can
      // still reach Auth. Map its duplicate error to the same typed 409 (uid
      // when a follow-up lookup succeeds, omitted otherwise) and never audit.
      if (
        !(err instanceof ApiError) &&
        err?.code === 'auth/email-already-exists' &&
        typeof email === 'string'
      ) {
        const raced = await findAuthUserByEmail(email).catch(() => null);
        next(
          new ApiError(
            'USER_EXISTS',
            409,
            'An account already exists for this email',
            raced?.uid ? { uid: raced.uid } : undefined
          )
        );
        return;
      }
      next(err);
    }
  });

  // GET /api/admin/users?limit=&cursor= — newest-first page envelope
  // `{ items, has_more, next_cursor }`; an empty result is the envelope, not [].
  router.get('/users', async (req, res, next) => {
    try {
      res.status(200).json(
        await listUsersPage({ limit: req.query.limit, cursor: req.query.cursor })
      );
    } catch (err) {
      next(err);
    }
  });

  // GET /api/admin/users/:uid
  router.get('/users/:uid', async (req, res, next) => {
    try {
      const doc = await getDocument('users', req.params.uid);
      if (!doc) {
        throw new ApiError('NOT_FOUND', 404, 'user not found');
      }
      res.status(200).json(doc);
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/admin/users/:uid — only a whitelist of mutable fields may be
  // written. Any attempt to change identity or the immutable role is rejected
  // with 422 (T-02-18); role changes belong only to the claims route.
  router.patch('/users/:uid', async (req, res, next) => {
    try {
      const patch = req.body ?? {};
      const keys = Object.keys(patch);
      const immutable = keys.filter((key) => IMMUTABLE_USER_FIELDS.has(key));
      if (immutable.length > 0) {
        throw new ApiError(
          'IMMUTABLE_FIELD',
          422,
          `cannot modify immutable field(s): ${immutable.join(', ')}`
        );
      }
      const invalid = keys.filter((key) => !MUTABLE_USER_FIELDS.has(key));
      if (invalid.length > 0) {
        throw new ApiError('INVALID_FIELD', 422, `unknown field(s): ${invalid.join(', ')}`);
      }
      if (keys.length === 0) {
        throw new ApiError('EMPTY_UPDATE', 422, 'no updatable fields supplied');
      }
      if (
        patch.email !== undefined &&
        (typeof patch.email !== 'string' || patch.email.length === 0)
      ) {
        throw new ApiError('INVALID_EMAIL', 422, 'email must be a non-empty string');
      }
      if (!(await getDocument('users', req.params.uid))) {
        throw new ApiError('NOT_FOUND', 404, 'user not found');
      }
      // req.user is never assigned from the request body (T-02-17).
      // Auth is the sign-in identity: mirror the email there before writing the
      // Firestore copy so the two cannot diverge (WR-04), and so an Auth
      // failure writes no audit entry.
      if (patch.email !== undefined) {
        await updateAuthUser(req.params.uid, { email: patch.email });
      }
      const actor = callerOf(req);
      await runAuditedTransaction(async (transaction) => {
        transaction.update(db().collection('users').doc(req.params.uid), patch);
        return {
          result: null,
          audit: buildEntry({
            actor,
            action: AUDIT_ACTIONS.USER_UPDATE,
            targetType: 'user',
            targetId: req.params.uid,
            // Field NAMES only: values may be emails or token arrays.
            summary: { fields: sortedFieldNames(keys) },
            outcome: 'success',
          }),
        };
      });
      await invalidateUserCaches(req.params.uid);
      res.status(200).json(await getDocument('users', req.params.uid));
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/admin/users/:uid
  router.delete('/users/:uid', async (req, res, next) => {
    const { uid } = req.params;
    let targetRole = null;
    try {
      const actor = callerOf(req);
      // The admin-count read, the document delete and the audit write share
      // one transaction. Two concurrent deletes of different admins conflict
      // on the shared admin-query read and one retries into the same
      // rejection, so the last admin cannot slip out through a race.
      await runAuditedTransaction(async (transaction) => {
        const firestore = db();
        const ref = firestore.collection('users').doc(uid);
        const snap = await transaction.get(ref);
        if (!snap.exists) {
          throw new ApiError('NOT_FOUND', 404, 'user not found');
        }
        const user = snap.data() ?? {};
        targetRole = user.role ?? null;
        if (user.role === 'admin') {
          // count() is not a transaction read (A-06).
          const admins = await transaction.get(adminRoleQuery());
          if ((admins.docs ?? []).length <= 1) {
            throw new ApiError('LAST_ADMIN', 409, 'cannot delete the last admin');
          }
        }
        transaction.delete(ref);
        return {
          result: null,
          audit: buildEntry({
            actor,
            action: AUDIT_ACTIONS.USER_DELETE,
            targetType: 'user',
            targetId: uid,
            summary: { role: targetRole },
            outcome: 'success',
          }),
        };
      });

      // Credential revocation comes only after the document+audit commit: a
      // failed Auth delete leaves an orphan profile the fresh-read middleware
      // rejects (fail closed), whereas the old Auth-first order could leave a
      // live token with no profile guard (CR-01).
      await deleteAuthUser(uid);
      await invalidateUserCaches(uid);
      await invalidateDashboard();
      res.status(200).json({ uid, deleted: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'LAST_ADMIN') {
        // Best-effort refusal audit: it can never turn the 409 into a 500.
        try {
          await record(
            buildEntry({
              actor: callerOf(req),
              action: AUDIT_ACTIONS.USER_DELETE,
              targetType: 'user',
              targetId: uid,
              summary: { role: targetRole },
              outcome: 'failure',
            })
          );
        } catch (_auditError) {
          // best-effort only
        }
      }
      next(err);
    }
  });

  // POST /api/admin/classes — exact locked classes schema.
  router.post('/classes', async (req, res, next) => {
    try {
      const { class_id, batch_name, teacher_id, student_ids } = req.body ?? {};
      if (typeof class_id !== 'string' || class_id.length === 0) {
        throw new ApiError('INVALID_CLASS_ID', 422, 'class_id is required');
      }
      if (typeof batch_name !== 'string' || batch_name.length === 0) {
        throw new ApiError('INVALID_BATCH_NAME', 422, 'batch_name is required');
      }
      if (typeof teacher_id !== 'string' || teacher_id.length === 0) {
        throw new ApiError('INVALID_TEACHER_ID', 422, 'teacher_id is required');
      }
      if (!Array.isArray(student_ids) || !student_ids.every((id) => typeof id === 'string')) {
        throw new ApiError('INVALID_STUDENT_IDS', 422, 'student_ids must be an array of UIDs');
      }

      const actor = callerOf(req);
      await runAuditedTransaction(async (transaction) => {
        const ref = db().collection('classes').doc(class_id);
        // Create-only: `set` on an existing id would silently replace the
        // class document and wipe its membership (students lose access) while
        // the audit row still claimed a create.
        const existing = await transaction.get(ref);
        if (existing.exists) {
          throw new ApiError('ALREADY_EXISTS', 409, 'class_id already exists');
        }
        transaction.set(
          ref,
          buildClassDoc(class_id, batch_name, teacher_id, student_ids)
        );
        return {
          result: null,
          audit: buildEntry({
            actor,
            action: AUDIT_ACTIONS.CLASS_CREATE,
            targetType: 'class',
            targetId: class_id,
            summary: { class_id },
            outcome: 'success',
          }),
        };
      });
      await invalidateTeacherClasses([teacher_id]);
      await invalidateAllClassAdminCache();
      res.status(200).json({ class_id, batch_name, teacher_id, student_ids });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/admin/classes?limit=&cursor= — newest-first page envelope
  // `{ items, has_more, next_cursor }`; an empty collection is the envelope.
  router.get('/classes', async (req, res, next) => {
    try {
      res.status(200).json(
        await listClassesPage({ limit: req.query.limit, cursor: req.query.cursor })
      );
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/admin/classes/:classId — membership deltas merge inside
  // runTransaction so two concurrent assignments cannot lose a member
  // (A-03, T-04-07, A-09-06). Delta edits audit as class.students with the
  // counts actually changed; a batch_name-only patch keeps class.update.
  router.patch('/classes/:classId', async (req, res, next) => {
    try {
      const patch = req.body ?? {};
      const keys = Object.keys(patch);
      const invalid = keys.filter((key) => !CLASS_MUTABLE_FIELDS.has(key));
      if (invalid.length > 0) {
        throw new ApiError('INVALID_FIELD', 422, `unknown field(s): ${invalid.join(', ')}`);
      }
      if (keys.length === 0) {
        throw new ApiError('EMPTY_UPDATE', 422, 'no updatable fields supplied');
      }
      if (
        patch.batch_name !== undefined &&
        (typeof patch.batch_name !== 'string' || patch.batch_name.length === 0)
      ) {
        throw new ApiError('INVALID_BATCH_NAME', 422, 'batch_name must be a non-empty string');
      }
      for (const field of ['add_student_ids', 'remove_student_ids']) {
        if (
          patch[field] !== undefined &&
          (!Array.isArray(patch[field]) ||
            !patch[field].every((id) => typeof id === 'string' && id.length > 0))
        ) {
          throw new ApiError(
            'INVALID_STUDENT_IDS',
            422,
            `${field} must be an array of UIDs`
          );
        }
      }
      if (
        Array.isArray(patch.add_student_ids) &&
        Array.isArray(patch.remove_student_ids) &&
        patch.add_student_ids.some((uid) => patch.remove_student_ids.includes(uid))
      ) {
        throw new ApiError(
          'INVALID_STUDENT_IDS',
          422,
          'the same uid cannot be in both add_student_ids and remove_student_ids'
        );
      }

      const hasDelta =
        Object.prototype.hasOwnProperty.call(patch, 'add_student_ids') ||
        Object.prototype.hasOwnProperty.call(patch, 'remove_student_ids');
      const actor = callerOf(req);
      const classId = req.params.classId;
      await patchClassInTransaction(classId, patch, ({ students_added, students_removed }) =>
        buildEntry({
          actor,
          action: hasDelta ? AUDIT_ACTIONS.CLASS_STUDENTS : AUDIT_ACTIONS.CLASS_UPDATE,
          targetType: 'class',
          targetId: classId,
          summary: hasDelta
            ? { students_added, students_removed }
            : { fields: sortedFieldNames(keys) },
          outcome: 'success',
        })
      );
      res.status(200).json(await getClass(classId));
    } catch (err) {
      next(err);
    }
  });

  // POST /api/admin/classes/:classId/reassign — the ONLY teacher-change path
  // (09-01, CLAS-01): claim + bounded drain in classService. The generic PATCH
  // below can no longer flip teacher_id, so ownership can never split across
  // the class/meeting/exam teacher fields. The target uid is validated against
  // the live users document inside the claim transaction.
  router.post('/classes/:classId/reassign', async (req, res, next) => {
    try {
      const teacherId = req.body?.teacher_id;
      if (typeof teacherId !== 'string' || teacherId.length === 0) {
        throw new ApiError('INVALID_TEACHER_ID', 422, 'teacher_id must be a non-empty string');
      }
      const result = await reassignClass(callerOf(req), req.params.classId, teacherId);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/admin/classes/:classId/archive — the archive claim (09-02,
  // CLAS-03). The claim transaction is the single decision point: a repeat or
  // concurrent call is an idempotent 200 no-op, and only the winner drains the
  // cascade and sends notifications. Results are never deleted.
  router.post('/classes/:classId/archive', async (req, res, next) => {
    try {
      const result = await archiveClass(callerOf(req), req.params.classId);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/admin/classes/:classId is a legacy alias for the archive
  // claim: it never deletes the class document ([Route shapes]). The response
  // carries the archive shape (no `deleted` flag) so existing clients tolerate
  // the idempotent repeat; class.delete emission is retired (the enum constant
  // stays for history).
  router.delete('/classes/:classId', async (req, res, next) => {
    try {
      const result = await archiveClass(callerOf(req), req.params.classId);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/admin/products/assign — resolve an exact email match on the
  // server, append the product once, then push through the one notification
  // service. No email is sent anywhere, and a client-supplied uid/role can
  // never select the recipient (D-06, T-04-08). Inside this router so the
  // mount-time requireRole(['admin']) guard applies structurally (A-04).
  router.post('/products/assign', async (req, res, next) => {
    try {
      const { email, product } = req.body ?? {};
      if (typeof email !== 'string' || email.length === 0) {
        throw new ApiError('INVALID_EMAIL', 422, 'email is required');
      }
      if (typeof product !== 'string' || product.length === 0) {
        throw new ApiError('INVALID_PRODUCT', 422, 'product is required');
      }

      // Exact-match lookup over users; an unknown email is a 404 and nothing
      // is written or sent. The full collection is never returned to a client.
      const users = await listDocuments('users');
      const match = users.find((user) => user?.email === email);
      if (!match) {
        throw new ApiError('NOT_FOUND', 404, 'user not found');
      }
      const uid = match.uid;
      const actor = callerOf(req);
      // Read and merge INSIDE the transaction: two concurrent assignments of
      // different products must not lose one another (the same race class
      // patchClassInTransaction solves for class membership).
      const assignedProducts = await runAuditedTransaction(async (transaction) => {
        const ref = db().collection('users').doc(uid);
        const snap = await transaction.get(ref);
        if (!snap.exists) {
          throw new ApiError('NOT_FOUND', 404, 'user not found');
        }
        const current = snap.data() ?? {};
        const existing = Array.isArray(current.assigned_products)
          ? current.assigned_products
          : [];
        const merged = [...new Set([...existing, product])];
        transaction.update(ref, { assigned_products: merged });
        return {
          result: merged,
          audit: buildEntry({
            actor,
            action: AUDIT_ACTIONS.PRODUCT_ASSIGN,
            targetType: 'user',
            targetId: uid,
            summary: { product },
            outcome: 'success',
          }),
        };
      });

      // Post-commit only: the assignment (and its audit row) is durable
      // before any push is attempted. WR-02: a push failure must not turn
      // the committed assignment into a 500 — log it and keep the success.
      try {
        await notifyUser(uid, { kind: 'product-assigned' });
      } catch (err) {
        console.error('[admin-routes] product-assigned push failed', {
          uid,
          error: err && err.message ? err.message : String(err),
        });
      }

      res.status(200).json({ uid, product, assigned_products: assignedProducts });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/admin/announcements — the admin broadcast send (Phase 10,
  // ANNC-01/03). The audience, recipient list and count are resolved on the
  // server inside the audited transaction; the body only names a target and
  // carries the text. Delivery happens after commit and never fails the send:
  // the response stays 200 (a committed announcement is never an error) but
  // carries delivery_failed when nothing could be delivered, so the client
  // never renders a success state it cannot back.
  router.post('/announcements', async (req, res, next) => {
    try {
      const result = await sendAnnouncement(callerOf(req), req.body ?? {});
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  // GET /api/admin/announcements/estimate?audience=&class_id=&uid= — the
  // server-resolved recipient count shown before sending. Registered before
  // the history route; the client never supplies a count.
  router.get('/announcements/estimate', async (req, res, next) => {
    try {
      res.status(200).json(
        await estimateRecipients(req.query.audience, {
          classId: req.query.class_id,
          uid: req.query.uid,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  // GET /api/admin/announcements?limit=&cursor= — newest-first admin history
  // with server-resolved display labels and an opaque cursor.
  router.get('/announcements', async (req, res, next) => {
    try {
      res.status(200).json(
        await listAnnouncements({ limit: req.query.limit, cursor: req.query.cursor })
      );
    } catch (err) {
      next(err);
    }
  });

  // GET /api/admin/dashboard — numeric counts via bounded Firestore
  // aggregations; no document fan-out (T-02-19). Cache-aside scope is the
  // admin-wide dashboard key (validated by the mount auth + fresh role guard).
  router.get('/dashboard', async (_req, res, next) => {
    try {
      const counts = await getOrLoad({
        namespace: 'dashboard',
        scope: 'admin',
        route: 'admin.dashboard',
        loader: async () => {
          const [users, meetings, exams] = await Promise.all([
            countCollection('users'),
            countCollection('meetings'),
            countCollection('exams'),
          ]);
          return { users, meetings, exams };
        },
      });
      res.status(200).json(counts);
    } catch (err) {
      next(err);
    }
  });

  // GET /api/admin/cache/stats — process-local cache counters for operators.
  // Mounted inside this router so admin role + fresh caller profile guards
  // apply; never cached itself.
  router.get('/cache/stats', async (_req, res, next) => {
    try {
      res.status(200).json(getCacheStats());
    } catch (err) {
      next(err);
    }
  });

  // --- Permission management & audit projection (Phase 6) -------------------

  // PATCH /api/admin/teachers/:uid/permissions — the only grant/revoke path.
  // The field is server-owned: this route (behind the admin mount) is the sole
  // writer and the change is audited in the same transaction. `permissions`
  // must never be added to MUTABLE_USER_FIELDS.
  router.patch('/teachers/:uid/permissions', async (req, res, next) => {
    try {
      const patch = req.body;
      if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
        throw new ApiError('INVALID_PERMISSION', 422, 'permissions must be an object');
      }
      // authorizePrivileged populates req.caller on the admin mount; the
      // fallback only serves unit apps that mount this router without it.
      const actor = callerOf(req);
      const merged = await setPermissions(actor, req.params.uid, patch);
      res.status(200).json(merged);
    } catch (err) {
      next(err);
    }
  });

  // GET /api/admin/audit — the only read path for audit_logs (rules deny all
  // client access). Cursor pagination; the projection never leaks expire_at.
  // Every parameter is validated inside listAudit against AUDIT_FILTER_SHAPES;
  // unknown query parameters are ignored.
  router.get('/audit', async (req, res, next) => {
    try {
      res.status(200).json(
        await listAudit({
          limit: req.query.limit,
          cursor: req.query.cursor,
          actor: req.query.actor,
          action: req.query.action,
          target: req.query.target,
          from: req.query.from,
          to: req.query.to,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  // GET /api/admin/teachers?limit=&cursor= — the permissions screen projection:
  // teacher documents only, newest-first by (created_at, document id), with the
  // exact fields the admin UI renders and the default-deny permission map.
  router.get('/teachers', async (req, res, next) => {
    try {
      res.status(200).json(
        await listTeachersPage({ limit: req.query.limit, cursor: req.query.cursor })
      );
    } catch (err) {
      next(err);
    }
  });

  // --- On-behalf actions (Phase 7) -----------------------------------------
  //
  // The admin acts FOR a selected teacher: resolveActionContext validates the
  // target and separates actor from subject, and the service writes ownership
  // to the teacher while co-writing one attributed audit entry. The target's
  // permission flags are never read (A-06).

  // POST /api/admin/on-behalf/meetings — schedule a meeting owned by the
  // selected teacher. A class owned by a different teacher is 409.
  router.post('/on-behalf/meetings', async (req, res, next) => {
    try {
      const ctx = await resolveActionContext(req, req.body?.teacher_id);
      const meeting = await createMeeting(ctx, req.body ?? {});
      res.status(200).json(meeting);
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/admin/on-behalf/meetings/:meetingId/status — start or end a
  // meeting for the selected teacher. Attribution is derived from the meeting's
  // stored owner; a mismatched selection is 409 TARGET_MISMATCH.
  router.patch('/on-behalf/meetings/:meetingId/status', async (req, res, next) => {
    try {
      const ctx = await resolveActionContext(req, req.body?.teacher_id);
      const result = await setStatus(
        req.params.meetingId,
        req.body?.status,
        undefined,
        ctx
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/admin/on-behalf/meetings/:meetingId/cancel — cancel a scheduled
  // meeting for the selected teacher. A cancelled meeting is terminal and its
  // join route stops releasing the room secret; a repeat is an idempotent 200.
  // A cancel cannot eject participants already inside the public Jitsi room
  // (metadata only, documented limitation A-08-10).
  router.post('/on-behalf/meetings/:meetingId/cancel', async (req, res, next) => {
    try {
      const ctx = await resolveActionContext(req, req.body?.teacher_id);
      const result = await cancelMeeting(req.params.meetingId, ctx);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/admin/on-behalf/exams — create a draft exam owned by the
  // selected teacher. A class owned by a different teacher is 409.
  router.post('/on-behalf/exams', async (req, res, next) => {
    try {
      const ctx = await resolveActionContext(req, req.body?.teacher_id);
      const exam = await createExam(ctx, req.body ?? {});
      res.status(200).json(exam);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/admin/on-behalf/exams/:examId/publish — publish the selected
  // teacher's exam. A picker that disagrees with the stored owner is 409.
  router.post('/on-behalf/exams/:examId/publish', async (req, res, next) => {
    try {
      const ctx = await resolveActionContext(req, req.body?.teacher_id);
      const result = await publishExam(req.params.examId, undefined, ctx);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/admin/on-behalf/exams/:examId/close — close the selected
  // teacher's exam. Close is always allowed: a student who already started is
  // protected by their attempt deadline, while everyone else is exactly who
  // closing stops (Phase 8 attempt continuity).
  router.post('/on-behalf/exams/:examId/close', async (req, res, next) => {
    try {
      const ctx = await resolveActionContext(req, req.body?.teacher_id);
      const result = await closeExam(req.params.examId, ctx);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/admin/on-behalf/exams/:examId/unpublish — return the selected
  // teacher's exam to draft. Refused with 409 EXAM_HAS_ATTEMPTS once any
  // student has an attempt record (close is the safe action then); the
  // picker must name the stored owner or the call is 409 TARGET_MISMATCH.
  router.post('/on-behalf/exams/:examId/unpublish', async (req, res, next) => {
    try {
      const ctx = await resolveActionContext(req, req.body?.teacher_id);
      const result = await unpublishExam(req.params.examId, ctx);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createAdminRouter };
