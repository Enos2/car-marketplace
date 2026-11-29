// =============================================================
// FILE: backend/tests/saleAnalyticsPrefs.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for three features, without a database:
//     - reserved / sold workflow rules
//     - admin analytics helpers
//     - notification preferences (what can be switched off)
//   plus the routes on the real app.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const sale = require('../src/services/saleStatusService');
const an = require('../src/services/analyticsService');
const prefs = require('../src/services/notificationPrefsService');
const Notification = require('../src/models/Notification');
const app = require('../src/app');

// ---------- sale status ---------------------------------------------

test('nextSaleStatus: the allowed moves', () => {
  assert.equal(sale.nextSaleStatus('published', 'reserve'), 'reserved');
  assert.equal(sale.nextSaleStatus('published', 'sold'), 'sold');
  assert.equal(sale.nextSaleStatus('reserved', 'unreserve'), 'published');
  assert.equal(sale.nextSaleStatus('reserved', 'sold'), 'sold');
});

test('nextSaleStatus: everything else is a 409, unknown actions a 400', () => {
  for (const [from, action] of [
    ['sold', 'unreserve'], ['sold', 'reserve'], ['sold', 'sold'], ['draft', 'sold'], ['pending', 'reserve'],
    ['expired', 'sold'], ['removed', 'sold'], ['published', 'unreserve'], ['reserved', 'reserve'],
  ]) {
    assert.throws(() => sale.nextSaleStatus(from, action), (e) => e.status === 409 && e.code === 'INVALID_TRANSITION', `${from}/${action}`);
  }
  assert.throws(() => sale.nextSaleStatus('published', 'delete'), (e) => e.status === 400);
  assert.throws(() => sale.nextSaleStatus('published', undefined), (e) => e.status === 400);
});

test('fieldsFor: sold clears featured and expiry; unreserve clears reservedAt', () => {
  const now = new Date('2026-11-28T00:00:00Z');
  assert.deepEqual(sale.fieldsFor('sold', now), { status: 'sold', soldAt: now, featured: false, expiresAt: null });
  assert.deepEqual(sale.fieldsFor('reserved', now), { status: 'reserved', reservedAt: now });
  assert.deepEqual(sale.fieldsFor('published', now), { status: 'published', reservedAt: null });
});

test('only published, reserved and sold listings can be opened by link', () => {
  assert.deepEqual(sale.PUBLIC_DETAIL_STATUSES, ['published', 'reserved', 'sold']);
  for (const s of ['draft', 'pending', 'rejected', 'removed', 'expired']) assert.equal(sale.PUBLIC_DETAIL_STATUSES.includes(s), false, s);
});

// ---------- analytics -------------------------------------------------

test('parseDays: default 30, clamped to 7-90, junk ignored', () => {
  assert.equal(an.parseDays(undefined), 30);
  assert.equal(an.parseDays('abc'), 30);
  assert.equal(an.parseDays('1'), 7);
  assert.equal(an.parseDays('500'), 90);
  assert.equal(an.parseDays('14'), 14);
});

test('dayKeys: consecutive UTC days ending today', () => {
  const keys = an.dayKeys(7, new Date('2026-11-28T23:30:00Z'));
  assert.equal(keys.length, 7);
  assert.equal(keys[0], '2026-11-22');
  assert.equal(keys[6], '2026-11-28');
  assert.deepEqual(an.dayKeys(3, new Date('2026-03-01T00:00:00Z')), ['2026-02-27', '2026-02-28', '2026-03-01']);
});

test('fillSeries: zero for days without data, ignores days outside the window and bad rows', () => {
  const keys = ['2026-11-26', '2026-11-27', '2026-11-28'];
  assert.deepEqual(an.fillSeries([{ _id: '2026-11-27', n: 4 }, { _id: '2026-01-01', n: 9 }, { _id: '2026-11-28', n: 'x' }], keys), [
    { day: '2026-11-26', count: 0 }, { day: '2026-11-27', count: 4 }, { day: '2026-11-28', count: 0 },
  ]);
  assert.equal(an.fillSeries(undefined, keys).length, 3);
});

test('medianOf, hoursBetween and percent', () => {
  assert.equal(an.medianOf([5, 1, 3]), 3);
  assert.equal(an.medianOf([1, 2, 3, 4]), 2.5);
  assert.equal(an.medianOf([]), null);
  assert.equal(an.medianOf([NaN, 4]), 4);
  assert.deepEqual(
    an.hoursBetween([
      { start: '2026-11-01T00:00:00Z', end: '2026-11-01T06:30:00Z' },
      { start: '2026-11-02T00:00:00Z', end: '2026-11-01T00:00:00Z' }, // negative: ignored
      { start: null, end: 'x' }, null,
    ]),
    [6.5]
  );
  assert.equal(an.percent(1, 4), 25);
  assert.equal(an.percent(1, 3), 33.3);
  assert.equal(an.percent(0, 0), null);
});

// ---------- notification preferences -------------------------------------

test('cleanMuted: accepts mutable types, removes duplicates', () => {
  assert.deepEqual(prefs.cleanMuted(['message.new', 'review.new', 'message.new']), ['message.new', 'review.new']);
  assert.deepEqual(prefs.cleanMuted([]), []);
});

test('cleanMuted: security, moderation and unknown types can never be muted', () => {
  for (const bad of ['security.alert', 'verification.approved', 'listing.approved', 'listing.removed', 'system', 'nope', 5, null]) {
    assert.throws(() => prefs.cleanMuted([bad]), (e) => e.status === 400, String(bad));
  }
  assert.throws(() => prefs.cleanMuted('message.new'), (e) => e.status === 400);
  assert.throws(() => prefs.cleanMuted(undefined), (e) => e.status === 400);
});

test('isMuted: only listed mutable types are muted; protected types never are', () => {
  const p = { muted: ['message.new', 'security.alert'] }; // a tampered list must not silence security notices
  assert.equal(prefs.isMuted(p, 'message.new'), true);
  assert.equal(prefs.isMuted(p, 'security.alert'), false);
  assert.equal(prefs.isMuted(p, 'enquiry.new'), false);
  assert.equal(prefs.isMuted(undefined, 'message.new'), false);
  assert.equal(prefs.isMuted({}, 'message.new'), false);
});

test('every mutable type is a real notification type', () => {
  for (const t of prefs.MUTABLE_TYPES) assert.ok(Notification.TYPES.includes(t), t);
  assert.ok(Notification.TYPES.includes('listing.sold'));
});

// ---------- routes ---------------------------------------------------------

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

test('routes: sale, analytics and preferences all need the right sign-in', async () => {
  const id = '507f1f77bcf86cd799439011';
  assert.ok([401, 403].includes(await call('POST', `/api/vehicles/${id}/sale`)));
  assert.equal(await call('GET', '/api/admin/analytics'), 401);
  assert.equal(await call('GET', '/api/admin/reviews'), 401);
  assert.equal(await call('GET', '/api/reviews/seller/507f1f77bcf86cd799439011/mine'), 401);
  assert.equal(await call('GET', '/api/vehicles/mine'), 401);
  assert.equal(await call('GET', '/api/notifications/preferences'), 401);
  assert.ok([401, 403].includes(await call('PUT', '/api/notifications/preferences')));
});

// =============================================================
// END OF FILE: backend/tests/saleAnalyticsPrefs.test.js
// PROJECT: Rotavo Motors
// =============================================================
