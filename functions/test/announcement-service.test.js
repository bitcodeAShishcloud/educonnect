'use strict';

// Announcement service tests (Phase 10, plan 10-01). TDD RED first: every test
// here describes planned behavior and fails against the unimplemented service.
// A local fake Firestore (documents, queries, aggregation count and
// runTransaction) plus an injected notifier and clock keep the suite free of
// emulator, network and credential dependencies.

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { requireRole, errorHandler } = require('../src/middleware');
const { createAdminRouter } = require('../src/routes/adminRoutes');
const {
  __setFirestoreProvider,
  __setNowProvider,
  __setNotifierProvider,
  __resetProviders,
} = require('../src/services/announcementService');
const {
  __setFirestoreProvider: __setAuditFirestoreProvider,
  __resetFirestoreProvider: __resetAuditFirestoreProvider,
} = require('../src/services/firestoreService');

// --- fake Firestore -------------------------------------------------------

function millisOf(value) {
  if (value && typeof value.toMillis === 'function') return value.toMillis();
  return Number(value);
}

function fakeFirestore(seed = {}) {
  const store = {};
  for (const [name, docs] of Object.entries(seed)) store[name] = { ...docs };
  const calls = [];
  const queries = [];
  let autoId = 0;

  function snapshot(name, id) {
    const data = store[name]?.[id];
    return {
      exists: data !== undefined,
      data: () => (data === undefined ? undefined : { ...data }),
    };
  }

  function docsFor(name) {
    return Object.entries(store[name] || {}).map(([id, data]) => ({
      id,
      data: () => ({ ...data }),
    }));
  }

  function runQuery(name, state) {
    let docs = docsFor(name);
    for (const filter of state.filters) {
      if (filter.op === '==') {
        docs = docs.filter((doc) => doc.data()[filter.field] === filter.value);
      } else if (filter.op === 'in') {
        docs = docs.filter((doc) => filter.value.includes(doc.data()[filter.field]));
      }
    }
    if (state.orderings.length > 0) {
      const valueFor = (doc, field) => (field === '__name__' ? doc.id : millisOf(doc.data()[field]));
      docs.sort((a, b) => {
        for (const ordering of state.orderings) {
          const av = valueFor(a, ordering.field);
          const bv = valueFor(b, ordering.field);
          if (av !== bv) {
            const cmp = typeof av === 'number' && typeof bv === 'number' ? av - bv : av < bv ? -1 : 1;
            return ordering.direction === 'desc' ? -cmp : cmp;
          }
        }
        // Implicit __name__ tie-break follows the last ordering's direction
        // (mirrors audit-query.test.js; page 1 has no explicit docId order).
        const lastDir = state.orderings[state.orderings.length - 1].direction;
        if (a.id === b.id) return 0;
        const asc = a.id < b.id ? -1 : 1;
        return lastDir === 'desc' ? -asc : asc;
      });
    }
    if (state.startAfter && state.orderings.length > 0) {
      const { millis, docId } = state.startAfter;
      const { field, direction } = state.orderings[0];
      const tie = state.orderings.find((ordering) => ordering.field === '__name__');
      const tieDesc = !tie || tie.direction === 'desc';
      docs = docs.filter((doc) => {
        const value = millisOf(doc.data()[field]);
        if (direction === 'desc') {
          if (value !== millis) return value < millis;
          return tieDesc ? doc.id < docId : doc.id > docId;
        }
        if (value !== millis) return value > millis;
        return tieDesc ? doc.id < docId : doc.id > docId;
      });
    }
    const page = state.limit === Infinity ? docs : docs.slice(0, state.limit);
    return { docs: page, empty: page.length === 0, size: page.length };
  }

  function queryOn(name) {
    const state = { filters: [], limit: Infinity, orderings: [], startAfter: null };
    const query = {
      _isQuery: true,
      _name: name,
      _state: state,
      where(field, op, value) {
        state.filters.push({ field, op, value });
        return query;
      },
      limit(n) {
        state.limit = n;
        return query;
      },
      orderBy(field, direction) {
        // Record every ordering, including the explicit __name__ tie-breaker
        // cursor pages must carry (IN-01 / WR-01), so tests can assert it.
        state.orderings.push({ field: String(field), direction: direction || 'asc' });
        return query;
      },
      startAfter(value, docId) {
        state.startAfter = { millis: millisOf(value), docId };
        return query;
      },
      count() {
        return {
          async get() {
            calls.push({ kind: 'count-get', name, filters: state.filters });
            return { data: () => ({ count: runQuery(name, state).docs.length }) };
          },
        };
      },
      async get() {
        calls.push({ kind: 'query-get', name, filters: state.filters });
        queries.push({
          name,
          filters: state.filters.map((filter) => ({ ...filter })),
          orderings: state.orderings.map((ordering) => ({ ...ordering })),
          limit: state.limit,
          after: state.startAfter,
        });
        return runQuery(name, state);
      },
    };
    return query;
  }

  function docRef(name, id) {
    const docId = id === undefined ? `${name}-auto-${++autoId}` : id;
    return {
      _isRef: true,
      id: docId,
      _name: name,
      _id: docId,
      async get() {
        calls.push({ kind: 'doc-get', name, id: docId });
        return snapshot(name, docId);
      },
      async set(data) {
        calls.push({ kind: 'doc-set', name, id: docId, data });
        store[name] = store[name] || {};
        store[name][docId] = { ...data };
      },
      async update(patch) {
        calls.push({ kind: 'doc-update', name, id: docId, patch });
        Object.assign(store[name][docId], patch);
      },
    };
  }

  const fake = {
    calls,
    queries,
    store,
    collection(name) {
      const query = queryOn(name);
      return {
        ...query,
        doc: (id) => docRef(name, id),
      };
    },
    // Optimistic-concurrency stand-in for Firestore: a transaction runs
    // against a snapshot of document versions, and is retried when any
    // document it READ was committed by another transaction meanwhile. A
    // query read is re-run on retry but locks nothing (matching the phantom
    // insert the request-id race depends on).
    async runTransaction(updateFunction) {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        calls.push({ kind: 'runTransaction' });
        const reads = new Map();
        const pending = [];
        const transaction = {
          async get(ref) {
            if (ref && ref._isQuery) {
              calls.push({ kind: 'tx-get-query', name: ref._name });
              return runQuery(ref._name, ref._state);
            }
            calls.push({ kind: 'tx-get', name: ref._name, id: ref._id });
            const key = JSON.stringify([ref._name, ref._id]);
            if (!reads.has(key)) reads.set(key, versionOf(key));
            return snapshot(ref._name, ref._id);
          },
          set(ref, data) {
            calls.push({ kind: 'tx-set', name: ref._name, id: ref._id, data });
            pending.push(() => {
              store[ref._name] = store[ref._name] || {};
              store[ref._name][ref._id] = { ...data };
              bumpVersion(JSON.stringify([ref._name, ref._id]));
            });
          },
          update(ref, patch) {
            calls.push({ kind: 'tx-update', name: ref._name, id: ref._id, patch });
            pending.push(() => {
              Object.assign(store[ref._name][ref._id], patch);
              bumpVersion(JSON.stringify([ref._name, ref._id]));
            });
          },
          delete(ref) {
            calls.push({ kind: 'tx-delete', name: ref._name, id: ref._id });
            pending.push(() => {
              if (store[ref._name]) delete store[ref._name][ref._id];
              bumpVersion(JSON.stringify([ref._name, ref._id]));
            });
          },
        };
        const result = await updateFunction(transaction, fake);
        let conflicted = false;
        for (const [key, seen] of reads) {
          if (versionOf(key) !== seen) {
            conflicted = true;
            break;
          }
        }
        if (conflicted) continue;
        for (const commit of pending) commit();
        return result;
      }
      throw new Error('fake transaction retries exhausted');
    },
  };

  const versions = new Map();
  function versionOf(key) {
    return versions.get(key) ?? 0;
  }
  function bumpVersion(key) {
    versions.set(key, versionOf(key) + 1);
  }
  return fake;
}

