'use strict';

// 07-01 Task 1 (TDD): admin-on-behalf meeting routes. Unit-style route tests:
// a fake Firestore with a runTransaction retry seam, a local Express app with
// the same requireRole mount as app.js, and an injectable target-profile
// reader. No emulator, live project, network egress or credential is involved.

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const {
  ApiError,
  requireRole,
  errorHandler,
  resolveActionContext,
  __setTargetProfileReader,
  __resetTargetProfileReader,
} = require('../src/middleware');
const { createAdminRouter } = require('../src/routes/adminRoutes');
const { createTeacherRouter } = require('../src/routes/teacherRoutes');
const {
  __setFirestoreProvider,
  __setNotifierProvider,
  __resetProviders,
  projectMeetingMetadata,
} = require('../src/services/meetingService');

// --- fake Firestore with the retry hook (same seam as adminRoutes.test.js) ---

function fakeFirestore(initial = {}) {
  const store = structuredClone(initial);
  const calls = [];
  let retryHook = null;
  let auditCounter = 0;

  function snapshot(name, id) {
    const data =
      store[name] && Object.prototype.hasOwnProperty.call(store[name], id)
        ? store[name][id]
        : undefined;
    return {
      exists: data !== undefined,
      data: () => (data === undefined ? undefined : { ...data }),
    };
  }

  function docRef(name, id) {
    return {
      _name: name,
      _id: id,
      async get() {
        calls.push({ kind: 'doc-get', name, id });
        return snapshot(name, id);
      },
      async set(data) {
        calls.push({ kind: 'set', name, id, data });
        store[name] = store[name] || {};
        store[name][id] = { ...data };
      },
      async update(patch) {
        calls.push({ kind: 'doc-update', name, id, patch });
        if (!store[name] || !store[name][id]) {
          throw new Error(`missing document ${name}/${id}`);
        }
        Object.assign(store[name][id], patch);
      },
    };
  }

  const fake = {
    calls,
    store,
    setRetryHook(fn) {
      retryHook = fn;
    },
    collection(name) {
      return {
        doc(id) {
          // audit_logs documents are auto-id: each call must be a distinct
          // document so a committed row is never overwritten by a later one.
          if (name === 'audit_logs') return docRef(name, `audit-${++auditCounter}`);
          return docRef(name, id);
        },
        async get() {
          const docs = Object.entries(store[name] || {}).map(([id, data]) => ({
            id,
            data: () => ({ ...data }),
          }));
          return { docs };
        },
      };
    },
    async runTransaction(updateFunction) {
      calls.push({ kind: 'runTransaction' });
      let result;
      // Emulate Firestore's callback retry: the first attempt is discarded and
      // the callback re-runs against the committed state.
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const pending = [];
        const tx = {
          async get(ref) {
            calls.push({ kind: 'tx-get', name: ref._name, id: ref._id });
            return snapshot(ref._name, ref._id);
          },
          set(ref, data) {
            calls.push({ kind: 'tx-set', name: ref._name, id: ref._id, data });
            pending.push(() => {
              store[ref._name] = store[ref._name] || {};
              store[ref._name][ref._id] = { ...data };
            });
          },
          update(ref, data) {
            calls.push({ kind: 'tx-update', name: ref._name, id: ref._id, data });
            pending.push(() => Object.assign(store[ref._name][ref._id], data));
          },
        };
        result = await updateFunction(tx);
        if (attempt === 0 && retryHook) {
          const hook = retryHook;
          retryHook = null;
          hook();
          continue;
        }
        for (const commit of pending) commit();
        break;
      }
      return result;
    },
  };
  return fake;
}

function profiles() {
  return {
    'teacher-1': { uid: 'teacher-1', email: 't1@example.test', role: 'teacher' },
    'teacher-2': { uid: 'teacher-2', email: 't2@example.test', role: 'teacher' },
    'student-1': { uid: 'student-1', email: 's1@example.test', role: 'student' },
  };
}

async function withHarness(fake, seedProfiles, fn) {
  const notifications = [];
  __setFirestoreProvider(() => fake);
  __setNotifierProvider(async (classId, payload) => {
    notifications.push({ classId, payload });
  });
  __setTargetProfileReader(async (uid) => seedProfiles[uid] ?? null);
  try {
    return await fn({ notifications });
  } finally {
    __resetProviders();
    __resetTargetProfileReader();
  }
}

