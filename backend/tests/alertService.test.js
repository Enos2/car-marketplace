// =============================================================
// FILE: backend/tests/alertService.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for saved-search alerts and price-drop alerts:
//   the filter matcher, the price helper, and the database-facing
//   functions using fake models (no database needed).
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  hasAnyFilter,
  vehicleMatchesFilters,
  describePriceChange,
  formatAmount,
  notifyMatchingSavedSearches,
  notifyPriceDrop,
} = require('../src/services/alertService');

const car = {
  _id: 'v1',
  seller: 'seller1',
  make: 'Toyota',
  model: 'Land Cruiser',
  trim: 'VX',
  year: 2018,
  priceAmount: 6_500_000,
  priceCurrency: 'KES',
  mileage: 82_000,
  bodyType: 'suv',
  fuelType: 'diesel',
  transmission: 'automatic',
  condition: 'used',
  location: { county: 'Nairobi' },
  description: 'One owner, full service history, leather seats.',
};

// ---------- matcher ------------------------------------------
test('hasAnyFilter: empty, sort-only and blank filters do not count', () => {
  assert.equal(hasAnyFilter({}), false);
  assert.equal(hasAnyFilter({ sort: 'newest' }), false);
  assert.equal(hasAnyFilter({ make: '  ' }), false);
  assert.equal(hasAnyFilter(null), false);
  assert.equal(hasAnyFilter([]), false);
  assert.equal(hasAnyFilter({ make: 'Toyota' }), true);
  assert.equal(hasAnyFilter({ minPrice: 0 }), true);
});

test('matcher: a search with no real filters never matches', () => {
  assert.equal(vehicleMatchesFilters(car, {}), false);
  assert.equal(vehicleMatchesFilters(car, { sort: 'price-asc' }), false);
});

test('matcher: exact fields are case-insensitive', () => {
  assert.equal(vehicleMatchesFilters(car, { make: 'toyota' }), true);
  assert.equal(vehicleMatchesFilters(car, { make: 'TOYOTA', model: 'land cruiser' }), true);
  assert.equal(vehicleMatchesFilters(car, { make: 'Nissan' }), false);
  assert.equal(vehicleMatchesFilters(car, { bodyType: 'suv', fuelType: 'diesel' }), true);
  assert.equal(vehicleMatchesFilters(car, { fuelType: 'petrol' }), false);
  assert.equal(vehicleMatchesFilters(car, { county: 'nairobi' }), true);
  assert.equal(vehicleMatchesFilters(car, { county: 'Mombasa' }), false);
});

test('matcher: numeric ranges are inclusive and accept strings', () => {
  assert.equal(vehicleMatchesFilters(car, { minPrice: '6500000', maxPrice: '6500000' }), true);
  assert.equal(vehicleMatchesFilters(car, { maxPrice: 6_000_000 }), false);
  assert.equal(vehicleMatchesFilters(car, { minYear: 2019 }), false);
  assert.equal(vehicleMatchesFilters(car, { minYear: 2015, maxYear: 2018 }), true);
  assert.equal(vehicleMatchesFilters(car, { maxMileage: 50_000 }), false);
  assert.equal(vehicleMatchesFilters(car, { maxMileage: 90_000 }), true);
});

test('matcher: free-text needs every word somewhere in the listing', () => {
  assert.equal(vehicleMatchesFilters(car, { q: 'land cruiser' }), true);
  assert.equal(vehicleMatchesFilters(car, { q: 'cruiser leather' }), true);
  assert.equal(vehicleMatchesFilters(car, { q: 'cruiser sunroof' }), false);
});

test('matcher: hostile filter values cannot throw or inject', () => {
  assert.equal(vehicleMatchesFilters(car, { make: { $ne: null } }), false);
  assert.equal(vehicleMatchesFilters(car, { minPrice: 'abc', make: 'Toyota' }), true);
  assert.equal(vehicleMatchesFilters(null, { make: 'Toyota' }), false);
  assert.equal(vehicleMatchesFilters(car, null), false);
});

test('matcher: a missing field never satisfies a range filter', () => {
  const noMileage = { ...car, mileage: undefined };
  assert.equal(vehicleMatchesFilters(noMileage, { maxMileage: 100_000 }), false);
});

// ---------- price helpers ------------------------------------
test('describePriceChange: drops, rises, equal, currency change, bad data', () => {
  assert.deepEqual(
    describePriceChange({ priceAmount: 1000, priceCurrency: 'KES' }, { priceAmount: 900, priceCurrency: 'KES' }),
    { dropped: true, percent: 10 }
  );
  assert.equal(describePriceChange({ priceAmount: 1000, priceCurrency: 'KES' }, { priceAmount: 1100, priceCurrency: 'KES' }).dropped, false);
  assert.equal(describePriceChange({ priceAmount: 1000, priceCurrency: 'KES' }, { priceAmount: 1000, priceCurrency: 'KES' }).dropped, false);
  // Changing currency is not a price drop, even if the number is smaller.
  assert.equal(describePriceChange({ priceAmount: 1000, priceCurrency: 'KES' }, { priceAmount: 10, priceCurrency: 'USD' }).dropped, false);
  assert.equal(describePriceChange({ priceAmount: 0, priceCurrency: 'KES' }, { priceAmount: 0, priceCurrency: 'KES' }).dropped, false);
  assert.equal(describePriceChange(null, null).dropped, false);
});

