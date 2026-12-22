'use strict';

// 12-03 Task 1: guard tests for scripts/build-web.sh. No Flutter toolchain is
// required: FLUTTER_BIN is stubbed and the pre-flight rejection cases use a
// stub that would leave a marker file if it were ever invoked.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const SCRIPT = path.join(REPO_ROOT, 'scripts', 'build-web.sh');
const VALID_ORIGIN = 'https://educonnect.go.altare.global';

function writeExecutable(filePath, body) {
  fs.writeFileSync(filePath, body, 'utf8');
  fs.chmodSync(filePath, 0o755);
}

function runBuild(overrides = {}) {
  const env = { ...process.env };
  for (const key of ['API_BASE_URL', 'FLUTTER_BIN', 'APP_DIR', 'PUBLIC_DIR']) {
    delete env[key];
  }
  Object.assign(env, overrides);
  return spawnSync('bash', [SCRIPT], { env, encoding: 'utf8', timeout: 20000 });
}

function makeStubFlutter(dir, body) {
  const stub = path.join(dir, 'stub-flutter.sh');
  writeExecutable(stub, body);
  return stub;
}

test('build-web.sh source contract: strict bash, origin define, stamp, executable, no CDN flag', () => {
  const source = fs.readFileSync(SCRIPT, 'utf8');
  assert.equal(source.split('\n')[0], '#!/usr/bin/env bash');
  assert.ok(source.includes('set -euo pipefail'));
  assert.ok(source.includes('FLUTTER_BIN:-flutter'));
  assert.ok(source.includes('--release'));
  assert.ok(source.includes('--dart-define=API_BASE_URL'));
  assert.ok(source.includes('build-info.json'));
  assert.ok(source.includes('PUBLIC_DIR'));
  assert.ok(!source.includes('--web-resources-cdn'), 'must not pass the CDN flag');
  assert.ok((fs.statSync(SCRIPT).mode & 0o111) !== 0, 'script must be executable');
});