function fakeNotifier() {
  const calls = [];
  return {
    calls,
    async notifyUser(uid, payload) {
      calls.push({ method: 'notifyUser', uid, payload });
    },
    async notifyUids(uids, payload) {
      calls.push({ method: 'notifyUids', uids, payload });
    },
    async notifyTopic(topic, payload) {
      calls.push({ method: 'notifyTopic', topic, payload });
    },
  };
}

async function withProviders(fake, fn, options = {}) {
  const notifier = options.notifier ?? fakeNotifier();
  const now = options.now ?? (() => options.nowMs ?? 1000);
  __setFirestoreProvider(() => fake);
  __setNowProvider(now);
  __setNotifierProvider(() => notifier);
  __setAuditFirestoreProvider(() => fake);
  try {
    return await fn({ notifier, now });
  } finally {
    __resetProviders();
    __resetAuditFirestoreProvider();
  }
}

// --- local Express app with the real mount-time role guard ----------------

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const token = /^Bearer\s+(\S+)$/i.exec(req.get('Authorization') || '')?.[1];
    if (!token) {
      return next(new (require('../src/middleware').ApiError)('UNAUTHENTICATED', 401, 'Missing token'));
    }
    req.user = { uid: 'admin-1', role: token === 'admin-token' ? 'admin' : 'teacher' };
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

