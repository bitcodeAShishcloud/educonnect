'use strict';

// 06-02 Task 3 (TDD RED): the filterable, cursor-paginated audit projection
// and the teacher permissions projection. Unit-style: a fake Firestore query
// double records every composed query, and the index-coverage check reads the
// real firestore.indexes.json. No emulator, network or credentials.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { Timestamp } = require('firebase-admin/firestore');

const { ApiError, requireRole, errorHandler } = require('../src/middleware');
const { createAdminRouter } = require('../src/routes/adminRoutes');
const { AUDIT_ACTIONS, AUDIT_ACTION_CODES } = require('../src/constants/auditActions');
const {
  listAudit,
  AUDIT_FILTER_SHAPES,
} = require('../src/services/auditService');
const {
  __setFirestoreProvider,
  __resetFirestoreProvider,
} = require('../src/services/firestoreService');

const PROJECTION_KEYS = [
  'action',
  'actor_label',
  'actor_role',
  'actor_uid',
  'created_at',
  'id',
  'on_behalf_of',
  'outcome',
  'summary',
  'target_id',
  'target_type',
];

const RETENTION_MS = 180 * 24 * 60 * 60 * 1000;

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

  return {
    queries,
    collection(name) {
      const state = { name, filters: [], orderings: [], limit: Infinity, after: null };
      const fieldName = (field) => (typeof field === 'string' ? field : String(field));
      const query = {
        where(field, op, value) {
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
          const first = state.orderings[0];
          queries.push({
            name,
            filters: state.filters.map((filter) => ({ ...filter })),
            order: first ? { ...first } : null,
            orderings: state.orderings.map((ordering) => ({ ...ordering })),
            limit: state.limit,
            after: state.after,
          });
          let docs = Object.entries(store[name] || {}).map(([id, data]) => ({
            id,
            data: () => ({ ...data }),
          }));
          for (const filter of state.filters) {
            docs = docs.filter((doc) => {
              const actual = normalize(doc.data()[filter.field]);
              const bound = normalize(filter.value);
              if (filter.op === '==') return actual === bound;
              if (filter.op === '>=') return actual >= bound;
              if (filter.op === '<=') return actual <= bound;
              throw new Error(`unsupported op ${filter.op}`);
            });
          }
          if (state.orderings.length > 0) {
            const valueFor = (doc, field) =>
              field === '__name__' ? doc.id : normalize(doc.data()[field]);
            docs.sort((a, b) => {
              for (const ordering of state.orderings) {
                const av = valueFor(a, ordering.field);
                const bv = valueFor(b, ordering.field);
                if (av !== bv) {
                  const cmp =
                    typeof av === 'number' && typeof bv === 'number'
                      ? av - bv
                      : av < bv
                        ? -1
                        : 1;
                  return ordering.direction === 'desc' ? -cmp : cmp;
                }
              }
              // Implicit __name__ tie-break follows the last ordering's
              // direction (the emulator returns descending ids for a single
              // descending orderBy; page 1 here has no explicit docId order).
              const lastDir = state.orderings[state.orderings.length - 1].direction;
              if (a.id === b.id) return 0;
              const asc = a.id < b.id ? -1 : 1;
              return lastDir === 'desc' ? -asc : asc;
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
    },
  };
}

function withProvider(fake, fn) {
  __setFirestoreProvider(() => fake);
  return Promise.resolve().then(fn).finally(() => __resetFirestoreProvider());
}

function auditRow(id, millis, overrides = {}) {
  return {
    actor_uid: 'admin-1',
    actor_role: 'admin',
    actor_label: 'admin@example.test',
    action: 'permission.update',
    target_type: 'user',
    target_id: 'u1',
    on_behalf_of: null,
    summary: { changed: { scheduleClasses: { from: false, to: true } } },
    outcome: 'success',
    created_at: Timestamp.fromMillis(millis),
    expire_at: Timestamp.fromMillis(millis + RETENTION_MS),
    ...overrides,
  };
}

function assertApiError(fn, code) {
  return assert.rejects(fn, (err) => {
    assert.ok(err instanceof ApiError, `expected ApiError ${code}`);
    assert.equal(err.status, 422);
    assert.equal(err.code, code);
    return true;
  });
}

// --- limit ----------------------------------------------------------------

test('limit defaults to 25, accepts 1..100 and rejects anything else with INVALID_QUERY', async () => {
  const fake = fakeFirestore({ audit_logs: {} });
  await withProvider(fake, async () => {
    await listAudit({});
    assert.equal(fake.queries[0].limit, 26, 'default limit is 25 (read limit + 1)');

    await listAudit({ limit: '100' });
    assert.equal(fake.queries[1].limit, 101, 'the maximum accepted limit is 100');

    for (const limit of ['0', '101', 'abc', '1.5', -1, 2.5, ['1']]) {
      await assertApiError(() => listAudit({ limit }), 'INVALID_QUERY');
    }
  });
});

// --- equality filters -----------------------------------------------------

test('actor filters actor_uid for a uid and actor_label for an exact email', async () => {
  const fake = fakeFirestore({ audit_logs: {} });
  await withProvider(fake, async () => {
    await listAudit({ actor: 'admin-1' });
    assert.deepEqual(fake.queries[0].filters, [
      { field: 'actor_uid', op: '==', value: 'admin-1' },
    ]);

    await listAudit({ actor: 'admin@example.test' });
    assert.deepEqual(fake.queries[1].filters, [
      { field: 'actor_label', op: '==', value: 'admin@example.test' },
    ]);
  });
});

test('action must be a canonical code and target filters target_id', async () => {
  const fake = fakeFirestore({ audit_logs: {} });
  await withProvider(fake, async () => {
    await listAudit({ action: AUDIT_ACTIONS.PERMISSION_UPDATE, target: 'u1' });
    assert.deepEqual(fake.queries[0].filters, [
      { field: 'action', op: '==', value: 'permission.update' },
      { field: 'target_id', op: '==', value: 'u1' },
    ]);
    await assertApiError(() => listAudit({ action: 'permission.grant' }), 'INVALID_QUERY');
  });
});

test('every filter string is capped at 128 characters', async () => {
  const fake = fakeFirestore({ audit_logs: {} });
  await withProvider(fake, async () => {
    const long = 'x'.repeat(129);
    for (const filters of [
      { actor: long },
      { target: long },
      { actor: `${long}@example.test` },
    ]) {
      await assertApiError(() => listAudit(filters), 'INVALID_QUERY');
    }
    for (const filters of [{ actor: [] }, { action: {} }, { target: 42 }]) {
      await assertApiError(() => listAudit(filters), 'INVALID_QUERY');
    }
  });
});

test('an equality combination outside AUDIT_FILTER_SHAPES is rejected, not silently run', async () => {
  const fake = fakeFirestore({ audit_logs: {} });
  await withProvider(fake, async () => {
    // actor_label has no declared action combination.
    await assertApiError(
      () => listAudit({ actor: 'admin@example.test', action: AUDIT_ACTIONS.ROLE_CHANGE }),
      'INVALID_QUERY'
    );
    // ...but the uid combination is declared.
    await listAudit({ actor: 'admin-1', action: AUDIT_ACTIONS.ROLE_CHANGE });
    assert.equal(fake.queries.length, 1);
  });
});

// --- date range -----------------------------------------------------------

test('from/to become inclusive created_at bounds and a reversed range is INVALID_DATE_RANGE', async () => {
  const fake = fakeFirestore({ audit_logs: {} });
  await withProvider(fake, async () => {
    const from = '2026-01-01T00:00:00.000Z';
    const to = '2026-02-01T00:00:00.000Z';
    await listAudit({ from, to });
    const [query] = fake.queries;
    assert.equal(query.filters.length, 2);
    assert.equal(query.filters[0].field, 'created_at');
    assert.equal(query.filters[0].op, '>=');
    assert.equal(query.filters[0].value.toMillis(), Date.parse(from));
    assert.equal(query.filters[1].op, '<=');
    assert.equal(query.filters[1].value.toMillis(), Date.parse(to));

    // One-sided ranges are valid.
    await listAudit({ from });
    await listAudit({ to });

    await assertApiError(
      () => listAudit({ from: to, to: from }),
      'INVALID_DATE_RANGE'
    );
    await assertApiError(() => listAudit({ from: 'not-a-date' }), 'INVALID_QUERY');
    await assertApiError(() => listAudit({ to: '2026-13-45' }), 'INVALID_QUERY');

    // WR-02: millis outside the Firestore Timestamp range must fail typed
    // 422 INVALID_QUERY, never a bare Timestamp.fromMillis 500.
    await assertApiError(
      () => listAudit({ from: '+010000-01-01T00:00:00.000Z' }),
      'INVALID_QUERY'
    );
    await assertApiError(
      () => listAudit({ to: '+010000-01-01T00:00:00.000Z' }),
      'INVALID_QUERY'
    );
    await assertApiError(
      () => listAudit({ from: '-010000-01-01T00:00:00.000Z' }),
      'INVALID_QUERY'
    );
    await assertApiError(
      () => listAudit({ to: '0000-01-01T00:00:00.000Z' }),
      'INVALID_QUERY'
    );
    // Exactly at the Timestamp bounds remains accepted.
    await listAudit({ from: '0001-01-01T00:00:00.000Z', to: '9999-12-31T23:59:59.999Z' });
  });
});

// --- cursor ---------------------------------------------------------------

const OVERSIZED_CURSOR = Buffer.from('999999999999999:doc-x', 'utf8').toString('base64url');
const AT_MAX_CURSOR = Buffer.from('253402300799999:doc-b', 'utf8').toString('base64url');

test('a malformed cursor is INVALID_CURSOR and a valid one starts after its timestamp and id', async () => {
  const fake = fakeFirestore({ audit_logs: {} });
  await withProvider(fake, async () => {
    for (const cursor of [
      'not-a-cursor',
      Buffer.from('no-separator').toString('base64url'),
      '',
      OVERSIZED_CURSOR,
    ]) {
      await assertApiError(() => listAudit({ cursor }), 'INVALID_CURSOR');
    }
    // Exactly at the Timestamp maximum remains accepted (decoder level).
    await listAudit({ cursor: AT_MAX_CURSOR });

    const cursor = Buffer.from('2000:doc-b', 'utf8').toString('base64url');
    await listAudit({ cursor });
    const recorded = fake.queries[fake.queries.length - 1];
    assert.equal(recorded.after.ts.toMillis(), 2000);
    assert.equal(recorded.after.docId, 'doc-b');
    // IN-01: two cursor values require the explicit document-id orderBy.
    assert.deepEqual(recorded.orderings, [
      { field: 'created_at', direction: 'desc' },
      { field: '__name__', direction: 'desc' },
    ]);
  });
});

test('cursor pagination returns tied-timestamp entries exactly once across pages', async () => {
  const fake = fakeFirestore({
    audit_logs: {
      a: auditRow('a', 1000),
      b: auditRow('b', 2000),
      c: auditRow('c', 2000),
    },
  });
  await withProvider(fake, async () => {
    const seen = [];
    let cursor;
    for (let page = 0; page < 5; page += 1) {
      const result = await listAudit({ limit: 2, cursor });
      seen.push(...result.entries.map((entry) => entry.id));
      if (!result.has_more) break;
      cursor = result.next_cursor;
    }
    // IN-01 descending document-id tie-break: c, b (both 2000), then a (1000).
    assert.deepEqual(seen, ['c', 'b', 'a']);
    assert.deepEqual([...new Set(seen)], seen, 'no entry may appear twice');
  });
});

// --- projection -----------------------------------------------------------

test('the projection has the exact keys, an ISO created_at and no expire_at', async () => {
  const fake = fakeFirestore({ audit_logs: { only: auditRow('only', 1000) } });
  await withProvider(fake, async () => {
    const { entries } = await listAudit({});
    assert.equal(entries.length, 1);
    assert.deepEqual(Object.keys(entries[0]).sort(), PROJECTION_KEYS);
    assert.equal(typeof entries[0].created_at, 'string');
    assert.ok(Number.isFinite(Date.parse(entries[0].created_at)));
    assert.ok(!Object.prototype.hasOwnProperty.call(entries[0], 'expire_at'));
  });
});

test('the projection carries on_behalf_of: null when absent and the uid when attributed', async () => {
  const withoutField = auditRow('no-field', 1000);
  delete withoutField.on_behalf_of;
  const fake = fakeFirestore({
    audit_logs: {
      'no-field': withoutField,
      attributed: auditRow('attributed', 2000, { on_behalf_of: 't1' }),
    },
  });
  await withProvider(fake, async () => {
    const { entries } = await listAudit({});
    const byId = Object.fromEntries(entries.map((entry) => [entry.id, entry]));
    assert.equal(byId['no-field'].on_behalf_of, null);
    assert.equal(byId.attributed.on_behalf_of, 't1');
    for (const entry of entries) {
      assert.ok(!Object.prototype.hasOwnProperty.call(entry, 'expire_at'));
    }
  });
});

// --- index coverage -------------------------------------------------------

test('every accepted filter shape has a declared composite index', () => {
  assert.ok(Array.isArray(AUDIT_FILTER_SHAPES), 'AUDIT_FILTER_SHAPES must be exported');
  const { indexes } = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', '..', 'firestore.indexes.json'), 'utf8')
  );
  const auditIndexes = indexes.filter((index) => index.collectionGroup === 'audit_logs');

  for (const shape of AUDIT_FILTER_SHAPES) {
    if (shape.indexFields.length === 0) continue;
    const expected = shape.indexFields.map((field) => ({
      fieldPath: field,
      order: field === 'created_at' ? 'DESCENDING' : 'ASCENDING',
    }));
    const found = auditIndexes.some(
      (index) => JSON.stringify(index.fields) === JSON.stringify(expected)
    );
    assert.ok(
      found,
      `shape '${shape.name}' requires audit_logs index ${JSON.stringify(expected)}`
    );
  }

  // No dead audit index: every declared one backs an accepted shape.
  const declared = new Set(
    auditIndexes.map((index) => JSON.stringify(index.fields.map((field) => field.fieldPath)))
  );
  const used = new Set(
    AUDIT_FILTER_SHAPES.filter((shape) => shape.indexFields.length > 0).map((shape) =>
      JSON.stringify(shape.indexFields)
    )
  );
  assert.deepEqual([...declared].sort(), [...used].sort());
});

// --- teacher permissions projection --------------------------------------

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

function seededUsers() {
  return {
    users: {
      t1: {
        uid: 't1',
        role: 'teacher',
        email: 'a-teacher@example.test',
        created_at: Timestamp.fromMillis(2000),
      },
      t2: {
        uid: 't2',
        role: 'teacher',
        email: 'z-teacher@example.test',
        name: 'Zed',
        permissions: { createExams: true },
        created_at: Timestamp.fromMillis(1000),
      },
      a1: {
        uid: 'a1',
        role: 'admin',
        email: 'admin@example.test',
        created_at: Timestamp.fromMillis(3000),
      },
      s1: {
        uid: 's1',
        role: 'student',
        email: 'student@example.test',
        created_at: Timestamp.fromMillis(4000),
      },
    },
    audit_logs: {},
  };
}

test('GET /admin/teachers projects only teachers with uid, email, name and permissions', async () => {
  const fake = fakeFirestore(seededUsers());
  await withProvider(fake, () =>
    withServer(async (base) => {
      const res = await request(base, 'GET', '/admin/teachers', 'admin-token');
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.deepEqual(body, {
        items: [
          {
            uid: 't1',
            email: 'a-teacher@example.test',
            name: null,
            permissions: {},
          },
          {
            uid: 't2',
            email: 'z-teacher@example.test',
            name: 'Zed',
            permissions: { createExams: true },
          },
        ],
        has_more: false,
        next_cursor: null,
      });
      for (const teacher of body.items) {
        assert.deepEqual(Object.keys(teacher).sort(), ['email', 'name', 'permissions', 'uid']);
        assert.notEqual(teacher.uid, 'a1');
        assert.notEqual(teacher.uid, 's1');
      }
      assert.deepEqual(fake.queries[0].filters, [
        { field: 'role', op: '==', value: 'teacher' },
      ]);
      assert.deepEqual(fake.queries[0].orderings, [
        { field: 'created_at', direction: 'desc' },
        { field: '__name__', direction: 'desc' },
      ]);
    })
  );
});

test('GET /admin/audit surfaces the three typed 422 codes over HTTP', async () => {
  const fake = fakeFirestore({ audit_logs: { a: auditRow('a', 1000) } });
  await withProvider(fake, () =>
    withServer(async (base) => {
      const cases = [
        ['/admin/audit?limit=0', 'INVALID_QUERY'],
        ['/admin/audit?from=2026-02-01T00%3A00%3A00.000Z&to=2026-01-01T00%3A00%3A00.000Z', 'INVALID_DATE_RANGE'],
        ['/admin/audit?cursor=garbage', 'INVALID_CURSOR'],
      ];
      for (const [url, code] of cases) {
        const res = await request(base, 'GET', url, 'admin-token');
        assert.equal(res.status, 422, `${url} must be 422`);
        const body = await res.json();
        assert.equal(body.error.code, code);
      }

      // Unknown query parameters are ignored (documented contract).
      const ok = await request(base, 'GET', '/admin/audit?unknown=1', 'admin-token');
      assert.equal(ok.status, 200);
      assert.equal((await ok.json()).entries.length, 1);
    })
  );
});
