'use strict';

// Phase 14 HOTPATH-01: listStudentExams must bound its exams read to the
// classes the verified uid is enrolled in. The fake below is strict: it only
// accepts real Firestore operators, caps `in` lists at 10 unique values, and
// refuses any exams query that is not filtered by both `class_id in` and
// `status == published` (so the old unbounded published scan fails loudly).

const { after, test } = require('node:test');
const assert = require('node:assert/strict');
const examService = require('../src/services/examService');

const ENROLLED = 'student-enrolled';
const OTHER = 'student-other';
const START = 1_700_000_000_000;

const FIRESTORE_OPERATORS = new Set(['==', 'in', 'array-contains']);

function matches(fieldValue, op, value) {
  if (op === '==') return fieldValue === value;
  if (op === 'in') return Array.isArray(value) && value.includes(fieldValue);
  if (op === 'array-contains') {
    return Array.isArray(fieldValue) && fieldValue.includes(value);
  }
  return false;
}

function makeFake({ classes = [], exams = [] } = {}) {
  const queries = [];
  const rows = {
    classes: new Map(
      classes.map((item) => [item._docId ?? item.class_id, item])
    ),
    exams: new Map(exams.map((item) => [item.exam_id, item])),
  };

  function collection(name) {
    assert.ok(rows[name], `unexpected collection ${name}`);
    function makeQuery(filters) {
      return {
        where(field, op, value) {
          assert.ok(
            FIRESTORE_OPERATORS.has(op),
            `invalid Firestore query operator ${op}`
          );
          if (op === 'in') {
            assert.ok(
              Array.isArray(value) && value.length >= 1 && value.length <= 10,
              '`in` requires 1..10 values'
            );
            assert.equal(
              new Set(value).size,
              value.length,
              '`in` values must be deduplicated'
            );
          }
          const storedValue = Array.isArray(value) ? [...value] : value;
          return makeQuery([...filters, { field, op, value: storedValue }]);
        },
        async get() {
          if (name === 'exams') {
            assert.ok(
              filters.some(
                (filter) => filter.field === 'class_id' && filter.op === 'in'
              ),
              'an exams query must be bounded by class_id in'
            );
            assert.ok(
              filters.some(
                (filter) =>
                  filter.field === 'status' &&
                  filter.op === '==' &&
                  filter.value === 'published'
              ),
              'an exams query must filter status == published'
            );
          }
          queries.push({
            collection: name,
            filters: filters.map((filter) => ({
              ...filter,
              value: Array.isArray(filter.value) ? [...filter.value] : filter.value,
            })),
          });
          return {
            docs: [...rows[name].entries()]
              .filter(([, data]) =>
                filters.every((filter) =>
                  matches(data[filter.field], filter.op, filter.value)
                )
              )
              .map(([id, data]) => ({ id, data: () => ({ ...data }) })),
          };
        },
      };
    }
    return makeQuery([]);
  }

  return { db: { collection }, queries };
}

function exam(id, extra = {}) {
  return {
    exam_id: id,
    class_id: 'c1',
    teacher_id: 'teacher-1',
    title: `Exam ${id}`,
    start_time: { toMillis: () => START },
    duration_minutes: 30,
    total_marks: 10,
    status: 'published',
    questions: [
      {
        id: 'q1',
        question_text: 'secret question',
        options: ['a', 'b'],
        correct_option_index: 1,
        marks: 10,
      },
    ],
    answer_key: 'DO-NOT-LEAK',
    ...extra,
  };
}

async function withFake(fake, fn) {
  examService.__setFirestoreProvider(() => fake.db);
  try {
    await fn();
  } finally {
    examService.__resetProviders();
  }
}

after(() => examService.__resetProviders());

test('the strict fake rejects unknown operators and an unbounded published scan', async () => {
  const fake = makeFake();
  assert.throws(
    () => fake.db.collection('exams').where('class_id', 'whereIn', ['c1']),
    /invalid Firestore query operator whereIn/
  );
  assert.throws(
    () => fake.db.collection('exams').where('class_id', 'in', ['c1', 'c1']),
    /deduplicated/
  );
  await assert.rejects(
    () => fake.db.collection('exams').where('status', '==', 'published').get(),
    /class_id in/
  );
});

test('zero enrollment returns [] and never queries exams', async () => {
  const fake = makeFake({
    classes: [{ class_id: 'c1', student_ids: [OTHER] }],
    exams: [exam('ex1', { class_id: 'c1' })],
  });
  await withFake(fake, async () => {
    const result = await examService.listStudentExams(ENROLLED);
    assert.deepEqual(result, []);
    assert.equal(
      fake.queries.some((query) => query.collection === 'exams'),
      false,
      'no exams query may be issued when enrollment is empty'
    );
    assert.deepEqual(fake.queries, [
      {
        collection: 'classes',
        filters: [
          { field: 'student_ids', op: 'array-contains', value: ENROLLED },
        ],
      },
    ]);
  });
});

