'use strict';

// Phase 15 (CACHE-03): delete-on-write invalidation across every owning
// mutation path, plus one end-to-end cached route refresh proof.
// Local in-memory Firestore/Redis doubles and fake Auth only: no credentials,
// emulator, Valkey, FCM or real network services.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Timestamp } = require('firebase-admin/firestore');
const {
  makeFakeFirestore,
  makeFakeRedis,
  withCache,
  installFirestore,
  resetFirestoreProviders,
  withApp,
  api,
} = require('./cache-test-helpers');
const examService = require('../src/services/examService');
const meetingService = require('../src/services/meetingService');
const classService = require('../src/services/classService');
const permissionService = require('../src/services/permissionService');
const claimsService = require('../src/services/claimsService');
const firestoreService = require('../src/services/firestoreService');

const T0 = Timestamp.fromMillis(1_000_000);
const ADMIN_CTX = {
  actorUid: 'admin-1',
  actorRole: 'admin',
  actorEmail: 'admin-1@example.test',
  teacherUid: 'teacher-1',
  override: true,
};
const TEACHER_CTX = {
  actorUid: 'teacher-1',
  actorRole: 'teacher',
  actorEmail: 'teacher-1@example.test',
  teacherUid: 'teacher-1',
  override: false,
};

function key(namespace, scope) {
  return `edu:v1:proj-test:${namespace}:${scope}`;
}

function userDoc(role, permissions = {}) {
  return { role, permissions, email: `${role}@example.test` };
}

function baseFixture() {
  return {
    users: {
      'teacher-1': userDoc('teacher', { scheduleClasses: true, createExams: true }),
      'teacher-2': userDoc('teacher', { scheduleClasses: true, createExams: true }),
      'teacher-3': userDoc('teacher', {}),
      'student-1': userDoc('student'),
      'student-2': userDoc('student'),
      'student-3': userDoc('student'),
      'admin-1': userDoc('admin'),
    },
    classes: {
      c1: {
        class_id: 'c1',
        batch_name: 'Batch One',
        teacher_id: 'teacher-1',
        student_ids: ['student-1', 'student-2'],
        created_at: T0,
      },
      c2: {
        class_id: 'c2',
        batch_name: 'Batch Two',
        teacher_id: 'teacher-3',
        student_ids: ['student-3'],
        created_at: T0,
      },
    },
    exams: {},
    meetings: {},
    exam_attempts: {},
    audit_logs: {},
  };
}

function seedKeys(redis, map) {
  for (const [k, v] of Object.entries(map)) {
    redis.store.set(k, v);
  }
}

function seedCommon(redis) {
  const keys = {
    dashboard: key('dashboard', 'admin'),
    teacher1: key('teacher-classes', 'teacher-1'),
    teacher2: key('teacher-classes', 'teacher-2'),
    teacher3: key('teacher-classes', 'teacher-3'),
    adminClasses: key('teacher-classes', 'admin'),
    s1Exams: key('student-exams', 'student-1'),
    s1Meetings: key('student-meetings', 'student-1'),
    s2Exams: key('student-exams', 'student-2'),
    s2Meetings: key('student-meetings', 'student-2'),
    s3Exams: key('student-exams', 'student-3'),
  };
  seedKeys(
    redis,
    Object.fromEntries(
      Object.entries(keys).map(([name, k]) => [k, name.includes('Meetings') ? '[]' : '[]'])
    )
  );
  return keys;
}

function assertPresent(redis, keys, labels) {
  for (const label of labels) {
    assert.equal(redis.store.has(keys[label]), true, `${label} should remain cached`);
  }
}

function assertDeleted(redis, keys, labels) {
  for (const label of labels) {
    assert.equal(redis.store.has(keys[label]), false, `${label} should be invalidated`);
  }
}

async function withService(db, redis, fn) {
  return withCache(redis, async () => {
    installFirestore(db);
    try {
      return await fn();
    } finally {
      resetFirestoreProviders();
    }
  });
}

