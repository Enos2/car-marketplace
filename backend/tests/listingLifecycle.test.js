// =============================================================
// FILE: backend/tests/listingLifecycle.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for listing expiry and renewal: the pure rules and the
//   sweep (with a fake in-memory Vehicle model, no database).
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const lc = require('../src/services/listingLifecycleService');

const NOW = new Date('2026-11-27T10:00:00Z');
const OPTS = { lifetimeDays: 60, reminderDays: 7 };
const days = (n) => new Date(NOW.getTime() + n * lc.DAY_MS);

test('expiryFrom adds whole days', () => {
  assert.equal(lc.expiryFrom(NOW, 60).toISOString(), '2027-01-26T10:00:00.000Z');
});

test('classify: only published listings can expire or be reminded', () => {
  for (const status of ['draft', 'pending', 'expired', 'sold', 'removed', 'rejected']) {
    assert.equal(lc.classify({ status, expiresAt: days(-1) }, NOW, OPTS), null, status);
  }
  assert.equal(lc.classify(null, NOW, OPTS), null);
});

test('classify: expire, remind, remind only once, and quiet far from expiry', () => {
  assert.equal(lc.classify({ status: 'published', expiresAt: days(-1) }, NOW, OPTS), 'expire');
  assert.equal(lc.classify({ status: 'published', expiresAt: NOW }, NOW, OPTS), 'expire');
  assert.equal(lc.classify({ status: 'published', expiresAt: days(3) }, NOW, OPTS), 'remind');
  assert.equal(lc.classify({ status: 'published', expiresAt: days(7) }, NOW, OPTS), 'remind');
  assert.equal(lc.classify({ status: 'published', expiresAt: days(3), expiryReminderSentAt: days(-1) }, NOW, OPTS), null);
  assert.equal(lc.classify({ status: 'published', expiresAt: days(30) }, NOW, OPTS), null);
});

test('classify: an old listing without expiresAt uses publishedAt + lifetime', () => {
  assert.equal(lc.classify({ status: 'published', publishedAt: days(-61) }, NOW, OPTS), 'expire');
  assert.equal(lc.classify({ status: 'published', publishedAt: days(-10) }, NOW, OPTS), null);
  assert.equal(lc.classify({ status: 'published' }, NOW, OPTS), null);
});

test('assertCanRenew: live or expired only, and not past the cap', () => {
  assert.doesNotThrow(() => lc.assertCanRenew({ status: 'expired', renewalCount: 0 }, { maxRenewals: 6 }));
  assert.doesNotThrow(() => lc.assertCanRenew({ status: 'published', renewalCount: 5 }, { maxRenewals: 6 }));
  assert.throws(() => lc.assertCanRenew({ status: 'draft' }, { maxRenewals: 6 }), (e) => e.status === 409 && e.code === 'NOT_RENEWABLE');
  assert.throws(() => lc.assertCanRenew({ status: 'sold' }, { maxRenewals: 6 }), (e) => e.code === 'NOT_RENEWABLE');
  assert.throws(() => lc.assertCanRenew({ status: 'expired', renewalCount: 6 }, { maxRenewals: 6 }), (e) => e.code === 'RENEWAL_LIMIT');
});

// ---- sweep with a tiny fake model --------------------------------

function fakeVehicleModel(rows) {
  const match = (row, f) =>
    Object.entries(f).every(([k, cond]) => {
      const val = row[k];
      if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
        if ('$lte' in cond && !(val && val <= cond.$lte)) return false;
        if ('$gt' in cond && !(val && val > cond.$gt)) return false;
        return true;
      }
      return (cond === null ? val == null : val === cond);
    });
  return {
    find: (f) => ({
      select() { return this; },
      limit() { return this; },
      lean: async () => rows.filter((r) => match(r, f)).map((r) => ({ ...r })),
    }),
    updateOne: async (f, u) => {
      const row = rows.find((r) => match(r, f));
      if (!row) return { modifiedCount: 0 };
      Object.assign(row, u.$set);
      return { modifiedCount: 1 };
    },
  };
}

const row = (o) => ({ _id: String(Math.random()), seller: 's1', year: 2018, make: 'Toyota', model: 'Axio', status: 'published', expiresAt: null, expiryReminderSentAt: null, ...o });

test('sweepListings: backfills, expires, reminds, and notifies the sellers', async () => {
  const rows = [
    row({ _id: 'old', publishedAt: days(-70) }),                 // no expiresAt, past lifetime
    row({ _id: 'due', expiresAt: days(-2), featured: true }),    // overdue
    row({ _id: 'soon', expiresAt: days(4) }),                    // reminder window
    row({ _id: 'fine', expiresAt: days(40) }),                   // nothing to do
    row({ _id: 'draft', status: 'draft', expiresAt: days(-9) }), // never touched
  ];
  const sent = [];
  const deps = { Vehicle: fakeVehicleModel(rows), notify: async (to, n) => sent.push([to, n.type]), now: NOW, ...OPTS };

  const r = await lc.sweepListings(deps);
  assert.deepEqual(r, { backfilled: 1, reminded: 1, expired: 2 });
  const by = Object.fromEntries(rows.map((x) => [x._id, x]));
  assert.equal(by.old.status, 'expired');
  assert.equal(by.due.status, 'expired');
  assert.equal(by.due.featured, false);
  assert.equal(by.soon.status, 'published');
  assert.ok(by.soon.expiryReminderSentAt);
  assert.equal(by.fine.status, 'published');
  assert.equal(by.draft.status, 'draft');
  assert.deepEqual(sent.map((s) => s[1]).sort(), ['listing.expired', 'listing.expired', 'listing.expiring']);
});

test('sweepListings: running it again changes and notifies nothing', async () => {
  const rows = [row({ _id: 'due', expiresAt: days(-2) }), row({ _id: 'soon', expiresAt: days(4) })];
  const sent = [];
  const deps = { Vehicle: fakeVehicleModel(rows), notify: async (to, n) => sent.push(n.type), now: NOW, ...OPTS };
  await lc.sweepListings(deps);
  sent.length = 0;
  assert.deepEqual(await lc.sweepListings(deps), { backfilled: 0, reminded: 0, expired: 0 });
  assert.equal(sent.length, 0);
});

// ---- the route -------------------------------------------------------

const http = require('node:http');
function post(path) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, () => {
      const req = http.request({ port: server.address().port, path, method: 'POST' }, (res) => {
        res.resume();
        res.on('end', () => { server.close(); resolve(res.statusCode); });
      });
      req.on('error', (e) => { server.close(); reject(e); });
      req.end();
    });
  });
}

test('POST /api/vehicles/:id/renew needs a sign-in (and CSRF) before anything else', async () => {
  const status = await post('/api/vehicles/507f1f77bcf86cd799439011/renew');
  assert.ok([401, 403].includes(status), `got ${status}`);
});

// =============================================================
// END OF FILE: backend/tests/listingLifecycle.test.js
// PROJECT: Rotavo Motors
// =============================================================
