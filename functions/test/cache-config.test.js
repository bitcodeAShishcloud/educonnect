'use strict';

// Phase 15 (CACHE-01): parseCacheConfig and the lazy, fail-open Redis client
// config. Pure/injected seams only: no real Valkey, network or credential.

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { parseCacheConfig, buildClientOptions, getCacheConfig, getRedisClient, closeCache, __setRedisClientFactory, __resetCacheConfigForTests } = require('../src/config/cache');

const ENV_KEYS = [
  'REDIS_URL',
  'REDIS_TLS_CA',
  'GOOGLE_CLOUD_PROJECT',
  'GCLOUD_PROJECT',
  'FIREBASE_SERVICE_ACCOUNT_JSON',
];

async function withEnv(overrides, fn) {
  const saved = {};
  for (const key of ENV_KEYS) {
    saved[key] = Object.prototype.hasOwnProperty.call(process.env, key)
      ? process.env[key]
      : undefined;
    delete process.env[key];
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (value !== undefined) process.env[key] = value;
  }
  __resetCacheConfigForTests();
  try {
    return await fn();
  } finally {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    __resetCacheConfigForTests();
  }
}

async function captureWarn(fn) {
  const original = console.warn;
  const messages = [];
  console.warn = (...args) => {
    messages.push(args.map((arg) => (typeof arg === 'string' ? arg : JSON.stringify(arg))).join(' '));
  };
  try {
    const result = await fn();
    return { result, messages };
  } finally {
    console.warn = original;
  }
}

test('absent or blank REDIS_URL disables caching silently', async () => {
  for (const value of [undefined, '', '   ']) {
    await withEnv({ REDIS_URL: value }, async () => {
      const { result, messages } = await captureWarn(() => getCacheConfig());
      assert.equal(result.enabled, false);
      assert.equal(result.url, null);
      assert.equal(result.reason, null);
      assert.deepEqual(messages, []);
    });
  }
});

test('parseCacheConfig accepts redis/rediss and rejects invalid values safely', () => {
  const good = parseCacheConfig({ REDIS_URL: ' rediss://default:pw@cache.example.test:6380 ' });
  assert.equal(good.enabled, true);
  assert.equal(good.url, 'rediss://default:pw@cache.example.test:6380');
  assert.equal(good.projectId, 'educonnect');

  const local = parseCacheConfig({ REDIS_URL: 'redis://127.0.0.1:6379' });
  assert.equal(local.enabled, true);

  for (const raw of [
    'not a url',
    'http://user:sup3rsecret@cache.example.test:6379',
    'rediss://user:sup3rsecret@:6380',
    'ftp://cache.example.test',
    42,
  ]) {
    const config = parseCacheConfig({ REDIS_URL: raw });
    assert.equal(config.enabled, false);
    assert.equal(config.url, null);
    assert.ok(typeof config.reason === 'string' && config.reason.length > 0);
    assert.ok(config.reason.includes('REDIS_URL') || config.reason.includes('host'));
    assert.ok(!JSON.stringify(config).includes('sup3rsecret'));
  }
});

test('an invalid REDIS_URL warns once without echoing the URL or password', async () => {
  await withEnv(
    { REDIS_URL: 'http://user:sup3rsecret@cache.example.test:6379' },
    async () => {
      const { result, messages } = await captureWarn(() => {
        const first = getCacheConfig();
        const second = getCacheConfig();
        return { first, second };
      });
      assert.equal(result.first.enabled, false);
      assert.equal(result.second.enabled, false);
      assert.equal(messages.length, 1);
      assert.ok(messages[0].includes('REDIS_URL'));
      assert.ok(!messages[0].includes('sup3rsecret'));
      assert.ok(!messages[0].includes('cache.example.test'));
    }
  );
});

test('projectId resolves env vars, service-account project_id (raw/base64) and fallback', () => {
  const base = { REDIS_URL: 'redis://localhost:6379' };
  assert.equal(
    parseCacheConfig({ ...base, GOOGLE_CLOUD_PROJECT: 'proj-a' }).projectId,
    'proj-a'
  );
  assert.equal(
    parseCacheConfig({ ...base, GCLOUD_PROJECT: 'proj-b' }).projectId,
    'proj-b'
  );
  const sa = { project_id: 'proj-sa' };
  assert.equal(
    parseCacheConfig({ ...base, FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa) }).projectId,
    'proj-sa'
  );
  assert.equal(
    parseCacheConfig({
      ...base,
      FIREBASE_SERVICE_ACCOUNT_JSON: Buffer.from(JSON.stringify(sa)).toString('base64'),
    }).projectId,
    'proj-sa'
  );
  assert.equal(parseCacheConfig(base).projectId, 'educonnect');
});

