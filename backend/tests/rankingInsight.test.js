// =============================================================
// FILE: backend/tests/rankingInsight.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose: tests for the seller-facing Best match standing and tips.
// =============================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildRanking } = require('../src/services/rankingInsight');

const NOW = new Date('2026-12-06T10:00:00Z');
const base = (o = {}) => ({
  status: 'published', rankScore: 42.5, publishedAt: NOW, images: [], description: '', features: [], location: {}, stats: {}, ...o,
});

test('position is one more than the listings ahead', () => {
  const r = buildRanking({ vehicle: base(), now: NOW, ahead: 6, total: 50 });
  assert.equal(r.position, 7);
  assert.equal(r.outOf, 50);
  assert.equal(r.score, 42.5);
});

test('no position when the listing is not live', () => {
  const r = buildRanking({ vehicle: base({ status: 'pending' }), now: NOW, ahead: null, total: null });
  assert.equal(r.position, null);
  assert.equal(r.outOf, null);
});

test('bare listing gets the 4 biggest tips, largest gain first', () => {
  const r = buildRanking({ vehicle: base(), now: NOW });
  assert.equal(r.tips.length, 4);
  assert.deepEqual(r.tips.map((t) => t.code), ['verify', 'photos', 'description', 'vin']);
  assert.ok(r.tips[0].points >= r.tips[1].points);
});

test('verified seller gets no verify tip; complete listing gets none', () => {
  const full = base({
    images: new Array(8).fill('x'), description: 'd'.repeat(300), vin: 'JTDKB20U777123456',
    features: ['a', 'b', 'c', 'd', 'e'], location: { city: 'Nairobi' },
  });
  assert.deepEqual(buildRanking({ vehicle: full, sellerVerified: true, now: NOW }).tips, []);
  assert.ok(!buildRanking({ vehicle: base(), sellerVerified: true, now: NOW }).tips.some((t) => t.code === 'verify'));
});

test('photo tip counts what is missing', () => {
  const r = buildRanking({ vehicle: base({ images: new Array(8).fill('x'), description: 'd'.repeat(300), vin: 'ABCDE12345', features: [1, 2, 3, 4, 5], location: { city: 'x' } }), sellerVerified: true, now: NOW });
  assert.equal(r.tips.length, 0);
  const r2 = buildRanking({ vehicle: base({ images: new Array(5).fill('x'), description: 'd'.repeat(300), vin: 'ABCDE12345', features: [1, 2, 3, 4, 5], location: { city: 'x' } }), sellerVerified: true, now: NOW });
  assert.equal(r2.tips[0].code, 'photos');
  assert.match(r2.tips[0].text, /3 more photos/);
});

test('never exposes fraud risk', () => {
  const r = buildRanking({ vehicle: base({ flags: { riskScore: 90, riskLevel: 'high' } }), now: NOW });
  const json = JSON.stringify(r);
  assert.ok(!/risk/i.test(json));
  assert.equal(r.breakdown.length, 3);
});

// =============================================================
// END OF FILE: backend/tests/rankingInsight.test.js
// PROJECT: Rotavo Motors
// =============================================================
