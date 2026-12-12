'use strict';

// 04-10 integration blocker regression: GET /api/student/meetings must use a
// REAL Firestore query operator. The old code passed `whereIn` (not a Firestore
// operator) to the Admin SDK, which the emulator masked and only a live deploy
// would reject. The fake below rejects every operator outside Firestore's
// allow-list, so this suite fails on `whereIn` instead of silently accepting it.
// Local Express app + injected Firestore: no emulator, FCM or credentials.

const { after, test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { requireRole, errorHandler } = require('../src/middleware');
const { createStudentRouter } = require('../src/routes/studentRoutes');
const {
  __setFirestoreProvider,
  __resetProviders,
} = require('../src/services/meetingService');

const ENROLLED = 'student-enrolled';
const OUTSIDER = 'student-outsider';

// Firestore's actual where() operators. `whereIn` is deliberately absent: an
// invalid operator must throw here rather than be treated as a no-op match.
const FIRESTORE_OPERATORS = new Set([
  '==',
  '!=',
  '<',
  '<=',
  '>',
  '>=',
  'in',
  'not-in',
  'array-contains',
  'array-contains-any',
]);

function matches(fieldValue, op, value) {
  if (op === 'array-contains') {
    return Array.isArray(fieldValue) && fieldValue.includes(value);
  }
  if (op === 'in') {
    return Array.isArray(value) && value.includes(fieldValue);
  }
  if (op === '==') return fieldValue === value;
  return false; // unused operators still validate as real, but never match
}

function makeFake({ classes = [], meetings = [] } = {}) {
  const queries = [];
  const rows = {
    classes: new Map(classes.map((item) => [item.class_id, item])),
    meetings: new Map(meetings.map((item) => [item.meeting_id, item])),
  };

  function collection(name) {
    assert.ok(rows[name], `unexpected collection ${name}`);
    function query(predicate) {
      return {
        where(field, op, value) {
          assert.ok(
            FIRESTORE_OPERATORS.has(op),
            `invalid Firestore query operator ${op}`
          );
          queries.push({ collection: name, field, op, value });
          return query((data) => predicate(data) && matches(data[field], op, value));
        },
        async get() {
          return {
            docs: [...rows[name].entries()]
              .filter(([, data]) => predicate(data))
              .map(([id, data]) => ({ id, data: () => ({ ...data }) })),
          };
        },
      };
    }
    return query(() => true);
  }

  return { db: { collection }, queries };
}

async function withServer(fn) {
  const app = express();
  app.use((req, _res, next) => {
    const token = /^Bearer\s+(\S+)$/i.exec(req.get('Authorization') || '')?.[1];
    if (!token) return next(new Error('Missing token'));
    req.user = {
      uid: token === 'outsider-token' ? OUTSIDER : ENROLLED,
      role: 'student',
    };
    return next();
  });
  // Mirrors app.js: public URL /api/student/meetings.
  app.use('/student', requireRole(['student']), createStudentRouter());
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function request(base, path, token = 'enrolled-token') {
  return fetch(`${base}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

function meeting(id, classId, title) {
  return {
    meeting_id: id,
    class_id: classId,
    title,
    teacher_id: 'teacher-1',
    scheduled_time: { toMillis: () => 1_700_000_000_000 },
    status: 'scheduled',
    jitsi_room_name: 'ec-SECRET-DO-NOT-LIST',
    join_url: 'https://meet.jit.si/ec-SECRET-DO-NOT-LIST',
  };
}

after(() => __resetProviders());

test('the strict fake rejects unknown operators so whereIn cannot pass', () => {
  const { db } = makeFake();
  assert.throws(
    () => db.collection('meetings').where('class_id', 'whereIn', ['c1']),
    /invalid Firestore query operator whereIn/
  );
  assert.doesNotThrow(() =>
    db.collection('meetings').where('class_id', 'in', ['c1'])
  );
});

test('GET /api/student/meetings returns room-free metadata for an enrolled student using `in`', async () => {
  const { db, queries } = makeFake({
    classes: [
      { class_id: 'c1', student_ids: [ENROLLED] },
      { class_id: 'c2', student_ids: [OUTSIDER] },
    ],
    meetings: [
      meeting('m1', 'c1', 'Algebra'),
      meeting('m2', 'c2', 'Biology'),
    ],
  });
  __setFirestoreProvider(() => db);

  await withServer(async (base) => {
    const res = await request(base, '/student/meetings');
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body, [
      {
        meeting_id: 'm1',
        class_id: 'c1',
        teacher_id: 'teacher-1',
        title: 'Algebra',
        scheduled_time: 1_700_000_000_000,
        status: 'scheduled',
      },
    ]);

    const classQuery = queries.find((q) => q.collection === 'classes');
    assert.deepEqual(classQuery, {
      collection: 'classes',
      field: 'student_ids',
      op: 'array-contains',
      value: ENROLLED,
    });
    const meetingQuery = queries.find((q) => q.collection === 'meetings');
    assert.deepEqual(meetingQuery, {
      collection: 'meetings',
      field: 'class_id',
      op: 'in', // the valid operator, not `whereIn`
      value: ['c1'],
    });
    // No room secret may ever leak through a collection listing.
    assert.ok(!JSON.stringify(body).includes('SECRET'));
  });
});

test('GET /api/student/meetings chunks enrolled classes into valid `in` queries of at most 10', async () => {
  const classes = Array.from({ length: 11 }, (_unused, i) => ({
    class_id: `c${i}`,
    student_ids: [ENROLLED],
  }));
  const meetings = classes.map((item, i) =>
    meeting(`m${i}`, item.class_id, `Title ${String(i).padStart(2, '0')}`)
  );
  const { db, queries } = makeFake({ classes, meetings });
  __setFirestoreProvider(() => db);

  await withServer(async (base) => {
    const res = await request(base, '/student/meetings');
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.length, 11);
    assert.deepEqual(
      body.map((item) => item.title),
      meetings.map((item) => item.title)
    );

    const meetingQueries = queries.filter((q) => q.collection === 'meetings');
    assert.equal(meetingQueries.length, 2);
    assert.ok(meetingQueries.every((q) => q.op === 'in'));
    assert.equal(meetingQueries[0].value.length, 10);
    assert.deepEqual(meetingQueries[1].value, ['c10']);
  });
});

test('GET /api/student/meetings returns [] when the verified uid is enrolled nowhere', async () => {
  const { db, queries } = makeFake({
    classes: [{ class_id: 'c1', student_ids: [OUTSIDER] }],
    meetings: [meeting('m1', 'c1', 'Biology')],
  });
  __setFirestoreProvider(() => db);

  await withServer(async (base) => {
    const res = await request(base, '/student/meetings');
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), []);
    assert.ok(!queries.some((q) => q.collection === 'meetings'));
  });
});