test('REDIS_TLS_CA unescapes literal newlines into PEM text', () => {
  const config = parseCacheConfig({
    REDIS_URL: 'rediss://cache.example.test:6380',
    REDIS_TLS_CA: '-----BEGIN CERTIFICATE-----\\nabc\\n-----END CERTIFICATE-----',
  });
  assert.equal(
    config.tlsCa,
    '-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----'
  );
});

test('rediss verifies TLS by default and pins REDIS_TLS_CA when supplied', () => {
  const secure = buildClientOptions({
    url: 'rediss://cache.example.test:6380',
    tlsCa: 'CA-PEM',
  });
  assert.equal(secure.url, 'rediss://cache.example.test:6380');
  assert.equal(secure.socket.tls, true);
  assert.equal(secure.socket.rejectUnauthorized, true);
  assert.equal(secure.socket.ca, 'CA-PEM');
  assert.equal(secure.socket.connectTimeout, 1000);
  assert.equal(secure.disableOfflineQueue, true);
  const strategy = secure.socket.reconnectStrategy;
  assert.equal(strategy(0), 100);
  assert.equal(strategy(1), 200);
  assert.equal(strategy(2), 300);
  assert.ok(strategy(3) instanceof Error);

  const noCa = buildClientOptions({ url: 'rediss://cache.example.test:6380' });
  assert.equal(noCa.socket.tls, true);
  assert.equal(noCa.socket.rejectUnauthorized, true);
  assert.equal(Object.prototype.hasOwnProperty.call(noCa.socket, 'ca'), false);

  const local = buildClientOptions({ url: 'redis://127.0.0.1:6379' });
  assert.equal(local.socket.tls, undefined);
  assert.equal(local.socket.rejectUnauthorized, undefined);
});

test('disabled config never calls the client factory or connects', async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    let calls = 0;
    __setRedisClientFactory(() => {
      calls += 1;
      throw new Error('factory must not be called');
    });
    assert.equal(await getRedisClient(), null);
    assert.equal(calls, 0);
    await closeCache();
    assert.equal(calls, 0);
  });
});

test('client is lazy, attaches the error listener before connect, and closes idempotently', async () => {
  await withEnv({ REDIS_URL: 'rediss://cache.example.test:6380' }, async () => {
    const events = [];
    let instances = 0;
    class FakeClient extends EventEmitter {
      constructor() {
        super();
        this.isOpen = false;
      }
      on(event, handler) {
        events.push(`on:${event}`);
        return super.on(event, handler);
      }
      async connect() {
        events.push('connect');
        this.isOpen = true;
      }
      async quit() {
        events.push('quit');
        this.isOpen = false;
      }
      async disconnect() {
        events.push('disconnect');
      }
    }
    let instance;
    __setRedisClientFactory(() => {
      instances += 1;
      instance = new FakeClient();
      return instance;
    });
    assert.equal(instances, 0, 'factory is not called at module import/reset');

    const first = await getRedisClient();
    const second = await getRedisClient();
    assert.equal(first, instance);
    assert.equal(second, instance);
    assert.equal(instances, 1);
    assert.deepEqual(events, ['on:error', 'connect']);

    await closeCache();
    await closeCache();
    assert.deepEqual(events, ['on:error', 'connect', 'quit']);
  });
});

test('closeCache falls back to disconnect when quit fails and never throws', async () => {
  await withEnv({ REDIS_URL: 'redis://127.0.0.1:6379' }, async () => {
    const events = [];
    class FakeClient extends EventEmitter {
      constructor() {
        super();
        this.isOpen = true;
      }
      async connect() {
        events.push('connect');
      }
      async quit() {
        events.push('quit');
        throw new Error('quit failed');
      }
      async disconnect() {
        events.push('disconnect');
      }
    }
    __setRedisClientFactory(() => new FakeClient());
    await getRedisClient();
    await closeCache();
    assert.deepEqual(events, ['quit', 'disconnect']);
  });
});

test('a client error event is absorbed and logged without the raw message', async () => {
  await withEnv({ REDIS_URL: 'redis://127.0.0.1:6379' }, async () => {
    class FakeClient extends EventEmitter {
      constructor() {
        super();
        this.isOpen = false;
      }
      async connect() {
        this.isOpen = true;
      }
      async quit() {
        this.isOpen = false;
      }
    }
    __setRedisClientFactory(() => new FakeClient());
    const client = await getRedisClient();
    const { messages } = await captureWarn(async () => {
      client.emit('error', new Error('sup3rsecret connection details'));
      client.emit('error', new Error('second'));
    });
    assert.equal(messages.length, 1, 'error logs are throttled');
    assert.ok(messages[0].includes('redis client error'));
    assert.ok(!messages[0].includes('sup3rsecret'));
    await closeCache();
  });
});