test('11 enrolled classes issue two chunked queries (10 + 1), each with class_id in and status == published', async () => {
  const classes = Array.from({ length: 11 }, (_unused, index) => ({
    class_id: `c${index}`,
    student_ids: [ENROLLED],
  }));
  const exams = classes.map((item, index) =>
    exam(`ex${index}`, {
      class_id: item.class_id,
      start_time: { toMillis: () => START + index * 1000 },
    })
  );
  const fake = makeFake({ classes, exams });
  await withFake(fake, async () => {
    const result = await examService.listStudentExams(ENROLLED);
    assert.equal(result.length, 11);
    assert.deepEqual(
      result.map((item) => item.examId),
      exams.map((item) => item.exam_id)
    );

    const examQueries = fake.queries.filter((query) => query.collection === 'exams');
    assert.equal(examQueries.length, 2);
    assert.equal(examQueries[0].filters.length, 2);
    assert.deepEqual(examQueries[0].filters[0], {
      field: 'class_id',
      op: 'in',
      value: Array.from({ length: 10 }, (_unused, index) => `c${index}`),
    });
    assert.deepEqual(examQueries[0].filters[1], {
      field: 'status',
      op: '==',
      value: 'published',
    });
    assert.deepEqual(examQueries[1].filters, [
      { field: 'class_id', op: 'in', value: ['c10'] },
      { field: 'status', op: '==', value: 'published' },
    ]);
    assert.ok(
      examQueries.every(
        (query) =>
          query.filters.some(
            (filter) => filter.field === 'class_id' && filter.op === 'in'
          ) && query.filters.some((filter) => filter.field === 'status')
      ),
      'no unbounded published scan may be issued'
    );
  });
});

test('duplicate class ids are deduped and a missing class_id falls back to the document id', async () => {
  const fake = makeFake({
    classes: [
      { _docId: 'doc-a', class_id: 'c1', student_ids: [ENROLLED] },
      { _docId: 'doc-b', class_id: 'c1', student_ids: [ENROLLED] },
      { _docId: 'c9', student_ids: [ENROLLED] },
    ],
    exams: [
      exam('ex1', { class_id: 'c1' }),
      exam('ex9', { class_id: 'c9' }),
    ],
  });
  await withFake(fake, async () => {
    const result = await examService.listStudentExams(ENROLLED);
    assert.deepEqual(
      result.map((item) => item.examId).sort(),
      ['ex1', 'ex9']
    );
    const examQueries = fake.queries.filter((query) => query.collection === 'exams');
    assert.equal(examQueries.length, 1);
    assert.deepEqual(examQueries[0].filters[0], {
      field: 'class_id',
      op: 'in',
      value: ['c1', 'c9'],
    });
  });
});

test('unrelated and draft exams are excluded; metadata whitelist and (start_time, examId) sort are preserved', async () => {
  const fake = makeFake({
    classes: [
      { class_id: 'c1', student_ids: [ENROLLED] },
      { class_id: 'c2', student_ids: [OTHER] },
    ],
    exams: [
      exam('exB', { class_id: 'c1', start_time: { toMillis: () => START + 2000 } }),
      exam('exC', { class_id: 'c1', start_time: { toMillis: () => START + 1000 } }),
      exam('exA', {
        class_id: 'c1',
        teacher_id: undefined,
        start_time: { toMillis: () => START + 1000 },
      }),
      exam('exDraft', { class_id: 'c1', status: 'draft' }),
      exam('exClosed', { class_id: 'c1', status: 'closed' }),
      exam('exOther', { class_id: 'c2' }),
    ],
  });
  await withFake(fake, async () => {
    const result = await examService.listStudentExams(ENROLLED);
    assert.deepEqual(
      result.map((item) => item.examId),
      ['exA', 'exC', 'exB'],
      'sorted by start_time ascending, then examId ascending'
    );
    for (const item of result) {
      assert.deepEqual(Object.keys(item).sort(), [
        'classId',
        'duration_minutes',
        'examId',
        'start_time',
        'status',
        'teacherId',
        'title',
        'total_marks',
      ]);
    }
    assert.equal(result[0].teacherId, null);
    assert.equal(result[0].start_time, START + 1000);
    const raw = JSON.stringify(result);
    assert.equal(raw.includes('questions'), false);
    assert.equal(raw.includes('correct_option_index'), false);
    assert.equal(raw.includes('DO-NOT-LEAK'), false);
    assert.equal(raw.includes('answer_key'), false);
  });
});
