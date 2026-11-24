'use strict';

// Emulator-only proof of class fan-out and real Firestore token pruning.
// Run ONLY with:
//   npx --yes firebase-tools@15.37.0 emulators:exec \
//     --only auth,functions,firestore --project demo-educonnect -- \
//     "node --test functions/test/integration/notification.integration.test.js"
// The injected fake sender is the ONLY sender used: no live FCM endpoint, no
// real project ID, and no credential path is referenced here.

const test = require('node:test');
const assert = require('node:assert/strict');
const { Timestamp } = require('firebase-admin/firestore');
const { getFirestore } = require('../../src/config/firebase');
const { notifyClass } = require('../../src/services/notificationService');

const SUFFIX = Date.now().toString(36);
const CLASS_ID = `class-itest-${SUFFIX}`;
const HEALTHY_UID = `uid-healthy-${SUFFIX}`;
const DEAD_UID = `uid-dead-${SUFFIX}`;
const HEALTHY_TOKEN = `healthy-token-${SUFFIX}`;
const DEAD_TOKEN = `dead-token-${SUFFIX}`;
const OTHER_HEALTHY_TOKEN = `other-healthy-token-${SUFFIX}`;

async function seed() {
  const db = getFirestore();
  await db.collection('users').doc(HEALTHY_UID).set({
    uid: HEALTHY_UID,
    name: 'Healthy Device User',
    email: `${HEALTHY_UID}@example.test`,
    role: 'student',
    fcm_tokens: [HEALTHY_TOKEN],
    assigned_products: [],
    created_at: Timestamp.now(),
  });
  await db.collection('users').doc(DEAD_UID).set({
    uid: DEAD_UID,
    name: 'Dead Device User',
    email: `${DEAD_UID}@example.test`,
    role: 'student',
    fcm_tokens: [DEAD_TOKEN, OTHER_HEALTHY_TOKEN],
    assigned_products: [],
    created_at: Timestamp.now(),
  });
  await db.collection('classes').doc(CLASS_ID).set({
    class_id: CLASS_ID,
    batch_name: 'itest-batch',
    teacher_id: 'teacher-itest',
    student_ids: [HEALTHY_UID, DEAD_UID],
    created_at: Timestamp.now(),
  });
  return db;
}

test('notifyClass fans out real class tokens and removes only the dead token from its owner', async () => {
  const db = await seed();
  const calls = [];

  async function fakeSend(message) {
    calls.push(message);
    return {
      successCount: message.tokens.length - 1,
      failureCount: 1,
      responses: message.tokens.map((token) =>
        token === DEAD_TOKEN
          ? {
              success: false,
              error: { code: 'messaging/registration-token-not-registered' },
            }
          : { success: true }
      ),
    };
  }

  const payload = { kind: 'exam-published', classId: CLASS_ID };
  const pruned = await notifyClass(CLASS_ID, payload, fakeSend);

  assert.equal(calls.length, 1, 'fan-out must hand one payload to the sender');
  assert.deepEqual(calls[0].tokens, [
    HEALTHY_TOKEN,
    DEAD_TOKEN,
    OTHER_HEALTHY_TOKEN,
  ]);
  assert.deepEqual(calls[0].data, payload);
  assert.deepEqual(pruned, [{ uid: DEAD_UID, token: DEAD_TOKEN }]);

  const deadUser = await db.collection('users').doc(DEAD_UID).get();
  assert.deepEqual(
    deadUser.data().fcm_tokens,
    [OTHER_HEALTHY_TOKEN],
    'only the dead token may be removed; the healthy device stays'
  );

  const healthyUser = await db.collection('users').doc(HEALTHY_UID).get();
  assert.deepEqual(
    healthyUser.data().fcm_tokens,
    [HEALTHY_TOKEN],
    'a successful recipient must never be pruned'
  );
});
