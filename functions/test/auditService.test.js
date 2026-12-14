'use strict';

// 06-01 Task 1 (TDD RED): the audit schema, the per-action summary whitelist
// and the admin-only read projection. No emulator, network or credentials:
// the Firestore read path is driven through the injectable provider seam and
// the write path through a fake transaction.

const test = require('node:test');
const assert = require('node:assert/strict');
const { Timestamp } = require('firebase-admin/firestore');

const { PERMISSION_KEYS } = require('../src/constants/permissions');
const { AUDIT_ACTIONS, AUDIT_ACTION_CODES } = require('../src/constants/auditActions');
const {
  buildEntry,
  recordWithin,
  listAudit,
} = require('../src/services/auditService');
const {
  __setFirestoreProvider,
  __resetFirestoreProvider,
} = require('../src/services/firestoreService');

const ACTOR = {
  uid: 'admin-1',
  role: 'admin',
  email: 'admin@example.test',
  permissions: {},
};

const ENTRY_KEYS = [
  'action',
  'actor_label',
  'actor_role',
  'actor_uid',
  'created_at',
  'expire_at',
  'on_behalf_of',
  'outcome',
  'summary',
  'target_id',
  'target_type',
];

function build(action, summary) {
  return buildEntry({
    actor: ACTOR,
    action,
    targetType: 'user',
    targetId: 'u1',
    summary,
    outcome: 'success',
  });
}

function assertRejected(fn) {
  assert.throws(fn, (err) => {
    assert.equal(err.code, 'UNSAFE_AUDIT_SUMMARY');
    return true;
  });
}

// --- schema ---------------------------------------------------------------

test('buildEntry produces the fixed audit schema with server timestamps and a 180-day expiry', () => {
  const before = Date.now();
  const entry = build(AUDIT_ACTIONS.PERMISSION_UPDATE, {
    changed: { scheduleClasses: { from: false, to: true } },
  });
  const after = Date.now();

  assert.deepEqual(Object.keys(entry).sort(), ENTRY_KEYS);
  assert.equal(entry.actor_uid, 'admin-1');
  assert.equal(entry.actor_role, 'admin');
  assert.equal(entry.actor_label, 'admin@example.test');
  assert.equal(entry.action, 'permission.update');
  assert.equal(entry.target_type, 'user');
  assert.equal(entry.target_id, 'u1');
  assert.equal(entry.on_behalf_of, null);
  assert.equal(entry.outcome, 'success');
  // created_at stays a server sentinel; expire_at is computed from server time.
  assert.equal(entry.created_at.constructor.name, 'ServerTimestampTransform');
  assert.ok(entry.expire_at instanceof Timestamp);

  const expected = 180 * 24 * 60 * 60 * 1000;
  const delta = entry.expire_at.toMillis() - before;
  assert.ok(delta >= expected - 1000 && delta <= expected + (after - before) + 1000,
    'expire_at must be approximately created_at + 180 days');
});

test('actor identity comes from the caller profile, never from the summary or body', () => {
  const entry = buildEntry({
    actor: { uid: 'admin-9', role: 'admin', email: 'real@example.test' },
    action: AUDIT_ACTIONS.ROLE_CHANGE,
    targetType: 'user',
    targetId: 'u2',
    summary: { from: 'teacher', to: 'admin' },
    outcome: 'success',
    onBehalfOf: 'teacher-7',
  });
  assert.equal(entry.actor_uid, 'admin-9');
  assert.equal(entry.actor_label, 'real@example.test');
  assert.equal(entry.on_behalf_of, 'teacher-7');
});

test('a missing caller email is stored as null, not omitted', () => {
  const entry = buildEntry({
    actor: { uid: 'admin-2', role: 'admin' },
    action: AUDIT_ACTIONS.USER_DELETE,
    targetType: 'user',
    targetId: 'u3',
    summary: { role: 'student' },
    outcome: 'success',
  });
  assert.equal(entry.actor_label, null);
});

