'use strict';

// Phase 15 (CACHE-01): structural allow-list and call-site policy tests.
// Pure file/string assertions plus pure module checks: no network, Valkey or
// credentials. These pin the cached surface so it cannot widen silently and
// prove caller profile/permissions and exam authority are never cached.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  CACHE_NAMESPACES,
  CACHE_ALLOWLIST,
  NEGATIVE_TTL_SECONDS,
  buildCacheKey,
} = require('../src/constants/cacheKeys');

const SRC_ROOT = path.resolve(__dirname, '..', 'src');

function listSourceFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listSourceFiles(full));
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out.sort();
}

function rel(file) {
  return path.relative(path.resolve(__dirname, '..'), file).replace(/\\/g, '/');
}

const sourceFiles = listSourceFiles(SRC_ROOT).map((file) => ({
  file: rel(file),
  source: fs.readFileSync(file, 'utf8'),
}));

test('the exported allow-list is exactly the four non-authoritative namespaces with 30-60s TTLs', () => {
  assert.deepEqual([...CACHE_NAMESPACES].sort(), [
    'dashboard',
    'student-exams',
    'student-meetings',
    'teacher-classes',
  ]);
  assert.deepEqual(Object.keys(CACHE_ALLOWLIST).sort(), [
    'dashboard',
    'student-exams',
    'student-meetings',
    'teacher-classes',
  ]);
  assert.equal(NEGATIVE_TTL_SECONDS, 5);
  assert.deepEqual(CACHE_ALLOWLIST['student-exams'], { ttlSeconds: 30, negativeTtlSeconds: 5 });
  assert.deepEqual(CACHE_ALLOWLIST['student-meetings'], { ttlSeconds: 30, negativeTtlSeconds: 5 });
  assert.deepEqual(CACHE_ALLOWLIST['teacher-classes'], { ttlSeconds: 60, negativeTtlSeconds: 5 });
  assert.deepEqual(CACHE_ALLOWLIST.dashboard, { ttlSeconds: 60, negativeTtlSeconds: null });

  for (const entry of Object.values(CACHE_ALLOWLIST)) {
    assert.ok(entry.ttlSeconds >= 30 && entry.ttlSeconds <= 60, 'TTL stays within 30-60s');
  }
});

test('the allow-list never names the caller profile, permissions or exam authority', () => {
  const surface = JSON.stringify({ CACHE_NAMESPACES, CACHE_ALLOWLIST }).toLowerCase();
  for (const forbidden of [
    'profile',
    'permission',
    'answer',
    'question',
    'window',
    'attempt',
    'submission',
    'room',
    'draft',
    'audit',
    'rate',
    'token',
    'secret',
    'auth',
  ]) {
    assert.equal(surface.includes(forbidden), false, `allow-list must not include ${forbidden}`);
  }
});

test('buildCacheKey uses the versioned format, encodes scopes and rejects bad input', () => {
  assert.equal(
    buildCacheKey({ namespace: 'student-exams', scope: 'uid/1 x', projectId: 'proj-a' }),
    'edu:v1:proj-a:student-exams:uid%2F1%20x'
  );
  // Positional form and default project id are supported for test/ops tools.
  assert.equal(
    buildCacheKey('teacher-classes', 'teacher-1'),
    'edu:v1:educonnect:teacher-classes:teacher-1'
  );
  assert.throws(() => buildCacheKey('answer-key', 'u1', 'p'), /unknown cache namespace/);
  assert.throws(() => buildCacheKey('student-exams', '', 'p'), /non-empty string/);
  assert.throws(() => buildCacheKey('student-exams', '   ', 'p'), /non-empty string/);
  assert.throws(() => buildCacheKey('student-exams', 'x'.repeat(257), 'p'), /exceeds 256/);
  assert.throws(() => buildCacheKey('student-exams', 'u1', ' '), /projectId/);
});

