// =============================================================
// FILE: backend/tests/messaging.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for buyer/seller messaging: the content and participation
//   rules, scam-wording detection, and the routes on the real app
//   (everything that is rejected before the database is used).
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const svc = require('../src/services/messageService');
const { hasScamWording } = require('../src/services/listingRiskService');
const { _internal } = require('../src/controllers/messageController');
const app = require('../src/app');

test('cleanBody: trims, strips control characters, keeps normal text and newlines', () => {
  assert.equal(svc.cleanBody('  hello\u0000 there \u0007'), 'hello there');
  assert.equal(svc.cleanBody('line1\nline2'), 'line1\nline2');
});

test('cleanBody: refuses empty, whitespace-only, non-string and over-long text', () => {
  for (const bad of ['', '   ', '\u0000\u0001', undefined, null, 42, { $ne: 1 }, ['a']]) {
    assert.throws(() => svc.cleanBody(bad), (e) => e.status === 400);
  }
  assert.equal(svc.cleanBody('a'.repeat(svc.MAX_BODY)).length, svc.MAX_BODY);
  assert.throws(() => svc.cleanBody('a'.repeat(svc.MAX_BODY + 1)), (e) => e.status === 400);
});

test('roleIn: buyer, seller, strangers and missing ids', () => {
  const inq = { seller: 's1', buyer: 'b1' };
  assert.equal(svc.roleIn(inq, 's1'), 'seller');
  assert.equal(svc.roleIn(inq, 'b1'), 'buyer');
  assert.equal(svc.roleIn(inq, 'x'), null);
  assert.equal(svc.roleIn(inq, null), null);
  assert.equal(svc.roleIn({ seller: 's1', buyer: null }, undefined), null);
});

test('assertParticipant: a stranger gets 404, not 403 (existence is not revealed)', () => {
  assert.throws(() => svc.assertParticipant({ seller: 's1', buyer: 'b1' }, 'x'), (e) => e.status === 404);
  assert.equal(svc.assertParticipant({ seller: 's1', buyer: 'b1' }, 'b1'), 'buyer');
});

test('assertCanPost: guest enquiries and closed conversations are read-only', () => {
  assert.throws(() => svc.assertCanPost({ buyer: null, status: 'new' }), (e) => e.status === 409 && e.code === 'GUEST_ENQUIRY');
  assert.throws(() => svc.assertCanPost({ buyer: 'b1', status: 'closed' }), (e) => e.status === 409 && e.code === 'CONVERSATION_CLOSED');
  for (const status of ['new', 'contacted', 'in-progress']) {
    assert.doesNotThrow(() => svc.assertCanPost({ buyer: 'b1', status }));
  }
});

test('counterpartOf swaps the sides', () => {
  assert.equal(svc.counterpartOf('seller'), 'buyer');
  assert.equal(svc.counterpartOf('buyer'), 'seller');
});

test('hasScamWording: catches advance-payment wording, not normal talk', () => {
  assert.equal(hasScamWording('Please pay a deposit first via Western Union'), true);
  assert.equal(hasScamWording("I'm currently abroad, my shipping agent will collect it"), true);
  assert.equal(hasScamWording('Is the car still available? Can I view it on Saturday?'), false);
  assert.equal(hasScamWording(undefined), false);
});

test('shapeMessage: warning shows only to the receiver, never the sender; no ids leak', () => {
  const m = { _id: 'm1', sender: 'b1', senderRole: 'buyer', body: 'hi', createdAt: new Date(0), readAt: null, flaggedScam: true };
  const asSender = _internal.shapeMessage(m, 'b1');
  const asReceiver = _internal.shapeMessage(m, 's1');
  assert.equal(asSender.warning, null);
  assert.equal(asSender.mine, true);
  assert.equal(asReceiver.warning, 'scam');
  assert.equal(asReceiver.mine, false);
  assert.equal(Object.prototype.hasOwnProperty.call(asReceiver, 'sender'), false);
});

test('vehicleLabel: joins year, make, model', () => {
  assert.equal(_internal.vehicleLabel({ year: 2018, make: 'Toyota', model: 'Axio' }), '2018 Toyota Axio');
  assert.equal(_internal.vehicleLabel(null), '');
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

test('messaging routes: signed-out users are refused before anything else', async () => {
  const id = '507f1f77bcf86cd799439011';
  assert.equal(await call('GET', '/api/messages/threads'), 401);
  assert.equal(await call('GET', '/api/messages/unread-count'), 401);
  assert.equal(await call('GET', `/api/messages/threads/${id}`), 401);
  assert.ok([401, 403].includes(await call('POST', `/api/messages/threads/${id}`)));
});

// =============================================================
// END OF FILE: backend/tests/messaging.test.js
// PROJECT: Rotavo Motors
// =============================================================
