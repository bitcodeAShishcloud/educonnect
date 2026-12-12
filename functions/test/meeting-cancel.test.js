'use strict';

// 08-02 (TDD): meeting cancellation as a real shared transition.
//
// Task 1: cancelMeeting claim + attributed admin route.
// Task 2: join gate after membership and the terminal-status guard.
//
// The Firestore handle and notifier are injected fakes: no emulator, FCM,
// credentials or network. Run with `node --test functions/test/meeting-cancel.test.js`.

const { afterEach, test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const {
  requireRole,
  errorHandler,
  __setTargetProfileReader,
  __resetTargetProfileReader,
} = require('../src/middleware');
const { createAdminRouter } = require('../src/routes/adminRoutes');
const meetingService = require('../src/services/meetingService');

const ADMIN_CTX = {
  actorUid: 'admin-1',
  actorRole: 'admin',
  actorEmail: 'admin@example.test',
  teacherUid: 'teacher-1',
  override: true,
};
const TEACHER_CTX = {
  actorUid: 'teacher-1',
  actorRole: 'teacher',
  actorEmail: null,
  teacherUid: 'teacher-1',
  override: false,
};

// --- fake Firestore with a retry seam (same shape as exam-close.test.js) ---

function fakeFirestore(initial = {}) {
  const store = Object.fromEntries(
    Object.entries(initial).map(([name, docs]) => [
      name,
      Object.fromEntries(
        Object.entries(docs ?? {}).map(([id, data]) => [
          id,
          data && typeof data === 'object' ? { ...data } : data,
        ])
      ),
    ])
  );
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
        return snapshot(name, id);
      },
      async set(data) {
        store[name] = store[name] || {};
        store[name][id] = { ...data };
      },
      async update(patch) {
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
          if (name === 'audit_logs') return docRef(name, `audit-${++auditCounter}`);
          return docRef(name, id);
        },
      };
    },
    async runTransaction(updateFunction) {
      calls.push({ kind: 'runTransaction' });
      let result;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const pending = [];
        const tx = {
          async get(ref) {
            return snapshot(ref._name, ref._id);
          },
          set(ref, data) {
            pending.push(() => {
              store[ref._name] = store[ref._name] || {};
              store[ref._name][ref._id] = { ...data };
            });
          },
          update(ref, data) {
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

function meetingDoc(overrides = {}) {
  return {
    meeting_id: 'meeting-1',
    class_id: 'class-1',
    teacher_id: 'teacher-1',
    title: 'Cancel me',
    scheduled_time: { toMillis: () => 2_000_000_000_000 },
    jitsi_room_name: 'ec-secret-room-name',
    status: 'scheduled',
    ...overrides,
  };
}

function seeded(meeting = meetingDoc(), extra = {}) {
  return {
    meetings: { 'meeting-1': meeting },
    classes: {},
    audit_logs: {},
    ...extra,
  };
}

function useInjectedDeps(fake) {
  meetingService.__setFirestoreProvider(() => fake);
}

function useNotifier(calls) {
  meetingService.__setNotifierProvider(async (classId, payload) => {
    calls.push({ classId, payload });
  });
}

afterEach(() => {
  meetingService.__resetProviders();
});

function auditEntries(fake) {
  return Object.values(fake.store.audit_logs ?? {});
}

// --- join gate after membership + terminal status guard ---------------------

function classDoc(overrides = {}) {
  return {
    class_id: 'class-1',
    batch_name: 'batch',
    teacher_id: 'teacher-1',
    student_ids: ['student-1'],
    ...overrides,
  };
}

test('a cancelled meeting refuses join with 409 MEETING_CANCELLED and no room field for members and the owner', async () => {
  const fake = fakeFirestore({
    meetings: { 'meeting-1': meetingDoc({ status: 'cancelled' }) },
    classes: { 'class-1': classDoc() },
  });
  useInjectedDeps(fake);

  for (const [uid, role] of [
    ['student-1', 'student'],
    ['teacher-1', 'teacher'],
  ]) {
    await assert.rejects(
      () => meetingService.getJoinInfo(uid, 'meeting-1', role),
      (err) => {
        assert.equal(err.code, 'MEETING_CANCELLED');
        assert.equal(err.status, 409);
        assert.equal(JSON.stringify({ code: err.code, message: err.message }).includes('ec-secret-room-name'), false);
        return true;
      },
      `${role} must be refused after membership`
    );
  }
});

test('an outsider still receives 403 before any status disclosure on a cancelled meeting', async () => {
  const fake = fakeFirestore({
    meetings: { 'meeting-1': meetingDoc({ status: 'cancelled' }) },
    classes: { 'class-1': classDoc() },
  });
  useInjectedDeps(fake);

  await assert.rejects(
    () => meetingService.getJoinInfo('outsider-1', 'meeting-1', 'student'),
    (err) => err.code === 'FORBIDDEN' && err.status === 403
  );
});

test('a scheduled meeting still releases the room info to a member', async () => {
  const fake = fakeFirestore({
    meetings: { 'meeting-1': meetingDoc() },
    classes: { 'class-1': classDoc() },
  });
  useInjectedDeps(fake);

  const info = await meetingService.getJoinInfo('student-1', 'meeting-1', 'student');
  assert.equal(info.jitsi_room_name, 'ec-secret-room-name');
  assert.equal(info.join_url, 'https://meet.jit.si/ec-secret-room-name');
});

test('setStatus on a cancelled meeting is 409 INVALID_STATUS and leaves it cancelled', async () => {
  const fake = fakeFirestore(seeded(meetingDoc({ status: 'cancelled' })));
  useInjectedDeps(fake);
  const notifications = [];
  useNotifier(notifications);

  await assert.rejects(
    () => meetingService.setStatus('meeting-1', 'ongoing', undefined, ADMIN_CTX),
    (err) => err.code === 'INVALID_STATUS' && err.status === 409
  );
  assert.equal(fake.store.meetings['meeting-1'].status, 'cancelled');
  assert.equal(notifications.length, 0);
  assert.equal(auditEntries(fake).length, 0);
});

test('setStatus still rejects the cancelled value itself with 422 (LOCKED_STATUSES unchanged)', async () => {
  const fake = fakeFirestore(seeded());
  useInjectedDeps(fake);

  await assert.rejects(
    () => meetingService.setStatus('meeting-1', 'cancelled', undefined, ADMIN_CTX),
    (err) => err.code === 'INVALID_STATUS' && err.status === 422
  );
  assert.equal(fake.store.meetings['meeting-1'].status, 'scheduled');
});

test('MEETING_STATUSES is the persisted enum including cancelled while LOCKED_STATUSES stays teacher-settable', () => {
  assert.ok(meetingService.MEETING_STATUSES.includes('cancelled'));
  assert.equal(meetingService.LOCKED_STATUSES.includes('cancelled'), false);
  for (const status of meetingService.LOCKED_STATUSES) {
    assert.ok(meetingService.MEETING_STATUSES.includes(status));
  }
});


test('cancel stores cancelled + cancelled_at, notifies once with only kind/classId/meetingId and audits both identities', async () => {
  const fake = fakeFirestore(seeded());
  useInjectedDeps(fake);
  const notifications = [];
  useNotifier(notifications);

  const result = await meetingService.cancelMeeting('meeting-1', ADMIN_CTX);

  assert.deepEqual(result, { meeting_id: 'meeting-1', status: 'cancelled' });
  const stored = fake.store.meetings['meeting-1'];
  assert.equal(stored.status, 'cancelled');
  assert.ok(stored.cancelled_at, 'cancelled_at must be written');

  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].classId, 'class-1');
  assert.deepEqual(Object.keys(notifications[0].payload).sort(), [
    'classId',
    'kind',
    'meetingId',
  ]);
  assert.equal(notifications[0].payload.kind, 'meeting-cancelled');
  assert.equal(JSON.stringify(notifications[0].payload).includes('ec-secret-room-name'), false);

  const audits = auditEntries(fake);
  assert.equal(audits.length, 1);
  assert.equal(audits[0].action, 'meeting.cancel');
  assert.equal(audits[0].actor_uid, 'admin-1');
  assert.equal(audits[0].on_behalf_of, 'teacher-1');
  assert.equal(audits[0].target_type, 'meeting');
  assert.equal(audits[0].target_id, 'meeting-1');
  assert.deepEqual(Object.keys(audits[0].summary), ['status']);
  assert.equal(audits[0].summary.status, 'cancelled');
});

test('a second cancel is a 200 no-op with no second notification and no second audit row', async () => {
  const fake = fakeFirestore(seeded());
  useInjectedDeps(fake);
  const notifications = [];
  useNotifier(notifications);

  const first = await meetingService.cancelMeeting('meeting-1', ADMIN_CTX);
  const second = await meetingService.cancelMeeting('meeting-1', ADMIN_CTX);

  assert.deepEqual(first, { meeting_id: 'meeting-1', status: 'cancelled' });
  assert.deepEqual(second, { meeting_id: 'meeting-1', status: 'cancelled' });
  assert.equal(notifications.length, 1, 'a repeat cancel must not send a second push');
  assert.equal(auditEntries(fake).length, 1, 'a repeat cancel must not write a second audit row');
});

test('WR-02: a post-commit push failure does not abort a committed cancel or status change', async () => {
  const fake = fakeFirestore(seeded());
  useInjectedDeps(fake);
  meetingService.__setNotifierProvider(async () => {
    throw new Error('FCM unavailable');
  });

  // The cancel committed before the push, so the caller still gets the
  // success result and the stored terminal state stands.
  const result = await meetingService.cancelMeeting('meeting-1', ADMIN_CTX);
  assert.deepEqual(result, { meeting_id: 'meeting-1', status: 'cancelled' });
  assert.equal(fake.store.meetings['meeting-1'].status, 'cancelled');
  assert.equal(auditEntries(fake).length, 1);

  // Same decoupling on the status path: a fresh scheduled meeting whose
  // status push throws still transitions.
  const fake2 = fakeFirestore(seeded());
  useInjectedDeps(fake2);
  meetingService.__setNotifierProvider(async () => {
    throw new Error('FCM unavailable');
  });
  const statusResult = await meetingService.setStatus(
    'meeting-1',
    'ongoing',
    undefined,
    ADMIN_CTX
  );
  assert.deepEqual(statusResult, { meeting_id: 'meeting-1', status: 'ongoing' });
  assert.equal(fake2.store.meetings['meeting-1'].status, 'ongoing');
});

test('a mismatched admin picker is 409 TARGET_MISMATCH before any write', async () => {
  const fake = fakeFirestore(seeded());
  useInjectedDeps(fake);
  const notifications = [];
  useNotifier(notifications);

  await assert.rejects(
    () => meetingService.cancelMeeting('meeting-1', { ...ADMIN_CTX, teacherUid: 'teacher-2' }),
    (err) => err.code === 'TARGET_MISMATCH' && err.status === 409
  );
  assert.equal(fake.store.meetings['meeting-1'].status, 'scheduled');
  assert.equal(auditEntries(fake).length, 0);
  assert.equal(notifications.length, 0);
});

test('a teacher cannot cancel another teacher’s meeting (403) but may cancel their own without an audit row', async () => {
  const fake = fakeFirestore(seeded());
  useInjectedDeps(fake);
  const notifications = [];
  useNotifier(notifications);

  await assert.rejects(
    () => meetingService.cancelMeeting('meeting-1', { ...TEACHER_CTX, teacherUid: 'teacher-2' }),
    (err) => err.code === 'FORBIDDEN' && err.status === 403
  );
  assert.equal(fake.store.meetings['meeting-1'].status, 'scheduled');
  assert.equal(notifications.length, 0);

  await meetingService.cancelMeeting('meeting-1', TEACHER_CTX);
  assert.equal(fake.store.meetings['meeting-1'].status, 'cancelled');
  assert.equal(notifications.length, 1);
  assert.equal(auditEntries(fake).length, 0, 'teacher self-actions write no on-behalf audit');
});

test('ongoing and ended meetings are 409 INVALID_STATUS and never change', async () => {
  for (const status of ['ongoing', 'ended']) {
    const fake = fakeFirestore(seeded(meetingDoc({ status })));
    useInjectedDeps(fake);
    const notifications = [];
    useNotifier(notifications);

    await assert.rejects(
      () => meetingService.cancelMeeting('meeting-1', ADMIN_CTX),
      (err) => err.code === 'INVALID_STATUS' && err.status === 409,
      `${status} must be refused`
    );
    assert.equal(fake.store.meetings['meeting-1'].status, status);
    assert.equal(auditEntries(fake).length, 0);
    assert.equal(notifications.length, 0);
  }
});

test('a forced transaction retry still commits exactly one audit entry and one notification', async () => {
  const fake = fakeFirestore(seeded());
  fake.setRetryHook(() => {
    fake.store.meetings['meeting-1'].title = 'Renamed concurrently';
  });
  useInjectedDeps(fake);
  const notifications = [];
  useNotifier(notifications);

  await meetingService.cancelMeeting('meeting-1', ADMIN_CTX);
  assert.equal(fake.store.meetings['meeting-1'].status, 'cancelled');
  assert.equal(auditEntries(fake).length, 1);
  assert.equal(notifications.length, 1);
});

test('POST /admin/on-behalf/meetings/:meetingId/cancel responds 200 with exactly meeting_id and status', async () => {
  const fake = fakeFirestore(seeded());
  useInjectedDeps(fake);
  const notifications = [];
  useNotifier(notifications);
  __setTargetProfileReader(async (uid) =>
    uid === 'teacher-1' ? { uid, role: 'teacher', email: 't1@example.test' } : null
  );

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { uid: 'admin-1', role: 'admin' };
    req.caller = {
      uid: 'admin-1',
      role: 'admin',
      email: 'admin@example.test',
      permissions: {},
    };
    next();
  });
  app.use('/admin', requireRole(['admin']), createAdminRouter());
  app.use(errorHandler);

  const server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const cancel = () =>
      fetch(`${base}/admin/on-behalf/meetings/meeting-1/cancel`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ teacher_id: 'teacher-1' }),
      });

    const res = await cancel();
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { meeting_id: 'meeting-1', status: 'cancelled' });
    assert.equal(fake.store.meetings['meeting-1'].status, 'cancelled');

    // Idempotent repeat: same 200 shape, unchanged status.
    const repeat = await cancel();
    assert.equal(repeat.status, 200);
    assert.deepEqual(await repeat.json(), { meeting_id: 'meeting-1', status: 'cancelled' });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    __resetTargetProfileReader();
  }
});