test('exam create, publish, close and unpublish invalidate dashboard and student exam keys', async () => {
  const db = makeFakeFirestore(baseFixture());
  const redis = makeFakeRedis();
  await withService(db, redis, async () => {
    // createExam: dashboard counts change.
    let keys = seedCommon(redis);
    const exam = await examService.createExam(TEACHER_CTX, {
      class_id: 'c1',
      title: 'Midterm',
      duration_minutes: 30,
      questions: [
        {
          id: 'q1',
          question_text: 'What is 2 + 2?',
          options: ['3', '4'],
          correct_option_index: 1,
          marks: 5,
        },
      ],
    });
    assertDeleted(redis, keys, ['dashboard']);
    assertPresent(redis, keys, ['s1Exams', 's1Meetings', 'adminClasses', 'teacher1', 's3Exams']);

    // publishExam: enrolled students' exam lists invalidated, nothing else.
    keys = seedCommon(redis);
    await examService.publishExam(exam.exam_id, async () => {}, TEACHER_CTX);
    assertDeleted(redis, keys, ['s1Exams', 's2Exams']);
    assertPresent(redis, keys, ['s1Meetings', 's3Exams', 'dashboard', 'teacher1', 'adminClasses']);

    // closeExam: same student-exams scope.
    seedCommon(redis);
    await examService.closeExam(exam.exam_id, TEACHER_CTX);
    assertDeleted(redis, keys, ['s1Exams', 's2Exams']);
    assertPresent(redis, keys, ['s1Meetings', 's3Exams', 'dashboard']);

    // unpublishExam needs a published exam with no attempts.
    const second = await examService.createExam(TEACHER_CTX, {
      class_id: 'c1',
      title: 'Quiz',
      duration_minutes: 15,
      questions: [
        {
          id: 'q1',
          question_text: 'Pick A',
          options: ['A', 'B'],
          correct_option_index: 0,
          marks: 2,
        },
      ],
    });
    await examService.publishExam(second.exam_id, async () => {}, TEACHER_CTX);
    seedCommon(redis);
    await examService.unpublishExam(second.exam_id, TEACHER_CTX);
    assertDeleted(redis, keys, ['s1Exams', 's2Exams']);
    assertPresent(redis, keys, ['s1Meetings', 's3Exams', 'dashboard', 'teacher1']);
  });
});

test('meeting create, status transition and cancel invalidate dashboard and student meeting keys', async () => {
  const db = makeFakeFirestore(baseFixture());
  const redis = makeFakeRedis();
  await withService(db, redis, async () => {
    let keys = seedCommon(redis);
    const meeting = await meetingService.createMeeting(
      TEACHER_CTX,
      { class_id: 'c1', title: 'Live 1', scheduled_time: 5_000_000 },
      async () => {}
    );
    assertDeleted(redis, keys, ['dashboard', 's1Meetings', 's2Meetings']);
    assertPresent(redis, keys, ['s1Exams', 's3Exams', 'teacher1', 'adminClasses']);

    seedCommon(redis);
    await meetingService.setStatus(meeting.meeting_id, 'ongoing', async () => {}, TEACHER_CTX);
    assertDeleted(redis, keys, ['s1Meetings', 's2Meetings']);
    assertPresent(redis, keys, ['s1Exams', 's3Exams', 'dashboard', 'teacher1']);

    key('student-meetings', 'student-1');
    seedCommon(redis);
    // An ongoing meeting cannot be cancelled; use a fresh scheduled meeting.
    const second = await meetingService.createMeeting(
      TEACHER_CTX,
      { class_id: 'c1', title: 'Live 2', scheduled_time: 6_000_000 },
      async () => {}
    );
    seedCommon(redis);
    await meetingService.cancelMeeting(second.meeting_id, TEACHER_CTX, async () => {});
    assertDeleted(redis, keys, ['s1Meetings', 's2Meetings']);
    assertPresent(redis, keys, ['s1Exams', 's3Exams', 'dashboard', 'teacher1']);
  });
});