test('pre-flight rejects missing, malformed, /api-suffixed, path, query, trailing-slash and loopback API_BASE_URL without invoking Flutter', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'educonnect-build-preflight-'));
  try {
    const marker = path.join(dir, 'flutter-ran.marker');
    const stub = makeStubFlutter(
      dir,
      `#!/usr/bin/env bash\ntouch ${JSON.stringify(marker)}\nexit 99\n`
    );

    const badCases = [
      undefined,
      '',
      `${VALID_ORIGIN}/api`,
      `${VALID_ORIGIN}/path`,
      `${VALID_ORIGIN}?x=1`,
      `${VALID_ORIGIN}/`,
      'http://localhost:5001',
      'http://127.0.0.1:5001',
      'http://0.0.0.0:5001',
      'http://[::1]:5001',
      'educonnect.go.altare.global',
    ];

    for (const bad of badCases) {
      const overrides = { FLUTTER_BIN: stub };
      if (bad !== undefined) overrides.API_BASE_URL = bad;
      const result = runBuild(overrides);
      assert.notEqual(result.status, 0, `expected failure for ${JSON.stringify(bad)}`);
      assert.match(result.stderr, /API_BASE_URL/, `stderr must name API_BASE_URL for ${JSON.stringify(bad)}`);
      assert.equal(fs.existsSync(marker), false, `Flutter must not be invoked for ${JSON.stringify(bad)}`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('happy path syncs public/ wholesale, removes stale files and stamps build-info.json', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'educonnect-build-happy-'));
  try {
    const appDir = path.join(dir, 'app');
    const publicDir = path.join(dir, 'public');
    fs.mkdirSync(appDir, { recursive: true });
    fs.mkdirSync(publicDir, { recursive: true });
    fs.writeFileSync(path.join(appDir, 'pubspec.yaml'), 'name: educonnect\nversion: 0.1.0+1\n', 'utf8');
    fs.writeFileSync(path.join(publicDir, 'stale.txt'), 'old file', 'utf8');

    const argsFile = path.join(dir, 'args.txt');
    const cwdFile = path.join(dir, 'cwd.txt');
    const stub = makeStubFlutter(
      dir,
      `#!/usr/bin/env bash
set -euo pipefail
printf '%s' "$*" > ${JSON.stringify(argsFile)}
printf '%s' "$PWD" > ${JSON.stringify(cwdFile)}
ORIGIN=""
for arg in "$@"; do
  case "$arg" in
    --dart-define=API_BASE_URL=*) ORIGIN="\${arg#--dart-define=API_BASE_URL=}" ;;
  esac
done
mkdir -p build/web
printf '<!doctype html><title>educonnect-altare-stub</title>' > build/web/index.html
printf 'console.log("origin=%s");' "$ORIGIN" > build/web/main.dart.js
printf '// flutter sw' > build/web/flutter_service_worker.js
printf '// firebase sw' > build/web/firebase-messaging-sw.js
`
    );

    const result = runBuild({
      API_BASE_URL: VALID_ORIGIN,
      FLUTTER_BIN: stub,
      APP_DIR: appDir,
      PUBLIC_DIR: publicDir,
    });
    assert.equal(result.status, 0, result.stderr);

    const args = fs.readFileSync(argsFile, 'utf8');
    assert.ok(args.includes('build web --release'));
    assert.ok(args.includes(`--dart-define=API_BASE_URL=${VALID_ORIGIN}`));
    assert.ok(!args.includes('--web-resources-cdn'));
    assert.equal(fs.realpathSync(fs.readFileSync(cwdFile, 'utf8')), fs.realpathSync(appDir));

    assert.ok(fs.existsSync(path.join(publicDir, 'index.html')));
    assert.ok(fs.existsSync(path.join(publicDir, 'main.dart.js')));
    assert.ok(fs.existsSync(path.join(publicDir, 'flutter_service_worker.js')));
    assert.ok(fs.existsSync(path.join(publicDir, 'firebase-messaging-sw.js')));
    assert.equal(fs.existsSync(path.join(publicDir, 'stale.txt')), false, 'stale file must be removed');

    const info = JSON.parse(fs.readFileSync(path.join(publicDir, 'build-info.json'), 'utf8'));
    assert.equal(info.api_base_url, VALID_ORIGIN);
    assert.match(info.commit, /^[0-9a-f]{7,}$/);
    assert.match(info.built_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    assert.equal(info.app_version, '0.1.0+1');
    assert.equal(info.bundle, 'flutter-web-release');
    assert.ok(fs.readFileSync(path.join(publicDir, 'main.dart.js'), 'utf8').includes(VALID_ORIGIN));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('post-build rejection: loopback base URL left in main.dart.js aborts before public/ is touched', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'educonnect-build-loopback-'));
  try {
    const appDir = path.join(dir, 'app');
    const publicDir = path.join(dir, 'public');
    fs.mkdirSync(appDir, { recursive: true });
    fs.mkdirSync(publicDir, { recursive: true });
    fs.writeFileSync(path.join(appDir, 'pubspec.yaml'), 'version: 0.1.0+1\n', 'utf8');
    fs.writeFileSync(path.join(publicDir, 'keep.txt'), 'previous build', 'utf8');

    const stub = makeStubFlutter(
      dir,
      `#!/usr/bin/env bash
set -euo pipefail
mkdir -p build/web
printf '<!doctype html>' > build/web/index.html
printf 'const a="http://localhost:5001"; const b="${VALID_ORIGIN}";' > build/web/main.dart.js
`
    );
    const result = runBuild({
      API_BASE_URL: VALID_ORIGIN,
      FLUTTER_BIN: stub,
      APP_DIR: appDir,
      PUBLIC_DIR: publicDir,
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /loopback/i);
    assert.ok(result.stderr.includes('API_BASE_URL'));
    assert.equal(fs.readFileSync(path.join(publicDir, 'keep.txt'), 'utf8'), 'previous build');
    assert.equal(fs.existsSync(path.join(publicDir, 'index.html')), false);
    assert.equal(fs.existsSync(path.join(publicDir, 'build-info.json')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('post-build rejection: missing origin string in main.dart.js aborts before public/ is touched', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'educonnect-build-noorigin-'));
  try {
    const appDir = path.join(dir, 'app');
    const publicDir = path.join(dir, 'public');
    fs.mkdirSync(appDir, { recursive: true });
    fs.mkdirSync(publicDir, { recursive: true });
    fs.writeFileSync(path.join(appDir, 'pubspec.yaml'), 'version: 0.1.0+1\n', 'utf8');
    fs.writeFileSync(path.join(publicDir, 'keep.txt'), 'previous build', 'utf8');

    const stub = makeStubFlutter(
      dir,
      `#!/usr/bin/env bash
set -euo pipefail
mkdir -p build/web
printf '<!doctype html>' > build/web/index.html
printf 'const a="https://some-other-origin.example";' > build/web/main.dart.js
`
    );
    const result = runBuild({
      API_BASE_URL: VALID_ORIGIN,
      FLUTTER_BIN: stub,
      APP_DIR: appDir,
      PUBLIC_DIR: publicDir,
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /origin/i);
    assert.ok(result.stderr.includes('API_BASE_URL'));
    assert.equal(fs.readFileSync(path.join(publicDir, 'keep.txt'), 'utf8'), 'previous build');
    assert.equal(fs.existsSync(path.join(publicDir, 'index.html')), false);
    assert.equal(fs.existsSync(path.join(publicDir, 'build-info.json')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
