'use strict';

// 12-01 Task 2: loud service-account validation. A present-but-mangled
// FIREBASE_SERVICE_ACCOUNT_JSON aborts startup with the variable named and
// never echoes the secret; an absent variable keeps the ADC/emulator path; and
// the plain-Node entry refuses to boot with no credential source at all.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { generateKeyPairSync } = require('node:crypto');

const {
  parseServiceAccountEnv,
  serviceAccountConfigured,
  serviceAccountProjectId,
} = require('../src/config/firebase');

const FUNCTIONS_DIR = path.resolve(__dirname, '..');
const FIREBASE_CONFIG_PATH = path.join(FUNCTIONS_DIR, 'src', 'config', 'firebase.js');

const { privateKey: PRIVATE_PEM } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

function validAccount(overrides = {}) {
  return {
    type: 'service_account',
    project_id: 'demo-educonnect',
    private_key_id: 'dummy-key-id',
    private_key: PRIVATE_PEM,
    client_email: 'educonnect@demo-educonnect.iam.gserviceaccount.com',
    client_id: '1234567890',
    token_uri: 'https://oauth2.googleapis.com/token',
    ...overrides,
  };
}

function base64Account(account) {
  return Buffer.from(JSON.stringify(account), 'utf8').toString('base64');
}

function minimalEnv(extra = {}) {
  // Do not leak the parent process credentials/emulator hosts into children.
  return {
    PATH: process.env.PATH || '',
    HOME: process.env.HOME || '',
    ...extra,
  };
}

function runNode(args, env) {
  return spawnSync(process.execPath, args, {
    cwd: FUNCTIONS_DIR,
    env,
    encoding: 'utf8',
    timeout: 5000,
  });
}

test('parseServiceAccountEnv returns null when the variable is absent', () => {
  assert.equal(parseServiceAccountEnv(undefined), null);
  assert.equal(parseServiceAccountEnv(null), null);
});

test('parseServiceAccountEnv accepts raw JSON and normalizes literal backslash-n in private_key', () => {
  const account = validAccount();
  const raw = JSON.stringify(account);
  const parsed = parseServiceAccountEnv(raw);
  assert.equal(parsed.type, 'service_account');
  assert.equal(parsed.project_id, account.project_id);
  assert.equal(parsed.client_email, account.client_email);
  assert.ok(parsed.private_key.includes('\n'));
  assert.equal(parsed.private_key, PRIVATE_PEM.replace(/\n/g, '\n'));

  const escaped = { ...account, private_key: PRIVATE_PEM.replace(/\n/g, '\\n') };
  assert.ok(escaped.private_key.includes('\\n'));
  const normalized = parseServiceAccountEnv(JSON.stringify(escaped));
  assert.equal(normalized.private_key, PRIVATE_PEM);
});

test('parseServiceAccountEnv accepts base64-encoded JSON', () => {
  const account = validAccount();
  const parsed = parseServiceAccountEnv(base64Account(account));
  assert.equal(parsed.project_id, account.project_id);
  assert.equal(parsed.client_email, account.client_email);

  const spaced = parseServiceAccountEnv(`  ${base64Account(account)}  \n`);
  assert.equal(spaced.project_id, account.project_id);
});

test('parseServiceAccountEnv rejects empty, mangled, wrong-type and incomplete values without echoing the secret', () => {
  const cases = [
    '',
    '   ',
    '{not-json',
    '%%%not-base64-or-json%%%',
    base64Account({ ...validAccount(), type: 'authorized_user' }),
    JSON.stringify(validAccount({ type: 'authorized_user' })),
    JSON.stringify(validAccount({ project_id: '' })),
    JSON.stringify(validAccount({ project_id: undefined })),
    JSON.stringify(validAccount({ client_email: '' })),
    JSON.stringify(validAccount({ client_email: undefined })),
    JSON.stringify(validAccount({ private_key: 'not-a-pem' })),
    JSON.stringify(validAccount({ private_key: '-----BEGIN PRIVATE KEY-----only-begin' })),
    JSON.stringify({ type: 'service_account', project_id: 'p', client_email: 'e@example.com' }),
  ];

  for (const raw of cases) {
    assert.throws(
      () => parseServiceAccountEnv(raw),
      (err) => {
        assert.equal(err.name, 'Error');
        assert.match(err.message, /FIREBASE_SERVICE_ACCOUNT_JSON/);
        if (raw.trim().length > 0) {
          assert.ok(!err.message.includes(raw), 'error must not echo the raw value');
        }
        assert.ok(!err.message.includes('BEGIN PRIVATE KEY'), 'error must not echo key material');
        return true;
      },
      `expected rejection for ${JSON.stringify(raw).slice(0, 60)}`
    );
  }
});