test('class create, membership patch, reassign and archive invalidate teacher/admin/student scopes', async () => {
  const db = makeFakeFirestore(baseFixture());
  const redis = makeFakeRedis();
  await withService(db, redis, async () => {
    // createClassDocument: teacher scope plus admin all-classes scope only.
    let keys = seedCommon(redis);
    await firestoreService.createClassDocument('c-new', 'Batch New', 'teacher-1', ['student-1']);
    assertDeleted(redis, keys, ['teacher1', 'adminClasses']);
    assertPresent(redis, keys, ['teacher2', 'teacher3', 's1Exams', 's1Meetings', 'dashboard']);
    assert.ok(db.store.classes.has('c-new'));

    // patchClassInTransaction: old + new students, owning teacher and admin.
    await firestoreService.patchClassInTransaction('c1', {
      batch_name: 'Renamed',
      add_student_ids: ['student-3'],
      remove_student_ids: ['student-2'],
    });
    seedCommon(redis);
    await firestoreService.patchClassInTransaction('c1', {
      add_student_ids: ['student-2'],
      remove_student_ids: ['student-1'],
    });
    assertDeleted(redis, keys, [
      'teacher1',
      'adminClasses',
      's1Exams',
      's1Meetings',
      's2Exams',
      's2Meetings',
      's3Exams',
    ]);
    assertPresent(redis, keys, ['teacher2', 'teacher3', 'dashboard']);

    // reassignClass: old + new teacher, admin and class students.
    seedCommon(redis);
    const reassign = await classService.reassignClass(
      { uid: 'admin-1', role: 'admin', email: 'admin-1@example.test' },
      'c2',
      'teacher-2',
      async () => {}
    );
    assert.equal(reassign.teacher_id, 'teacher-2');
    assertDeleted(redis, keys, ['teacher2', 'teacher3', 'adminClasses', 's3Exams']);
    assertPresent(redis, keys, ['teacher1', 's1Exams', 's2Exams', 'dashboard']);

    // archiveClass: owning teacher, admin and class students.
    seedCommon(redis);
    const archived = await classService.archiveClass(
      { uid: 'admin-1', role: 'admin', email: 'admin-1@example.test' },
      'c1',
      async () => {}
    );
    assert.equal(archived.archived, true);
    assertDeleted(redis, keys, ['teacher1', 'adminClasses', 's2Exams', 's2Meetings', 's3Exams']);
    assertPresent(redis, keys, ['teacher2', 'teacher3', 's1Exams', 's1Meetings', 'dashboard']);
    assert.ok(db.getDoc('classes', 'c1').archived_at);
  });
});

test('claimsService.setRole invalidates every user-scoped list cache for the target', async () => {
  const redis = makeFakeRedis();
  const authCalls = [];
  const fakeAuth = {
    async getUser(uid) {
      return { uid, customClaims: { existingClaim: 'keep-me' } };
    },
    async setCustomUserClaims(uid, claims) {
      authCalls.push({ uid, claims });
    },
  };
  claimsService.__setAuthProvider(() => fakeAuth);
  try {
    await withCache(redis, async () => {
      const keys = seedCommon(redis);
      const roleKeys = {
        exams: key('student-exams', 'teacher-1'),
        meetings: key('student-meetings', 'teacher-1'),
      };
      seedKeys(redis, { [roleKeys.exams]: '[]', [roleKeys.meetings]: '[]' });
      await claimsService.setRole('teacher-1', 'student');
      assert.deepEqual(authCalls, [
        { uid: 'teacher-1', claims: { existingClaim: 'keep-me', role: 'student' } },
      ]);
      assertDeleted(redis, keys, ['teacher1']);
      assert.equal(redis.store.has(roleKeys.exams), false);
      assert.equal(redis.store.has(roleKeys.meetings), false);
      assertPresent(redis, keys, ['teacher2', 'teacher3', 'adminClasses', 'dashboard', 's1Exams', 's2Exams']);
    });
  } finally {
    claimsService.__resetAuthProvider();
  }
});

