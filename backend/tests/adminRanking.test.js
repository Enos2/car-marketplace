// =============================================================
// FILE: backend/tests/adminRanking.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for the admin Best match inspector: band filling, the full
//   per-listing breakdown (including fraud-risk effects), the controllers
//   with fake models, and admin-only access. No database.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const { fillBuckets, explain } = require('../src/services/rankingReport');
const ctl = require('../src/controllers/adminRankingController');
const Vehicle = require('../src/models/Vehicle');
const User = require('../src/models/User');
const app = require('../src/app');

const NOW = new Date('2026-12-06T10:00:00Z');

test('fillBuckets: always ten bands, zeros included, edges handled', () => {
  const b = fillBuckets([{ _id: 40, count: 7 }, { _id: 90, count: 2 }, { _id: 100, count: 1 }, { _id: 0, count: 3 }, { _id: 'x', count: 5 }]);
  assert.equal(b.length, 10);
  assert.deepEqual(b[0], { from: 0, to: 9, count: 3 });
  assert.deepEqual(b[4], { from: 40, to: 49, count: 7 });
  assert.deepEqual(b[9], { from: 90, to: 100, count: 3 });
  assert.equal(b.reduce((n, x) => n + x.count, 0), 13);
  assert.equal(fillBuckets(undefined).every((x) => x.count === 0), true);
});

test('explain: shows risk effects and flags a stale stored score', () => {
  const v = { status: 'published', publishedAt: NOW, rankScore: 10, rankUpdatedAt: new Date('2026-12-05T00:00:00Z'), flags: { riskScore: 100, riskLevel: 'high' }, images: [], stats: {} };
  const e = explain(v, { sellerVerified: true, now: NOW });
  assert.equal(e.parts.riskPenalty, 20);
  assert.equal(e.parts.trust, 12);
  assert.deepEqual(e.risk, { score: 100, level: 'high' });
  assert.equal(e.stale, true);
  assert.equal(e.stored, 10);
  const ok = explain({ ...v, rankScore: explain(v, { sellerVerified: true, now: NOW }).fresh }, { sellerVerified: true, now: NOW });
  assert.equal(ok.stale, false);
});

test('overview: counts, bands and top listings', async () => {
  const orig = { agg: Vehicle.aggregate, cd: Vehicle.countDocuments, fo: Vehicle.findOne, f: Vehicle.find };
  Vehicle.aggregate = async () => [{ _id: 50, count: 2 }];
  Vehicle.countDocuments = async (f) => (f.rankUpdatedAt === null ? 1 : 3);
  Vehicle.findOne = () => ({ sort() { return this; }, select() { return this; }, lean: async () => ({ rankUpdatedAt: NOW }) });
  Vehicle.find = () => ({ sort() { return this; }, limit() { return this; }, select() { return this; }, lean: async () => [{ _id: 'v1', year: 2018, make: 'Toyota', model: 'Prado', rankScore: 77.5, featured: true }] });
  let out;
  try {
    await new Promise((resolve, reject) => ctl.getOverview({}, { json: (b) => { out = b; resolve(); } }, reject));
  } finally { Vehicle.aggregate = orig.agg; Vehicle.countDocuments = orig.cd; Vehicle.findOne = orig.fo; Vehicle.find = orig.f; }
  assert.equal(out.data.live, 3);
  assert.equal(out.data.neverScored, 1);
  assert.equal(out.data.lastScoredAt, NOW);
  assert.equal(out.data.bands[5].count, 2);
  assert.deepEqual(out.data.top[0], { _id: 'v1', label: '2018 Toyota Prado', score: 77.5, featured: true });
});

test('listing ranking: 400 for a bad id, 404 when missing, breakdown otherwise', async () => {
  const origV = Vehicle.findById; const origU = User.findById;
  const call = (id) => new Promise((resolve, reject) => ctl.getListingRanking({ params: { id } }, { json: resolve }, reject));
  try {
    await assert.rejects(() => call('nope'), { status: 400 });
    Vehicle.findById = () => ({ select() { return this; }, lean: async () => null });
    await assert.rejects(() => call('64b000000000000000000001'), { status: 404 });
    Vehicle.findById = () => ({ select() { return this; }, lean: async () => ({ _id: 'v1', seller: 's1', status: 'published', year: 2019, make: 'Mazda', model: 'CX-5', publishedAt: new Date(), rankScore: 30 }) });
    User.findById = () => ({ select() { return this; }, lean: async () => ({ verificationStatus: 'verified' }) });
    const out = await call('64b000000000000000000001');
    assert.equal(out.data.vehicle.label, '2019 Mazda CX-5');
    assert.equal(out.data.sellerVerified, true);
    assert.ok(out.data.parts && out.data.risk);
  } finally { Vehicle.findById = origV; User.findById = origU; }
});

test('ranking routes need a sign-in', async () => {
  const server = await new Promise((resolve) => { const sv = app.listen(0, '127.0.0.1', () => resolve(sv)); });
  const base = `http://127.0.0.1:${server.address().port}/api/admin`;
  try {
    for (const p of ['/ranking', '/ranking/64b000000000000000000001']) assert.equal((await fetch(base + p)).status, 401, p);
  } finally { await new Promise((resolve) => server.close(resolve)); }
});

// =============================================================
// END OF FILE: backend/tests/adminRanking.test.js
// PROJECT: Rotavo Motors
// =============================================================