function announcementDocs(fake) {
  return Object.entries(fake.store.announcements || {});
}

function auditDocs(fake) {
  return Object.entries(fake.store.audit_logs || {});
}

// --- Task 1: user send end-to-end -----------------------------------------

test('a user send stores one announcement, one audit row and one opaque push', async () => {
  const fake = fakeFirestore({
    users: { u1: { uid: 'u1', role: 'student', email: 'u1@example.test' } },
  });
  await withProviders(fake, async ({ notifier }) => {
    await withServer(async (base) => {
      const res = await request(base, 'POST', '/admin/announcements', 'admin-token', {
        audience: 'user',
        uid: 'u1',
        body: '  Hello team  ',
      });
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(typeof json.announcement_id, 'string');
      assert.ok(json.announcement_id.length > 0);
      assert.equal(json.audience, 'user');
      assert.equal(json.recipient_count, 1);
      assert.equal(json.duplicate, false);

      const docs = announcementDocs(fake);
      assert.equal(docs.length, 1);
      const [id, doc] = docs[0];
      assert.equal(id, json.announcement_id);
      assert.deepEqual(Object.keys(doc).sort(), [
        'audience',
        'body',
        'class_id',
        'created_at',
        'created_by',
        'recipient_count',
        'recipient_uid',
        'recipient_uids',
        'request_id',
      ]);
      assert.equal(doc.body, 'Hello team');
      assert.equal(doc.audience, 'user');
      assert.equal(doc.class_id, null);
      assert.equal(doc.request_id, null);
      assert.equal(doc.recipient_uid, 'u1');
      assert.deepEqual(doc.recipient_uids, ['u1']);
      assert.equal(doc.recipient_count, 1);
      assert.equal(doc.created_by, 'admin-1');
      assert.equal(doc.created_at?.constructor?.name, 'ServerTimestampTransform');

      const audits = auditDocs(fake);
      assert.equal(audits.length, 1);
      const audit = audits[0][1];
      assert.equal(audit.action, 'announcement.send');
      assert.equal(audit.target_type, 'announcement');
      assert.equal(audit.target_id, json.announcement_id);
      assert.equal(audit.outcome, 'success');
      assert.deepEqual(audit.summary, { audience: 'user', recipient_count: 1 });
      assert.deepEqual(Object.keys(audit.summary).sort(), ['audience', 'recipient_count']);
      assert.ok(!JSON.stringify(audit).includes('Hello team'));

      assert.equal(notifier.calls.length, 1);
      assert.equal(notifier.calls[0].method, 'notifyUser');
      assert.equal(notifier.calls[0].uid, 'u1');
      assert.deepEqual(Object.keys(notifier.calls[0].payload).sort(), ['announcementId', 'kind']);
      assert.equal(notifier.calls[0].payload.kind, 'announcement');

      const userReads = fake.calls.filter(
        (call) => call.name === 'users' && call.id === 'u1'
      );
      assert.ok(userReads.length >= 1);
      assert.equal(userReads[0].kind, 'tx-get', 'membership must be read inside the transaction');
      assert.ok(!fake.calls.some((call) => call.kind === 'doc-get' && call.name === 'users'));
    });
  });
});

test('a send naming an unknown uid is 404 AUDIENCE_NOT_FOUND and writes nothing', async () => {
  const fake = fakeFirestore({ users: {} });
  await withProviders(fake, async ({ notifier }) => {
    await withServer(async (base) => {
      const res = await request(base, 'POST', '/admin/announcements', 'admin-token', {
        audience: 'user',
        uid: 'ghost',
        body: 'Hello',
      });
      assert.equal(res.status, 404);
      const body = await res.json().catch(() => ({}));
      assert.equal(body.error?.code, 'AUDIENCE_NOT_FOUND');
      assert.equal(announcementDocs(fake).length, 0);
      assert.equal(auditDocs(fake).length, 0);
      assert.equal(notifier.calls.length, 0);
    });
  });
});