test('module load with no FIREBASE_SERVICE_ACCOUNT_JSON keeps the ADC path and exports status', () => {
  const result = runNode(
    [
      '-e',
      `const c = require(${JSON.stringify(FIREBASE_CONFIG_PATH)});` +
        'if (c.serviceAccountConfigured !== false) process.exit(21);' +
        'if (c.serviceAccountProjectId !== null) process.exit(22);' +
        'console.log("loaded");',
    ],
    minimalEnv()
  );
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /loaded/);
  assert.equal(serviceAccountConfigured, false);
  assert.equal(serviceAccountProjectId, null);
});

test('module load with a valid base64 service account exits 0 and reports the project', () => {
  const account = validAccount();
  const result = runNode(
    [
      '-e',
      `const c = require(${JSON.stringify(FIREBASE_CONFIG_PATH)});` +
        'console.log(JSON.stringify({ configured: c.serviceAccountConfigured, project: c.serviceAccountProjectId }));',
    ],
    minimalEnv({ FIREBASE_SERVICE_ACCOUNT_JSON: base64Account(account) })
  );
  assert.equal(result.status, 0, result.stderr);
  const out = JSON.parse(result.stdout.trim().split('\n').pop());
  assert.deepEqual(out, { configured: true, project: account.project_id });
  assert.ok(!result.stdout.includes('PRIVATE KEY'));
  assert.ok(!result.stderr.includes('PRIVATE KEY'));
});

test('module load with a mangled FIREBASE_SERVICE_ACCOUNT_JSON fails loudly and does not echo the secret', () => {
  const mangled = '{not-json-SECRET-SENTINEL';
  const result = runNode(
    ['-e', `require(${JSON.stringify(FIREBASE_CONFIG_PATH)})`],
    minimalEnv({ FIREBASE_SERVICE_ACCOUNT_JSON: mangled })
  );
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /FIREBASE_SERVICE_ACCOUNT_JSON/);
  assert.ok(!result.stderr.includes('SECRET-SENTINEL'));
  assert.ok(!result.stdout.includes('SECRET-SENTINEL'));
});

test('a configured service account combined with an emulator host variable throws loudly', () => {
  for (const emulatorVar of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) {
    const result = runNode(
      ['-e', `require(${JSON.stringify(FIREBASE_CONFIG_PATH)})`],
      minimalEnv({
        FIREBASE_SERVICE_ACCOUNT_JSON: base64Account(validAccount()),
        [emulatorVar]: '127.0.0.1:9',
      })
    );
    assert.notEqual(result.status, 0, `${emulatorVar} should be rejected with a service account`);
    assert.match(result.stderr, new RegExp(emulatorVar));
    assert.match(result.stderr, /FIREBASE_SERVICE_ACCOUNT_JSON/);
  }
});

test('plain-Node server.js refuses to boot without a credential source', () => {
  const result = runNode(['server.js'], minimalEnv());
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /FIREBASE_SERVICE_ACCOUNT_JSON/);
  assert.match(result.stderr, /FIRESTORE_EMULATOR_HOST/);
  assert.match(result.stderr, /FIREBASE_AUTH_EMULATOR_HOST/);
  assert.ok(!result.stdout.includes('educonnect-api listening'));
});
