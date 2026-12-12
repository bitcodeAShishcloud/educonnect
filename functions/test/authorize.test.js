'use strict';

// 06-01 Task 2 (TDD RED): fresh-read caller context and permission gates.
// Pure unit tests: the profile reader is injected, so no emulator, network or
// credential is involved. The default reader is exercised through the same
// injectable Firestore provider seam the services use.

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  authorizePrivileged,
  requirePermission,
  ApiError,
  __setCallerProfileReader,
  __resetCallerProfileReader,
} = require('../src/middleware');
const {
  __setFirestoreProvider,
  __resetFirestoreProvider,
} = require('../src/services/firestoreService');

function invoke(middleware, req) {
  return new Promise((resolve) => {
    middleware(req, {}, (err) => resolve(err));
  });
}

function teacherRequest() {
  return { user: { uid: 'teacher-1', role: 'teacher' } };
}

// --- authorizePrivileged --------------------------------------------------

test('a missing caller profile fails closed with 403 FORBIDDEN', async () => {
  __setCallerProfileReader(async () => null);
  try {
    const req = teacherRequest();
    const err = await invoke(authorizePrivileged, req);
    assert.ok(err instanceof ApiError);
    assert.equal(err.status, 403);
    assert.equal(err.code, 'FORBIDDEN');
    assert.equal(req.caller, undefined);
  } finally {
    __resetCallerProfileReader();
  }
});

test('a document/claim role divergence fails closed with 401 TOKEN_STALE', async () => {
  __setCallerProfileReader(async () => ({
    role: 'teacher',
    email: 'demoted@example.test',
    permissions: {},
  }));
  try {
    const req = { user: { uid: 'admin-1', role: 'admin' } };
    const err = await invoke(authorizePrivileged, req);
    assert.ok(err instanceof ApiError);
    assert.equal(err.status, 401);
    assert.equal(err.code, 'TOKEN_STALE');
    assert.equal(req.caller, undefined, 'a stale caller must not reach the handler');
  } finally {
    __resetCallerProfileReader();
  }
});

test('attaches the fresh caller context from the profile', async () => {
  __setCallerProfileReader(async () => ({
    role: 'teacher',
    email: 'teacher@example.test',
    permissions: { scheduleClasses: true },
  }));
  try {
    const req = teacherRequest();
    const err = await invoke(authorizePrivileged, req);
    assert.equal(err, undefined);
    assert.deepEqual(req.caller, {
      uid: 'teacher-1',
      role: 'teacher',
      email: 'teacher@example.test',
      permissions: { scheduleClasses: true },
    });
  } finally {
    __resetCallerProfileReader();
  }
});

test('an absent permissions map is attached as an empty default-deny map', async () => {
  __setCallerProfileReader(async () => ({ role: 'teacher' }));
  try {
    const req = teacherRequest();
    await invoke(authorizePrivileged, req);
    assert.deepEqual(req.caller.permissions, {});
    assert.equal(req.caller.email, null);
  } finally {
    __resetCallerProfileReader();
  }
});

test('re-reads the profile on every request with no module-scope cache', async () => {
  let reads = 0;
  __setCallerProfileReader(async () => {
    reads += 1;
    return reads === 1
      ? { role: 'teacher', email: 't@example.test', permissions: { scheduleClasses: true } }
      : { role: 'teacher', email: 't@example.test', permissions: {} };
  });
  try {
    const first = teacherRequest();
    const second = teacherRequest();
    await invoke(authorizePrivileged, first);
    await invoke(authorizePrivileged, second);
    assert.equal(reads, 2, 'every request must re-read the profile');
    assert.deepEqual(first.caller.permissions, { scheduleClasses: true });
    assert.deepEqual(second.caller.permissions, {}, 'a revoked flag must not survive a request');
  } finally {
    __resetCallerProfileReader();
  }
});

test('the default reader resolves users/{uid} through the firestore service seam', async () => {
  __setFirestoreProvider(() => ({
    collection(name) {
      assert.equal(name, 'users');
      return {
        doc(id) {
          assert.equal(id, 'teacher-1');
          return {
            async get() {
              return {
                exists: true,
                data: () => ({
                  role: 'teacher',
                  email: 'seam@example.test',
                  permissions: { createExams: true },
                }),
              };
            },
          };
        },
      };
    },
  }));
  try {
    const req = teacherRequest();
    const err = await invoke(authorizePrivileged, req);
    assert.equal(err, undefined);
    assert.equal(req.caller.email, 'seam@example.test');
    assert.deepEqual(req.caller.permissions, { createExams: true });
  } finally {
    __resetFirestoreProvider();
  }
});

// --- requirePermission ----------------------------------------------------

function callerRequest(caller) {
  return { caller };
}

test('requirePermission admits an admin without any flag', async () => {
  const err = await invoke(
    requirePermission('scheduleClasses'),
    callerRequest({ uid: 'admin-1', role: 'admin', permissions: {} })
  );
  assert.equal(err, undefined);
});

test('requirePermission admits only a literal true flag', async () => {
  const err = await invoke(
    requirePermission('scheduleClasses'),
    callerRequest({ uid: 't1', role: 'teacher', permissions: { scheduleClasses: true } })
  );
  assert.equal(err, undefined);
});

test('requirePermission denies false, absent and non-boolean values', async () => {
  const cases = [
    { scheduleClasses: false },
    {},
    { scheduleClasses: 'true' },
    { scheduleClasses: 1 },
    { scheduleClasses: null },
  ];
  for (const permissions of cases) {
    const err = await invoke(
      requirePermission('scheduleClasses'),
      callerRequest({ uid: 't1', role: 'teacher', permissions })
    );
    assert.ok(err instanceof ApiError, `permissions ${JSON.stringify(permissions)} must deny`);
    assert.equal(err.status, 403);
    assert.equal(err.code, 'PERMISSION_REQUIRED');
  }
});

test('requirePermission denies when no caller context was attached', async () => {
  const err = await invoke(requirePermission('createExams'), {});
  assert.ok(err instanceof ApiError);
  assert.equal(err.code, 'PERMISSION_REQUIRED');
});

test('requirePermission rejects an unknown permission name at construction', () => {
  assert.throws(() => requirePermission('notAPermission'));
  assert.throws(() => requirePermission(''));
});
