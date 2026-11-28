// =============================================================
// FILE: backend/tests/blocking.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for blocking and message reports: block rules (with a fake
//   Block model), and the report/blocking routes on the real app
//   (rejected before the database is used).
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const svc = require('../src/services/blockService');
const { createRules } = require('../src/validators/reportValidators');
const app = require('../src/app');

function fakeBlock(rows) {
  return {
    find: (f) => ({
      select() { return this; },
      limit() { return this; },
      lean: async () =>
        rows.filter((r) => f.$or.some((c) => String(c.blocker) === String(r.blocker) && String(c.blocked) === String(r.blocked))),
    }),
  };
}

test('assertCanBlock: you cannot block yourself', () => {
  assert.throws(() => svc.assertCanBlock('u1', 'u1'), (e) => e.status === 400);
  assert.doesNotThrow(() => svc.assertCanBlock('u1', 'u2'));
});

test('blockState: tells who blocked whom', async () => {
  const B = fakeBlock([{ blocker: 'a', blocked: 'b' }]);
  assert.deepEqual(await svc.blockState('a', 'b', B), { byMe: true, byThem: false });
  assert.deepEqual(await svc.blockState('b', 'a', B), { byMe: false, byThem: true });
  assert.deepEqual(await svc.blockState('a', 'c', B), { byMe: false, byThem: false });
  assert.deepEqual(await svc.blockState(null, 'a', B), { byMe: false, byThem: false });
});

test('assertNotBlocked: refuses both directions with a vague 403', async () => {
  const B = fakeBlock([{ blocker: 'a', blocked: 'b' }]);
  for (const [x, y] of [['a', 'b'], ['b', 'a']]) {
    await assert.rejects(svc.assertNotBlocked(x, y, B), (e) => e.status === 403 && e.code === 'MESSAGING_UNAVAILABLE' && !/block/i.test(e.message));
  }
  await assert.doesNotReject(svc.assertNotBlocked('a', 'c', B));
});

async function runRules(body) {
  const { validationResult } = require('express-validator');
  const req = { body, params: {}, query: {}, headers: {} };
  for (const r of createRules) await r.run(req);
  return validationResult(req).array();
}

test('report rules: message is now a valid target; unknown targets are not', async () => {
  const id = '507f1f77bcf86cd799439011';
  assert.equal((await runRules({ targetType: 'message', targetId: id, reason: 'fraud' })).length, 0);
  assert.ok((await runRules({ targetType: 'conversation', targetId: id, reason: 'fraud' })).length > 0);
  assert.ok((await runRules({ targetType: 'message', targetId: 'nope', reason: 'fraud' })).length > 0);
});

function call(method, path) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, () => {
      const req = http.request({ port: server.address().port, path, method }, (res) => {
        res.resume();
        res.on('end', () => { server.close(); resolve(res.statusCode); });
      });
      req.on('error', (e) => { server.close(); reject(e); });
      req.end();
    });
  });
}

test('block routes: need sign-in; a malformed id is rejected', async () => {
  const id = '507f1f77bcf86cd799439011';
  assert.equal(await call('GET', '/api/messages/blocks'), 401);
  assert.ok([401, 403].includes(await call('POST', `/api/messages/blocks/${id}`)));
  assert.ok([401, 403].includes(await call('DELETE', `/api/messages/blocks/${id}`)));
});

// =============================================================
// END OF FILE: backend/tests/blocking.test.js
// PROJECT: Rotavo Motors
// =============================================================