test('an unknown action is rejected', () => {
  assert.throws(() => build('permission.grant', {}), /unknown audit action/i);
});

// --- summary whitelist ----------------------------------------------------

test('every declared audit action accepts an empty summary and rejects unknown keys', () => {
  assert.deepEqual(AUDIT_ACTION_CODES.slice().sort(), Object.values(AUDIT_ACTIONS).sort());
  for (const action of AUDIT_ACTION_CODES) {
    assert.doesNotThrow(() => build(action, {}), `${action} must accept an empty summary`);
    assertRejected(() => build(action, { attacker_controlled: 'x' }));
  }
});

test('every declared audit action rejects nested objects and arrays as summary values', () => {
  for (const action of AUDIT_ACTION_CODES) {
    assertRejected(() => build(action, { nested: { a: 1 } }));
    assertRejected(() => build(action, { nested: ['a'] }));
  }
});

test('permission.update accepts exactly the changed map of known boolean flags', () => {
  for (const key of PERMISSION_KEYS) {
    const entry = build(AUDIT_ACTIONS.PERMISSION_UPDATE, {
      changed: { [key]: { from: false, to: true } },
    });
    assert.deepEqual(entry.summary, { changed: { [key]: { from: false, to: true } } });
  }
});

test('permission.update rejects unknown flag names, non-boolean values and extra nesting', () => {
  const cases = [
    { changed: { unknownFlag: { from: false, to: true } } },
    { changed: { scheduleClasses: { from: 'no', to: true } } },
    { changed: { scheduleClasses: { from: false, to: 'yes' } } },
    { changed: { scheduleClasses: true } },
    { changed: { scheduleClasses: { from: false, to: true, extra: 1 } } },
    { changed: [] },
    { changed: 'scheduleClasses' },
    { scheduleClasses: true },
  ];
  for (const summary of cases) {
    assertRejected(() => build(AUDIT_ACTIONS.PERMISSION_UPDATE, summary));
  }
});

test('summary scalar values are limited to string, number, boolean and null', () => {
  assert.doesNotThrow(() =>
    build(AUDIT_ACTIONS.ROLE_CHANGE, { from: 'teacher', to: 'admin' }));
  assertRejected(() => build(AUDIT_ACTIONS.ROLE_CHANGE, { from: undefined, to: 'admin' }));
  assertRejected(() => build(AUDIT_ACTIONS.ROLE_CHANGE, { from: () => 'x', to: 'admin' }));
});

// --- transactional write --------------------------------------------------

test('recordWithin writes one entry through the transaction and returns its id', () => {
  const written = [];
  const transaction = {
    set(ref, data) {
      written.push({ id: ref.id, data });
    },
  };
  const firestore = {
    collection(name) {
      assert.equal(name, 'audit_logs');
      return { doc: () => ({ id: 'audit-123' }) };
    },
  };

  const entry = build(AUDIT_ACTIONS.USER_CREATE, { role: 'teacher' });
  const id = recordWithin(transaction, firestore, entry);
  assert.equal(id, 'audit-123');
  assert.equal(written.length, 1);
  assert.deepEqual(written[0].data, entry);
});

// --- read projection ------------------------------------------------------