test('a notifier failure is logged and the committed send still responds 200', async () => {
  const fake = fakeFirestore({
    users: { u1: { uid: 'u1', role: 'student', email: 'u1@example.test' } },
  });
  const failing = {
    calls: [],
    async notifyUser() {
      throw new Error('fcm down');
    },
  };
  const originalError = console.error;
  const logs = [];
  console.error = (...args) => logs.push(args);
  try {
    await withProviders(fake, async () => {
      await withServer(async (base) => {
        const res = await request(base, 'POST', '/admin/announcements', 'admin-token', {
          audience: 'user',
          uid: 'u1',
          body: 'Hello',
        });
        assert.equal(res.status, 200);
        const json = await res.json();
        assert.equal(announcementDocs(fake).length, 1);
        assert.equal(json.announcement_id, announcementDocs(fake)[0][0]);
        // The committed announcement is never an HTTP error, but the total
        // delivery failure is reported in the body (WR-01).
        assert.equal(json.delivery_failed, true);
      });
    }, { notifier: failing });
  } finally {
    console.error = originalError;
  }
  assert.equal(logs.length, 1);
  const serialized = JSON.stringify(logs[0]);
  assert.ok(serialized.includes('fcm down'));
  assert.ok(!serialized.includes('"Hello"'));
});

// --- Task 2: rate limit, request_id idempotency and the validation matrix -

function adminCaller(uid = 'admin-1') {
  return { uid, role: 'admin', email: `${uid}@example.test`, permissions: {} };
}

function userInput(extra = {}) {
  return { audience: 'user', uid: 'u1', body: 'Hello', ...extra };
}

test('the sixth send in one window is 429 and the window resets at exactly 60000 ms', async () => {
  const T = 1000000;
  let nowMs = T;
  const fake = fakeFirestore({
    users: { u1: { uid: 'u1', role: 'student', email: 'u1@example.test' } },
  });
  await withProviders(
    fake,
    async ({ notifier }) => {
      const { sendAnnouncement } = require('../src/services/announcementService');
      for (let i = 0; i < 5; i += 1) {
        const result = await sendAnnouncement(adminCaller(), userInput({ body: `msg ${i}` }));
        assert.equal(result.duplicate, false);
      }
      assert.deepEqual(fake.store.rate_limits['admin-1'], { window_start_ms: T, count: 5 });

      await assert.rejects(
        () => sendAnnouncement(adminCaller(), userInput({ body: 'sixth' })),
        (err) => err.code === 'RATE_LIMITED' && err.status === 429
      );
      assert.equal(announcementDocs(fake).length, 5);
      assert.equal(auditDocs(fake).length, 5);
      assert.equal(notifier.calls.length, 5);

      nowMs = T + 59999;
      await assert.rejects(
        () => sendAnnouncement(adminCaller(), userInput({ body: 'still limited' })),
        (err) => err.code === 'RATE_LIMITED'
      );

      nowMs = T + 60000;
      const reset = await sendAnnouncement(adminCaller(), userInput({ body: 'reset' }));
      assert.equal(reset.duplicate, false);
      assert.deepEqual(fake.store.rate_limits['admin-1'], {
        window_start_ms: T + 60000,
        count: 1,
      });
    },
    { now: () => nowMs }
  );
});

test('a second admin is unaffected while the first is limited', async () => {
  const fake = fakeFirestore({
    users: { u1: { uid: 'u1', role: 'student', email: 'u1@example.test' } },
  });
  await withProviders(fake, async ({ notifier }) => {
    const { sendAnnouncement } = require('../src/services/announcementService');
    for (let i = 0; i < 5; i += 1) {
      await sendAnnouncement(adminCaller(), userInput({ body: `msg ${i}` }));
    }
    await assert.rejects(
      () => sendAnnouncement(adminCaller(), userInput()),
      (err) => err.code === 'RATE_LIMITED'
    );
    const other = await sendAnnouncement(
      adminCaller('admin-2'),
      userInput({ body: 'from the other admin' })
    );
    assert.equal(other.duplicate, false);
    assert.equal(fake.store.rate_limits['admin-2'].count, 1);
    assert.equal(notifier.calls.length, 6);
  });
});