test('permission revoke cascade invalidates target user and affected class students', async () => {
  const fixture = baseFixture();
  fixture.meetings.m1 = {
    meeting_id: 'm1',
    class_id: 'c1',
    teacher_id: 'teacher-1',
    title: 'Cascaded meeting',
    scheduled_time: T0,
    jitsi_room_name: 'secret-room-name',
    status: 'scheduled',
  };
  fixture.exams.e1 = {
    exam_id: 'e1',
    class_id: 'c1',
    teacher_id: 'teacher-1',
    title: 'Cascaded exam',
    start_time: T0,
    duration_minutes: 30,
    total_marks: 5,
    status: 'published',
    questions: [],
  };
  const db = makeFakeFirestore(fixture);
  const redis = makeFakeRedis();
  permissionService.__setNotifierProvider(async () => {});
  try {
    await withService(db, redis, async () => {
      const keys = seedCommon(redis);
      await permissionService.setPermissions(
        { uid: 'admin-1', role: 'admin', email: 'admin-1@example.test', permissions: {} },
        'teacher-1',
        { scheduleClasses: false, createExams: false }
      );
      assertDeleted(redis, keys, ['teacher1', 's1Exams', 's1Meetings', 's2Exams', 's2Meetings']);
      assertPresent(redis, keys, ['teacher2', 'teacher3', 'adminClasses', 'dashboard', 's3Exams']);
      assert.equal(db.getDoc('meetings', 'm1').status, 'cancelled');
      assert.equal(db.getDoc('exams', 'e1').status, 'draft');
    });
  } finally {
    permissionService.__resetNotifierProvider();
  }
});

test('admin user create/patch/delete and auth bootstrap invalidate user caches and dashboard', async () => {
  const db = makeFakeFirestore({
    ...baseFixture(),
    users: {
      ...baseFixture().users,
      'admin-1': userDoc('admin'),
    },
  });
  const redis = makeFakeRedis();
  let nextUid = 'new-user-1';
  const authRecords = new Map([
    [
      'google-1',
      {
        uid: 'google-1',
        email: 'google-1@example.test',
        emailVerified: true,
        providerData: [{ providerId: 'google.com' }],
        customClaims: {},
      },
    ],
  ]);
  const fakeAuth = {
    async createUser({ email, displayName }) {
      const record = { uid: nextUid, email, displayName, customClaims: {} };
      authRecords.set(record.uid, record);
      return record;
    },
    async updateUser(uid, fields) {
      authRecords.set(uid, { ...(authRecords.get(uid) ?? { uid }), ...fields });
    },
    async deleteUser(uid) {
      authRecords.delete(uid);
    },
    async getUser(uid) {
      const record = authRecords.get(uid);
      if (!record) {
        const err = new Error('not found');
        err.code = 'auth/user-not-found';
        throw err;
      }
      return record;
    },
    async getUserByEmail(email) {
      for (const record of authRecords.values()) {
        if (record.email === email) return record;
      }
      const err = new Error('not found');
      err.code = 'auth/user-not-found';
      throw err;
    },
    async setCustomUserClaims(uid, claims) {
      authRecords.set(uid, { ...(authRecords.get(uid) ?? { uid }), customClaims: claims });
    },
  };
  firestoreService.__setAuthProvider(() => fakeAuth);
  claimsService.__setAuthProvider(() => fakeAuth);
  try {
    await withCache(redis, async () => {
      installFirestore(db);
      try {
        await withApp(
          {
            users: {
              'google-token': { uid: 'google-1', role: 'student' },
            },
          },
          async ({ base }) => {
            // POST /admin/users: new uid caches + dashboard invalidated.
            let keys = seedCommon(redis);
            seedKeys(redis, {
              [key('student-exams', 'new-user-1')]: '[]',
              [key('student-meetings', 'new-user-1')]: '[]',
              [key('teacher-classes', 'new-user-1')]: '[]',
            });
            const created = await api(base, 'POST', '/admin/users', {
              token: 'admin-token',
              body: { email: 'new@example.test', role: 'student' },
            });
            assert.equal(created.status, 200);
            assert.equal(created.body.uid, 'new-user-1');
            assertDeleted(redis, keys, ['dashboard']);
            for (const ns of ['student-exams', 'student-meetings', 'teacher-classes']) {
              assert.equal(redis.store.has(key(ns, 'new-user-1')), false, `${ns} new uid`);
            }
            assertPresent(redis, keys, ['teacher1', 's1Exams']);

            // PATCH /admin/users/:uid: target user-scoped caches only.
            keys = seedCommon(redis);
            const patched = await api(base, 'PATCH', '/admin/users/student-1', {
              token: 'admin-token',
              body: { name: 'Updated Name' },
            });
            assert.equal(patched.status, 200);
            assertDeleted(redis, keys, ['s1Exams', 's1Meetings']);
            assertPresent(redis, keys, ['dashboard', 'teacher1', 'adminClasses', 's2Exams']);
            assert.equal(db.getDoc('users', 'student-1').name, 'Updated Name');

            // DELETE /admin/users/:uid: target user caches + dashboard.
            keys = seedCommon(redis);
            const deleted = await api(base, 'DELETE', '/admin/users/student-2', {
              token: 'admin-token',
            });
            assert.equal(deleted.status, 200);
            assertDeleted(redis, keys, ['dashboard', 's2Exams', 's2Meetings']);
            assertPresent(redis, keys, ['teacher1', 's1Exams', 's3Exams']);
            assert.equal(db.getDoc('users', 'student-2'), undefined);

            // POST /auth/bootstrap: first Google sign-in provisions and invalidates.
            keys = seedCommon(redis);
            seedKeys(redis, {
              [key('student-exams', 'google-1')]: '[]',
              [key('student-meetings', 'google-1')]: '[]',
              [key('teacher-classes', 'google-1')]: '[]',
            });
            const boot = await api(base, 'POST', '/auth/bootstrap', {
              token: 'google-token',
              body: { role: 'admin' },
            });
            assert.equal(boot.status, 200);
            assert.equal(boot.body.provisioned, true);
            assert.equal(boot.body.role, 'student');
            assertDeleted(redis, keys, ['dashboard']);
            for (const ns of ['student-exams', 'student-meetings', 'teacher-classes']) {
              assert.equal(redis.store.has(key(ns, 'google-1')), false, `${ns} bootstrapped uid`);
            }
            assert.equal(db.getDoc('users', 'google-1').role, 'student');
            assert.equal(
              authRecords.get('google-1').customClaims.role,
              'student'
            );
          }
        );
      } finally {
        resetFirestoreProviders();
      }
    });
  } finally {
    firestoreService.__resetAuthProvider();
    claimsService.__resetAuthProvider();
  }
});

