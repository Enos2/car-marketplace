// =============================================================
// FILE: backend/tests/targetPrice.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   "Tell me when this saved car reaches my price":
//     - the rules accept only a whole price below today's price;
//     - a buyer whose target is reached is told once, with a message that
//       names the target, and the other watchers get the normal drop message;
//     - the list shows a buyer their own target and "since you saved it"
//       change, and a car whose currency changed shows no false comparison;
//     - setting a target needs the car to be saved by that buyer, and the
//       routes are signed-in only and rate limited.
//   Database calls are replaced by stand-ins. Run: cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { cleanTarget, isReached, savedChange, publicTarget } = require('../src/services/targetPrice');
const { notifyPriceDrop } = require('../src/services/alertService');
const Favorite = require('../src/models/Favorite');
const Vehicle = require('../src/models/Vehicle');
const { setTarget, clearTarget, listMyFavorites } = require('../src/controllers/favoriteController');

// Prices are stored in minor units (cents). K(3500000) is KES 3,500,000 as the database holds it.
const K = (kes) => kes * 100;
const car = { _id: 'v1', seller: 's1', year: 2018, make: 'Toyota', model: 'Harrier', priceAmount: K(4000000), priceCurrency: 'KES' };

test('cleanTarget accepts a whole price below today\'s price', () => {
  assert.deepEqual(cleanTarget(K(3500000), car), { amount: K(3500000), currency: 'KES' });
  assert.deepEqual(cleanTarget(String(K(3500000)), car), { amount: K(3500000), currency: 'KES' });
  assert.deepEqual(cleanTarget(K(4000000) - 1, car), { amount: K(4000000) - 1, currency: 'KES' });
});

test('cleanTarget refuses anything else', () => {
  for (const bad of [K(4000000), K(4500000), 0, -5, 1.5, '1e6', '', null, undefined, NaN, '12 000', {}, [], 10 ** 12]) {
    assert.throws(() => cleanTarget(bad, car), (e) => e.status === 400, String(bad));
  }
  assert.throws(() => cleanTarget(100, { priceAmount: 0, priceCurrency: 'KES' }), (e) => e.status === 400);
});

test('isReached: only when at or under the target, same currency, not told yet', () => {
  const fav = { targetAmount: K(3500000), targetCurrency: 'KES', targetNotifiedAt: null };
  assert.equal(isReached(fav, { ...car, priceAmount: K(3500000) }), true);
  assert.equal(isReached(fav, { ...car, priceAmount: K(3400000) }), true);
  assert.equal(isReached(fav, { ...car, priceAmount: K(3500000) + 1 }), false);
  assert.equal(isReached(fav, { ...car, priceAmount: 100, priceCurrency: 'USD' }), false, 'currency changed');
  assert.equal(isReached({ ...fav, targetNotifiedAt: new Date() }, { ...car, priceAmount: 1 }), false, 'already told');
  assert.equal(isReached({ ...fav, targetAmount: 0 }, { ...car, priceAmount: 1 }), false, 'no target');
  assert.equal(isReached(null, car), false);
});

test('savedChange and publicTarget', () => {
  const fav = { savedAmount: K(4200000), savedCurrency: 'KES' };
  assert.deepEqual(savedChange(fav, car), { amount: K(4200000), currency: 'KES', diff: -K(200000), percent: -4.8 });
  assert.equal(savedChange(fav, { ...car, priceCurrency: 'USD' }), null);
  assert.equal(savedChange({ savedAmount: 0 }, car), null, 'saved before this feature existed');
  assert.equal(publicTarget({ targetAmount: 0 }), null);
  assert.deepEqual(publicTarget({ targetAmount: 5, targetCurrency: 'KES', targetNotifiedAt: null, user: 'x' }), { amount: 5, currency: 'KES', reachedAt: null });
});

test('price drop: the watcher whose target is reached gets the target message, once; others the normal one', async () => {
  const sent = [];
  const updates = [];
  const favs = [
    { _id: 'f1', user: 'u1', targetAmount: K(3600000), targetCurrency: 'KES', targetNotifiedAt: null },
    { _id: 'f2', user: 'u2', targetAmount: 0 },
    { _id: 'f3', user: 'u3', targetAmount: K(3000000), targetCurrency: 'KES', targetNotifiedAt: null }, // not reached
    { _id: 'f4', user: 'u4', targetAmount: K(3700000), targetCurrency: 'KES', targetNotifiedAt: new Date() }, // already told
  ];
  const FavoriteModel = {
    find: () => ({ limit() { return this; }, select() { return this; }, lean: async () => favs }),
    updateMany: async (...a) => { updates.push(a); },
  };
  const n = await notifyPriceDrop({ ...car, priceAmount: K(3500000) }, { priceAmount: K(4000000), priceCurrency: 'KES' }, { FavoriteModel, notifyFn: async (u, m) => { sent.push([u, m]); } });
  assert.equal(n, 4);
  assert.match(sent.find(([u]) => u === 'u1')[1].title, /Your target price was reached: 2018 Toyota Harrier/);
  assert.match(sent.find(([u]) => u === 'u1')[1].body, /Now KES 3,500,000\. Your target was KES 3,600,000/);
  for (const u of ['u2', 'u3', 'u4']) assert.match(sent.find(([x]) => x === u)[1].title, /^Price drop:/, u);
  assert.match(sent.find(([x]) => x === 'u2')[1].body, /Now KES 3,500,000, down 13% from 4,000,000/);
  assert.equal(sent.filter(([u]) => u === 'u1').length, 1, 'one message, not two');
  assert.deepEqual(updates[0][0], { _id: { $in: ['f1'] } });
  assert.ok(updates[0][1].$set.targetNotifiedAt instanceof Date);
});