test('formatAmount adds thousands separators', () => {
  assert.equal(formatAmount(6500000), '6,500,000');
  assert.equal(formatAmount(999), '999');
  assert.equal(formatAmount('abc'), '0');
});

// ---------- saved-search alerts (fake database) --------------
function fakeSearchModel(rows) {
  const calls = { find: null, updateMany: null };
  const chain = (data) => ({
    sort: () => chain(data),
    limit: () => chain(data),
    select: () => chain(data),
    lean: async () => data,
  });
  return {
    calls,
    find(query) {
      calls.find = query;
      return chain(rows);
    },
    async updateMany(filter, update) {
      calls.updateMany = { filter, update };
    },
  };
}

test('saved-search alerts: notifies matching buyers once each and stamps the searches', async () => {
  const model = fakeSearchModel([
    { _id: 's1', user: 'buyerA', name: 'Cruisers', filters: { make: 'Toyota' } },
    { _id: 's2', user: 'buyerA', name: 'Diesel SUVs', filters: { fuelType: 'diesel' } }, // same buyer: skipped
    { _id: 's3', user: 'buyerB', name: 'Nissans', filters: { make: 'Nissan' } },         // no match
    { _id: 's4', user: 'buyerC', name: 'Under 7M', filters: { maxPrice: 7_000_000 } },
    { _id: 's5', user: 'buyerD', name: 'Everything', filters: {} },                      // empty: never alerts
  ]);
  const sent = [];
  const count = await notifyMatchingSavedSearches(car, {
    SavedSearchModel: model,
    notifyFn: async (user, payload) => sent.push({ user, ...payload }),
  });

  assert.equal(count, 2);
  assert.deepEqual(sent.map((n) => n.user), ['buyerA', 'buyerC']);
  assert.equal(sent[0].type, 'alert.savedSearch');
  assert.equal(sent[0].link, '/vehicles/v1');
  assert.match(sent[0].title, /2018 Toyota Land Cruiser/);
  assert.match(sent[0].body, /KES 6,500,000/);
  assert.deepEqual(model.calls.updateMany.filter, { _id: { $in: ['s1', 's4'] } });
});

test('saved-search alerts: the seller is excluded in the query itself', async () => {
  const model = fakeSearchModel([]);
  await notifyMatchingSavedSearches(car, { SavedSearchModel: model, notifyFn: async () => {} });
  assert.deepEqual(model.calls.find, { notifyOnMatch: true, user: { $ne: 'seller1' } });
  assert.equal(model.calls.updateMany, null); // nothing matched, nothing stamped
});

test('saved-search alerts: a database failure is swallowed, never thrown', async () => {
  const broken = { find: () => { throw new Error('db down'); } };
  assert.equal(await notifyMatchingSavedSearches(car, { SavedSearchModel: broken, notifyFn: async () => {} }), 0);
  assert.equal(await notifyMatchingSavedSearches(null), 0);
});

// ---------- price-drop alerts (fake database) ----------------
function fakeFavoriteModel(rows) {
  const calls = { find: null };
  const chain = {
    limit: () => chain,
    select: () => chain,
    lean: async () => rows,
  };
  return { calls, find(q) { calls.find = q; return chain; } };
}

test('price drop: favouriters are told, with the percentage', async () => {
  const fav = fakeFavoriteModel([{ user: 'buyerA' }, { user: 'buyerB' }]);
  const sent = [];
  const after = { ...car, priceAmount: 5_850_000 };
  const n = await notifyPriceDrop(after, { priceAmount: 6_500_000, priceCurrency: 'KES' }, {
    FavoriteModel: fav,
    notifyFn: async (user, payload) => sent.push({ user, ...payload }),
  });
  assert.equal(n, 2);
  assert.equal(sent[0].type, 'alert.priceDrop');
  assert.match(sent[0].body, /down 10%/);
  assert.match(sent[0].body, /5,850,000/);
  assert.deepEqual(fav.calls.find, { vehicle: 'v1', user: { $ne: 'seller1' } });
});

test('price drop: a rise or no change sends nothing and never queries', async () => {
  const fav = fakeFavoriteModel([{ user: 'buyerA' }]);
  let sent = 0;
  const notifyFn = async () => { sent += 1; };
  const rose = { ...car, priceAmount: 7_000_000 };
  assert.equal(await notifyPriceDrop(rose, { priceAmount: 6_500_000, priceCurrency: 'KES' }, { FavoriteModel: fav, notifyFn }), 0);
  assert.equal(await notifyPriceDrop(car, { priceAmount: 6_500_000, priceCurrency: 'KES' }, { FavoriteModel: fav, notifyFn }), 0);
  assert.equal(sent, 0);
  assert.equal(fav.calls.find, null);
});

// =============================================================
// END OF FILE: backend/tests/alertService.test.js
// =============================================================
