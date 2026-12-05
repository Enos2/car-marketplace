// =============================================================
// FILE: backend/tests/ranking.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose: tests for the Best match score (rankingRules) and the
// periodic recompute (rankingSweep), using fakes and no database.
// =============================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { scoreListing } = require('../src/services/rankingRules');
const { recomputeRanks } = require('../src/services/rankingSweep');

const NOW = new Date('2026-12-05T10:00:00Z');
const daysAgo = (n) => new Date(NOW.getTime() - n * 86400000);
const full = () => ({
  images: new Array(8).fill('x'),
  description: 'd'.repeat(300),
  vin: 'JTDKB20U777123456',
  features: ['a', 'b', 'c', 'd', 'e'],
  location: { city: 'Nairobi' },
  stats: { views: 0, favorites: 0, enquiries: 0 },
  publishedAt: NOW,
});

test('complete new listing scores quality+freshness only', () => {
  const r = scoreListing(full(), { now: NOW });
  assert.equal(r.parts.quality, 30);
  assert.equal(r.parts.freshness, 25);
  assert.equal(r.parts.engagement, 0);
});

test('bare listing scores lower than complete one', () => {
  const bare = scoreListing({ publishedAt: NOW }, { now: NOW });
  assert.ok(bare.score < scoreListing(full(), { now: NOW }).score);
});

test('freshness halves after 14 days', () => {
  const r = scoreListing({ ...full(), publishedAt: daysAgo(14) }, { now: NOW });
  assert.equal(r.parts.freshness, 12.5);
});

test('engagement rises with interest but is capped at 25', () => {
  const a = scoreListing({ ...full(), stats: { views: 10, favorites: 1, enquiries: 1 } }, { now: NOW });
  const b = scoreListing({ ...full(), stats: { views: 1e6, favorites: 1e6, enquiries: 1e6 } }, { now: NOW });
  assert.ok(a.parts.engagement > 0 && a.parts.engagement < b.parts.engagement);
  assert.ok(b.parts.engagement <= 25);
});

test('verified seller and low risk add trust', () => {
  const v = scoreListing(full(), { sellerVerified: true, now: NOW });
  assert.equal(v.parts.trust, 20);
  assert.equal(scoreListing(full(), { now: NOW }).parts.trust, 8);
  assert.equal(scoreListing({ ...full(), flags: { riskScore: 100 } }, { now: NOW }).parts.trust, 0);
});

test('featured adds 10, high risk subtracts 20, clamped 0..100', () => {
  const f = scoreListing({ ...full(), featured: true }, { sellerVerified: true, now: NOW });
  assert.ok(f.score <= 100);
  const h = scoreListing({ publishedAt: daysAgo(400), flags: { riskLevel: 'high', riskScore: 100 } }, { now: NOW });
  assert.equal(h.score, 0);
  assert.equal(h.parts.riskPenalty, 20);
});

test('recomputeRanks scores batch, looks up verified sellers once', async () => {
  const rows = [
    { _id: 1, seller: 's1', ...full() },
    { _id: 2, seller: 's2', publishedAt: NOW },
  ];
  let userQueries = 0;
  let ops;
  const Vehicle = {
    find: () => ({ sort: () => ({ limit: () => ({ select: () => ({ lean: async () => rows }) }) }) }),
    bulkWrite: async (o) => { ops = o; return { modifiedCount: o.length }; },
  };
  const User = { find: () => { userQueries++; return { select: () => ({ lean: async () => [{ _id: 's1' }] }) }; } };
  const out = await recomputeRanks({ Vehicle, User, now: NOW });
  assert.deepEqual(out, { examined: 2, updated: 2 });
  assert.equal(userQueries, 1);
  assert.ok(ops[0].updateOne.update.$set.rankScore > ops[1].updateOne.update.$set.rankScore);
  assert.equal(ops[0].updateOne.update.$set.rankUpdatedAt, NOW);
});

test('recomputeRanks with nothing published does nothing', async () => {
  const Vehicle = { find: () => ({ sort: () => ({ limit: () => ({ select: () => ({ lean: async () => [] }) }) }) }) };
  assert.deepEqual(await recomputeRanks({ Vehicle, User: {}, now: NOW }), { examined: 0, updated: 0 });
});

// =============================================================
// END OF FILE: backend/tests/ranking.test.js
// PROJECT: Rotavo Motors
// =============================================================
