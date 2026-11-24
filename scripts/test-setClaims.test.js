// RED-first tests for the developer-only custom-claims bootstrap.
// Node built-ins only: firebase-admin must NOT be required at module load.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const { validateRole, mergeClaims } = require('./setClaims.js');
const source = fs.readFileSync(__dirname + '/setClaims.js', 'utf8');

const ALLOWED_ROLES = ['admin', 'teacher', 'student'];

test('validateRole accepts admin/teacher/student and returns the role unchanged', () => {
  for (const role of ALLOWED_ROLES) {
    assert.equal(validateRole(role), role);
  }
});

test('validateRole rejects superuser, empty and undefined roles naming the allowlist', () => {
  for (const role of ['superuser', '', undefined]) {
    assert.throws(() => validateRole(role), (err) => {
      assert.ok(err instanceof Error);
      for (const allowed of ALLOWED_ROLES) assert.match(err.message, new RegExp(allowed));
      return true;
    });
  }
});

test('mergeClaims preserves unrelated claims, overrides role and does not mutate its input', () => {
  const original = { existing: true, role: 'student' };
  const merged = mergeClaims(original, 'admin');
  assert.deepEqual(merged, { existing: true, role: 'admin' });
  assert.deepEqual(original, { existing: true, role: 'student' });
  assert.notStrictEqual(merged, original);
});

test('mergeClaims of an empty object yields exactly the validated role', () => {
  assert.deepEqual(mergeClaims({}, 'teacher'), { role: 'teacher' });
});

test('setClaims source uses ADC and spread-merges claims with no embedded secret or UID', () => {
  assert.match(source, /applicationDefault\(\)/);
  assert.match(source, /setCustomUserClaims/);
  assert.match(source, /\.\.\.\s*current/);
  assert.doesNotMatch(source, /-----BEGIN/);
  assert.doesNotMatch(source, /GOOGLE_APPLICATION_CREDENTIALS\s*=\s*["'][^"']+["']/);
});