test('a repeated request_id returns the existing announcement and consumes no slot or push', async () => {
  const T = 2000000;
  let nowMs = T;
  const fake = fakeFirestore({
    users: { u1: { uid: 'u1', role: 'student', email: 'u1@example.test' } },
  });
  await withProviders(
    fake,
    async ({ notifier }) => {
      const { sendAnnouncement } = require('../src/services/announcementService');
      let fifth = null;
      for (let i = 0; i < 5; i += 1) {
        fifth = await sendAnnouncement(
          adminCaller(),
          userInput({ body: `msg ${i}`, ...(i === 4 ? { request_id: 'req-5' } : {}) })
        );
      }
      const repeat = await sendAnnouncement(
        adminCaller(),
        userInput({ body: 'retried', request_id: 'req-5' })
      );
      assert.equal(repeat.announcement_id, fifth.announcement_id);
      assert.equal(repeat.audience, 'user');
      assert.equal(repeat.recipient_count, 1);
      assert.equal(repeat.duplicate, true);
      assert.equal(notifier.calls.length, 5);
      assert.equal(announcementDocs(fake).length, 5);
      assert.equal(auditDocs(fake).length, 5);
      assert.equal(fake.store.rate_limits['admin-1'].count, 5);

      // The window is exhausted (the sixth attempt is refused) but a repeat of
      // an already-committed request_id is still a 200 no-op.
      await assert.rejects(
        () => sendAnnouncement(adminCaller(), userInput({ body: 'sixth' })),
        (err) => err.code === 'RATE_LIMITED'
      );
      const repeatAfterLimit = await sendAnnouncement(
        adminCaller(),
        userInput({ body: 'retried again', request_id: 'req-5' })
      );
      assert.equal(repeatAfterLimit.duplicate, true);
      assert.equal(repeatAfterLimit.announcement_id, fifth.announcement_id);
      assert.equal(fake.store.rate_limits['admin-1'].count, 5);
    },
    { now: () => nowMs }
  );
});

test('the same request_id from another admin is 409 and writes nothing', async () => {
  const fake = fakeFirestore({
    users: { u1: { uid: 'u1', role: 'student', email: 'u1@example.test' } },
  });
  await withProviders(fake, async ({ notifier }) => {
    const { sendAnnouncement } = require('../src/services/announcementService');
    await sendAnnouncement(adminCaller(), userInput({ request_id: 'shared' }));
    const before = {
      announcements: announcementDocs(fake).length,
      audits: auditDocs(fake).length,
      pushes: notifier.calls.length,
    };
    await assert.rejects(
      () => sendAnnouncement(adminCaller('admin-2'), userInput({ request_id: 'shared' })),
      (err) => err.code === 'REQUEST_ID_CONFLICT' && err.status === 409
    );
    assert.equal(announcementDocs(fake).length, before.announcements);
    assert.equal(auditDocs(fake).length, before.audits);
    assert.equal(notifier.calls.length, before.pushes);
    assert.equal(fake.store.rate_limits['admin-2'], undefined);
  });
});

