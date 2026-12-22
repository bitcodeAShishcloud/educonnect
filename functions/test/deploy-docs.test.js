'use strict';

// 12-03 Task 3: doc-contract assertions for the Altare deploy runbook
// (FIREBASE.md §10–§13) and the web deploy build guide (docs/BUILD.md).
// Plain string/regex assertions only; no child processes or network.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const firebaseMd = fs.readFileSync(path.join(REPO_ROOT, 'FIREBASE.md'), 'utf8');
const buildMd = fs.readFileSync(path.join(REPO_ROOT, 'docs', 'BUILD.md'), 'utf8');

const SECTION_10 = firebaseMd.indexOf('## 10.');
const SECTION_11 = firebaseMd.indexOf('## 11.');
const SECTION_12 = firebaseMd.indexOf('## 12.');
const SECTION_13 = firebaseMd.indexOf('## 13.');
const slice10 = SECTION_10 >= 0 && SECTION_11 > SECTION_10 ? firebaseMd.slice(SECTION_10, SECTION_11) : '';
const slice11 = SECTION_11 >= 0 && SECTION_12 > SECTION_11 ? firebaseMd.slice(SECTION_11, SECTION_12) : '';

test('FIREBASE.md has one sequential §10–§13 with Altare, Vercel rollback, billing and checklist', () => {
  assert.equal(
    firebaseMd.match(/^## 10\./gm)?.length ?? 0,
    1,
    'exactly one ## 10. heading'
  );
  assert.ok(SECTION_10 >= 0, 'missing ## 10. heading');
  assert.ok(SECTION_11 > SECTION_10, '## 11. must follow ## 10.');
  assert.ok(SECTION_12 > SECTION_11, '## 12. must follow ## 11.');
  assert.ok(SECTION_13 > SECTION_12, '## 13. must follow ## 12.');

  assert.match(slice10, /^## 10\..*Altare/m);
  assert.match(slice11, /^## 11\..*Vercel.*rollback/im);
  assert.match(firebaseMd.slice(SECTION_12, SECTION_13), /^## 12\..*Billing/im);
  assert.match(firebaseMd.slice(SECTION_13), /^## 13\..*Checklist/im);
});

test('§10 Altare deploy section carries root ., Node 24, npm start, /health, authorized domain and origin-only build contract', () => {
  assert.ok(slice10.length > 0, '§10 slice is empty');
  assert.match(slice10, /Root directory:\*\*\s*`\.`/);
  assert.ok(slice10.includes('npm start'), '§10 must name npm start');
  assert.ok(slice10.includes('Node 24'), '§10 must pin Node 24');
  assert.ok(slice10.includes('/health'), '§10 must name the /health check path');
  assert.ok(slice10.includes('Authorized domains'), '§10 must add the authorized-domain step');
  assert.ok(slice10.includes('.go.altare.global'), '§10 must name the Altare origin');
  assert.ok(slice10.includes('base64'), '§10 must document raw-or-base64 secret');
  assert.ok(slice10.includes('scripts/build-web.sh'), '§10 must name the build script');
  assert.ok(slice10.includes('origin only'), '§10 must state API_BASE_URL is origin only');
});

test('§11 Vercel rollback section keeps API_BASE_URL as origin only and documents the rollback', () => {
  assert.ok(slice11.length > 0, '§11 slice is empty');
  assert.ok(slice11.includes('API_BASE_URL'));
  assert.ok(slice11.includes('origin only'));
  assert.ok(/rollback/i.test(slice11));
});

test('FIREBASE.md drops the functions-root instruction, /api-suffixed Altare URL and old footer date', () => {
  assert.ok(!firebaseMd.includes('Root directory:** `functions/`'), 'old functions-root instruction must be gone');
  assert.ok(!/go\.altare\.global\/api/.test(firebaseMd), 'no /api-suffixed Altare URL');
  assert.ok(!/API_BASE_URL[^\n]*go\.altare\.global\/api/.test(firebaseMd));
  assert.ok(firebaseMd.includes('Last updated: 2026-12-22'), 'footer date must be bumped');
});

test('docs/BUILD.md documents the deploy build script, compile-time origin-only URL and clean-clone check', () => {
  for (const needle of [
    'scripts/build-web.sh',
    'FLUTTER_BIN',
    'public/',
    'build-info.json',
    'npm ci',
    'npm start',
    'FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9 npm start',
    'FIREBASE_SERVICE_ACCOUNT_JSON',
    'FIREBASE.md',
    'origin only',
    'buildUri',
  ]) {
    assert.ok(buildMd.includes(needle), `docs/BUILD.md must include ${needle}`);
  }
  assert.ok(!/go\.altare\.global\/api/.test(buildMd), 'no /api-suffixed Altare URL in BUILD.md');
  assert.ok(
    !/API_BASE_URL[^\n]*go\.altare\.global\/api/.test(buildMd),
    'no API_BASE_URL value ending in /api on the Altare host'
  );
});

test('neither doc embeds private-key material', () => {
  for (const [name, content] of [
    ['FIREBASE.md', firebaseMd],
    ['docs/BUILD.md', buildMd],
  ]) {
    assert.ok(!content.includes('-----BEGIN PRIVATE KEY-----'), `${name} must not contain a PEM private key`);
    assert.ok(!content.includes('PRIVATE KEY-----'), `${name} must not contain private-key markers`);
  }
});
