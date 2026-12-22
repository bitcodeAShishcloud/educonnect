'use strict';

// Phase 14 HOTPATH-03: cursor-paginated admin lists. Unit-style tests with a
// strict fake Firestore (records every query, requires a finite limit, supports
// the (created_at, documentId) cursor ordering) plus a local Express app with
// the same requireRole(['admin']) mount as app.js. No emulator or credentials.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { Timestamp } = require('firebase-admin/firestore');

const { ApiError, requireRole, errorHandler } = require('../src/middleware');
const { createAdminRouter } = require('../src/routes/adminRoutes');
const {
  listUsersPage,
  listClassesPage,
  listTeachersPage,
} = require('../src/services/adminListService');
const {
  __setFirestoreProvider,
  __resetFirestoreProvider,
} = require('../src/services/firestoreService');

function normalize(value) {
  return value && typeof value.toMillis === 'function' ? value.toMillis() : value;
}

function fakeFirestore(initial = {}) {
  const store = {};
  for (const [collection, docs] of Object.entries(initial)) {
    store[collection] = {};
    for (const [id, data] of Object.entries(docs)) {
      store[collection][id] = { ...data };
    }
  }
  const queries = [];
  const fieldName = (field) => (typeof field === 'string' ? field : String(field));

  function collection(name) {
    const state = { filters: [], orderings: [], after: null, limit: Infinity };
    const query = {
      where(field, op, value) {
        if (op !== '==') throw new Error(`unsupported query operator ${op}`);
        state.filters.push({ field, op, value });
        return query;
      },
      orderBy(field, direction) {
        state.orderings.push({ field: fieldName(field), direction });
        return query;
      },
      startAfter(ts, docId) {
        state.after = { ts, docId };
        return query;
      },
      limit(n) {
        state.limit = n;
        return query;
      },
      async get() {
        if (!Number.isFinite(state.limit)) {
          throw new Error('unbounded query is not allowed');
        }
        queries.push({
          collection: name,
          filters: state.filters.map((filter) => ({ ...filter })),
          orderings: state.orderings.map((ordering) => ({ ...ordering })),
          limit: state.limit,
          after: state.after ? { ts: state.after.ts, docId: state.after.docId } : null,
        });
        let docs = Object.entries(store[name] || {}).map(([id, data]) => ({
          id,
          data: () => ({ ...data }),
        }));
        for (const filter of state.filters) {
          docs = docs.filter((doc) => doc.data()[filter.field] === filter.value);
        }
        if (state.orderings.length > 0) {
          docs.sort((a, b) => {
            for (const ordering of state.orderings) {
              const valueFor = (doc) =>
                ordering.field === '__name__'
                  ? doc.id
                  : normalize(doc.data()[ordering.field]);
              const av = valueFor(a);
              const bv = valueFor(b);
              if (av === bv) continue;
              const cmp = av < bv ? -1 : 1;
              return ordering.direction === 'desc' ? -cmp : cmp;
            }
            return 0;
          });
        }
        if (state.after) {
          const boundary = normalize(state.after.ts);
          const firstField = state.orderings[0] ? state.orderings[0].field : 'created_at';
          const tie = state.orderings.find((ordering) => ordering.field === '__name__');
          const tieDesc = !tie || tie.direction === 'desc';
          docs = docs.filter((doc) => {
            const millis = normalize(doc.data()[firstField]);
            if (millis < boundary) return true;
            if (millis > boundary) return false;
            return tieDesc ? doc.id < state.after.docId : doc.id > state.after.docId;
          });
        }
        return { docs: docs.slice(0, state.limit) };
      },
    };
    return query;
  }

  return { db: { collection }, queries, store };
}

function withProvider(fake, fn) {
  __setFirestoreProvider(() => fake.db);
  return Promise.resolve().then(fn).finally(() => __resetFirestoreProvider());
}

function assertApiError(fn, code) {
  return assert.rejects(fn, (err) => {
    assert.ok(err instanceof ApiError, `expected ApiError ${code}`);
    assert.equal(err.status, 422);
    assert.equal(err.code, code);
    return true;
  });
}

