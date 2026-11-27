// =============================================================
// FILE: backend/tests/listingRiskService.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for the advisory listing risk score: each signal, the
//   levels, false-positive guards (years and prices are not phone
//   numbers), and assessAndStore with fake models.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const { median, levelFor, assessListing, assessAndStore } = require('../src/services/listingRiskService');

const NOW = new Date('2026-11-26T12:00:00Z');
const OLD_SELLER = { createdAt: new Date('2025-01-01T00:00:00Z') };
const PHOTOS = [{}, {}, {}, {}];

function clean(overrides = {}) {
  return {
    make: 'Toyota', model: 'Axio', year: 2018,
    priceAmount: 1_500_000, priceCurrency: 'KES',
    mileage: 80_000, mileageUnit: 'km', condition: 'used',
    description: 'Well maintained, serviced regularly. Viewing by appointment.',
    images: PHOTOS, flags: { duplicateImage: false },
    ...overrides,
  };
}

const codes = (r) => r.reasons.map((x) => x.code).sort();
const ctx = (extra = {}) => ({ comparablePrices: [1_400_000, 1_500_000, 1_600_000, 1_550_000], seller: OLD_SELLER, now: NOW, ...extra });

test('helpers: median and levels', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(median([]), 0);
  assert.equal(median([NaN, 5]), 5);
  assert.equal(levelFor(0), 'low');
  assert.equal(levelFor(24), 'low');
  assert.equal(levelFor(25), 'medium');
  assert.equal(levelFor(49), 'medium');
  assert.equal(levelFor(50), 'high');
});

test('a normal listing scores zero', () => {
  const r = assessListing(clean(), ctx());
  assert.equal(r.score, 0);
  assert.equal(r.level, 'low');
  assert.deepEqual(r.reasons, []);
});

test('duplicate photos are a strong signal', () => {
  const r = assessListing(clean({ flags: { duplicateImage: true } }), ctx());
  assert.deepEqual(codes(r), ['duplicate_photos']);
  assert.equal(r.score, 40);
  assert.equal(r.level, 'medium');
});

test('price far below market, below market, far above, and not enough comparables', () => {
  assert.deepEqual(codes(assessListing(clean({ priceAmount: 600_000 }), ctx())), ['price_far_below_market']);
  assert.deepEqual(codes(assessListing(clean({ priceAmount: 950_000 }), ctx())), ['price_below_market']);
  assert.deepEqual(codes(assessListing(clean({ priceAmount: 4_000_000 }), ctx())), ['price_far_above_market']);
  assert.deepEqual(codes(assessListing(clean({ priceAmount: 1_450_000 }), ctx())), []);
  // Two comparables is too few to judge: no price signal at all.
  assert.deepEqual(codes(assessListing(clean({ priceAmount: 100_000 }), ctx({ comparablePrices: [1_500_000, 1_600_000] }))), []);
});

test('zero price, few photos', () => {
  assert.deepEqual(codes(assessListing(clean({ priceAmount: 0 }), ctx())), ['zero_price']);
  assert.deepEqual(codes(assessListing(clean({ images: [{}] }), ctx())), ['few_photos']);
});

test('mileage: implausibly low for age, extreme, miles converted, new cars exempt', () => {
  assert.deepEqual(codes(assessListing(clean({ mileage: 12 }), ctx())), ['low_mileage_for_age']);
  assert.deepEqual(codes(assessListing(clean({ mileage: 12, condition: 'new' }), ctx())), []);
  assert.deepEqual(codes(assessListing(clean({ mileage: 12, year: 2026 }), ctx())), []); // brand-new year is fine
  assert.deepEqual(codes(assessListing(clean({ mileage: 2_000_000 }), ctx())), ['extreme_mileage']);
  // 700,000 miles is ~1.13M km.
  assert.deepEqual(codes(assessListing(clean({ mileage: 700_000, mileageUnit: 'mi' }), ctx())), ['extreme_mileage']);
});

test('description: phone numbers and emails are flagged, years and prices are not', () => {
  assert.deepEqual(codes(assessListing(clean({ description: 'Call me on 0712 345 678 anytime' }), ctx())), ['contact_in_description']);
  assert.deepEqual(codes(assessListing(clean({ description: 'WhatsApp +254712345678' }), ctx())), ['contact_in_description']);
  assert.deepEqual(codes(assessListing(clean({ description: 'Mail me at seller@example.com' }), ctx())), ['contact_in_description']);
  assert.deepEqual(codes(assessListing(clean({ description: 'Imported 2015 2016 2017 models compared, price 1,250,000 KES' }), ctx())), []);
  assert.deepEqual(codes(assessListing(clean({ description: 'Chassis 20180412 and engine 1500 cc' }), ctx())), []);
});

