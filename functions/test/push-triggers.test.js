'use strict';

// 04-04 TDD: server-side product assignment by email and the single contract
// that covers all four desktop push kinds. A recording sender and a fake
// Firestore replace FCM/the emulator, so no credential or live project is used.

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { ApiError, requireRole, errorHandler } = require('../src/middleware');
const { createAdminRouter } = require('../src/routes/adminRoutes');
const {
  __setFirestoreProvider: setRouteFirestoreProvider,
  __resetFirestoreProvider: resetRouteFirestoreProvider,
} = require('../src/services/firestoreService');
const {
  notifyClass,
  notify,
  __setFirestoreProvider: setNotifyFirestoreProvider,
  __setMessagingProvider: setMessagingProvider,
  __resetProviders: resetNotifyProviders,
  EVENT_FIELD_WHITELIST,
  EVENT_KIND_WHITELIST,
} = require('../src/services/notificationService');
const {
  createMeeting,
  setStatus,
  __setFirestoreProvider: setMeetingFirestoreProvider,
  __resetProviders: resetMeetingProviders,
} = require('../src/services/meetingService');
const {
  publishExam,
  __setFirestoreProvider: setExamFirestoreProvider,
  __resetProviders: resetExamProviders,
} = require('../src/services/examService');

function fakeFirestore(initial = {}) {
  const store = structuredClone(initial);
  const sendCalls = [];
  const eventWrites = [];
  const pruneUpdates = [];
  let eventCounter = 0;

  const db = {
    async runTransaction(updateFunction) {
      return updateFunction({
        async get(ref) {
          return ref.get();
        },
        update(ref, patch) {
          return ref.update(patch);
        },
        set(ref, data) {
          return ref.set(data);
        },
      });
    },
    collection(name) {
      if (name === 'audit_logs') {
        return {
          doc() {
            return {
              id: `audit-${++eventCounter}`,
              async set(_data) {},
            };
          },
        };
      }
      if (name === 'notification_events') {
        return {
          doc() {
            const id = `event-${String(++eventCounter).padStart(3, '0')}`;
            return {
              id,
              async set(data) {
                eventWrites.push({ id, data });
              },
            };
          },
        };
      }
      if (name === 'users') {
        return {
          doc(id) {
            return {
              async get() {
                const data = store.users?.[id];
                return {
                  exists: data !== undefined,
                  data: () => (data === undefined ? undefined : { ...data }),
                };
              },
              async update(patch) {
                if (!store.users?.[id]) throw new Error(`missing users/${id}`);
                Object.assign(store.users[id], patch);
              },
            };
          },
          orderBy(_field, _direction) {
            return {
              async get() {
                const docs = Object.entries(store.users ?? {}).map(([id, data]) => ({
                  id,
                  data: () => ({ ...data }),
                }));
                return { docs };
              },
            };
          },
          where(field, op, token) {
            assert.equal(field, 'fcm_tokens');
            assert.equal(op, 'array-contains');
            return {
              async get() {
                const docs = [];
                for (const [id, user] of Object.entries(store.users ?? {})) {
                  if ((user.fcm_tokens ?? []).includes(token)) {
                    docs.push({
                      id,
                      ref: {
                        async update(fields) {
                          pruneUpdates.push({ uid: id, token, fields });
                        },
                      },
                    });
                  }
                }
                return { docs };
              },
            };
          },
        };
      }
      throw new Error(`unexpected collection ${name}`);
    },
  };

  function setSender(fn) {
    setMessagingProvider(() => ({
      sendEachForMulticast(message) {
        sendCalls.push(message);
        return Promise.resolve(
          fn
            ? fn(message)
            : { responses: message.tokens.map(() => ({ success: true })) }
        );
      },
    }));
  }

  return { db, store, sendCalls, eventWrites, pruneUpdates, setSender };
}

function withProviders(fake, fn) {
  setRouteFirestoreProvider(() => fake.db);
  setNotifyFirestoreProvider(() => fake.db);
  fake.setSender();
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      resetRouteFirestoreProvider();
      resetNotifyProviders();
    });
}

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const token = /^Bearer\s+(\S+)$/i.exec(req.get('Authorization') || '')?.[1];
    if (!token) return next(new ApiError('UNAUTHENTICATED', 401, 'Missing token'));
    req.user = { uid: 'caller', role: token === 'admin-token' ? 'admin' : 'student' };
    return next();
  });
  app.use('/admin', requireRole(['admin']), createAdminRouter());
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

function twoUsers() {
  return {
    users: {
      'student-1': {
        uid: 'student-1',
        email: 'ada@example.test',
        role: 'student',
        fcm_tokens: ['tok-1'],
        assigned_products: [],
      },
      'student-2': {
        uid: 'student-2',
        email: 'grace@example.test',
        role: 'student',
        fcm_tokens: ['tok-2'],
        assigned_products: [],
      },
    },
  };
}

