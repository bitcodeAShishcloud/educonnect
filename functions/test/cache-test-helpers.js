'use strict';

// Shared fakes for Phase 15 cache route/invalidation/adversarial tests.
// Everything is in-memory and injected: no emulator, Valkey, FCM, network or
// credentials are involved.

const express = require('express');
const { Timestamp, FieldValue } = require('firebase-admin/firestore');
const { ApiError, requireRole, authorizePrivileged, errorHandler, __setCallerProfileReader, __resetCallerProfileReader } = require('../src/middleware');
const { createAdminRouter } = require('../src/routes/adminRoutes');
const { createTeacherRouter } = require('../src/routes/teacherRoutes');
const { createStudentRouter } = require('../src/routes/studentRoutes');
const { createAuthRouter } = require('../src/routes/authRoutes');
const cacheService = require('../src/services/cacheService');
const firestoreService = require('../src/services/firestoreService');
const examService = require('../src/services/examService');
const meetingService = require('../src/services/meetingService');
const { __resetCacheConfigForTests } = require('../src/config/cache');

const PROJECT_ID = 'proj-test';
const CACHE_ENV_KEYS = [
  'REDIS_URL',
  'REDIS_TLS_CA',
  'GOOGLE_CLOUD_PROJECT',
  'GCLOUD_PROJECT',
  'FIREBASE_SERVICE_ACCOUNT_JSON',
];

function cloneData(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(cloneData);
  if (typeof value.toMillis === 'function' && typeof value.seconds === 'number') {
    return value;
  }
  return { ...value };
}

function materialize(value) {
  const out = {};
  for (const [key, field] of Object.entries(value ?? {})) {
    if (field && field.constructor && field.constructor.name === 'ServerTimestampTransform') {
      out[key] = Timestamp.now();
    } else if (field instanceof FieldValue || (field && field._methodName)) {
      out[key] = field;
    } else {
      out[key] = cloneData(field);
    }
  }
  return out;
}

function matchesFilter(value, op, operand) {
  switch (op) {
    case '==':
      return value === operand;
    case '!=':
      return value !== operand;
    case '<':
      return value < operand;
    case '<=':
      return value <= operand;
    case '>':
      return value > operand;
    case '>=':
      return value >= operand;
    case 'in':
      return Array.isArray(operand) && operand.includes(value);
    case 'not-in':
      return Array.isArray(operand) && !operand.includes(value);
    case 'array-contains':
      return Array.isArray(value) && value.includes(operand);
    case 'array-contains-any':
      return Array.isArray(value) && Array.isArray(operand) && operand.some((item) => value.includes(item));
    default:
      throw new Error(`unsupported fake query operator ${op}`);
  }
}

function compareValues(a, b) {
  const am = a && typeof a.toMillis === 'function' ? a.toMillis() : a;
  const bm = b && typeof b.toMillis === 'function' ? b.toMillis() : b;
  if (am === bm) return 0;
  if (am === undefined || am === null) return -1;
  if (bm === undefined || bm === null) return 1;
  return am < bm ? -1 : 1;
}

