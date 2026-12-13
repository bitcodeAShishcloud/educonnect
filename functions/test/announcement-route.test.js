'use strict';

// Announcement read routes (Phase 10, plan 10-01 task 3). A local Express app
// with the same requireRole(['admin']) mount as app.js and a purpose-built fake
// Firestore: no emulator, network or credential is involved. The teacher-token
// case proves the mount-time guard, not a handler check.

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { ApiError, requireRole, errorHandler } = require('../src/middleware');
const { createAdminRouter } = require('../src/routes/adminRoutes');
const {
  __setFirestoreProvider,
  __resetProviders,
} = require('../src/services/announcementService');

function routeFake({ users = {}, announcements = {} } = {}) {
  const source = (name) => (name === 'users' ? users : announcements);
  function matching(name, filters) {
    return Object.entries(source(name))
      .filter(([, data]) => filters.every((filter) => {
        if (filter.op === 'in') return filter.value.includes(data[filter.field]);
        return data[filter.field] === filter.value;
      }))
      .map(([id, data]) => ({ id, data: () => ({ ...data }) }));
  }
  return {
    collection(name) {
      const state = { filters: [] };
      const query = {
        where(field, op, value) {
          state.filters.push({ field, op, value });
          return query;
        },
        orderBy() {
          return query;
        },
        startAfter() {
          return query;
        },
        limit() {
          return query;
        },
        count() {
          return {
            async get() {
              return { data: () => ({ count: matching(name, state.filters).length }) };
            },
          };
        },
        async get() {
          return { docs: matching(name, state.filters) };
        },
        doc(id) {
          return {
            async get() {
              const data = source(name)[id];
              return { exists: data !== undefined, data: () => data };
            },
          };
        },
      };
      return query;
    },
  };
}

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const token = /^Bearer\s+(\S+)$/i.exec(req.get('Authorization') || '')?.[1];
    if (!token) return next(new ApiError('UNAUTHENTICATED', 401, 'Missing token'));
    req.user = { uid: 'admin-1', role: token === 'admin-token' ? 'admin' : 'teacher' };
    return next();
  });
  app.use('/admin', requireRole(['admin']), createAdminRouter());
  app.use(errorHandler);
  return app;
}

async function withServer(fn) {
  const server = await new Promise((resolve) => {
    const instance = makeApp().listen(0, '127.0.0.1', () => resolve(instance));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function request(base, path, token) {
  return fetch(`${base}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

test('a teacher token never reaches the announcement read routes', async () => {
  __setFirestoreProvider(() =>
    routeFake({ users: { s1: { role: 'student' } }, announcements: {} })
  );
  try {
    await withServer(async (base) => {
      for (const path of ['/admin/announcements/estimate?audience=all', '/admin/announcements']) {
        assert.equal((await request(base, path, 'teacher-token')).status, 403, path);
      }
    });
  } finally {
    __resetProviders();
  }
});

test('an admin reads the server estimate and an empty history page', async () => {
  __setFirestoreProvider(() =>
    routeFake({
      users: {
        s1: { role: 'student' },
        s2: { role: 'student' },
        t1: { role: 'teacher' },
        a1: { role: 'admin' },
      },
      announcements: {},
    })
  );
  try {
    await withServer(async (base) => {
      const estimate = await request(base, '/admin/announcements/estimate?audience=all', 'admin-token');
      assert.equal(estimate.status, 200);
      assert.deepEqual(await estimate.json(), { recipient_count: 3 });

      const history = await request(base, '/admin/announcements', 'admin-token');
      assert.equal(history.status, 200);
      assert.deepEqual(await history.json(), {
        announcements: [],
        has_more: false,
        next_cursor: null,
      });
    });
  } finally {
    __resetProviders();
  }
});