function makeApp() {
  const app = express();
  app.use(express.json());
  // The real app.js runs authenticate() + authorizePrivileged(); this stub
  // keeps the same contract (req.user + req.caller) so the mount guard and the
  // context resolver are exercised, never bypassed.
  app.use((req, _res, next) => {
    const token = /^Bearer\s+(\S+)$/i.exec(req.get('Authorization') || '')?.[1];
    if (!token) return next(new ApiError('UNAUTHENTICATED', 401, 'Missing token'));
    if (token === 'admin-token') {
      req.user = { uid: 'admin-1', role: 'admin' };
      req.caller = {
        uid: 'admin-1',
        role: 'admin',
        email: 'admin@example.test',
        permissions: {}, // an empty map must still enable on-behalf
      };
    } else {
      req.user = { uid: 'teacher-1', role: 'teacher' };
      req.caller = {
        uid: 'teacher-1',
        role: 'teacher',
        email: 'teacher-1@example.test',
        permissions: {},
      };
    }
    return next();
  });
  app.use('/admin', requireRole(['admin']), createAdminRouter());
  app.use('/teacher', requireRole(['teacher', 'admin']), createTeacherRouter());
  app.use(errorHandler);
  return app;
}

async function withServer(fn) {
  const server = await new Promise((resolve) => {
    const instance = makeApp().listen(0, '127.0.0.1', () => resolve(instance));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function request(base, method, path, token, body) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return fetch(`${base}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

function seededState() {
  return {
    users: {},
    classes: {
      'class-1': {
        class_id: 'class-1',
        batch_name: 'Batch A',
        teacher_id: 'teacher-1',
        student_ids: [],
      },
      'class-2': {
        class_id: 'class-2',
        batch_name: 'Batch B',
        teacher_id: 'teacher-2',
        student_ids: [],
      },
    },
    meetings: {},
    audit_logs: {},
  };
}

// --- resolveActionContext: actor vs subject --------------------------------

test('resolveActionContext separates the admin actor from the teacher target', async () => {
  __setTargetProfileReader(async (uid) => profiles()[uid] ?? null);
  try {
    const ctx = await resolveActionContext(
      { caller: { uid: 'admin-1', role: 'admin', email: 'admin@example.test', permissions: {} } },
      'teacher-1'
    );
    assert.deepEqual(ctx, {
      actorUid: 'admin-1',
      actorRole: 'admin',
      actorEmail: 'admin@example.test',
      teacherUid: 'teacher-1',
      override: true,
    });
  } finally {
    __resetTargetProfileReader();
  }
});

test('resolveActionContext rejects a missing target with 404 TARGET_NOT_FOUND', async () => {
  __setTargetProfileReader(async () => null);
  try {
    await assert.rejects(
      () =>
        resolveActionContext(
          { caller: { uid: 'admin-1', role: 'admin', email: null, permissions: {} } },
          'ghost'
        ),
      (err) => err instanceof ApiError && err.status === 404 && err.code === 'TARGET_NOT_FOUND'
    );
  } finally {
    __resetTargetProfileReader();
  }
});

test('resolveActionContext rejects a non-teacher target with 422 INVALID_TEACHER_ID', async () => {
  __setTargetProfileReader(async (uid) => profiles()[uid] ?? null);
  try {
    await assert.rejects(
      () =>
        resolveActionContext(
          { caller: { uid: 'admin-1', role: 'admin', email: null, permissions: {} } },
          'student-1'
        ),
      (err) => err instanceof ApiError && err.status === 422 && err.code === 'INVALID_TEACHER_ID'
    );
  } finally {
    __resetTargetProfileReader();
  }
});

test('resolveActionContext rejects a teacher naming another uid and a student caller', async () => {
  __setTargetProfileReader(async (uid) => profiles()[uid] ?? null);
  try {
    await assert.rejects(
      () =>
        resolveActionContext(
          { caller: { uid: 'teacher-1', role: 'teacher', email: null, permissions: {} } },
          'teacher-2'
        ),
      (err) => err instanceof ApiError && err.status === 403 && err.code === 'FORBIDDEN'
    );
    await assert.rejects(
      () =>
        resolveActionContext(
          { caller: { uid: 'student-1', role: 'student', email: null, permissions: {} } },
          'teacher-1'
        ),
      (err) => err instanceof ApiError && err.status === 403 && err.code === 'FORBIDDEN'
    );
    // A teacher with no requested target acts as themselves, override false.
    const self = await resolveActionContext(
      { caller: { uid: 'teacher-1', role: 'teacher', email: 't1@example.test', permissions: {} } },
      null
    );
    assert.deepEqual(self, {
      actorUid: 'teacher-1',
      actorRole: 'teacher',
      actorEmail: 't1@example.test',
      teacherUid: 'teacher-1',
      override: false,
    });
  } finally {
    __resetTargetProfileReader();
  }
});

// --- POST /admin/on-behalf/meetings -----------------------------------------

test('admin schedules a meeting owned by the selected teacher with one attributed audit entry', async () => {
  const fake = fakeFirestore(seededState());
  await withHarness(fake, profiles(), async () => {
    await withServer(async (base) => {
      const res = await request(base, 'POST', '/admin/on-behalf/meetings', 'admin-token', {
        teacher_id: 'teacher-1',
        class_id: 'class-1',
        title: 'Admin scheduled',
        scheduled_time: Date.now(),
      });
      assert.equal(res.status, 200);
      const meeting = await res.json();
      assert.equal(meeting.teacher_id, 'teacher-1', 'ownership is the teacher, never the admin');
      assert.match(meeting.jitsi_room_name, /^ec-[A-Za-z0-9_-]{24}$/);

      const stored = Object.values(fake.store.meetings);
      assert.equal(stored.length, 1);
      assert.equal(stored[0].teacher_id, 'teacher-1');
      assert.notEqual(stored[0].teacher_id, 'admin-1');

      const audits = Object.values(fake.store.audit_logs);
      assert.equal(audits.length, 1);
      const entry = audits[0];
      assert.equal(entry.actor_uid, 'admin-1');
      assert.equal(entry.actor_role, 'admin');
      assert.equal(entry.on_behalf_of, 'teacher-1');
      assert.equal(entry.action, 'meeting.create');
      assert.equal(entry.target_type, 'meeting');
      assert.equal(entry.target_id, meeting.meeting_id);
      assert.deepEqual(Object.keys(entry.summary), ['class_id']);
      assert.equal(entry.summary.class_id, 'class-1');
      assert.ok(!JSON.stringify(entry.summary).includes(meeting.jitsi_room_name));
      assert.ok(!JSON.stringify(entry.summary).includes('Admin scheduled'));
    });
  });
});

test('on-behalf create rejects a missing target with 404 and a student target with 422', async () => {
  const fake = fakeFirestore(seededState());
  await withHarness(fake, profiles(), async () => {
    await withServer(async (base) => {
      const missing = await request(base, 'POST', '/admin/on-behalf/meetings', 'admin-token', {
        teacher_id: 'ghost',
        class_id: 'class-1',
        title: 'x',
        scheduled_time: Date.now(),
      });
      assert.equal(missing.status, 404);
      assert.equal((await missing.json()).error.code, 'TARGET_NOT_FOUND');

      const student = await request(base, 'POST', '/admin/on-behalf/meetings', 'admin-token', {
        teacher_id: 'student-1',
        class_id: 'class-1',
        title: 'x',
        scheduled_time: Date.now(),
      });
      assert.equal(student.status, 422);
      assert.equal((await student.json()).error.code, 'INVALID_TEACHER_ID');

      assert.deepEqual(Object.keys(fake.store.meetings), []);
      assert.deepEqual(Object.keys(fake.store.audit_logs), []);
    });
  });
});

test('on-behalf create in another teacher\'s class is 409 and writes nothing', async () => {
  const fake = fakeFirestore(seededState());
  await withHarness(fake, profiles(), async () => {
    await withServer(async (base) => {
      const res = await request(base, 'POST', '/admin/on-behalf/meetings', 'admin-token', {
        teacher_id: 'teacher-1',
        class_id: 'class-2', // owned by teacher-2
        title: 'Split brain',
        scheduled_time: Date.now(),
      });
      assert.equal(res.status, 409);
      assert.equal((await res.json()).error.code, 'CLASS_TEACHER_MISMATCH');
      assert.deepEqual(Object.keys(fake.store.meetings), []);
      assert.deepEqual(Object.keys(fake.store.audit_logs), []);
    });
  });
});

test('a forced transaction retry still commits exactly one audit entry', async () => {
  const fake = fakeFirestore(seededState());
  fake.setRetryHook(() => {
    // A concurrent writer commits between the two callback attempts.
    fake.store.classes['class-1'].batch_name = 'Renamed';
  });
  await withHarness(fake, profiles(), async () => {
    await withServer(async (base) => {
      const res = await request(base, 'POST', '/admin/on-behalf/meetings', 'admin-token', {
        teacher_id: 'teacher-1',
        class_id: 'class-1',
        title: 'Retry',
        scheduled_time: Date.now(),
      });
      assert.equal(res.status, 200);
      assert.equal(Object.keys(fake.store.meetings).length, 1);
      assert.equal(Object.keys(fake.store.audit_logs).length, 1);
    });
  });
});

// --- Task 2: on-behalf meeting status ---------------------------------------

function seededMeeting(status = 'scheduled', teacherId = 'teacher-1') {
  return {
    ...seededState(),
    meetings: {
      'meeting-1': {
        meeting_id: 'meeting-1',
        class_id: 'class-1',
        teacher_id: teacherId,
        title: 'Live class',
        scheduled_time: Date.now(),
        jitsi_room_name: `ec-${'a'.repeat(24)}`,
        status,
      },
      'meeting-2': {
        meeting_id: 'meeting-2',
        class_id: 'class-2',
        teacher_id: 'teacher-2',
        title: 'Other class',
        scheduled_time: Date.now(),
        jitsi_room_name: `ec-${'c'.repeat(24)}`,
        status: 'scheduled',
      },
    },
  };
}

test('admin status change is attributed to the subject and claimed once', async () => {
  const fake = fakeFirestore(seededMeeting());
  await withHarness(fake, profiles(), async ({ notifications }) => {
    await withServer(async (base) => {
      const body = { teacher_id: 'teacher-1', status: 'ongoing' };
      const first = await request(
        base, 'PATCH', '/admin/on-behalf/meetings/meeting-1/status', 'admin-token', body
      );
      assert.equal(first.status, 200);
      assert.deepEqual(await first.json(), { meeting_id: 'meeting-1', status: 'ongoing' });
      assert.equal(fake.store.meetings['meeting-1'].status, 'ongoing');
      assert.equal(notifications.length, 1);

      const audits = Object.values(fake.store.audit_logs);
      assert.equal(audits.length, 1);
      const entry = audits[0];
      assert.equal(entry.actor_uid, 'admin-1');
      assert.equal(entry.on_behalf_of, 'teacher-1');
      assert.equal(entry.action, 'meeting.status');
      assert.deepEqual(Object.keys(entry.summary), ['status']);
      assert.equal(entry.summary.status, 'ongoing');

      // A repeat transition is idempotent: 200, no second audit row, no push.
      const second = await request(
        base, 'PATCH', '/admin/on-behalf/meetings/meeting-1/status', 'admin-token', body
      );
      assert.equal(second.status, 200);
      assert.deepEqual(await second.json(), { meeting_id: 'meeting-1', status: 'ongoing' });
      assert.equal(Object.keys(fake.store.audit_logs).length, 1);
      assert.equal(notifications.length, 1);
    });
  });
});

test('admin status change with a mismatched teacher is 409 and writes nothing', async () => {
  const fake = fakeFirestore(seededMeeting());
  await withHarness(fake, profiles(), async ({ notifications }) => {
    await withServer(async (base) => {
      const res = await request(
        base,
        'PATCH',
        '/admin/on-behalf/meetings/meeting-1/status',
        'admin-token',
        { teacher_id: 'teacher-2', status: 'ended' }
      );
      assert.equal(res.status, 409);
      assert.equal((await res.json()).error.code, 'TARGET_MISMATCH');
      assert.equal(fake.store.meetings['meeting-1'].status, 'scheduled');
      assert.equal(Object.keys(fake.store.audit_logs).length, 0);
      assert.equal(notifications.length, 0);
    });
  });
});

test('a teacher still cannot change another teacher\'s meeting and writes no audit', async () => {
  const fake = fakeFirestore(seededMeeting());
  await withHarness(fake, profiles(), async ({ notifications }) => {
    await withServer(async (base) => {
      // 'ended' skips the scheduleClasses gate so the ownership check itself
      // is what rejects the request.
      const res = await request(
        base, 'PATCH', '/teacher/meetings/meeting-2/status', 'teacher-token', { status: 'ended' }
      );
      assert.equal(res.status, 403);
      assert.equal(fake.store.meetings['meeting-2'].status, 'scheduled');
      assert.equal(Object.keys(fake.store.audit_logs).length, 0);
      assert.equal(notifications.length, 0);
    });
  });
});

test('meeting metadata projects teacher_id and never the room name', () => {
  const projected = projectMeetingMetadata({
    meeting_id: 'm1',
    class_id: 'c1',
    teacher_id: 't1',
    title: 'x',
    scheduled_time: Date.now(),
    status: 'scheduled',
    jitsi_room_name: `ec-${'a'.repeat(24)}`,
  });
  assert.equal(projected.teacher_id, 't1');
  assert.ok(!Object.prototype.hasOwnProperty.call(projected, 'jitsi_room_name'));
});

test('an admin mutation on /teacher is 422 without a target while the read stays 200', async () => {
  const fake = fakeFirestore(seededMeeting());
  await withHarness(fake, profiles(), async () => {
    await withServer(async (base) => {
      const patch = await request(
        base, 'PATCH', '/teacher/meetings/meeting-1/status', 'admin-token', { status: 'ended' }
      );
      assert.equal(patch.status, 422);
      assert.equal((await patch.json()).error.code, 'INVALID_TEACHER_ID');

      const read = await request(base, 'GET', '/teacher/meetings', 'admin-token');
      assert.equal(read.status, 200);
      assert.equal(Array.isArray(await read.json()), true);
    });
  });
});