test('getOrLoad call sites are exactly the four allow-listed routes', () => {
  const calls = [];
  for (const { file, source } of sourceFiles) {
    if (file === 'src/services/cacheService.js') continue;
    const re = /getOrLoad\(\{([\s\S]*?)\n\s*\}\);/g;
    let match;
    while ((match = re.exec(source)) !== null) {
      const body = match[1];
      const namespace = /namespace:\s*'([^']+)'/.exec(body)?.[1] ?? null;
      const route = /route:\s*'([^']+)'/.exec(body)?.[1] ?? null;
      assert.ok(namespace, `${file}: getOrLoad call must have a literal namespace`);
      assert.ok(route, `${file}: getOrLoad call must have a literal route label`);
      calls.push({ file, namespace, route });
    }
    if (/getOrLoad\s*\(/.test(source)) {
      assert.ok(
        file.startsWith('src/routes/'),
        `${file}: getOrLoad must only be called from route wiring`
      );
    }
  }

  assert.deepEqual(
    calls.map((call) => `${call.file}|${call.namespace}|${call.route}`).sort(),
    [
      'src/routes/adminRoutes.js|dashboard|admin.dashboard',
      'src/routes/studentRoutes.js|student-exams|student.exams',
      'src/routes/studentRoutes.js|student-meetings|student.meetings',
      'src/routes/teacherRoutes.js|teacher-classes|teacher.classes',
    ].sort()
  );
  assert.equal(calls.length, 4);
});

test('no auth, exam-detail, join, draft, submission or audit route imports getOrLoad', () => {
  for (const file of [
    'src/routes/authRoutes.js',
    'src/routes/examRoutes.js',
    'src/routes/meetingRoutes.js',
    'src/routes/announcementRoutes.js',
  ]) {
    const entry = sourceFiles.find((item) => item.file === file);
    assert.ok(entry, `${file} exists`);
    assert.equal(/getOrLoad\s*\(/.test(entry.source), false, `${file} must never use getOrLoad`);
    assert.equal(/getCacheStats/.test(entry.source), false, `${file} must never expose stats`);
  }
});

test('buildCacheKey is only called from cacheService with allow-listed namespaces', () => {
  const users = sourceFiles.filter(
    ({ file, source }) =>
      file !== 'src/constants/cacheKeys.js' &&
      file !== 'src/services/cacheService.js' &&
      /buildCacheKey\s*\(/.test(source)
  );
  assert.deepEqual(users.map((item) => item.file), []);

  const cacheServiceSource = sourceFiles.find((item) => item.file === 'src/services/cacheService.js').source;
  const literalNamespaces = [...cacheServiceSource.matchAll(/namespace:\s*'([^']+)'/g)].map((m) => m[1]);
  for (const namespace of literalNamespaces) {
    assert.ok(
      CACHE_NAMESPACES.includes(namespace),
      `cacheService literal namespace ${namespace} must be allow-listed`
    );
  }
});

test('stats are exposed only by the admin stats route and never passed through a cache loader', () => {
  const statsCallers = sourceFiles
    .filter(({ file, source }) => file !== 'src/services/cacheService.js' && /getCacheStats\s*\(/.test(source))
    .map((item) => item.file);
  assert.deepEqual(statsCallers, ['src/routes/adminRoutes.js']);

  const adminSource = sourceFiles.find((item) => item.file === 'src/routes/adminRoutes.js').source;
  const statsRoute = /router\.get\('\/cache\/stats'/.exec(adminSource);
  assert.ok(statsRoute, 'admin cache stats route exists');
  const dashboardStart = adminSource.indexOf("router.get('/dashboard'");
  const statsStart = statsRoute.index;
  assert.ok(dashboardStart >= 0 && dashboardStart < statsStart);
  const statsHandler = adminSource.slice(statsStart, adminSource.indexOf('});', statsStart) + 3);
  assert.equal(/getOrLoad/.test(statsHandler), false, 'the stats route must never be cached itself');
  assert.ok(/getCacheStats\(\)/.test(statsHandler));
});