test('price drop: no marking when nobody reached a target', async () => {
  const updates = [];
  const FavoriteModel = {
    find: () => ({ limit() { return this; }, select() { return this; }, lean: async () => [{ _id: 'f2', user: 'u2' }] }),
    updateMany: async (...a) => { updates.push(a); },
  };
  await notifyPriceDrop({ ...car, priceAmount: K(3900000) }, { priceAmount: K(4000000), priceCurrency: 'KES' }, { FavoriteModel, notifyFn: async () => {} });
  assert.equal(updates.length, 0);
});

// ---- controller ------------------------------------------------
const call = (fn, req) => new Promise((resolve) => {
  fn(req, { json: (b) => resolve({ body: b }) }, (err) => resolve({ err }));
});
function swap(obj, name, fn) { const old = obj[name]; obj[name] = fn; return () => { obj[name] = old; }; }

test('setTarget: needs the car saved by this buyer, then stores the target and restarts the watch', async () => {
  const fav = { targetAmount: 0, targetNotifiedAt: new Date(), save: async function save() { return this; } };
  const undo = [
    swap(Favorite, 'findOne', async (q) => (q.user === 'u1' && q.vehicle === 'v1' ? fav : null)),
    swap(Vehicle, 'findOne', () => ({ select: async () => car })),
  ];
  try {
    const ok = await call(setTarget, { userId: 'u1', params: { vehicleId: 'v1' }, body: { amount: 350000000 } });
    assert.deepEqual(ok.body, { data: { amount: 350000000, currency: 'KES', reachedAt: null } });
    assert.equal(fav.targetNotifiedAt, null);
    const notSaved = await call(setTarget, { userId: 'u2', params: { vehicleId: 'v1' }, body: { amount: 350000000 } });
    assert.equal(notSaved.err.status, 404);
    const tooHigh = await call(setTarget, { userId: 'u1', params: { vehicleId: 'v1' }, body: { amount: 900000000 } });
    assert.equal(tooHigh.err.status, 400);
  } finally { undo.forEach((u) => u()); }
});

test('clearTarget only touches the signed-in buyer\'s own saved car', async () => {
  let filter; let update;
  const undo = swap(Favorite, 'updateOne', async (f, u) => { filter = f; update = u; return { matchedCount: 1 }; });
  try {
    const out = await call(clearTarget, { userId: 'u1', params: { vehicleId: 'v1' } });
    assert.deepEqual(out.body, { data: null });
    assert.deepEqual(filter, { user: 'u1', vehicle: 'v1' });
    assert.equal(update.$set.targetAmount, 0);
  } finally { undo(); }
  const undo2 = swap(Favorite, 'updateOne', async () => ({ matchedCount: 0 }));
  try {
    assert.equal((await call(clearTarget, { userId: 'u1', params: { vehicleId: 'v9' } })).err.status, 404);
  } finally { undo2(); }
});

test('the list shows the buyer their own target and since-saved change', async () => {
  const rows = [{ _id: 'f1', savedAmount: 420000000, savedCurrency: 'KES', targetAmount: 350000000, targetCurrency: 'KES', targetNotifiedAt: null, vehicle: { ...car, status: 'published', images: [], flags: { riskScore: 9 }, moderation: { note: 'x' } } }];
  const undo = [
    swap(Favorite, 'find', () => ({ sort() { return this; }, skip() { return this; }, limit() { return this; }, populate() { return this; }, lean: async () => rows })),
    swap(Favorite, 'countDocuments', async () => 1),
  ];
  try {
    const out = await call(listMyFavorites, { userId: 'u1', query: {} });
    const item = out.body.data[0];
    assert.deepEqual(item.myTarget, { amount: 350000000, currency: 'KES', reachedAt: null });
    assert.equal(item.sinceSaved.percent, -4.8);
    assert.equal(item.flags, undefined, 'internal fraud signals stay hidden');
    assert.equal(item.moderation, undefined);
  } finally { undo.forEach((u) => u()); }
});

test('routes: signed in, validated and rate limited', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'routes', 'favoriteRoutes.js'), 'utf8');
  assert.match(src, /router\.put\('\/:vehicleId\/target', requireAuth, favoriteLimiter, targetRules, validate, setTarget\)/);
  assert.match(src, /router\.delete\('\/:vehicleId\/target', requireAuth, favoriteLimiter, vehicleIdRule, validate, clearTarget\)/);
});

test('saving a car remembers its price', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'controllers', 'vehicleController.js'), 'utf8');
  assert.match(src, /savedAmount: Number\(vehicle\.priceAmount\) \|\| 0/);
});

// =============================================================
// END OF FILE: backend/tests/targetPrice.test.js
// PROJECT: Rotavo Motors
// =============================================================