// Minimal in-memory Firestore double with query/transaction/doc support.
// `reads` counts every document/query snapshot read so cache-hit assertions
// can prove the loader did not touch Firestore again.
function makeFakeFirestore(initial = {}) {
  const store = {};
  for (const [name, docs] of Object.entries(initial)) {
    store[name] = new Map();
    for (const [id, data] of Object.entries(docs ?? {})) {
      store[name].set(id, materialize(data));
    }
  }
  const calls = [];
  let reads = 0;
  let autoId = 0;

  function collectionMap(name) {
    if (!store[name]) store[name] = new Map();
    return store[name];
  }

  function snapshot(name, id) {
    reads += 1;
    calls.push({ kind: 'doc-get', name, id });
    const data = collectionMap(name).get(id);
    return {
      id,
      exists: data !== undefined,
      data: () => (data === undefined ? undefined : cloneData(data)),
      ref: docRef(name, id),
    };
  }

  function docRef(name, id) {
    const docId = id === undefined || id === null ? `${name}-auto-${++autoId}` : id;
    return {
      __kind: 'doc',
      __name: name,
      __id: docId,
      id: docId,
      async get() {
        return snapshot(name, docId);
      },
      async set(data) {
        calls.push({ kind: 'doc-set', name, id: docId });
        collectionMap(name).set(docId, materialize(data));
      },
      async update(patch) {
        calls.push({ kind: 'doc-update', name, id: docId });
        const existing = collectionMap(name).get(docId);
        if (existing === undefined) throw new Error(`missing document ${name}/${docId}`);
        collectionMap(name).set(docId, { ...existing, ...materialize(patch) });
      },
      async delete() {
        calls.push({ kind: 'doc-delete', name, id: docId });
        collectionMap(name).delete(docId);
      },
      collection(sub) {
        return makeSubCollection(name, docId, sub);
      },
    };
  }

  function makeSubCollection(parent, parentId, sub) {
    // Not used by Phase 15 paths; keep a minimal surface so accidental use
    // fails loudly instead of silently returning nothing.
    throw new Error(`subcollection ${parent}/${parentId}/${sub} is unsupported`);
  }

  function runQuery(name, state) {
    reads += 1;
    calls.push({ kind: 'query-get', name, filters: state.filters, limit: state.limit });
    let rows = [...collectionMap(name).entries()].map(([id, data]) => ({
      id,
      data: cloneData(data),
    }));
    for (const filter of state.filters) {
      rows = rows.filter((row) => matchesFilter(row.data[filter.field], filter.op, filter.value));
    }
    if (state.orderBy.length > 0) {
      rows.sort((a, b) => {
        for (const order of state.orderBy) {
          const cmp = compareValues(a.data[order.field], b.data[order.field]);
          if (cmp !== 0) return order.direction === 'desc' ? -cmp : cmp;
        }
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      });
    }
    if (state.startAfter) {
      const { values, docId } = state.startAfter;
      const index = rows.findIndex((row) => {
        if (docId !== undefined && row.id === docId) return true;
        if (values && values.length > 0) {
          const cmp = compareValues(row.data[values[0].field], values[0].value);
          return values[0].direction === 'desc' ? cmp < 0 : cmp > 0;
        }
        return false;
      });
      if (index >= 0) {
        rows = rows.slice(index + (docId !== undefined ? 1 : 0));
      }
    }
    if (Number.isFinite(state.limit) && state.limit >= 0) {
      rows = rows.slice(0, state.limit);
    }
    const docs = rows.map((row) => ({
      id: row.id,
      ref: docRef(name, row.id),
      data: () => cloneData(row.data),
    }));
    return { docs, empty: docs.length === 0, size: docs.length };
  }

  function query(name, state) {
    const q = {
      __kind: 'query',
      __name: name,
      __state: state,
      where(field, op, value) {
        return query(name, {
          ...state,
          filters: [...state.filters, { field, op, value }],
        });
      },
      orderBy(field, direction = 'asc') {
        return query(name, {
          ...state,
          orderBy: [...state.orderBy, { field, direction }],
        });
      },
      limit(n) {
        return query(name, { ...state, limit: n });
      },
      startAfter(...values) {
        const startAfter = { values: undefined, docId: undefined };
        if (values.length === 1 && typeof values[0] === 'string') {
          startAfter.docId = values[0];
        } else if (values.length === 1) {
          startAfter.values = [{ field: state.orderBy[0]?.field ?? 'value', value: values[0], direction: state.orderBy[0]?.direction ?? 'asc' }];
        } else if (values.length === 2) {
          startAfter.values = [{ field: state.orderBy[0]?.field ?? 'value', value: values[0], direction: state.orderBy[0]?.direction ?? 'asc' }];
          startAfter.docId = values[1];
        }
        return query(name, { ...state, startAfter });
      },
      async get() {
        return runQuery(name, state);
      },
      count() {
        return {
          async get() {
            const snap = runQuery(name, state);
            return { data: () => ({ count: snap.size }) };
          },
        };
      },
    };
    return q;
  }

  function collection(name) {
    const base = query(name, { filters: [], orderBy: [], limit: Infinity, startAfter: null });
    return {
      ...base,
      doc(id) {
        return docRef(name, id);
      },
      count() {
        return base.count();
      },
    };
  }

  async function runTransaction(fn) {
    calls.push({ kind: 'runTransaction' });
    const pending = [];
    const tx = {
      async get(target) {
        if (target && target.__kind === 'doc') {
          return snapshot(target.__name, target.__id);
        }
        if (target && target.__kind === 'query') {
          return runQuery(target.__name, target.__state);
        }
        throw new Error('unsupported transaction.get target');
      },
      set(ref, data) {
        pending.push(() => collectionMap(ref.__name).set(ref.__id, materialize(data)));
      },
      update(ref, patch) {
        pending.push(() => {
          const existing = collectionMap(ref.__name).get(ref.__id);
          if (existing === undefined) throw new Error(`missing document ${ref.__name}/${ref.__id}`);
          collectionMap(ref.__name).set(ref.__id, { ...existing, ...materialize(patch) });
        });
      },
      delete(ref) {
        pending.push(() => collectionMap(ref.__name).delete(ref.__id));
      },
    };
    const result = await fn(tx);
    for (const commit of pending) commit();
    return result;
  }

  return {
    collection,
    runTransaction,
    calls,
    store,
    get reads() {
      return reads;
    },
    resetReadCount() {
      reads = 0;
    },
    getDoc(name, id) {
      const map = store[name];
      return map && map.has(id) ? map.get(id) : undefined;
    },
  };
}

function makeFakeRedis(overrides = {}) {
  const store = new Map();
  const ops = [];
  const base = {
    store,
    ops,
    async get(key) {
      ops.push({ op: 'get', key });
      return store.has(key) ? store.get(key) : null;
    },
    async set(key, value, options) {
      ops.push({ op: 'set', key, value, options });
      store.set(key, value);
      return 'OK';
    },
    async del(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      ops.push({ op: 'del', keys: list });
      let removed = 0;
      for (const key of list) {
        if (store.delete(key)) removed += 1;
      }
      return removed;
    },
    async quit() {},
    async disconnect() {},
  };
  return { ...base, ...overrides };
}