function seedFirestore(rows) {
  const store = { audit_logs: rows };
  const queries = [];
  const firestore = {
    collection(name) {
      assert.equal(name, 'audit_logs');
      const state = { filters: [], order: null, orderings: [], limit: Infinity, after: null };
      const fieldName = (field) => (typeof field === 'string' ? field : String(field));
      const query = {
        where(field, op, value) {
          state.filters.push({ field, op, value });
          return query;
        },
        orderBy(field, direction) {
          const ordering = { field: fieldName(field), direction };
          state.orderings.push(ordering);
          if (!state.order) state.order = ordering;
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
          queries.push({ ...state });
          let docs = Object.entries(store[name]).map(([id, data]) => ({ id, data: () => ({ ...data }) }));
          for (const f of state.filters) {
            docs = docs.filter((d) => d.data()[f.field] === f.value);
          }
          const toComparable = (doc, field) => {
            if (field === '__name__') return doc.id;
            const value = doc.data()[field];
            return value && value.toMillis ? value.toMillis() : value;
          };
          docs.sort((a, b) => {
            for (const ordering of state.orderings) {
              const am = toComparable(a, ordering.field);
              const bm = toComparable(b, ordering.field);
              if (am !== bm) {
                const cmp = typeof am === 'number' && typeof bm === 'number' ? am - bm : am < bm ? -1 : 1;
                return ordering.direction === 'desc' ? -cmp : cmp;
              }
            }
            return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
          });
          if (state.after) {
            const boundary = state.after.ts.toMillis
              ? state.after.ts.toMillis()
              : state.after.ts;
            const firstField = state.orderings[0] ? state.orderings[0].field : 'created_at';
            const tieDesc = state.orderings.some(
              (ordering) => ordering.field === '__name__' && ordering.direction === 'desc'
            );
            docs = docs.filter((d) => {
              const value = d.data()[firstField];
              const millis = value && value.toMillis ? value.toMillis() : value;
              if (millis !== boundary) return millis < boundary;
              return tieDesc ? d.id < state.after.docId : d.id > state.after.docId;
            });
          }
          return { docs: docs.slice(0, state.limit) };
        },
      };
      return query;
    },
  };
  return { firestore, queries };
}

function auditRow(id, millis, actor) {
  return {
    actor_uid: actor,
    actor_role: 'admin',
    actor_label: `${actor}@example.test`,
    action: 'permission.update',
    target_type: 'user',
    target_id: 'u1',
    on_behalf_of: null,
    summary: { changed: { scheduleClasses: { from: false, to: true } } },
    outcome: 'success',
    created_at: Timestamp.fromMillis(millis),
    expire_at: Timestamp.fromMillis(millis + 180 * 24 * 60 * 60 * 1000),
  };
}

test('listAudit projects newest first as ISO created_at without expire_at', async () => {
  const { firestore } = seedFirestore({
    older: auditRow('older', 1000, 'admin-1'),
    newer: auditRow('newer', 2000, 'admin-1'),
  });
  __setFirestoreProvider(() => firestore);
  try {
    const page = await listAudit({});
    assert.equal(page.has_more, false);
    assert.equal(page.next_cursor, null);
    assert.deepEqual(page.entries.map((entry) => entry.id), ['newer', 'older']);
    for (const entry of page.entries) {
      assert.equal(typeof entry.created_at, 'string');
      assert.ok(Number.isFinite(Date.parse(entry.created_at)));
      assert.ok(!Object.prototype.hasOwnProperty.call(entry, 'expire_at'));
      assert.deepEqual(Object.keys(entry).sort(), [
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
      ]);
    }
  } finally {
    __resetFirestoreProvider();
  }
});

test('listAudit reads one extra row and paginates with an opaque cursor', async () => {
  const { firestore, queries } = seedFirestore({
    a: auditRow('a', 1000, 'admin-1'),
    b: auditRow('b', 2000, 'admin-1'),
    c: auditRow('c', 3000, 'admin-1'),
  });
  __setFirestoreProvider(() => firestore);
  try {
    const first = await listAudit({ limit: 2 });
    assert.equal(queries[0].limit, 3, 'must read limit + 1 to detect more rows');
    assert.equal(first.has_more, true);
    assert.equal(typeof first.next_cursor, 'string');
    assert.deepEqual(first.entries.map((e) => e.id), ['c', 'b']);

    const second = await listAudit({ limit: 2, cursor: first.next_cursor });
    assert.equal(second.has_more, false);
    assert.equal(second.next_cursor, null);
    assert.deepEqual(second.entries.map((e) => e.id), ['a']);
  } finally {
    __resetFirestoreProvider();
  }
});
