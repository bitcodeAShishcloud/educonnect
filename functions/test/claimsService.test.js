'use strict';

// Pure unit tests: a fake Auth object is injected, so no network call, no
// emulator, and no credential is involved. Proves the merge and validation
// contract of the claims provisioning service.

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  setRole,
  __setAuthProvider,
  __resetAuthProvider,
} = require('../src/services/claimsService');
const { ApiError } = require('../src/middleware');

function fakeAuth(initialClaims) {
  let claims = { ...initialClaims };
  const writes = [];
  return {
    writes,
    getClaims() {
      return { ...claims };
    },
    async getUser(uid) {
      return { uid, customClaims: { ...claims } };
    },
    async setCustomUserClaims(uid, next) {
      writes.push({ uid, claims: { ...next } });
      claims = { ...next };
    },
  };
}

test('setRole preserves unrelated claims across two role changes', async () => {
  const auth = fakeAuth({ tenant: 'acme', newsletter: true });
  __setAuthProvider(() => auth);
  try {
    await setRole('user-1', 'teacher');
    await setRole('user-1', 'student');

    assert.deepEqual(auth.writes.map((w) => w.claims.role), ['teacher', 'student']);
    assert.deepEqual(auth.getClaims(), {
      tenant: 'acme',
      newsletter: true,
      role: 'student',
    });
    for (const write of auth.writes) {
      assert.equal(write.claims.tenant, 'acme');
      assert.equal(write.claims.newsletter, true);
      assert.equal(write.uid, 'user-1');
    }
  } finally {
    __resetAuthProvider();
  }
});

test('setRole rejects an invalid role with 422 and leaves claims unchanged', async () => {
  const auth = fakeAuth({ tenant: 'acme' });
  __setAuthProvider(() => auth);
  try {
    await assert.rejects(
      () => setRole('user-1', 'superadmin'),
      (err) =>
        err instanceof ApiError &&
        err.status === 422 &&
        err.code === 'INVALID_ROLE'
    );
    assert.deepEqual(auth.writes, []);
    assert.deepEqual(auth.getClaims(), { tenant: 'acme' });
  } finally {
    __resetAuthProvider();
  }
});

test('setRole returns the D-05 refresh shape', async () => {
  const auth = fakeAuth({});
  __setAuthProvider(() => auth);
  try {
    const result = await setRole('user-2', 'teacher');
    assert.deepEqual(result, {
      uid: 'user-2',
      role: 'teacher',
      tokenRefreshRequired: true,
    });
  } finally {
    __resetAuthProvider();
  }
});
