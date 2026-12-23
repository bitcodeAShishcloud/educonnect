'use strict';

// Phase 15 (CACHE-01..04): documentation contract for the Valkey cache runbook
// and placeholder-only env example. Plain string/regex assertions only.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const cachingMd = fs.readFileSync(path.join(REPO_ROOT, 'docs', 'CACHING.md'), 'utf8');
const envExample = fs.readFileSync(path.join(REPO_ROOT, '.env.example'), 'utf8');
const setupMd = fs.readFileSync(path.join(REPO_ROOT, 'docs', 'SETUP.md'), 'utf8');
const buildMd = fs.readFileSync(path.join(REPO_ROOT, 'docs', 'BUILD.md'), 'utf8');

test('docs/CACHING.md documents the four allow-listed namespaces, routes and TTLs', () => {
  for (const needle of [
    'student-exams',
    'student-meetings',
    'teacher-classes',
    'dashboard',
    '/api/student/exams',
    '/api/student/meetings',
    '/api/teacher/classes',
    '/api/admin/dashboard',
    'edu:v1:<projectId>:<namespace>:<encodeURIComponent(scope)>',
  ]) {
    assert.ok(cachingMd.includes(needle), `docs/CACHING.md must include ${needle}`);
  }
  assert.match(cachingMd, /30 s/, 'must state the 30 s list TTL');
  assert.match(cachingMd, /60 s/, 'must state the 60 s teacher/dashboard TTL');
  assert.match(cachingMd, /5 s/, 'must state the 5 s negative TTL');
  assert.match(cachingMd, /30–60 s/, 'must state the 30–60 s TTL range');
  assert.match(cachingMd, /negative/i);
  assert.match(cachingMd, /never negative-cached/i);
});

test('docs/CACHING.md documents fail-open behavior, 250 ms timeout, single-flight and disabled mode', () => {
  for (const needle of [
    'fail-open',
    '250 ms',
    'Single-flight',
    'coalesced',
    'error',
    'disabled',
    'no network at import',
    'closeCache()',
  ]) {
    assert.ok(
      cachingMd.toLowerCase().includes(needle.toLowerCase()),
      `docs/CACHING.md must include ${needle}`
    );
  }
});

test('docs/CACHING.md documents the admin stats route, exact shape and per-instance measurement window', () => {
  assert.ok(cachingMd.includes('/api/admin/cache/stats'));
  assert.match(cachingMd, /admin-only|admin role guard/i);
  assert.match(cachingMd, /never cached/i);
  for (const field of [
    'enabled',
    'hits',
    'misses',
    'errors',
    'coalesced',
    'negative_hits',
    'hit_ratio',
    'by_route',
    'by_namespace',
    'window_started_at',
  ]) {
    assert.ok(cachingMd.includes(`"${field}"`), `stats JSON shape must show ${field}`);
  }
  assert.ok(cachingMd.includes('hits / (hits + misses)'));
  assert.match(cachingMd, /measurement window/i);
  assert.match(cachingMd, /per process instance/i);
  assert.match(cachingMd, /reset on every cold start, deploy/i);
  assert.match(cachingMd, /no cross-instance aggregation/i);
  assert.match(cachingMd, /production or live Altare measurement/i);
  assert.match(cachingMd, /not\W+a production or live Altare measurement/i);
});

test('docs/CACHING.md documents never-cached authority/secrets and invalidation matrix', () => {
  for (const needle of [
    'Never cached',
    'permissions',
    'role',
    'tokens',
    '/api/auth/me',
    '/api/auth/claims',
    'jitsi_room_name',
    'answer key',
    'Audit logs',
    'FCM tokens',
    'Delete-on-write invalidation',
    'TTL',
  ]) {
    assert.ok(cachingMd.includes(needle), `docs/CACHING.md must include ${needle}`);
  }
});

test('docs/CACHING.md covers Valkey setup, TLS stance and env configuration', () => {
  for (const needle of [
    'Valkey 8',
    '64 MB',
    'same region',
    'rediss://',
    'allkeys-lru',
    'REDIS_URL',
    'REDIS_TLS_CA',
    'rejectUnauthorized: true',
    'operator UAT',
  ]) {
    assert.ok(cachingMd.includes(needle), `docs/CACHING.md must include ${needle}`);
  }
});

test('.env.example keeps REDIS_URL and REDIS_TLS_CA placeholder-only', () => {
  const lines = envExample.split(/\r?\n/);
  assert.ok(lines.includes('REDIS_URL='), 'must include empty REDIS_URL= placeholder');
  assert.ok(lines.includes('REDIS_TLS_CA='), 'must include empty REDIS_TLS_CA= placeholder');
  assert.equal(
    lines.some((line) => /^REDIS_URL=\S+/.test(line)),
    false,
    'REDIS_URL must have no committed value'
  );
  assert.equal(
    lines.some((line) => /^REDIS_TLS_CA=\S+/.test(line)),
    false,
    'REDIS_TLS_CA must have no committed value'
  );
});

test('docs parse docs do not embed private keys or credential-bearing Redis URLs', () => {
  const docs = [
    ['docs/CACHING.md', cachingMd],
    ['docs/SETUP.md', setupMd],
    ['docs/BUILD.md', buildMd],
    ['FIREBASE.md', fs.readFileSync(path.join(REPO_ROOT, 'FIREBASE.md'), 'utf8')],
  ];
  for (const [name, content] of docs) {
    assert.ok(!content.includes('-----BEGIN'), `${name} must not contain PEM markers`);
    assert.ok(!content.includes('PRIVATE KEY-----'), `${name} must not contain private-key markers`);
    assert.equal(
      /rediss?:\/\/[^\s`"']*:[^\s`"']*@/.test(content),
      false,
      `${name} must not contain a credential-bearing Redis URL`
    );
  }
  assert.ok(setupMd.includes('docs/CACHING.md') || setupMd.includes('CACHING.md'));
  assert.ok(buildMd.includes('CACHING.md'));
});
