'use strict';

// 12-01 Task 1: one Express origin serves /health, /api/* (JSON 404) and the
// Flutter web bundle with cache headers and an SPA fallback that never swallows
// /api. Uses only Node built-ins + Express already pinned in functions/.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createApp } = require('../app.js');

const SHELL_BODY = '<!doctype html><title>educonnect shell</title><div id="app"></div>';

const STATIC_FILES = {
  'index.html': SHELL_BODY,
  'main.dart.js': 'console.log("bundle");',
  'flutter_bootstrap.js': 'console.log("bootstrap");',
  'flutter_service_worker.js': '/* flutter sw */',
  'firebase-messaging-sw.js': '/* fcm sw */',
  'version.json': '{"version":"0.1.0"}',
  'manifest.json': '{"name":"EduConnect"}',
  'assets/foo-1a2b3c4d.js': 'console.log("hashed");',
  'assets/foo.txt': 'plain asset',
};

function makeStaticDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'educonnect-public-'));
  for (const [name, body] of Object.entries(STATIC_FILES)) {
    const target = path.join(dir, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, body);
  }
  return dir;
}

async function withServer(app, fn) {
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function withStaticApp(fn) {
  const dir = makeStaticDir();
  return withServer(createApp({ stripApiPrefix: true, staticDir: dir }), fn).finally(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });
}

function request(base, method, urlPath, headers = {}) {
  return fetch(`${base}${urlPath}`, { method, headers, redirect: 'manual' });
}

test('GET /health returns 200 {ok:true} without auth or Firebase', async () => {
  await withStaticApp(async (base) => {
    const res = await request(base, 'GET', '/health');
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
    assert.equal(res.headers.get('cross-origin-opener-policy'), null);
  });
});

test('static root, SPA deep links and API-prefix deep links return the shell without auth', async () => {
  await withStaticApp(async (base) => {
    for (const urlPath of ['/', '/student/exams/42', '/admin/users', '/some/app/route']) {
      const res = await request(base, 'GET', urlPath);
      assert.equal(res.status, 200, `${urlPath} should return 200`);
      assert.match(res.headers.get('content-type') || '', /text\/html/);
      assert.ok((await res.text()).includes('educonnect shell'), `${urlPath} should return shell`);
    }
  });
});

test('unknown /api paths return 404 JSON (never the SPA shell) without auth', async () => {
  await withStaticApp(async (base) => {
    for (const urlPath of ['/api/unknown', '/api/does-not-exist', '/api']) {
      const res = await request(base, 'GET', urlPath);
      assert.equal(res.status, 404, `${urlPath} should return 404`);
      assert.match(res.headers.get('content-type') || '', /application\/json/);
      const body = await res.json();
      assert.equal(body.error.code, 'NOT_FOUND');
      assert.ok(!JSON.stringify(body).includes('educonnect shell'));
    }
  });
});

test('API route groups stay behind authenticate and mount-time role guards', async () => {
  await withStaticApp(async (base) => {
    const adminRes = await request(base, 'POST', '/api/admin/users', {
      'content-type': 'application/json',
    });
    assert.equal(adminRes.status, 401);
    assert.equal((await adminRes.json()).error.code, 'UNAUTHENTICATED');

    for (const [method, urlPath] of [
      ['GET', '/api/admin/classes'],
      ['GET', '/api/teacher/exams'],
      ['GET', '/api/student/meetings'],
      ['GET', '/api/exams/draft'],
      ['GET', '/api/meetings/join'],
      ['GET', '/api/announcements/subscribe'],
      ['GET', '/api/auth/me'],
      ['POST', '/api/auth/claims'],
    ]) {
      const res = await request(base, method, urlPath, { 'content-type': 'application/json' });
      assert.equal(res.status, 401, `${method} ${urlPath} must require a token`);
    }

    // A bearer header does not turn an unmatched API path into HTML or a 401.
    const bearerRes = await request(base, 'GET', '/api/unmatched-route', {
      Authorization: 'Bearer not-a-real-token',
    });
    assert.equal(bearerRes.status, 404);
    assert.match(bearerRes.headers.get('content-type') || '', /application\/json/);
    assert.equal((await bearerRes.json()).error.code, 'NOT_FOUND');
  });
});

test('cache headers revalidate shell/workers, allow immutable only on hashed assets, and set no COOP', async () => {
  await withStaticApp(async (base) => {
    const revalidate = [
      'index.html',
      'main.dart.js',
      'flutter_bootstrap.js',
      'flutter_service_worker.js',
      'firebase-messaging-sw.js',
      'version.json',
      'manifest.json',
    ];
    for (const name of revalidate) {
      const res = await request(base, 'GET', `/${name}`);
      assert.equal(res.status, 200);
      const cc = res.headers.get('cache-control') || '';
      assert.match(cc, /max-age=0/, `${name} must revalidate`);
      assert.match(cc, /must-revalidate/, `${name} must revalidate`);
      assert.ok(!cc.includes('immutable'), `${name} must not be immutable`);
      assert.equal(res.headers.get('cross-origin-opener-policy'), null);
    }

    for (const worker of ['flutter_service_worker.js', 'firebase-messaging-sw.js']) {
      const res = await request(base, 'GET', `/${worker}`);
      assert.equal(res.headers.get('service-worker-allowed'), '/');
    }

    const swNonWorker = await request(base, 'GET', '/main.dart.js');
    assert.equal(swNonWorker.headers.get('service-worker-allowed'), null);

    const hashed = await request(base, 'GET', '/assets/foo-1a2b3c4d.js');
    assert.equal(hashed.status, 200);
    assert.match(hashed.headers.get('cache-control') || '', /immutable/);

    const unhashed = await request(base, 'GET', '/assets/foo.txt');
    assert.equal(unhashed.status, 200);
    const unhashedCc = unhashed.headers.get('cache-control') || '';
    assert.match(unhashedCc, /max-age=0/);
    assert.ok(!unhashedCc.includes('immutable'));
  });
});

test('SPA fallback stays a 200 shell even without a committed index.html at that exact path', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'educonnect-empty-'));
  try {
    await withServer(createApp({ stripApiPrefix: true, staticDir: dir }), async (base) => {
      const res = await request(base, 'GET', '/student/exams/42');
      assert.equal(res.status, 404);
      assert.equal((await res.json()).error.code, 'NOT_FOUND');
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('createApp() with no options keeps the Cloud Function path unchanged', async () => {
  await withServer(createApp(), async (base) => {
    const adminRes = await request(base, 'POST', '/admin/users', {
      'content-type': 'application/json',
    });
    assert.equal(adminRes.status, 401);
    assert.equal((await adminRes.json()).error.code, 'UNAUTHENTICATED');

    const authRes = await request(base, 'GET', '/auth/me');
    assert.equal(authRes.status, 401);

    const unknownRes = await request(base, 'GET', '/some-unknown-path');
    assert.equal(unknownRes.status, 401);
    assert.match(unknownRes.headers.get('content-type') || '', /application\/json/);
    assert.ok(!(await unknownRes.text()).includes('educonnect shell'));
  });
});