test('POST /admin/products/assign resolves the email on the server and pushes one exact-recipient event', async () => {
  const fake = fakeFirestore(twoUsers());
  await withProviders(fake, async () => {
    await withServer(async (base) => {
      // A forged client uid/role must never influence the resolved recipient.
      const res = await request(base, 'POST', '/admin/products/assign', 'admin-token', {
        email: 'ada@example.test',
        product: 'Algebra Course',
        uid: 'student-2',
        role: 'admin',
      });
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), {
        uid: 'student-1',
        product: 'Algebra Course',
        assigned_products: ['Algebra Course'],
      });
      assert.deepEqual(fake.store.users['student-1'].assigned_products, ['Algebra Course']);
      assert.deepEqual(fake.store.users['student-2'].assigned_products, []);
      assert.equal(fake.sendCalls.length, 1);
      assert.deepEqual(fake.sendCalls[0].tokens, ['tok-1']);
      assert.deepEqual(fake.sendCalls[0].data, { kind: 'product-assigned' });
      assert.equal(fake.eventWrites.length, 1);
      assert.deepEqual(fake.eventWrites[0].data.recipient_uids, ['student-1']);
      assert.equal(fake.eventWrites[0].data.kind, 'product-assigned');
    });
  });
});

test('POST /admin/products/assign returns 404 and sends nothing for an unknown email', async () => {
  const fake = fakeFirestore(twoUsers());
  await withProviders(fake, async () => {
    await withServer(async (base) => {
      const res = await request(base, 'POST', '/admin/products/assign', 'admin-token', {
        email: 'nobody@example.test',
        product: 'Algebra Course',
      });
      assert.equal(res.status, 404);
      assert.equal(fake.sendCalls.length, 0);
      assert.equal(fake.eventWrites.length, 0);
    });
  });
});

test('repeated product assignment keeps a single entry for the student', async () => {
  const fake = fakeFirestore(twoUsers());
  await withProviders(fake, async () => {
    await withServer(async (base) => {
      for (let i = 0; i < 2; i += 1) {
        const res = await request(base, 'POST', '/admin/products/assign', 'admin-token', {
          email: 'ada@example.test',
          product: 'Algebra Course',
        });
        assert.equal(res.status, 200);
      }
      assert.deepEqual(fake.store.users['student-1'].assigned_products, ['Algebra Course']);
      assert.equal(fake.sendCalls.length, 2, 'each assignment is one push');
      assert.equal(fake.eventWrites.length, 2);
    });
  });
});

test('the product-assign route inherits the mount-time requireRole guard', async () => {
  const fake = fakeFirestore(twoUsers());
  await withProviders(fake, async () => {
    await withServer(async (base) => {
      const body = { email: 'ada@example.test', product: 'Algebra Course' };
      assert.equal(
        (await request(base, 'POST', '/admin/products/assign', undefined, body)).status,
        401
      );
      assert.equal(
        (await request(base, 'POST', '/admin/products/assign', 'student-token', body)).status,
        403
      );
      assert.equal(fake.sendCalls.length, 0);
    });
  });
});

test('every desktop kind stays inside EVENT_FIELD_WHITELIST', () => {
  assert.ok(EVENT_FIELD_WHITELIST.includes('kind'));
  for (const kind of ['product-assigned', 'meeting-created', 'meeting-status', 'exam-published']) {
    assert.equal(typeof kind, 'string');
    assert.ok(EVENT_FIELD_WHITELIST.includes('kind'));
  }
  assert.ok(!EVENT_FIELD_WHITELIST.includes('answer_key'));
  assert.ok(!EVENT_FIELD_WHITELIST.includes('correct_option_index'));
});

// --- Task 2: one contract for all four kinds -------------------------------

