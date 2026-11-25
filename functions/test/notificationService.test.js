'use strict';

// Pure unit tests for the FCM fan-out service. A fake sender returns a
// structured BatchResponse and a fake Firestore records arrayRemove calls,
// so no network call, emulator, or credential is involved.

const test = require('node:test');
const assert = require('node:assert/strict');
const { FieldValue } = require('firebase-admin/firestore');
const {
  notify,
  __setMessagingProvider,
  __setFirestoreProvider,
  __resetProviders,
} = require('../src/services/notificationService');

function fakeFirestore(usersByUid) {
  const pruneUpdates = [];
  const db = {
    collection(name) {
      assert.equal(name, 'users');
      return {
        where(field, op, token) {
          assert.equal(field, 'fcm_tokens');
          assert.equal(op, 'array-contains');
          return {
            async get() {
              const docs = [];
              for (const [uid, user] of Object.entries(usersByUid)) {
                if ((user.fcm_tokens ?? []).includes(token)) {
                  docs.push({
                    id: uid,
                    ref: {
                      async update(fields) {
                        pruneUpdates.push({ uid, token, fields });
                      },
                    },
                  });
                }
              }
              return { docs };
            },
          };
        },
      };
    },
  };
  return { db, pruneUpdates };
}

function okResult() {
  return { success: true };
}

function failedResult(code) {
  return { success: false, error: { code } };
}

test('notify deduplicates tokens and sends two chunks of 500 and 1', async () => {
  const input = [];
  for (let i = 0; i < 500; i += 1) {
    input.push(`tok-${String(i).padStart(3, '0')}`);
  }
  input.push('tok-500');
  input.push('tok-000'); // duplicate — must be deduplicated away

  const calls = [];
  const fakeSend = async (message) => {
    calls.push(message);
    return { responses: message.tokens.map(okResult) };
  };
  const { db, pruneUpdates } = fakeFirestore({});
  __setFirestoreProvider(() => db);

  try {
    await notify(input, { kind: 'exam-published' }, fakeSend);

    assert.equal(calls.length, 2, 'expected exactly two sender calls');
    assert.equal(calls[0].tokens.length, 500);
    assert.equal(calls[1].tokens.length, 1);
    assert.equal(calls[1].tokens[0], 'tok-500');
    for (const call of calls) {
      assert.deepEqual(call.data, { kind: 'exam-published' });
    }
    assert.deepEqual(pruneUpdates, []);
  } finally {
    __resetProviders();
  }
});

test('notify prunes only dead-token codes in input order', async () => {
  const tokens = ['ok-1', 'dead-1', 'ok-2', 'dead-2'];
  const deadCodes = {
    'dead-1': 'messaging/registration-token-not-registered',
    'dead-2': 'messaging/invalid-registration-token',
  };
  let calls = 0;
  const fakeSend = async (message) => {
    calls += 1;
    return {
      responses: message.tokens.map((token) =>
        deadCodes[token] ? failedResult(deadCodes[token]) : okResult()
      ),
    };
  };
  const { db, pruneUpdates } = fakeFirestore({
    'user-a': { fcm_tokens: tokens },
  });
  __setFirestoreProvider(() => db);

  try {
    const pruned = await notify(tokens, { kind: 'meeting-created' }, fakeSend);

    assert.equal(calls, 1);
    assert.deepEqual(
      pruneUpdates.map((update) => update.token),
      ['dead-1', 'dead-2']
    );
    assert.deepEqual(
      pruned.map((entry) => entry.token),
      ['dead-1', 'dead-2']
    );
    for (const update of pruneUpdates) {
      assert.equal(update.uid, 'user-a');
      assert.equal(
        update.fields.fcm_tokens.constructor.name,
        'ArrayRemoveTransform'
      );
      assert.ok(
        update.fields.fcm_tokens.isEqual(FieldValue.arrayRemove(update.token)),
        'prune must use FieldValue.arrayRemove for exactly one token'
      );
    }
  } finally {
    __resetProviders();
  }
});

test('notify ignores unrelated send failures', async () => {
  const tokens = ['ok-1', 'quota-failed', 'shape-failed'];
  const fakeSend = async (message) => ({
    responses: message.tokens.map((token) => {
      if (token === 'quota-failed') {
        return failedResult('messaging/quota-exceeded');
      }
      if (token === 'shape-failed') {
        return failedResult('messaging/invalid-argument');
      }
      return okResult();
    }),
  });
  const { db, pruneUpdates } = fakeFirestore({
    'user-a': { fcm_tokens: tokens },
  });
  __setFirestoreProvider(() => db);

  try {
    await notify(tokens, { kind: 'product-assigned' }, fakeSend);
    assert.deepEqual(pruneUpdates, [], 'unrelated failure must not prune');
  } finally {
    __resetProviders();
  }
});

test('notify sends nothing for an empty token union', async () => {
  let calls = 0;
  const fakeSend = async () => {
    calls += 1;
    return { responses: [] };
  };
  const { db, pruneUpdates } = fakeFirestore({});
  __setFirestoreProvider(() => db);

  try {
    const pruned = await notify([], { kind: 'exam-published' }, fakeSend);
    assert.equal(calls, 0);
    assert.deepEqual(pruned, []);
    assert.deepEqual(pruneUpdates, []);
  } finally {
    __resetProviders();
  }
});