test('two concurrent sends sharing a request_id commit exactly one announcement', async () => {
  const fake = fakeFirestore({
    users: { u1: { uid: 'u1', role: 'student', email: 'u1@example.test' } },
  });
  await withProviders(fake, async ({ notifier }) => {
    const { sendAnnouncement } = require('../src/services/announcementService');
    // Both transactions read the same (absent) request key before either
    // commits: the loser conflicts on the retry and finds the winner's key
    // instead of inserting a second announcement (the phantom-insert race).
    const settled = await Promise.allSettled([
      sendAnnouncement(adminCaller('admin-1'), userInput({ request_id: 'race' })),
      sendAnnouncement(adminCaller('admin-2'), userInput({ request_id: 'race' })),
    ]);
    const fulfilled = settled.filter((entry) => entry.status === 'fulfilled');
    const rejected = settled.filter((entry) => entry.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.equal(rejected[0].reason.code, 'REQUEST_ID_CONFLICT');
    assert.equal(announcementDocs(fake).length, 1);
    assert.equal(notifier.calls.length, 1, 'the loser must not push again');
  });
});

test('a replay resolves through the request key, never an ambiguous query', async () => {
  const key = Buffer.from('dup', 'utf8').toString('base64url');
  const fake = fakeFirestore({
    users: { u1: { uid: 'u1', role: 'student', email: 'u1@example.test' } },
    announcements: {
      // Two historical documents share the id (the pre-fix race); a query
      // with limit(1) and no orderBy could pick the other admin's document
      // and 409 the admin who owns one of them.
      'ann-older': { body: 'a', audience: 'user', recipient_count: 1, created_by: 'admin-2', request_id: 'dup' },
      'ann-owned': { body: 'b', audience: 'user', recipient_count: 1, created_by: 'admin-1', request_id: 'dup' },
    },
    request_ids: {
      [key]: {
        request_id: 'dup',
        created_by: 'admin-1',
        announcement_id: 'ann-owned',
        audience: 'user',
        recipient_count: 1,
      },
    },
  });
  await withProviders(fake, async ({ notifier }) => {
    const { sendAnnouncement } = require('../src/services/announcementService');
    const replay = await sendAnnouncement(
      adminCaller('admin-1'),
      userInput({ request_id: 'dup' })
    );
    assert.equal(replay.duplicate, true);
    assert.equal(replay.announcement_id, 'ann-owned');
    assert.equal(notifier.calls.length, 0);
  });
});

test('body boundaries: 1 and exactly 500 are accepted, 0/501/non-string are refused', async () => {
  const fake = fakeFirestore({
    users: { u1: { uid: 'u1', role: 'student', email: 'u1@example.test' } },
  });
  await withProviders(fake, async () => {
    const { sendAnnouncement } = require('../src/services/announcementService');
    await sendAnnouncement(adminCaller(), userInput({ body: 'a' }));
    await sendAnnouncement(adminCaller(), userInput({ body: 'x'.repeat(500) }));
    await sendAnnouncement(adminCaller(), userInput({ body: `  ${'y'.repeat(500)}  ` }));
    const stored = announcementDocs(fake).map(([, doc]) => doc.body);
    assert.equal(stored[0], 'a');
    assert.equal(stored[1].length, 500);
    assert.equal(stored[2], 'y'.repeat(500));

    const refused = ['', '   ', 'x'.repeat(501), 42, null];
    for (const body of refused) {
      await assert.rejects(
        () => sendAnnouncement(adminCaller(), userInput({ body })),
        (err) => err.code === 'INVALID_ANNOUNCEMENT' && err.status === 422
      );
    }
    assert.equal(announcementDocs(fake).length, 3);
  });
});

test('key validation refuses client authority fields and malformed targets', async () => {
  const fake = fakeFirestore({
    users: { u1: { uid: 'u1', role: 'student', email: 'u1@example.test' } },
  });
  await withProviders(fake, async ({ notifier }) => {
    const { sendAnnouncement } = require('../src/services/announcementService');
    const cases = [
      [{ audience: 'user', uid: 'u1', body: 'hi', recipient_count: 99 }, 'INVALID_ANNOUNCEMENT_FIELD'],
      [{ audience: 'class', body: 'hi' }, 'INVALID_CLASS_ID'],
      [{ audience: 'user', body: 'hi' }, 'INVALID_USER_ID'],
      [{ audience: 'teachers', body: 'hi' }, 'INVALID_AUDIENCE'],
      [{ audience: 'user', uid: 'u1', body: 'hi', request_id: 'r'.repeat(129) }, 'INVALID_REQUEST_ID'],
      [{ audience: 'user', uid: 'u1', body: 'hi', created_by: 'admin-2' }, 'INVALID_ANNOUNCEMENT_FIELD'],
    ];
    for (const [input, code] of cases) {
      await assert.rejects(
        () => sendAnnouncement(adminCaller(), input),
        (err) => err.code === code && err.status === 422,
        `${JSON.stringify(input)} must be ${code}`
      );
    }
    assert.equal(announcementDocs(fake).length, 0);
    assert.equal(auditDocs(fake).length, 0);
    assert.equal(notifier.calls.length, 0);
    assert.equal(fake.store.rate_limits, undefined);
  });
});

// --- Task 3: server-resolved estimate and paged admin history -------------

const { Timestamp } = require('firebase-admin/firestore');

test('estimate all counts students and teachers without reading user documents', async () => {
  const fake = fakeFirestore({
    users: {
      s1: { uid: 's1', role: 'student' },
      s2: { uid: 's2', role: 'student' },
      t1: { uid: 't1', role: 'teacher' },
      a1: { uid: 'a1', role: 'admin' },
      a2: { uid: 'a2', role: 'admin' },
    },
  });
  await withProviders(fake, async () => {
    const { estimateRecipients } = require('../src/services/announcementService');
    assert.deepEqual(await estimateRecipients('all', {}), { recipient_count: 3 });
    const counts = fake.calls.filter((call) => call.kind === 'count-get');
    assert.equal(counts.length, 1);
    assert.deepEqual(counts[0].filters, [
      { field: 'role', op: 'in', value: ['student', 'teacher'] },
    ]);
    assert.equal(
      fake.calls.filter((call) => call.kind === 'doc-get' && call.name === 'users').length,
      0,
      'the everyone estimate must never read user documents'
    );
  });
});

test('estimate user and class resolve membership; missing or archived targets are 404', async () => {
  const fake = fakeFirestore({
    users: {
      u1: { uid: 'u1', role: 'student' },
      s1: { uid: 's1', role: 'student' },
      s2: { uid: 's2', role: 'student' },
    },
    classes: {
      c1: { class_id: 'c1', batch_name: 'Batch A', teacher_id: 's1', student_ids: ['s1', 's2'] },
      c2: {
        class_id: 'c2',
        batch_name: 'Old',
        teacher_id: 's1',
        student_ids: ['s2'],
        archived_at: '2026-01-01T00:00:00Z',
      },
    },
  });
  await withProviders(fake, async () => {
    const { estimateRecipients } = require('../src/services/announcementService');
    assert.deepEqual(await estimateRecipients('user', { uid: 'u1' }), { recipient_count: 1 });
    await assert.rejects(
      () => estimateRecipients('user', { uid: 'ghost' }),
      (err) => err.code === 'AUDIENCE_NOT_FOUND' && err.status === 404
    );
    assert.deepEqual(await estimateRecipients('class', { classId: 'c1' }), {
      recipient_count: 2,
    });
    await assert.rejects(
      () => estimateRecipients('class', { classId: 'missing' }),
      (err) => err.code === 'AUDIENCE_NOT_FOUND'
    );
    await assert.rejects(
      () => estimateRecipients('class', { classId: 'c2' }),
      (err) => err.code === 'AUDIENCE_NOT_FOUND'
    );
  });
});

test('estimate validates the audience shape', async () => {
  const fake = fakeFirestore();
  await withProviders(fake, async () => {
    const { estimateRecipients } = require('../src/services/announcementService');
    const cases = [
      [undefined, {}, 'INVALID_AUDIENCE'],
      ['teachers', {}, 'INVALID_AUDIENCE'],
      ['class', {}, 'INVALID_CLASS_ID'],
      ['user', {}, 'INVALID_USER_ID'],
    ];
    for (const [audience, options, code] of cases) {
      await assert.rejects(
        () => estimateRecipients(audience, options),
        (err) => err.code === code && err.status === 422
      );
    }
  });
});

function seedAnnouncement(id, millis, extra = {}) {
  return [
    id,
    {
      body: `msg ${id}`,
      audience: 'all',
      class_id: null,
      recipient_uid: null,
      recipient_uids: [],
      recipient_count: 0,
      created_by: 'admin-1',
      created_at: Timestamp.fromMillis(millis),
      request_id: null,
      ...extra,
    },
  ];
}

test('history pages newest-first with an opaque cursor and no repeats', async () => {
  const fake = fakeFirestore({
    users: { 'admin-1': { email: 'admin@example.test' } },
    announcements: Object.fromEntries(
      [1, 2, 3, 4, 5].map((i) => seedAnnouncement(`a${i}`, i * 1000))
    ),
  });
  await withProviders(fake, async () => {
    const { listAnnouncements } = require('../src/services/announcementService');
    const first = await listAnnouncements({ limit: 2 });
    assert.deepEqual(first.announcements.map((entry) => entry.id), ['a5', 'a4']);
    assert.equal(first.has_more, true);
    assert.equal(typeof first.next_cursor, 'string');
    assert.ok(first.next_cursor.length > 0);

    const second = await listAnnouncements({ limit: 2, cursor: first.next_cursor });
    // WR-01: a cursor page must carry the explicit __name__ orderBy.
    const recorded = fake.queries[fake.queries.length - 1];
    assert.equal(recorded.name, 'announcements');
    assert.deepEqual(recorded.orderings, [
      { field: 'created_at', direction: 'desc' },
      { field: '__name__', direction: 'desc' },
    ]);
    assert.deepEqual(second.announcements.map((entry) => entry.id), ['a3', 'a2']);
    assert.equal(second.has_more, true);

    const third = await listAnnouncements({ limit: 2, cursor: second.next_cursor });
    assert.deepEqual(third.announcements.map((entry) => entry.id), ['a1']);
    assert.equal(third.has_more, false);
    assert.equal(third.next_cursor, null);

    const seen = new Set();
    for (const entry of [...first.announcements, ...second.announcements, ...third.announcements]) {
      assert.ok(!seen.has(entry.id), `duplicate entry ${entry.id}`);
      seen.add(entry.id);
    }
    assert.equal(seen.size, 5);
  });
});

test('history pagination breaks tied timestamps by descending document id, exactly once (WR-01)', async () => {
  const fake = fakeFirestore({
    users: { 'admin-1': { email: 'admin@example.test' } },
    announcements: Object.fromEntries(
      ['a', 'b', 'c'].map((id) => seedAnnouncement(id, 5000))
    ),
  });
  await withProviders(fake, async () => {
    const { listAnnouncements } = require('../src/services/announcementService');

    const first = await listAnnouncements({ limit: 1 });
    assert.deepEqual(first.announcements.map((entry) => entry.id), ['c']);
    assert.equal(first.has_more, true);

    const second = await listAnnouncements({ limit: 1, cursor: first.next_cursor });
    // The second page is the IN-01 regression point: without the explicit
    // __name__ orderBy the recorded orderings lose the tie-breaker and this
    // assertion (not the ids alone) fails.
    const recorded = fake.queries[fake.queries.length - 1];
    assert.equal(recorded.name, 'announcements');
    assert.deepEqual(recorded.orderings, [
      { field: 'created_at', direction: 'desc' },
      { field: '__name__', direction: 'desc' },
    ]);
    assert.deepEqual(second.announcements.map((entry) => entry.id), ['b']);
    assert.equal(second.has_more, true);

    const third = await listAnnouncements({ limit: 1, cursor: second.next_cursor });
    assert.deepEqual(third.announcements.map((entry) => entry.id), ['a']);
    assert.equal(third.has_more, false);
    assert.equal(third.next_cursor, null);

    const seen = [...first.announcements, ...second.announcements, ...third.announcements].map(
      (entry) => entry.id
    );
    assert.deepEqual(seen, ['c', 'b', 'a']);
    assert.deepEqual([...new Set(seen)], seen, 'each tied entry must appear exactly once');
  });
});

test('the history projection resolves labels and exposes exactly ten fields', async () => {
  const fake = fakeFirestore({
    users: {
      'admin-1': { email: 'admin@example.test' },
      u1: { email: 'u1@example.test' },
    },
    classes: { c1: { batch_name: 'Batch A' } },
    announcements: Object.fromEntries([
      seedAnnouncement('n1', 4000, { audience: 'user', recipient_uid: 'u1' }),
      seedAnnouncement('n2', 3000, { audience: 'class', class_id: 'c1' }),
      seedAnnouncement('n3', 2000, { audience: 'all' }),
      seedAnnouncement('n4', 1000, { audience: 'user', recipient_uid: 'gone' }),
    ]),
  });
  await withProviders(fake, async () => {
    const { listAnnouncements } = require('../src/services/announcementService');
    const page = await listAnnouncements({ limit: 10 });
    const expectedKeys = [
      'audience',
      'audience_label',
      'body',
      'class_id',
      'created_at',
      'created_by',
      'created_by_email',
      'id',
      'recipient_count',
      'recipient_uid',
    ];
    for (const entry of page.announcements) {
      assert.deepEqual(Object.keys(entry).sort(), expectedKeys);
    }
    const byId = Object.fromEntries(page.announcements.map((entry) => [entry.id, entry]));
    assert.equal(byId.n1.audience_label, 'u1@example.test');
    assert.equal(byId.n2.audience_label, 'Batch A');
    assert.equal(byId.n3.audience_label, 'Everyone');
    assert.equal(byId.n4.audience_label, null);
    assert.equal(byId.n1.created_by_email, 'admin@example.test');
    assert.equal(typeof byId.n1.created_at, 'string');
    assert.ok(!Number.isNaN(Date.parse(byId.n1.created_at)));
  });
});

test('history refuses out-of-range limits and malformed cursors', async () => {
  const fake = fakeFirestore();
  await withProviders(fake, async () => {
    const { listAnnouncements } = require('../src/services/announcementService');
    for (const limit of [0, 101, '0', 'many']) {
      await assert.rejects(
        () => listAnnouncements({ limit }),
        (err) => err.code === 'INVALID_QUERY' && err.status === 422
      );
    }
    for (const cursor of [
      'not-a-cursor',
      Buffer.from('nope', 'utf8').toString('base64url'),
      // IN-03: oversized millis must fail typed 422, never a Timestamp 500.
      Buffer.from('999999999999999:doc-x', 'utf8').toString('base64url'),
    ]) {
      await assert.rejects(
        () => listAnnouncements({ cursor }),
        (err) => err.code === 'INVALID_CURSOR' && err.status === 422
      );
    }
    // Exactly at the Timestamp maximum remains accepted (decoder level).
    const atMax = Buffer.from('253402300799999:doc-x', 'utf8').toString('base64url');
    const page = await listAnnouncements({ cursor: atMax });
    assert.deepEqual(page.announcements, []);
  });
});