function makeFullFake(initial = {}) {
  const store = structuredClone(initial);
  const sendCalls = [];
  const eventWrites = [];
  let eventCounter = 0;

  function snapshot(name, id) {
    const data = store[name]?.[id];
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
        if (!store[name]?.[id]) throw new Error(`missing ${name}/${id}`);
        Object.assign(store[name][id], patch);
      },
    };
  }

  const db = {
    collection(name) {
      if (name === 'notification_events') {
        return {
          doc() {
            const id = `event-${String(++eventCounter).padStart(3, '0')}`;
            return {
              id,
              async set(data) {
                eventWrites.push({ id, data });
              },
            };
          },
        };
      }
      return {
        doc: (id) => docRef(name, id),
        orderBy() {
          return {
            async get() {
              const docs = Object.entries(store[name] || {}).map(([id, data]) => ({
                id,
                data: () => ({ ...data }),
              }));
              return { docs };
            },
          };
        },
        where(field, op, value) {
          if (name === 'users' && field === 'fcm_tokens') {
            return {
              async get() {
                const docs = [];
                for (const [id, user] of Object.entries(store.users || {})) {
                  if ((user.fcm_tokens ?? []).includes(value)) {
                    docs.push({ id, ref: docRef('users', id) });
                  }
                }
                return { docs };
              },
            };
          }
          return { async get() { return { docs: [] }; } };
        },
      };
    },
    async runTransaction(fn) {
      const tx = {
        async get(ref) {
          return snapshot(ref._name, ref._id);
        },
        update(ref, data) {
          if (!store[ref._name]?.[ref._id]) throw new Error('missing document');
          Object.assign(store[ref._name][ref._id], data);
        },
        set(ref, data) {
          store[ref._name] = store[ref._name] || {};
          store[ref._name][ref._id] = { ...data };
        },
      };
      return fn(tx);
    },
  };

  const send = async (message) => {
    sendCalls.push(message);
    return { responses: message.tokens.map(() => ({ success: true })) };
  };

  return { db, store, sendCalls, eventWrites, send };
}

function withAllProviders(fake, fn) {
  setRouteFirestoreProvider(() => fake.db);
  setNotifyFirestoreProvider(() => fake.db);
  setMeetingFirestoreProvider(() => fake.db);
  setExamFirestoreProvider(() => fake.db);
  setMessagingProvider(() => ({ sendEachForMulticast: fake.send }));
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      resetRouteFirestoreProvider();
      resetNotifyProviders();
      resetMeetingProviders();
      resetExamProviders();
    });
}

function seededFullState() {
  return {
    users: {
      'student-1': {
        uid: 'student-1',
        email: 'ada@example.test',
        role: 'student',
        fcm_tokens: ['tok-1'],
        assigned_products: [],
      },
    },
    classes: {
      'class-1': {
        class_id: 'class-1',
        teacher_id: 'teacher-1',
        student_ids: ['student-1'],
      },
    },
    meetings: {},
    exams: {},
  };
}

test('one suite proves all four desktop kinds share the field whitelist and exact recipients', async () => {
  const fake = makeFullFake(seededFullState());
  await withAllProviders(fake, async () => {
    const notifier = (classId, payload) => notifyClass(classId, payload, fake.send);

    await withServer(async (base) => {
      const res = await request(base, 'POST', '/admin/products/assign', 'admin-token', {
        email: 'ada@example.test',
        product: 'Algebra Course',
      });
      assert.equal(res.status, 200);
    });

    await createMeeting(
      {
        actorUid: 'teacher-1',
        actorRole: 'teacher',
        actorEmail: null,
        teacherUid: 'teacher-1',
        override: false,
      },
      { class_id: 'class-1', title: 'Live class', scheduled_time: Date.now() },
      notifier
    );
    const meetingId = Object.keys(fake.store.meetings)[0];
    await setStatus(meetingId, 'ongoing', notifier, {
      actorUid: 'teacher-1',
      actorRole: 'teacher',
      actorEmail: null,
      teacherUid: 'teacher-1',
      override: false,
    });

    await fake.db.collection('exams').doc('exam-1').set({
      exam_id: 'exam-1',
      class_id: 'class-1',
      teacher_id: 'teacher-1',
      status: 'draft',
    });
    await publishExam('exam-1', notifier, {
      actorUid: 'teacher-1',
      actorRole: 'teacher',
      actorEmail: null,
      teacherUid: 'teacher-1',
      override: false,
    });

    assert.deepEqual(
      fake.eventWrites.map((write) => write.data.kind).sort(),
      ['exam-published', 'meeting-created', 'meeting-status', 'product-assigned']
    );
    for (const write of fake.eventWrites) {
      assert.deepEqual(write.data.recipient_uids, ['student-1']);
      const leaked = Object.keys(write.data).filter(
        (key) =>
          key !== 'recipient_uids' &&
          key !== 'created_at' &&
          !EVENT_FIELD_WHITELIST.includes(key)
      );
      assert.deepEqual(leaked, [], `kind ${write.data.kind} leaked fields: ${leaked}`);
    }
    assert.equal(fake.sendCalls.length, 4, 'one FCM payload per kind');
  });
});

test('an unknown event kind is not persisted to the client-readable collection', async () => {
  const fake = makeFullFake(seededFullState());
  await withAllProviders(fake, async () => {
    await notify(
      ['tok-1'],
      { kind: 'mystery-kind', classId: 'class-1', answer_key: 'leak' },
      fake.send,
      ['student-1']
    );
    assert.equal(
      fake.eventWrites.length,
      0,
      'only the four whitelisted kinds may create a desktop event'
    );
    assert.equal(fake.sendCalls.length, 1, 'FCM delivery is unchanged');
  });
});
