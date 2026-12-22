'use strict';

// 13-01 Task 3: the additive error-details envelope.
// Real Express + errorHandler over a loopback socket; no Firebase, no network.

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const { ApiError, errorHandler } = require('../src/middleware');

function makeApp() {
  const app = express();
  app.get('/no-details', (_req, _res, next) => next(new ApiError('X', 409, 'conflict')));
  app.get('/with-details', (_req, _res, next) =>
    next(new ApiError('USER_EXISTS', 409, 'exists', { uid: 'u1' }))
  );
  app.get('/plain-error', (_req, _res, next) => {
    const err = new Error('boom');
    err.details = { uid: 'leak' };
    return next(err);
  });
  app.get('/hostile-details', (_req, _res, next) =>
    next(
      new ApiError('X', 409, 'msg', { code: 'SPOOF', message: 'spoof', status: 200 })
    )
  );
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

test('an ApiError without details keeps the exact legacy envelope', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/no-details`);
    assert.equal(res.status, 409);
    assert.deepEqual(await res.json(), { error: { code: 'X', message: 'conflict' } });
  });
});

test('an ApiError with details serializes them under error.details', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/with-details`);
    assert.equal(res.status, 409);
    assert.deepEqual(await res.json(), {
      error: { code: 'USER_EXISTS', message: 'exists', details: { uid: 'u1' } },
    });
  });
});

test('a plain Error never exposes a details property', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/plain-error`);
    assert.equal(res.status, 500);
    assert.deepEqual(await res.json(), {
      error: { code: 'INTERNAL', message: 'Internal server error' },
    });
  });
});

test('details cannot override code, message or status', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/hostile-details`);
    assert.equal(res.status, 409);
    assert.deepEqual(await res.json(), {
      error: {
        code: 'X',
        message: 'msg',
        details: { code: 'SPOOF', message: 'spoof', status: 200 },
      },
    });
  });
});