function userDoc(id, millis, extra = {}) {
  return {
    uid: id,
    role: 'student',
    email: `${id}@example.test`,
    fcm_tokens: [],
    assigned_products: [],
    created_at: Timestamp.fromMillis(millis),
    ...extra,
  };
}

function classDoc(id, millis, extra = {}) {
  return {
    class_id: id,
    batch_name: `Batch ${id}`,
    teacher_id: 't1',
    student_ids: [],
    created_at: Timestamp.fromMillis(millis),
    ...extra,
  };
}

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const token = /^Bearer\s+(\S+)$/i.exec(req.get('Authorization') || '')?.[1];
    if (!token) return next(new ApiError('UNAUTHENTICATED', 401, 'Missing token'));
    req.user = { uid: 'admin-1', role: 'admin' };
    req.caller = { uid: 'admin-1', role: 'admin', email: 'admin@example.test', permissions: {} };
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

function request(base, method, pathName, token) {
  return fetch(`${base}${pathName}`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

// --- limit ----------------------------------------------------------------

test('limit defaults to 25, accepts 1..100 and rejects invalid values with INVALID_QUERY', async () => {
  const fake = fakeFirestore({ users: {}, classes: {} });
  await withProvider(fake, async () => {
    await listUsersPage({});
    assert.equal(fake.queries[0].limit, 26, 'default limit is 25 (read limit + 1)');

    await listUsersPage({ limit: '100' });
    assert.equal(fake.queries[1].limit, 101, 'the maximum accepted limit is 100');

    await listClassesPage({ limit: 1 });
    assert.equal(fake.queries[2].limit, 2);

    for (const fn of [listUsersPage, listClassesPage, listTeachersPage]) {
      for (const limit of ['0', '101', 'abc', '1.5', '', -1, 2.5, ['1'], {}, true, NaN, Infinity]) {
        await assertApiError(() => fn({ limit }), 'INVALID_QUERY');
      }
    }
    assert.equal(fake.queries.length, 3, 'invalid limits must not run a query');
  });
});

// --- cursor ---------------------------------------------------------------

const OVERSIZED_CURSOR = Buffer.from('999999999999999:doc-x', 'utf8').toString('base64url');
const AT_MAX_CURSOR = Buffer.from('253402300799999:doc-b', 'utf8').toString('base64url');

test('cursor is validated and a valid cursor starts after its timestamp and document id', async () => {
  const fake = fakeFirestore({ users: {}, classes: {} });
  await withProvider(fake, async () => {
    const invalidCursors = [
      'not-a-cursor',
      Buffer.from('no-separator', 'utf8').toString('base64url'),
      '',
      'a'.repeat(513),
      OVERSIZED_CURSOR,
      Buffer.from('253402300800000:doc-x', 'utf8').toString('base64url'),
      Buffer.from('-1:doc-x', 'utf8').toString('base64url'),
      Buffer.from('1.5:doc-x', 'utf8').toString('base64url'),
      Buffer.from(':doc-x', 'utf8').toString('base64url'),
      Buffer.from('1000:', 'utf8').toString('base64url'),
      ['abc'],
      12345,
    ];
    for (const cursor of invalidCursors) {
      await assertApiError(() => listUsersPage({ cursor }), 'INVALID_CURSOR');
      await assertApiError(() => listTeachersPage({ cursor }), 'INVALID_CURSOR');
    }
    assert.equal(fake.queries.length, 0, 'invalid cursors must not run a query');

    // Exactly at the Timestamp maximum remains accepted.
    await listUsersPage({ cursor: AT_MAX_CURSOR });
    const maxQuery = fake.queries[0];
    assert.equal(maxQuery.after.ts.toMillis(), 253402300799999);
    assert.equal(maxQuery.after.docId, 'doc-b');
    assert.equal(maxQuery.limit, 26);
    assert.deepEqual(maxQuery.orderings, [
      { field: 'created_at', direction: 'desc' },
      { field: '__name__', direction: 'desc' },
    ]);

    const zeroCursor = Buffer.from('0:doc-z', 'utf8').toString('base64url');
    await listUsersPage({ cursor: zeroCursor });
    const zeroQuery = fake.queries[1];
    assert.equal(zeroQuery.after.ts.toMillis(), 0);
    assert.equal(zeroQuery.after.docId, 'doc-z');
  });
});

// --- empty envelope & routes ----------------------------------------------

test('empty admin lists return the empty envelope, not an array', async () => {
  const fake = fakeFirestore({ users: {}, classes: {} });
  await withProvider(fake, () =>
    withServer(async (base) => {
      for (const url of ['/admin/users', '/admin/classes', '/admin/teachers']) {
        const res = await request(base, 'GET', url, 'admin-token');
        assert.equal(res.status, 200, url);
        const body = await res.json();
        assert.equal(Array.isArray(body), false, url);
        assert.deepEqual(body, { items: [], has_more: false, next_cursor: null }, url);
      }
      const teacherQuery = fake.queries.find((query) =>
        query.filters.some((filter) => filter.field === 'role')
      );
      assert.deepEqual(teacherQuery.filters, [{ field: 'role', op: '==', value: 'teacher' }]);
    })
  );
});

test('admin list routes return envelopes and surface INVALID_QUERY / INVALID_CURSOR as 422', async () => {
  const fake = fakeFirestore({
    users: {
      t1: userDoc('t1', 3000, { role: 'teacher', email: 'teacher@example.test' }),
      s1: userDoc('s1', 2000),
    },
    classes: {
      c1: classDoc('c1', 3000),
      c2: classDoc('c2', 2000),
    },
  });
  await withProvider(fake, () =>
    withServer(async (base) => {
      const usersRes = await request(base, 'GET', '/admin/users?limit=1', 'admin-token');
      assert.equal(usersRes.status, 200);
      const usersBody = await usersRes.json();
      assert.equal(Array.isArray(usersBody), false);
      assert.deepEqual(Object.keys(usersBody).sort(), ['has_more', 'items', 'next_cursor']);
      assert.equal(usersBody.items.length, 1);
      assert.equal(usersBody.has_more, true);
      assert.equal(typeof usersBody.next_cursor, 'string');

      const classesRes = await request(base, 'GET', '/admin/classes?limit=1', 'admin-token');
      assert.equal(classesRes.status, 200);
      const classesBody = await classesRes.json();
      assert.equal(classesBody.items.length, 1);
      assert.equal(classesBody.has_more, true);
      assert.equal(typeof classesBody.next_cursor, 'string');

      const teachersRes = await request(base, 'GET', '/admin/teachers', 'admin-token');
      assert.equal(teachersRes.status, 200);
      const teachersBody = await teachersRes.json();
      assert.deepEqual(teachersBody, {
        items: [
          {
            uid: 't1',
            email: 'teacher@example.test',
            name: null,
            permissions: {},
          },
        ],
        has_more: false,
        next_cursor: null,
      });

      const cases = [
        ['/admin/users?limit=0', 'INVALID_QUERY'],
        ['/admin/users?limit=101', 'INVALID_QUERY'],
        ['/admin/users?limit=abc', 'INVALID_QUERY'],
        ['/admin/users?limit=1&limit=2', 'INVALID_QUERY'],
        ['/admin/classes?limit=1.5', 'INVALID_QUERY'],
        ['/admin/teachers?limit=0', 'INVALID_QUERY'],
        ['/admin/users?cursor=garbage', 'INVALID_CURSOR'],
        ['/admin/users?cursor=', 'INVALID_CURSOR'],
        [`/admin/classes?cursor=${'a'.repeat(513)}`, 'INVALID_CURSOR'],
        ['/admin/teachers?cursor=garbage', 'INVALID_CURSOR'],
      ];
      for (const [url, code] of cases) {
        const res = await request(base, 'GET', url, 'admin-token');
        assert.equal(res.status, 422, `${url} must be 422`);
        assert.equal((await res.json()).error.code, code, url);
      }
    })
  );
});

// --- pagination walk ------------------------------------------------------

test('cursor pagination walks tied created_at timestamps once in created_at DESC, documentId DESC order', async () => {
  const fake = fakeFirestore({
    users: {
      a: userDoc('a', 2000),
      b: userDoc('b', 2000),
      c: userDoc('c', 2000),
      d: userDoc('d', 1000),
      e: userDoc('e', 3000),
      f: userDoc('f', 2000),
      g: userDoc('g', 1000),
    },
  });
  await withProvider(fake, async () => {
    const seen = [];
    const pages = [];
    let cursor;
    for (let page = 0; page < 10; page += 1) {
      const result = await listUsersPage({ limit: 2, cursor });
      pages.push(result);
      seen.push(...result.items.map((item) => item.uid));
      if (!result.has_more) {
        assert.equal(result.next_cursor, null);
        break;
      }
      assert.equal(typeof result.next_cursor, 'string');
      cursor = result.next_cursor;
    }

    assert.deepEqual(seen, ['e', 'f', 'c', 'b', 'a', 'g', 'd']);
    assert.equal(new Set(seen).size, seen.length, 'no document may appear twice');
    assert.equal(seen.length, 7, 'no document may be skipped');
    assert.deepEqual(pages.map((page) => page.items.length), [2, 2, 2, 1]);
    assert.deepEqual(pages.map((page) => page.has_more), [true, true, true, false]);
    // First page's cursor encodes the last returned row: created_at 2000, doc f.
    assert.equal(
      Buffer.from(pages[0].next_cursor, 'base64url').toString('utf8'),
      '2000:f'
    );
    // Users items keep full doc.data() unchanged.
    assert.deepEqual(Object.keys(pages[0].items[0]).sort(), [
      'assigned_products',
      'created_at',
      'email',
      'fcm_tokens',
      'role',
      'uid',
    ]);
    // Every read is bounded to limit + 1 and ordered by both keys.
    assert.equal(fake.queries.length, 4);
    for (const query of fake.queries) {
      assert.equal(query.limit, 3);
      assert.deepEqual(query.orderings, [
        { field: 'created_at', direction: 'desc' },
        { field: '__name__', direction: 'desc' },
      ]);
    }
    assert.equal(fake.queries[0].after, null);
    assert.ok(fake.queries.slice(1).every((query) => query.after));
  });
});

test('an exact final page has has_more false and next_cursor null', async () => {
  const fake = fakeFirestore({
    users: {
      a: userDoc('a', 1000),
      b: userDoc('b', 2000),
      c: userDoc('c', 3000),
      d: userDoc('d', 4000),
    },
  });
  await withProvider(fake, async () => {
    const first = await listUsersPage({ limit: 2 });
    assert.deepEqual(first.items.map((item) => item.uid), ['d', 'c']);
    assert.equal(first.has_more, true);
    assert.equal(typeof first.next_cursor, 'string');

    const second = await listUsersPage({ limit: 2, cursor: first.next_cursor });
    assert.deepEqual(second.items.map((item) => item.uid), ['b', 'a']);
    assert.equal(second.has_more, false);
    assert.equal(second.next_cursor, null);
    assert.equal(fake.queries[1].limit, 3);
  });
});

test('listClassesPage pages full class documents with tie-safe cursor ordering', async () => {
  const fake = fakeFirestore({
    classes: {
      c1: classDoc('c1', 2000, {
        archived_at: Timestamp.fromMillis(9000),
        extra: 'kept',
      }),
      c2: classDoc('c2', 2000),
      c3: classDoc('c3', 3000),
    },
  });
  await withProvider(fake, async () => {
    const page1 = await listClassesPage({ limit: 1 });
    assert.deepEqual(page1.items.map((item) => item.class_id), ['c3']);
    assert.equal(page1.has_more, true);

    const page2 = await listClassesPage({ limit: 1, cursor: page1.next_cursor });
    assert.deepEqual(page2.items.map((item) => item.class_id), ['c2']);
    assert.equal(page2.has_more, true);

    const page3 = await listClassesPage({ limit: 1, cursor: page2.next_cursor });
    assert.deepEqual(page3.items.map((item) => item.class_id), ['c1']);
    assert.equal(page3.has_more, false);
    assert.equal(page3.next_cursor, null);
    assert.equal(page3.items[0].extra, 'kept');
    assert.ok(page3.items[0].archived_at);
    assert.equal(page3.items[0].batch_name, 'Batch c1');
  });
});

test('default page size is 25 and each read fetches limit + 1 rows', async () => {
  const users = {};
  for (let i = 0; i < 30; i += 1) {
    const id = `u${String(i).padStart(2, '0')}`;
    users[id] = userDoc(id, 1000 + i);
  }
  const fake = fakeFirestore({ users });
  await withProvider(fake, async () => {
    const first = await listUsersPage({});
    assert.equal(first.items.length, 25);
    assert.equal(first.has_more, true);
    assert.equal(typeof first.next_cursor, 'string');
    assert.equal(fake.queries[0].limit, 26);

    const all = await listUsersPage({ limit: 100 });
    assert.equal(all.items.length, 30);
    assert.equal(all.has_more, false);
    assert.equal(all.next_cursor, null);
    assert.equal(fake.queries[1].limit, 101);
  });
});

// --- teacher projection ---------------------------------------------------

test('teachers query filters role == teacher and projects exactly uid, email, name, permissions', async () => {
  const fake = fakeFirestore({
    users: {
      t1: {
        uid: 't1',
        role: 'teacher',
        email: 'a-teacher@example.test',
        name: 'Alice',
        permissions: { createExams: true },
        fcm_tokens: ['secret-token'],
        assigned_products: ['p1'],
        created_at: Timestamp.fromMillis(2000),
      },
      t3: {
        uid: 't3',
        role: 'teacher',
        email: 'c-teacher@example.test',
        created_at: Timestamp.fromMillis(2000),
      },
      t2: {
        role: 'teacher',
        email: 'b-teacher@example.test',
        name: 'Bob',
        permissions: ['not-a-map'],
        created_at: Timestamp.fromMillis(3000),
      },
      s1: {
        uid: 's1',
        role: 'student',
        email: 'student@example.test',
        created_at: Timestamp.fromMillis(5000),
      },
      a1: {
        uid: 'a1',
        role: 'admin',
        email: 'admin@example.test',
        created_at: Timestamp.fromMillis(6000),
      },
    },
  });
  await withProvider(fake, async () => {
    const result = await listTeachersPage({});
    assert.deepEqual(result, {
      items: [
        {
          uid: 't2',
          email: 'b-teacher@example.test',
          name: 'Bob',
          permissions: {},
        },
        {
          uid: 't3',
          email: 'c-teacher@example.test',
          name: null,
          permissions: {},
        },
        {
          uid: 't1',
          email: 'a-teacher@example.test',
          name: 'Alice',
          permissions: { createExams: true },
        },
      ],
      has_more: false,
      next_cursor: null,
    });
    for (const teacher of result.items) {
      assert.deepEqual(Object.keys(teacher).sort(), ['email', 'name', 'permissions', 'uid']);
    }
    assert.equal(JSON.stringify(result).includes('secret-token'), false);
    assert.equal(JSON.stringify(result).includes('student@example.test'), false);
    const [query] = fake.queries;
    assert.deepEqual(query.filters, [{ field: 'role', op: '==', value: 'teacher' }]);
    assert.deepEqual(query.orderings, [
      { field: 'created_at', direction: 'desc' },
      { field: '__name__', direction: 'desc' },
    ]);
    assert.equal(query.limit, 26);
  });
});

// --- index coverage -------------------------------------------------------

test('firestore.indexes.json declares users(role ASC, created_at DESC)', () => {
  const { indexes } = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', '..', 'firestore.indexes.json'), 'utf8')
  );
  const expected = [
    { fieldPath: 'role', order: 'ASCENDING' },
    { fieldPath: 'created_at', order: 'DESCENDING' },
  ];
  const found = indexes.some(
    (index) =>
      index.collectionGroup === 'users' &&
      JSON.stringify(index.fields) === JSON.stringify(expected)
  );
  assert.ok(found, 'teachers pagination requires users(role ASC, created_at DESC)');
});
