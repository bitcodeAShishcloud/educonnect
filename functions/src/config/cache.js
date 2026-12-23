'use strict';

// Phase 15 (CACHE-01): lazy, fail-open Valkey/Redis configuration.
//
// Importing this module MUST NOT connect, perform network I/O, or throw:
// Cloud Functions has no REDIS_URL and the app import path stays inert. The
// node-redis client is only created on the first getRedisClient() call when a
// valid REDIS_URL is configured. Every error path is fail-open and any logged
// reason names only the environment variable — never the URL, password or CA.

const DEFAULT_PROJECT_ID = 'educonnect';
const CONNECT_TIMEOUT_MS = 1000;
const MAX_RECONNECT_RETRIES = 3;
const REDIS_ERROR_LOG_INTERVAL_MS = 5000;

function firstNonEmptyString(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
  }
  return null;
}

function projectIdFromServiceAccountEnv(raw) {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return null;
  }
  const trimmed = raw.trim();
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch (_rawJsonError) {
    try {
      parsed = JSON.parse(Buffer.from(trimmed, 'base64').toString('utf8'));
    } catch (_base64Error) {
      return null;
    }
  }
  if (
    parsed &&
    typeof parsed === 'object' &&
    !Array.isArray(parsed) &&
    typeof parsed.project_id === 'string' &&
    parsed.project_id.trim().length > 0
  ) {
    return parsed.project_id.trim();
  }
  return null;
}

function normalizeTlsCa(raw) {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return null;
  }
  return raw.replace(/\\n/g, '\n').trim();
}