test('end-to-end: cached student exams refresh after publish invalidates the warm key', async () => {
  const db = makeFakeFirestore(baseFixture());
  const redis = makeFakeRedis();
  await withCache(redis, async () => {
    installFirestore(db);
    try {
      await withApp({}, async ({ base }) => {
        const before = await api(base, 'GET', '/student/exams', { token: 'student-token' });
        assert.equal(before.status, 200);
        assert.deepEqual(before.body, []);
        const readsAfterFirst = db.reads;

        const warm = await api(base, 'GET', '/student/exams', { token: 'student-token' });
        assert.equal(warm.status, 200);
        assert.deepEqual(warm.body, []);
        assert.equal(db.reads, readsAfterFirst, 'negative-cached empty list');

        const exam = await examService.createExam(TEACHER_CTX, {
          class_id: 'c1',
          title: 'Published Later',
          duration_minutes: 30,
          start_time: 5_000_000,
          questions: [
            {
              id: 'q1',
              question_text: 'Pick B',
              options: ['A', 'B'],
              correct_option_index: 1,
              marks: 4,
            },
          ],
        });
        await examService.publishExam(exam.exam_id, async () => {}, TEACHER_CTX);

        const after = await api(base, 'GET', '/student/exams', { token: 'student-token' });
        assert.equal(after.status, 200);
        assert.equal(after.body.length, 1);
        assert.equal(after.body[0].examId, exam.exam_id);
        assert.equal(after.body[0].title, 'Published Later');
        assert.ok(db.reads > readsAfterFirst, 'invalidated key must reload from Firestore');
      });
    } finally {
      resetFirestoreProviders();
    }
  });
});
