// Credential-free adversarial Firestore rules harness (PLAT-04).
// Runs only against the local emulator with the demo-educonnect project alias.
// No credential path, no live project, no real Firebase config is read here.
// Resolve @firebase/rules-unit-testing via NODE_PATH in this environment; a
// fresh checkout installs the dev dependency declared in rules-harness/.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require('@firebase/rules-unit-testing');

const PROJECT_ID = 'demo-educonnect';
const RULES_PATH = path.join(__dirname, '..', 'firestore.rules');

(async () => {
  const rules = fs.readFileSync(RULES_PATH, 'utf8');
  const testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules, host: '127.0.0.1', port: 8080 },
  });

  // All role claims come from authenticatedContext; no client document data is
  // trusted for authorization. Fixture UIDs are fictional demo-educonnect values.
  const admin = testEnv.authenticatedContext('admin-1', { role: 'admin' }).firestore();
  const teacher = testEnv.authenticatedContext('teacher-1', { role: 'teacher' }).firestore();
  const otherTeacher = testEnv.authenticatedContext('teacher-2', { role: 'teacher' }).firestore();
  const student = testEnv.authenticatedContext('student-1', { role: 'student' }).firestore();
  const other = testEnv.authenticatedContext('student-2', { role: 'student' }).firestore();
  const stranger = testEnv.unauthenticatedContext().firestore();

  let pass = 0;
  const check = async (name, fn) => {
    await seed();
    await fn();
    pass += 1;
    console.log('PASS ' + name);
  };

  // Setup writes the shipped rules reject are made with rules disabled so the
  // assertions evaluate the real contract rather than the fixture writes.
  async function seed() {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.collection('classes').doc('c1').set({
        class_id: 'c1', batch_name: 'batch-a', teacher_id: 'teacher-1', student_ids: ['student-1'],
      });
      await db.collection('classes').doc('c2').set({
        class_id: 'c2', batch_name: 'batch-b', teacher_id: 'teacher-2', student_ids: ['student-2'],
      });
      await db.collection('exams').doc('e1').set({
        exam_id: 'e1', teacher_id: 'teacher-1', status: 'published', correct_option_index: 2,
      });
      await db.collection('meetings').doc('m1').set({ meeting_id: 'm1', title: 'demo' });
      await db.collection('submissions').doc('s1').set({
        submission_id: 's1', student_id: 'student-1', marks_obtained: 90,
      });
      await db.collection('submissions').doc('s2').set({
        submission_id: 's2', student_id: 'student-2', marks_obtained: 80,
      });
      await db.collection('users').doc('student-1').set({ role: 'student' });
      await db.collection('users').doc('teacher-1').set({
        role: 'teacher', permissions: {},
      });
      await db.collection('exam_drafts').doc('e1_student-1').set({
        student_id: 'student-1', answers: { q1: 1 },
      });
      await db.collection('exam_drafts').doc('e1_student-2').set({
        student_id: 'student-2', answers: { q1: 3 },
      });
      await db.collection('notification_events').doc('n1').set({
        kind: 'class_scheduled', recipient_uids: ['student-1'],
      });
      await db.collection('notification_events').doc('n2').set({
        kind: 'class_scheduled', recipient_uids: ['student-2'],
      });
      await db.collection('notification_events').doc('n-ann').set({
        kind: 'announcement', announcementId: 't1', recipient_uids: ['student-1'],
      });
      await db.collection('announcements').doc('g1').set({
        body: 'for everyone', audience: 'all', class_id: null,
        recipient_uid: null, recipient_uids: [], recipient_count: 2,
        created_by: 'admin-1', created_at: new Date(), request_id: null,
      });
      await db.collection('announcements').doc('t1').set({
        body: 'for student-1', audience: 'user', class_id: null,
        recipient_uid: 'student-1', recipient_uids: ['student-1'], recipient_count: 1,
        created_by: 'admin-1', created_at: new Date(), request_id: null,
      });
      await db.collection('announcements').doc('t2').set({
        body: 'for student-2', audience: 'class', class_id: 'c2',
        recipient_uid: null, recipient_uids: ['student-2'], recipient_count: 1,
        created_by: 'admin-1', created_at: new Date(), request_id: null,
      });
      await db.collection('rate_limits').doc('admin-1').set({
        window_start_ms: Date.now(), count: 1,
      });
      await db.collection('audit_logs').doc('a1').set({
        action: 'permission.update',
        actor_uid: 'admin-1',
        target_id: 'teacher-1',
        summary: { changed: { scheduleClasses: { from: false, to: true } } },
      });
      await db.collection('exam_attempts').doc('e1_student-1').set({
        attempt_id: 'e1_student-1',
        exam_id: 'e1',
        student_id: 'student-1',
        class_id: 'c1',
        started_at: new Date(),
        deadline: new Date(),
      });
    });
  }

  // --- Roster reads: both shipped query shapes must work (A-02) -------------
  await check('teacher reads own class via where(teacher_id == uid)', () =>
    assertSucceeds(teacher.collection('classes').where('teacher_id', '==', 'teacher-1').get()));

  await check('student reads own class via where(student_ids array-contains uid)', () =>
    assertSucceeds(student.collection('classes').where('student_ids', 'array-contains', 'student-1').get()));

  await check('unfiltered classes list is denied', () =>
    assertFails(teacher.collection('classes').get()));

  // --- Malicious-student / deny-all matrix ----------------------------------
  await check('student cannot read exam answer key', () =>
    assertFails(student.collection('exams').doc('e1').get()));

  await check('teacher cannot write meetings directly', () =>
    assertFails(teacher.collection('meetings').doc('m-new').set({ title: 'forged' })));

  await check('student cannot write meetings directly', () =>
    assertFails(student.collection('meetings').doc('m-new').set({ title: 'forged' })));

  await check('student cannot create a submission', () =>
    assertFails(student.collection('submissions').doc('s-new').set({
      student_id: 'student-1', marks_obtained: 100,
    })));

  await check('student cannot read own submission (deny-all)', () =>
    assertFails(student.collection('submissions').doc('s1').get()));

  await check('student cannot read another submission', () =>
    assertFails(student.collection('submissions').doc('s2').get()));

  await check('student cannot promote own role claim in users', () =>
    assertFails(student.collection('users').doc('student-1').update({ role: 'admin' })));

  // Permission self-grant: users updates may carry only fcm_tokens (hasOnly),
  // so a permissions map alone or smuggled beside fcm_tokens both fail.
  await check('teacher cannot self-grant permissions via users update', () =>
    assertFails(teacher.collection('users').doc('teacher-1').update({
      permissions: { scheduleClasses: true, createExams: true },
    })));

  await check('teacher cannot self-grant permissions via fcm_tokens+permissions update', () =>
    assertFails(teacher.collection('users').doc('teacher-1').update({
      fcm_tokens: ['forged-token'],
      permissions: { scheduleClasses: true, createExams: true },
    })));

  await check('teacher cannot read another teacher class', () =>
    assertFails(teacher.collection('classes').doc('c2').get()));

  await check('student reads own exam_drafts doc', () =>
    assertSucceeds(student.collection('exam_drafts').doc('e1_student-1').get()));

  await check('student cannot read another student exam_drafts doc', () =>
    assertFails(student.collection('exam_drafts').doc('e1_student-2').get()));

  await check('student reads notification_event naming their uid', () =>
    assertSucceeds(student.collection('notification_events').doc('n1').get()));

  await check('student cannot read notification_event naming another uid', () =>
    assertFails(student.collection('notification_events').doc('n2').get()));

  await check('unauthenticated classes read is denied', () =>
    assertFails(stranger.collection('classes').doc('c1').get()));

  // --- audit_logs: deny-all for every context (AUDT-03, T-06-03) -----------
  const contexts = [
    ['admin', admin],
    ['teacher', teacher],
    ['student', student],
    ['unauthenticated', stranger],
  ];
  for (const [label, context] of contexts) {
    await check(`${label} cannot read audit_logs`, () =>
      assertFails(context.collection('audit_logs').doc('a1').get()));
    await check(`${label} cannot create audit_logs`, () =>
      assertFails(context.collection('audit_logs').doc('a-new').set({ action: 'forged' })));
    await check(`${label} cannot update audit_logs`, () =>
      assertFails(context.collection('audit_logs').doc('a1').update({ action: 'tampered' })));
    await check(`${label} cannot delete audit_logs`, () =>
      assertFails(context.collection('audit_logs').doc('a1').delete()));
  }

  // --- exam_attempts: Admin-SDK-only attempt records (CANC-02, T-08-01) ----
  // The attempt is the mid-exam authorization fact: a client that could read
  // or write it could forge or extend an attempt. Every role is denied.
  for (const [label, context] of [
    ['admin', admin],
    ['teacher', teacher],
    ['student', student],
  ]) {
    await check(`${label} cannot read exam_attempts`, () =>
      assertFails(context.collection('exam_attempts').doc('e1_student-1').get()));
    await check(`${label} cannot create exam_attempts`, () =>
      assertFails(context.collection('exam_attempts').doc('e1_student-1-new').set({
        attempt_id: 'e1_student-1-new',
        exam_id: 'e1',
        student_id: 'student-1',
      })));
    await check(`${label} cannot update exam_attempts`, () =>
      assertFails(context.collection('exam_attempts').doc('e1_student-1').update({
        deadline: new Date(Date.now() + 86_400_000),
      })));
    await check(`${label} cannot delete exam_attempts`, () =>
      assertFails(context.collection('exam_attempts').doc('e1_student-1').delete()));
  }

  // --- announcements: recipient reads only, server-only writes (10-03) -----
  await check('student-1 reads the global announcement', () =>
    assertSucceeds(student.collection('announcements').doc('g1').get()));
  await check('student-1 reads the targeted announcement naming their uid', () =>
    assertSucceeds(student.collection('announcements').doc('t1').get()));
  await check('student-1 cannot read the targeted announcement naming student-2', () =>
    assertFails(student.collection('announcements').doc('t2').get()));
  await check('student-2 cannot read the targeted announcement naming student-1', () =>
    assertFails(other.collection('announcements').doc('t1').get()));
  await check('student-2 reads the targeted announcement naming their uid', () =>
    assertSucceeds(other.collection('announcements').doc('t2').get()));
  await check('admin reads the global announcement', () =>
    assertSucceeds(admin.collection('announcements').doc('g1').get()));
  await check('admin cannot read a targeted announcement they are not a recipient of', () =>
    assertFails(admin.collection('announcements').doc('t2').get()));
  await check('teacher cannot read a targeted announcement they are not a recipient of', () =>
    assertFails(teacher.collection('announcements').doc('t1').get()));
  await check('unauthenticated cannot read the global announcement', () =>
    assertFails(stranger.collection('announcements').doc('g1').get()));
  await check('signed-in student queries announcements where audience == all', () =>
    assertSucceeds(student.collection('announcements').where('audience', '==', 'all').get()));
  await check('student-1 cannot query announcements by another recipient uid', () =>
    assertFails(student.collection('announcements').where('recipient_uids', 'array-contains', 'student-2').get()));
  await check('student-1 reads the announcement-kind notification event naming their uid', () =>
    assertSucceeds(student.collection('notification_events').doc('n-ann').get()));
  await check('student-2 cannot read the announcement-kind notification event naming student-1', () =>
    assertFails(other.collection('notification_events').doc('n-ann').get()));
  for (const [label, context] of contexts) {
    await check(`${label} cannot create an announcement`, () =>
      assertFails(context.collection('announcements').doc('a-new').set({ body: 'forged', audience: 'all', recipient_uids: [] })));
    await check(`${label} cannot update an announcement`, () =>
      assertFails(context.collection('announcements').doc('g1').update({ body: 'tampered' })));
    await check(`${label} cannot delete an announcement`, () =>
      assertFails(context.collection('announcements').doc('g1').delete()));
    await check(`${label} cannot read rate_limits`, () =>
      assertFails(context.collection('rate_limits').doc('admin-1').get()));
    await check(`${label} cannot create rate_limits`, () =>
      assertFails(context.collection('rate_limits').doc('rl-new').set({ count: 0 })));
    await check(`${label} cannot update rate_limits`, () =>
      assertFails(context.collection('rate_limits').doc('admin-1').update({ count: 0 })));
    await check(`${label} cannot delete rate_limits`, () =>
      assertFails(context.collection('rate_limits').doc('admin-1').delete()));
  }

  // The last-admin guard is only meaningful if no client can delete a user
  // document directly, admin included.
  await check('admin cannot delete a user document directly', () =>
    assertFails(admin.collection('users').doc('student-1').delete()));

  await testEnv.cleanup();
  console.log('ALL ' + pass + ' EMULATOR RULE CHECKS PASSED');
  process.exit(0);
})().catch((e) => {
  console.error('EMULATOR CHECK FAILED', e);
  process.exit(1);
});