// Pure parser: no logging, no client creation, never throws. Returns
// { enabled, url, projectId, tlsCa, reason } where `reason` is safe to log
// (names only REDIS_URL and never echoes the raw value).
function parseCacheConfig(env = process.env) {
  const source = env && typeof env === 'object' ? env : {};
  const projectId =
    firstNonEmptyString(
      source.GOOGLE_CLOUD_PROJECT,
      source.GCLOUD_PROJECT,
      projectIdFromServiceAccountEnv(source.FIREBASE_SERVICE_ACCOUNT_JSON)
    ) || DEFAULT_PROJECT_ID;
  const tlsCa = normalizeTlsCa(source.REDIS_TLS_CA);

  const raw = source.REDIS_URL;
  if (raw === undefined || raw === null) {
    return { enabled: false, url: null, projectId, tlsCa, reason: null };
  }
  if (typeof raw !== 'string') {
    return {
      enabled: false,
      url: null,
      projectId,
      tlsCa,
      reason: 'REDIS_URL must be a string',
    };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { enabled: false, url: null, projectId, tlsCa, reason: null };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch (_urlError) {
    return {
      enabled: false,
      url: null,
      projectId,
      tlsCa,
      reason: 'REDIS_URL is not a valid URL',
    };
  }
  if (parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:') {
    return {
      enabled: false,
      url: null,
      projectId,
      tlsCa,
      reason: 'REDIS_URL must use redis:// or rediss://',
    };
  }
  if (typeof parsed.hostname !== 'string' || parsed.hostname.length === 0) {
    return {
      enabled: false,
      url: null,
      projectId,
      tlsCa,
      reason: 'REDIS_URL is missing a host',
    };
  }

  return { enabled: true, url: trimmed, projectId, tlsCa, reason: null };
}

let cachedConfig = null;
let warnedInvalidConfig = false;
let redisClient = null;
let connectPromise = null;
let closingPromise = null;
let clientEpoch = 0;
let redisClientFactory = null;
let lastRedisErrorLogAt = 0;

function loadCacheConfig() {
  if (cachedConfig) {
    return cachedConfig;
  }
  cachedConfig = parseCacheConfig(process.env);
  if (!cachedConfig.enabled && cachedConfig.reason && !warnedInvalidConfig) {
    warnedInvalidConfig = true;
    // Safe: the reason only names REDIS_URL / scheme / host shape.
    console.warn(`[cache] ${cachedConfig.reason}; caching disabled`);
  }
  return cachedConfig;
}

function getCacheConfig() {
  return loadCacheConfig();
}

function safeErrorSummary(err) {
  return {
    name: err && typeof err.name === 'string' ? err.name : 'Error',
    code:
      err && (typeof err.code === 'string' || typeof err.code === 'number')
        ? err.code
        : null,
  };
}

function attachErrorListener(client) {
  if (!client || typeof client.on !== 'function') {
    return;
  }
  // Attached BEFORE connect(): an unreachable Valkey emits 'error' events
  // during connection/retry; without a listener Node would crash the process.
  client.on('error', (err) => {
    const now = Date.now();
    if (now - lastRedisErrorLogAt >= REDIS_ERROR_LOG_INTERVAL_MS) {
      lastRedisErrorLogAt = now;
      // Log only safe error metadata (never URL/credentials/messages).
      console.warn('[cache] redis client error', safeErrorSummary(err));
    }
  });
}

function buildClientOptions(config) {
  const socket = {
    connectTimeout: CONNECT_TIMEOUT_MS,
    reconnectStrategy: (retries) => {
      if (retries >= MAX_RECONNECT_RETRIES) {
        return new Error('redis reconnect limit reached');
      }
      return Math.min(100 * (retries + 1), 300);
    },
  };
  if (typeof config.url === 'string' && config.url.startsWith('rediss://')) {
    // Verify certificates by default (system CAs), optionally pinning a private
    // CA from REDIS_TLS_CA. Never default to rejectUnauthorized:false.
    socket.tls = true;
    socket.rejectUnauthorized = true;
    if (config.tlsCa) {
      socket.ca = config.tlsCa;
    }
  }
  return {
    url: config.url,
    socket,
    disableOfflineQueue: true,
  };
}

function defaultClientFactory(config) {
  // Lazy require: disabled caching never even loads the redis package.
  const { createClient } = require('redis');
  return createClient(buildClientOptions(config));
}

async function closeClientSafely(client) {
  if (!client) {
    return;
  }
  try {
    if (typeof client.quit === 'function' && client.isOpen !== false) {
      await Promise.resolve(client.quit());
      return;
    }
  } catch (_quitError) {
    // Fall through to disconnect below.
  }
  try {
    if (typeof client.disconnect === 'function') {
      await Promise.resolve(client.disconnect());
    }
  } catch (_disconnectError) {
    // Best-effort shutdown: closeCache must never throw.
  }
}

async function getRedisClient() {
  const config = loadCacheConfig();
  if (!config.enabled) {
    return null;
  }
  if (redisClient) {
    if (redisClient.isOpen === false) {
      redisClient = null;
    } else {
      return redisClient;
    }
  }
  if (connectPromise) {
    return connectPromise;
  }

  const myEpoch = clientEpoch;
  connectPromise = (async () => {
    const factory = redisClientFactory || defaultClientFactory;
    let client = null;
    try {
      client = await Promise.resolve().then(() => factory(config));
      if (!client) {
        throw new Error('redis client factory returned no client');
      }
      attachErrorListener(client);
      if (typeof client.connect === 'function' && client.isOpen !== true) {
        await client.connect();
      }
      if (myEpoch !== clientEpoch) {
        // closeCache()/reset happened while the socket was connecting.
        await closeClientSafely(client);
        return null;
      }
      redisClient = client;
      return client;
    } catch (err) {
      if (client) {
        await closeClientSafely(client);
      }
      throw err;
    } finally {
      connectPromise = null;
    }
  })();

  return connectPromise;
}

async function closeCache() {
  if (closingPromise) {
    return closingPromise;
  }
  closingPromise = (async () => {
    clientEpoch += 1;
    const pending = connectPromise;
    const client = redisClient;
    redisClient = null;
    connectPromise = null;
    let target = client;
    if (!target && pending) {
      try {
        target = await pending;
      } catch (_connectError) {
        target = null;
      }
    }
    await closeClientSafely(target);
  })()
    .catch(() => {})
    .finally(() => {
      closingPromise = null;
    });
  return closingPromise;
}

// Test seam: inject a client factory. Pass null/undefined to restore default.
function __setRedisClientFactory(factory) {
  redisClientFactory = typeof factory === 'function' ? factory : null;
  redisClient = null;
  connectPromise = null;
  clientEpoch += 1;
}

// Test seam: reset config cache, one-time warning flag, lazy client singleton
// and injected factory. Import stays side-effect-free.
function __resetCacheConfigForTests() {
  cachedConfig = null;
  warnedInvalidConfig = false;
  redisClient = null;
  connectPromise = null;
  closingPromise = null;
  clientEpoch += 1;
  redisClientFactory = null;
  lastRedisErrorLogAt = 0;
}

module.exports = {
  parseCacheConfig,
  buildClientOptions,
  getCacheConfig,
  getRedisClient,
  closeCache,
  __setRedisClientFactory,
  __resetCacheConfigForTests,
};
