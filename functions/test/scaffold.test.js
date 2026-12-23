'use strict';

// Toolchain-free proof of the Gen 2 skeleton. Uses only Node built-ins so
// `npm --prefix functions test` works on a fresh checkout with no install.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const FUNCTIONS_DIR = path.resolve(__dirname, '..');
const pkgPath = path.join(FUNCTIONS_DIR, 'package.json');
const indexPath = path.join(FUNCTIONS_DIR, 'index.js');

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const indexSource = fs.readFileSync(indexPath, 'utf8');

test('package.json pins the Gen 2 deploy contract', () => {
  assert.equal(pkg.name, 'functions');
  assert.equal(pkg.engines.node, '24');
  assert.equal(pkg.main, 'index.js');
  assert.equal(pkg.scripts.test, 'node --test test/*.test.js');
  assert.equal(pkg.scripts.serve, 'firebase emulators:start --only functions');
});

test('npm install fails fast on a Node engine mismatch', () => {
  const npmrc = fs.readFileSync(path.join(FUNCTIONS_DIR, '.npmrc'), 'utf8');
  assert.match(
    npmrc,
    /^engine-strict\s*=\s*true\s*$/m,
    'functions/.npmrc must set engine-strict=true so engine mismatches fail at install'
  );
});

test('dependencies are exact registry-verified pins (no caret, no latest_version)', () => {
  assert.deepEqual(pkg.dependencies, {
    cors: '2.8.6',
    express: '5.3.0',
    'firebase-admin': '14.5.1',
    'firebase-functions': '7.4.0',
    redis: '6.4.0',
  });
  const raw = fs.readFileSync(pkgPath, 'utf8');
  assert.ok(!raw.includes('latest_version'), 'must not use latest_version');
  assert.ok(!/\^\d/.test(raw), 'must not use caret ranges');
});

test('index.js is a Gen 2 onRequest skeleton with $0 guardrails', () => {
  const markers = [
    "require('firebase-functions/https')",
    'onRequest',
    "region: 'us-central1'",
    'maxInstances: 5',
    "memory: '256MiB'",
    'exports.api',
  ];
  for (const marker of markers) {
    assert.ok(indexSource.includes(marker), `index.js must contain: ${marker}`);
  }
});

test('index.js registers no HTTP route handlers (Phase 2 owns routes)', () => {
  const verbCalls = /\bapp\.(get|post|put|patch|delete|head|options)\s*\(/g;
  assert.equal(
    indexSource.match(verbCalls),
    null,
    'no app.<verb>() route registrations allowed in Phase 1'
  );
  const pathUse = /app\.use\s*\(\s*['"`]/;
  assert.equal(
    pathUse.test(indexSource),
    false,
    'no app.use(<path string>) registration allowed in Phase 1'
  );
});
