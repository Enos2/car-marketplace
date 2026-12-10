// =============================================================
// FILE: backend/tests/responsiveness.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks the public "Usually replies within ..." line: the rules (enough
//   answered enquiries, fast enough, buckets) and the public seller endpoint
//   with stand-in database calls (the line is included when earned, left out
//   when not, left out without failing when the lookup breaks, and no
//   numbers are exposed).
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const User = require('../src/models/User');
const SellerProfile = require('../src/models/SellerProfile');
const Inquiry = require('../src/models/Inquiry');
const Review = require('../src/models/Review');
const { responsiveness, MIN_RESPONDED } = require('../src/services/responsivenessService');
const { responseStats } = require('../src/services/leadService');
const { getPublicSeller } = require('../src/controllers/sellerController');

test('buckets by the typical first reply', () => {
  assert.equal(responsiveness({ responded: 10, medianMinutes: 20 }).key, 'hour');
  assert.equal(responsiveness({ responded: 10, medianMinutes: 60 }).key, 'hour');
  assert.equal(responsiveness({ responded: 10, medianMinutes: 61 }).key, 'hours');
  assert.equal(responsiveness({ responded: 10, medianMinutes: 240 }).key, 'hours');
  assert.equal(responsiveness({ responded: 10, medianMinutes: 900 }).key, 'day');
  assert.match(responsiveness({ responded: 10, medianMinutes: 900 }).label, /within a day/);
});

test('too few answers, or slow replies, show nothing', () => {
  assert.equal(responsiveness({ responded: MIN_RESPONDED - 1, medianMinutes: 5 }), null);
  assert.equal(responsiveness({ responded: 50, medianMinutes: 1441 }), null);
  assert.equal(responsiveness({ responded: 50, medianMinutes: null }), null);
  assert.equal(responsiveness(null), null);
  assert.equal(responsiveness(undefined), null);
});

test('it works from real response stats', () => {
  const t = (m) => ({ createdAt: new Date('2026-12-01T08:00:00Z'), firstRespondedAt: new Date(new Date('2026-12-01T08:00:00Z').getTime() + m * 60000) });
  const out = responsiveness(responseStats([t(10), t(30), t(45), t(20), t(500)]));
  assert.equal(out.key, 'hour');
});

const SELLER = 'a'.repeat(24);

function stubs({ answered = [], failInquiry = false } = {}) {
  const saved = [];
  const put = (o, n, f) => { saved.push([o, n, o[n]]); o[n] = f; };
  put(User, 'findById', () => ({ select: () => ({ lean: async () => ({ _id: SELLER, name: 'Amina', role: 'seller', verificationStatus: 'verified', contactPreferences: {} }) }) }));
  put(SellerProfile, 'findOne', () => ({ lean: async () => ({ sellerType: 'dealer', businessName: 'Kamau Motors', about: '', location: {} }) }));
  put(Review, 'aggregate', async () => []);
  put(Review, 'find', () => ({ select: () => ({ lean: async () => [] }), lean: async () => [] }));
  put(Review, 'countDocuments', async () => 0);
  put(Inquiry, 'find', () => {
    if (failInquiry) throw new Error('db down');
    const c = { select: () => c, sort: () => c, limit: () => c, lean: async () => answered };
    return c;
  });
  return () => saved.reverse().forEach(([o, n, f]) => { o[n] = f; });
}

function get() {
  return new Promise((resolve, reject) => {
    getPublicSeller({ params: { id: SELLER } }, { json: resolve }, reject);
  });
}

const answeredIn = (minutes, n) => Array.from({ length: n }, () => ({
  createdAt: new Date('2026-12-01T08:00:00Z'),
  firstRespondedAt: new Date(new Date('2026-12-01T08:00:00Z').getTime() + minutes * 60000),
}));

test('public seller: the line is included when earned, and no numbers are exposed', async () => {
  const restore = stubs({ answered: answeredIn(30, 6) });
  try {
    const out = await get();
    assert.equal(out.data.responsiveness.key, 'hour');
    const text = JSON.stringify(out.data.responsiveness);
    assert.ok(!/median|minutes|total|responded|percent/i.test(text));
  } finally { restore(); }
});

test('public seller: no line without enough answered enquiries', async () => {
  const restore = stubs({ answered: answeredIn(30, 2) });
  try {
    assert.equal((await get()).data.responsiveness, null);
  } finally { restore(); }
});

test('public seller: a failing lookup hides the line and the page still loads', async () => {
  const restore = stubs({ failInquiry: true });
  try {
    const out = await get();
    assert.equal(out.data.responsiveness, null);
    assert.equal(out.data.businessName, 'Kamau Motors');
  } finally { restore(); }
});

// =============================================================
// END OF FILE: backend/tests/responsiveness.test.js
// PROJECT: Rotavo Motors
// =============================================================