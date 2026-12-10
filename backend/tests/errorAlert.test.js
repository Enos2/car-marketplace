// =============================================================
// FILE: backend/tests/errorAlert.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks the server-error alert: counting, the spike rule (10 errors in
//   5 minutes), the one-hour cool-down, that no personal data is kept
//   (query strings and ids are removed), the alert email, and that the error
//   handler sends the alert without changing its response.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const alerts = require('../src/services/errorAlertService');
const emailService = require('../src/services/emailService');
const errorHandler = require('../src/middleware/errorHandler');

const T0 = Date.UTC(2026, 11, 10, 9, 0, 0);
const MIN = 60000;
const fail = (over = {}) => ({ status: 500, method: 'get', path: '/api/vehicles?token=secret', requestId: 'rid-1', ...over });

test('below the limit nothing is sent', () => {
  alerts.reset();
  for (let i = 0; i < 9; i += 1) alerts.record(fail(), T0 + i * 1000);
  assert.equal(alerts.check(T0 + 10000), null);
});

test('the tenth error within five minutes gives one alert with the busiest routes', () => {
  alerts.reset();
  for (let i = 0; i < 6; i += 1) alerts.record(fail({ path: '/api/vehicles' }), T0 + i * 1000);
  for (let i = 0; i < 4; i += 1) alerts.record(fail({ method: 'post', path: '/api/offers' }), T0 + 6000 + i * 1000);
  const a = alerts.check(T0 + 11000);
  assert.equal(a.count, 10);
  assert.deepEqual(a.topPaths[0], { path: 'GET /api/vehicles', count: 6 });
  assert.deepEqual(a.topPaths[1], { path: 'POST /api/offers', count: 4 });
  assert.equal(a.recent.length, 5);
});

test('errors spread over more than five minutes do not make a spike', () => {
  alerts.reset();
  for (let i = 0; i < 12; i += 1) alerts.record(fail(), T0 + i * 1 * MIN);
  assert.equal(alerts.check(T0 + 12 * MIN), null);
});

test('after an alert, the next one waits for the hour to pass', () => {
  alerts.reset();
  for (let i = 0; i < 10; i += 1) alerts.record(fail(), T0 + i);
  assert.ok(alerts.check(T0 + 100));
  for (let i = 0; i < 10; i += 1) alerts.record(fail(), T0 + 30 * MIN + i);
  assert.equal(alerts.check(T0 + 30 * MIN + 100), null);
  for (let i = 0; i < 10; i += 1) alerts.record(fail(), T0 + 61 * MIN + i);
  assert.ok(alerts.check(T0 + 61 * MIN + 100));
});

test('no personal data is kept: query strings are dropped and ids are hidden', () => {
  alerts.reset();
  alerts.record(fail({ path: `/api/vehicles/${'a'.repeat(24)}/seller-contact?email=x@y.com&token=abc` }), T0);
  const snap = alerts.snapshot(T0 + 1000);
  assert.equal(snap.recent[0].path, '/api/vehicles/:id/seller-contact');
  assert.ok(!JSON.stringify(snap).includes('x@y.com'));
  assert.ok(!JSON.stringify(snap).includes('secret'));
});

test('snapshot counts the last 5 minutes, hour and day; memory stays bounded', () => {
  alerts.reset();
  alerts.record(fail(), T0);
  alerts.record(fail(), T0 + 30 * MIN);
  const s = alerts.snapshot(T0 + 31 * MIN);
  assert.deepEqual([s.last5Minutes, s.lastHour, s.last24Hours], [1, 2, 2]);
  for (let i = 0; i < alerts.MAX_KEPT + 50; i += 1) alerts.record(fail(), T0 + 32 * MIN);
  assert.ok(alerts.snapshot(T0 + 33 * MIN).last24Hours <= alerts.MAX_KEPT);
});

test('the alert email lists routes and request ids, and no one’s details', () => {
  alerts.reset();
  for (let i = 0; i < 10; i += 1) alerts.record(fail(), T0 + i);
  const mail = alerts.buildAlertEmail(alerts.check(T0 + 100));
  assert.match(mail.subject, /spiking/);
  assert.match(mail.text, /10 errors in the last 5 minutes/);
  assert.match(mail.text, /GET \/api\/vehicles/);
  assert.match(mail.text, /rid-1/);
  assert.ok(!mail.text.includes('secret'));
});

function callHandler(status = 500) {
  const err = Object.assign(new Error('boom'), { status });
  const req = { id: 'rid-9', method: 'GET', originalUrl: '/api/x?y=1' };
  const res = { status(c) { this.code = c; return this; }, json(b) { this.body = b; } };
  errorHandler(err, req, res, () => {});
  return res;
}

test('error handler: the spike alert is emailed to ALERT_EMAIL and the response is unchanged', async () => {
  alerts.reset();
  const saved = { send: emailService.send, to: process.env.ALERT_EMAIL };
  const sent = [];
  emailService.send = async (m) => { sent.push(m); return { ok: true }; };
  process.env.ALERT_EMAIL = 'owner@example.com';
  try {
    let last;
    for (let i = 0; i < 12; i += 1) last = callHandler(500);
    assert.equal(last.code, 500);
    assert.equal(last.body.requestId, 'rid-9');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, 'owner@example.com');
    assert.match(sent[0].subject, /spiking/);
  } finally {
    emailService.send = saved.send;
    if (saved.to === undefined) delete process.env.ALERT_EMAIL; else process.env.ALERT_EMAIL = saved.to;
    alerts.reset();
  }
});

test('error handler: 4xx errors are not counted, and a broken mailer never breaks the response', async () => {
  alerts.reset();
  const saved = { send: emailService.send, to: process.env.ALERT_EMAIL };
  emailService.send = async () => { throw new Error('smtp down'); };
  process.env.ALERT_EMAIL = 'owner@example.com';
  try {
    for (let i = 0; i < 20; i += 1) assert.equal(callHandler(404).code, 404);
    assert.equal(alerts.snapshot().last5Minutes, 0);
    let last;
    for (let i = 0; i < 12; i += 1) last = callHandler(500);
    assert.equal(last.code, 500);
  } finally {
    emailService.send = saved.send;
    if (saved.to === undefined) delete process.env.ALERT_EMAIL; else process.env.ALERT_EMAIL = saved.to;
    alerts.reset();
  }
});

// =============================================================
// END OF FILE: backend/tests/errorAlert.test.js
// PROJECT: Rotavo Motors
// =============================================================