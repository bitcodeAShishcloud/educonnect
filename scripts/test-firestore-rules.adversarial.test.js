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

  const teacher = testEnv.authenticatedContext('teacher-1', { role: 'teacher' }).firestore();
  const student = testEnv.authenticatedContext('student-1', { role: 'student' }).firestore();

  let pass = 0;
  const check = async (name, fn) => {
    await seed();
    await fn();
    pass += 1;
    console.log('PASS ' + name);
  };

  // Setup writes the shipped rules reject are made with rules disabled so the
  // assertions evaluate the real read contract rather than fixture writes.
  async function seed() {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.collection('classes').doc('c1').set({
        class_id: 'c1',
        batch_name: 'batch-a',
        teacher_id: 'teacher-1',
        student_ids: ['student-1'],
      });
      await db.collection('classes').doc('c2').set({
        class_id: 'c2',
        batch_name: 'batch-b',
        teacher_id: 'teacher-2',
        student_ids: ['student-2'],
      });
    });
  }

  // Both shipped query shapes must be accepted; "rules are not filters" means
  // an unfiltered list is denied (A-02).
  await check('teacher reads own class via where(teacher_id == uid)', () =>
    assertSucceeds(teacher.collection('classes').where('teacher_id', '==', 'teacher-1').get()));

  await check('student reads own class via where(student_ids array-contains uid)', () =>
    assertSucceeds(student.collection('classes').where('student_ids', 'array-contains', 'student-1').get()));

  await check('unfiltered classes list is denied', () =>
    assertFails(teacher.collection('classes').get()));

  await testEnv.cleanup();
  console.log('ALL ' + pass + ' EMULATOR RULE CHECKS PASSED');
  process.exit(0);
})().catch((e) => {
  console.error('EMULATOR CHECK FAILED', e);
  process.exit(1);
});