function saveCacheEnv() {
  const saved = {};
  for (const key of CACHE_ENV_KEYS) {
    saved[key] = Object.prototype.hasOwnProperty.call(process.env, key)
      ? process.env[key]
      : undefined;
    delete process.env[key];
  }
  return saved;
}

function restoreCacheEnv(saved) {
  for (const key of CACHE_ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
}

async function withCache(redis, fn) {
  const saved = saveCacheEnv();
  process.env.GOOGLE_CLOUD_PROJECT = PROJECT_ID;
  __resetCacheConfigForTests();
  cacheService.__resetCacheForTests();
  if (redis) {
    cacheService.__setCacheClientProvider(redis);
  }
  try {
    return await fn();
  } finally {
    restoreCacheEnv(saved);
    cacheService.__resetCacheForTests();
    __resetCacheConfigForTests();
  }
}

async function withDisabledCache(fn) {
  const saved = saveCacheEnv();
  __resetCacheConfigForTests();
  cacheService.__resetCacheForTests();
  try {
    return await fn();
  } finally {
    restoreCacheEnv(saved);
    cacheService.__resetCacheForTests();
    __resetCacheConfigForTests();
  }
}

function installFirestore(fake) {
  examService.__setFirestoreProvider(() => fake);
  meetingService.__setFirestoreProvider(() => fake);
  firestoreService.__setFirestoreProvider(() => fake);
}

function resetFirestoreProviders() {
  examService.__resetProviders();
  meetingService.__resetProviders();
  firestoreService.__resetFirestoreProvider();
}

const DEFAULT_USERS = {
  'student-token': { uid: 'student-1', role: 'student' },
  'student2-token': { uid: 'student-2', role: 'student' },
  'teacher-token': { uid: 'teacher-1', role: 'teacher' },
  'teacher2-token': { uid: 'teacher-2', role: 'teacher' },
  'admin-token': { uid: 'admin-1', role: 'admin' },
};

const DEFAULT_PROFILES = {
  'student-1': { role: 'student', email: 'student-1@example.test', permissions: {} },
  'student-2': { role: 'student', email: 'student-2@example.test', permissions: {} },
  'teacher-1': { role: 'teacher', email: 'teacher-1@example.test', permissions: { scheduleClasses: true, createExams: true } },
  'teacher-2': { role: 'teacher', email: 'teacher-2@example.test', permissions: { scheduleClasses: true, createExams: true } },
  'admin-1': { role: 'admin', email: 'admin-1@example.test', permissions: {} },
};

async function startApp(options = {}) {
  const profiles = {
    ...Object.fromEntries(Object.entries(DEFAULT_PROFILES).map(([uid, profile]) => [uid, { ...profile, permissions: { ...profile.permissions } }])),
    ...(options.profiles ?? {}),
  };
  __setCallerProfileReader(async (uid) => profiles[uid] ?? null);
  const users = { ...DEFAULT_USERS, ...(options.users ?? {}) };

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const match = /^Bearer\s+(\S+)$/i.exec(req.get('Authorization') || '');
    if (!match) {
      return next(new ApiError('UNAUTHENTICATED', 401, 'Missing or malformed Bearer token'));
    }
    const user = users[match[1]];
    if (!user) {
      return next(new ApiError('UNAUTHENTICATED', 401, 'Invalid token'));
    }
    req.user = { ...user };
    return next();
  });
  app.use(createAuthRouter());
  app.use('/admin', requireRole(['admin']), authorizePrivileged, createAdminRouter());
  app.use('/teacher', requireRole(['teacher', 'admin']), authorizePrivileged, createTeacherRouter());
  app.use('/student', requireRole(['student']), createStudentRouter());
  app.use(errorHandler);

  const server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    profiles,
    users,
    async close() {
      __resetCallerProfileReader();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

async function withApp(options, fn) {
  if (typeof options === 'function') {
    fn = options;
    options = {};
  }
  const ctx = await startApp(options);
  try {
    return await fn(ctx);
  } finally {
    await ctx.close();
  }
}

async function api(base, method, path, { token, body, headers = {} } = {}) {
  const finalHeaders = { ...headers };
  if (token) finalHeaders.Authorization = `Bearer ${token}`;
  if (body !== undefined) finalHeaders['Content-Type'] = 'application/json';
  const res = await fetch(`${base}${path}`, {
    method,
    headers: finalHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let parsed = null;
  const text = await res.text();
  if (text.length > 0) {
    try {
      parsed = JSON.parse(text);
    } catch (_err) {
      parsed = text;
    }
  }
  return { status: res.status, body: parsed };
}

module.exports = {
  PROJECT_ID,
  makeFakeFirestore,
  makeFakeRedis,
  withCache,
  withDisabledCache,
  installFirestore,
  resetFirestoreProviders,
  startApp,
  withApp,
  api,
};
