'use strict';

// Pure unit tests for the FCM fan-out service. A fake sender returns a
// structured BatchResponse and a fake Firestore records arrayRemove calls,
// so no network call, emulator, or credential is involved.

const test = require('node:test');
const assert = require('node:assert/strict');
const { FieldValue } = require('firebase-admin/firestore');
const {
  notify,
  notifyClass,
  __setMessagingProvider,
  __setFirestoreProvider,
  __resetProviders,
} = require('../src/services/notificationService');

function fakeFirestore(usersByUid, classesById = {}) {
  const pruneUpdates = [];
  const eventWrites = [];
  let eventCounter = 0;
  const db = {
    collection(name) {
      // D-07: the desktop event write uses an auto-generated server doc ID.
      if (name === 'notification_events') {
        return {
          doc() {
            const id = `event-${String(++eventCounter).padStart(3, '0')}`;
            return {
              id,
              async set(data) {
                eventWrites.push({ id, data });
              },
            };
          },
        };
      }
      if (name === 'classes') {
        return {
          doc(id) {
            return {
              async get() {
                const data = classesById[id];
                return { exists: data !== undefined, data: () => data };
              },
            };
          },
        };
      }
      assert.equal(name, 'users');
      return {
        doc(id) {
          return {
            async get() {
              const data = usersByUid[id];
              return { exists: data !== undefined, data: () => data };
            },
          };
        },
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
  return { db, pruneUpdates, eventWrites };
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
  const { db, pruneUpdates, eventWrites } = fakeFirestore({});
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
    assert.deepEqual(eventWrites, [], 'three-argument callers write no event');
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

// D-07: the server-written desktop event is proving that the client-readable
// collection exists and carries only recipient UIDs and whitelisted strings.
test('notify persists exactly one event with exact recipients and a server timestamp', async () => {
  const fakeSend = async (message) => ({
    responses: message.tokens.map(okResult),
  });
  const { db, eventWrites } = fakeFirestore({});
  __setFirestoreProvider(() => db);

  try {
    const payload = { kind: 'meeting-created', classId: 'class-1' };
    await notify(['tok-1'], payload, fakeSend, ['uid-a', 'uid-b']);

    assert.equal(eventWrites.length, 1, 'one event per recipient fan-out');
    const { id, data } = eventWrites[0];
    assert.ok(id.startsWith('event-'), 'auto-generated server doc ID');
    assert.deepEqual(data.recipient_uids, ['uid-a', 'uid-b']);
    assert.ok(
      data.created_at.isEqual(FieldValue.serverTimestamp()),
      'created_at must be FieldValue.serverTimestamp()'
    );
    assert.equal(data.kind, 'meeting-created');
    assert.equal(data.classId, 'class-1');
  } finally {
    __resetProviders();
  }
});

test('notify event copies only whitelisted fields and never an answer key', async () => {
  const fakeSend = async (message) => ({
    responses: message.tokens.map(okResult),
  });
  const { db, eventWrites } = fakeFirestore({});
  __setFirestoreProvider(() => db);

  try {
    const payload = {
      kind: 'meeting-created',
      classId: 'class-1',
      meetingId: 'meeting-1',
      joinUrl: 'https://meet.jit.si/secret-room',
      // Fields a client could try to smuggle in; none may reach the event.
      roomName: 'secret-room',
      title: 'Class',
      correct_option_index: 2,
      answer: 'B',
      answerKey: { q1: 2 },
      role: 'admin',
      uid: 'spoofed-uid',
    };
    await notify(['tok-1'], payload, fakeSend, ['uid-a']);

    assert.equal(eventWrites.length, 1);
    const data = eventWrites[0].data;
    assert.deepEqual(Object.keys(data).sort(), [
      'classId',
      'created_at',
      'joinUrl',
      'kind',
      'meetingId',
      'recipient_uids',
    ]);
    assert.equal(data.joinUrl, 'https://meet.jit.si/secret-room');
    for (const key of [
      'roomName',
      'title',
      'correct_option_index',
      'answer',
      'answerKey',
      'role',
      'uid',
      'examId',
    ]) {
      assert.ok(!(key in data), `${key} must never be copied into the event`);
    }
  } finally {
    __resetProviders();
  }
});

test('notify writes no event when recipients are absent, empty or non-string', async () => {
  const fakeSend = async (message) => ({
    responses: message.tokens.map(okResult),
  });
  const { db, eventWrites } = fakeFirestore({});
  __setFirestoreProvider(() => db);

  try {
    const payload = { kind: 'exam-published', classId: 'class-1' };
    await notify(['tok-1'], payload, fakeSend); // absent
    await notify(['tok-1'], payload, fakeSend, []); // empty
    await notify(['tok-1'], payload, fakeSend, ['uid-a', 42]); // non-string
    await notify(['tok-1'], payload, fakeSend, 'uid-a'); // not an array
    assert.deepEqual(eventWrites, []);
  } finally {
    __resetProviders();
  }
});

test('notifyClass persists one event for deduplicated existing recipients', async () => {  const uidA = 'uid-a';
  const uidB = 'uid-b';
  const { db, eventWrites } = fakeFirestore(
    {
      [uidA]: { fcm_tokens: ['tok-a'] },
      [uidB]: { fcm_tokens: [] },
    },
    { 'class-1': { student_ids: [uidA, uidB, uidA, 'uid-missing'] } }
  );
  __setFirestoreProvider(() => db);

  try {
    const calls = [];
    const fakeSend = async (message) => {
      calls.push(message);
      return { responses: message.tokens.map(okResult) };
    };
    await notifyClass(
      'class-1',
      { kind: 'exam-published', classId: 'class-1', examId: 'exam-1' },
      fakeSend
    );

    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].tokens, ['tok-a']);
    assert.equal(eventWrites.length, 1, 'one event regardless of token count');
    const data = eventWrites[0].data;
    assert.deepEqual(data.recipient_uids, [uidA, uidB], 'deduped, existing users only');
    assert.deepEqual(Object.keys(data).sort(), [
      'classId',
      'created_at',
      'examId',
      'kind',
      'recipient_uids',
    ]);
    assert.equal(data.examId, 'exam-1');
  } finally {
    __resetProviders();
  }
});

// 08-02: a cancelled class is a terminal, secret-free event. The kind must be
// whitelisted or the desktop delivery is silently dropped, and the persisted
// event must never carry the room capability.
test('notifyClass persists a secret-free meeting-cancelled event for the class', async () => {
  const uidA = 'uid-a';
  const { db, eventWrites } = fakeFirestore(
    { [uidA]: { fcm_tokens: ['tok-a'] } },
    { 'class-1': { student_ids: [uidA] } }
  );
  __setFirestoreProvider(() => db);

  try {
    const sendCalls = [];
    const fakeSend = async (message) => {
      sendCalls.push(message);
      return { responses: message.tokens.map(okResult) };
    };
    // Exactly the payload meetingService.cancelMeeting sends, plus the room
    // capability a mistaken caller might smuggle in (WR-04): joinUrl is on
    // the GLOBAL event whitelist, so only the per-kind cancelled allowance
    // (kind/classId/meetingId) can keep it out of both FCM and persistence.
    await notifyClass(
      'class-1',
      {
        kind: 'meeting-cancelled',
        classId: 'class-1',
        meetingId: 'meeting-1',
        roomName: 'ec-secret-room-name',
        joinUrl: 'https://meet.jit.si/ec-secret-room-name',
      },
      fakeSend
    );

    assert.equal(eventWrites.length, 1, 'the cancelled kind must not be dropped');
    const data = eventWrites[0].data;
    assert.deepEqual(Object.keys(data).sort(), [
      'classId',
      'created_at',
      'kind',
      'meetingId',
      'recipient_uids',
    ]);
    assert.equal(data.kind, 'meeting-cancelled');
    assert.equal(data.meetingId, 'meeting-1');
    assert.equal(JSON.stringify(data).includes('ec-secret-room-name'), false);
    assert.equal('joinUrl' in data, false, 'joinUrl must never persist for meeting-cancelled');

    // The FCM data payload is filtered per kind too.
    assert.equal(sendCalls.length, 1);
    assert.deepEqual(sendCalls[0].data, {
      kind: 'meeting-cancelled',
      classId: 'class-1',
      meetingId: 'meeting-1',
    });
    assert.equal(JSON.stringify(sendCalls[0].data).includes('ec-secret-room-name'), false);
  } finally {
    __resetProviders();
  }
});

test('notifyClass persists nothing for an unlisted kind', async () => {
  const uidA = 'uid-a';
  const { db, eventWrites } = fakeFirestore(
    { [uidA]: { fcm_tokens: ['tok-a'] } },
    { 'class-1': { student_ids: [uidA] } }
  );
  __setFirestoreProvider(() => db);

  try {
    const fakeSend = async (message) => ({
      responses: message.tokens.map(okResult),
    });
    await notifyClass('class-1', { kind: 'not-a-kind', classId: 'class-1' }, fakeSend);
    assert.deepEqual(eventWrites, []);
  } finally {
    __resetProviders();
  }
});
