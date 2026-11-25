'use strict';

// Emulator-only proof of one server-written, answer-free notification event
// per class fan-out (NOTIF-06, D-07).
// Run ONLY with:
//   npx --yes firebase-tools@15.37.0 emulators:exec \
//     --only auth,functions,firestore --project demo-educonnect -- \
//     "node --test functions/test/integration/notification-events.integration.test.js"
// The injected fake sender is the ONLY sender used: no live FCM endpoint, no
// real project ID, and no credential path is referenced here. Runtime rule
// enforcement against a non-recipient client remains a Phase 5 adversarial
// test item; this suite inspects the persisted document via the Admin SDK and
// does not claim that a client read was attempted here.

const test = require('node:test');
const assert = require('node:assert/strict');
const { Timestamp } = require('firebase-admin/firestore');
const { getFirestore } = require('../../src/config/firebase');
const { notifyClass } = require('../../src/services/notificationService');

const SUFFIX = Date.now().toString(36);
const CLASS_ID = `class-events-itest-${SUFFIX}`;
const UID_A = `uid-events-a-${SUFFIX}`;
const UID_B = `uid-events-b-${SUFFIX}`;
const NON_RECIPIENT = `uid-events-outsider-${SUFFIX}`;
const EXAM_ID = `exam-events-itest-${SUFFIX}`;

async function seed() {
  const db = getFirestore();
  for (const uid of [UID_A, UID_B]) {
    await db.collection('users').doc(uid).set({
      uid,
      name: `Event Test ${uid}`,
      email: `${uid}@example.test`,
      role: 'student',
      fcm_tokens: [`token-${uid}`],
      assigned_products: [],
      created_at: Timestamp.now(),
    });
  }
  await db.collection('classes').doc(CLASS_ID).set({
    class_id: CLASS_ID,
    batch_name: 'events-itest-batch',
    teacher_id: `teacher-events-itest-${SUFFIX}`,
    student_ids: [UID_A, UID_B],
    created_at: Timestamp.now(),
  });
  return db;
}

test('notifyClass persists exactly one answer-free, recipient-scoped event', async () => {
  const db = await seed();
  const calls = [];

  async function fakeSend(message) {
    calls.push(message);
    return {
      successCount: message.tokens.length,
      failureCount: 0,
      responses: message.tokens.map(() => ({ success: true })),
    };
  }

  // Data-only payload. correct_option_index is deliberately included to prove
  // that no answer-key field survives into the client-readable collection.
  const payload = {
    kind: 'exam-published',
    classId: CLASS_ID,
    examId: EXAM_ID,
    correct_option_index: 2,
  };
  await notifyClass(CLASS_ID, payload, fakeSend);

  assert.equal(calls.length, 1, 'one fan-out send for the class');

  const snap = await db.collection('notification_events').get();
  assert.equal(snap.size, 1, 'exactly one event document per fan-out');
  const data = snap.docs[0].data();

  assert.deepEqual(
    data.recipient_uids.slice().sort(),
    [UID_A, UID_B].sort(),
    'recipient_uids is exactly the class student IDs'
  );
  assert.ok(
    !data.recipient_uids.includes(NON_RECIPIENT),
    'a non-recipient UID must not be present'
  );
  assert.equal(data.kind, 'exam-published');
  assert.equal(data.classId, CLASS_ID);
  assert.equal(data.examId, EXAM_ID);
  assert.deepEqual(Object.keys(data).sort(), [
    'classId',
    'created_at',
    'examId',
    'kind',
    'recipient_uids',
  ]);
  for (const key of [
    'correct_option_index',
    'answers',
    'answer_key',
    'marks_obtained',
    'role',
    'uid',
  ]) {
    assert.ok(!(key in data), `${key} must never reach notification_events`);
  }
});
