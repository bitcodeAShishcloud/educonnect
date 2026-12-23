'use strict';

// 12-02 Task 1: repo-root deploy manifest parity. The Altare deploy root is the
// repository root, so its package.json / package-lock.json / Procfile must
// install and boot the exact same five runtime pins as functions/, without
// disturbing the legacy functions-root tooling. Static assertions only.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const rootPkgPath = path.join(REPO_ROOT, 'package.json');
const lockPath = path.join(REPO_ROOT, 'package-lock.json');
const rootPkg = JSON.parse(fs.readFileSync(rootPkgPath, 'utf8'));
const functionsPkg = JSON.parse(
  fs.readFileSync(path.join(REPO_ROOT, 'functions', 'package.json'), 'utf8')
);

const EXPECTED_PINS = {
  cors: '2.8.6',
  express: '5.3.0',
  'firebase-admin': '14.5.1',
  'firebase-functions': '7.4.0',
  redis: '6.4.0',
};

test('root package.json keeps the deploy contract and exact five pins', () => {
  assert.equal(rootPkg.name, 'educonnect');
  assert.equal(rootPkg.private, true);
  assert.equal(rootPkg.engines.node, '24');
  assert.equal(rootPkg.scripts.start, 'node functions/server.js');
  assert.equal(rootPkg.scripts.test, 'npm --prefix functions test');
  assert.deepEqual(rootPkg.dependencies, EXPECTED_PINS);

  const raw = fs.readFileSync(rootPkgPath, 'utf8');
  assert.ok(!raw.includes('latest_version'), 'must not use latest_version');
  assert.ok(!/\^\d/.test(raw), 'must not use caret ranges');
});

test('root and functions package.json dependency pins are identical', () => {
  assert.deepEqual(rootPkg.dependencies, functionsPkg.dependencies);
  assert.deepEqual(functionsPkg.dependencies, EXPECTED_PINS);
});

test('root package-lock.json is generated lockfileVersion 3 with the same pins', () => {
  assert.ok(fs.existsSync(lockPath), 'root package-lock.json must exist');
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  assert.equal(lock.lockfileVersion, 3);
  assert.deepEqual(lock.packages[''].dependencies, EXPECTED_PINS);
  assert.equal(lock.packages[''].engines.node, '24');
  assert.equal(lock.packages[''].name, 'educonnect');
});

test('root Procfile starts the server with npm start; legacy functions Procfile and lock stay', () => {
  const rootProcfile = fs.readFileSync(path.join(REPO_ROOT, 'Procfile'), 'utf8');
  assert.match(rootProcfile, /^web:\s*npm start\s*$/m);
  assert.ok(fs.existsSync(path.join(REPO_ROOT, 'functions', 'Procfile')));
  assert.ok(fs.existsSync(path.join(REPO_ROOT, 'functions', 'package-lock.json')));
});

test('.altareignore excludes neither public/ nor functions/ and .gitignore keeps public/', () => {
  const rules = fs
    .readFileSync(path.join(REPO_ROOT, '.altareignore'), 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));

  for (const rule of rules) {
    assert.ok(
      !/\bpublic\b/.test(rule),
      `\.altareignore must not exclude public/: ${rule}`
    );
    assert.ok(
      !/\bfunctions\b/.test(rule),
      `\.altareignore must not exclude functions/: ${rule}`
    );
  }

  const gitignoreRules = fs
    .readFileSync(path.join(REPO_ROOT, '.gitignore'), 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));
  for (const rule of gitignoreRules) {
    assert.ok(
      !/\bpublic\b/.test(rule),
      `\.gitignore must keep public/ tracked: ${rule}`
    );
  }
});