test('description: advance-payment scam wording', () => {
  const r = assessListing(clean({ description: 'I am currently abroad, pay a deposit first via Western Union and the shipping agent delivers.' }), ctx());
  assert.deepEqual(codes(r), ['scam_phrases']);
  assert.equal(r.score, 30);
});

test('brand-new seller account', () => {
  const fresh = { createdAt: new Date('2026-11-25T12:00:00Z') };
  assert.deepEqual(codes(assessListing(clean(), ctx({ seller: fresh }))), ['new_seller']);
  assert.deepEqual(codes(assessListing(clean(), ctx({ seller: null }))), []);
});

test('signals add up, are capped at 100, and rank as high', () => {
  const r = assessListing(
    clean({
      flags: { duplicateImage: true },
      priceAmount: 500_000,
      images: [{}],
      description: 'Western Union only, call 0712345678 or a@b.co',
      mileage: 10,
    }),
    ctx({ seller: { createdAt: new Date('2026-11-26T00:00:00Z') } })
  );
  assert.equal(r.score, 100);
  assert.equal(r.level, 'high');
  assert.ok(r.reasons.length >= 6);
});

test('hostile or missing input never throws', () => {
  assert.doesNotThrow(() => assessListing(null));
  assert.doesNotThrow(() => assessListing({}));
  assert.doesNotThrow(() => assessListing(clean({ description: 12345, images: 'nope', mileage: 'x', priceAmount: 'x' }), ctx()));
});

// ---------- assessAndStore (fake models) ---------------------
test('assessAndStore: queries same-currency published comparables and writes flags', async () => {
  const seen = {};
  const VehicleModel = {
    find(q) {
      seen.query = q;
      const chain = { select: () => chain, limit: () => chain, lean: async () => [
        { priceAmount: 1_400_000 }, { priceAmount: 1_500_000 }, { priceAmount: 1_600_000 },
      ] };
      return chain;
    },
  };
  const UserModel = { findById: () => ({ select: () => ({ lean: async () => OLD_SELLER }) }) };

  const vehicle = { _id: 'v9', seller: 's9', ...clean({ priceAmount: 500_000 }) };
  const result = await assessAndStore(vehicle, { VehicleModel, UserModel, now: NOW });

  assert.equal(seen.query.status, 'published');
  assert.equal(seen.query.priceCurrency, 'KES');
  assert.deepEqual(seen.query.year, { $gte: 2016, $lte: 2020 });
  assert.ok(seen.query.make instanceof RegExp && seen.query.make.test('toyota'));
  assert.equal(result.level, 'medium');
  assert.equal(vehicle.flags.riskScore, 40);
  assert.equal(vehicle.flags.riskLevel, 'medium');
  assert.equal(vehicle.flags.riskReasons[0].code, 'price_far_below_market');
  assert.ok(vehicle.flags.riskAssessedAt instanceof Date);
});

test('assessAndStore: regex characters in make/model are escaped', async () => {
  let q;
  const VehicleModel = { find(query) { q = query; const c = { select: () => c, limit: () => c, lean: async () => [] }; return c; } };
  const UserModel = { findById: () => ({ select: () => ({ lean: async () => null }) }) };
  await assessAndStore({ _id: 'x', seller: 's', ...clean({ make: 'A.*B', model: '(x+)+' }) }, { VehicleModel, UserModel, now: NOW });
  assert.equal(q.make.test('AxxB'), false); // ".*" was escaped, so it is not a wildcard
  assert.equal(q.make.test('A.*B'), true);
});

test('assessAndStore: a database failure returns null and leaves the listing untouched', async () => {
  const VehicleModel = { find: () => { throw new Error('db down'); } };
  const vehicle = { _id: 'v', seller: 's', ...clean() };
  assert.equal(await assessAndStore(vehicle, { VehicleModel, UserModel: {} }), null);
  assert.equal(vehicle.flags.riskScore, undefined);
});

// =============================================================
// END OF FILE: backend/tests/listingRiskService.test.js
// =============================================================
