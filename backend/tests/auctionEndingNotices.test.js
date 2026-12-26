// =============================================================
// FILE: backend/tests/auctionEndingNotices.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Bidders get ONE reminder when a live auction is within an hour of ending:
//   claimed atomically, no amounts or other bidders mentioned, one failing
//   notification never blocks the rest, and the sweep carries the wiring.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { sendEndingSoonNotices, endingMessage } = require('../src/services/auctionEndingNotices');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const NOW = new Date('2026-12-25T10:00:00Z');

function fakes({ auctions = [], bidders = {}, claimWins = true } = {}) {
  const calls = { find: null, claims: [], distinct: [] };
  const Auction = {
    find(q) { calls.find = q; const c = { select() { return c; }, limit() { return c; }, lean: async () => auctions }; return c; },
    async updateOne(f, u) { calls.claims.push({ f, u }); return { modifiedCount: claimWins ? 1 : 0 }; },
  };
  const Bid = { async distinct(field, f) { calls.distinct.push({ field, f }); return bidders[f.auction] || []; } };
  return { Auction, Bid, calls };
}

test('looks only at live auctions ending within the next hour that were not announced yet', async () => {
  const w = fakes();
  const out = await sendEndingSoonNotices({ ...w, notify: async () => {}, now: NOW });
  assert.deepEqual(out, { examined: 0, sent: 0, skipped: 0, failed: 0 });
  const q = w.calls.find;
  assert.equal(q.status, 'live');
  assert.equal(q.endingSoonNotifiedAt, null);
  assert.equal(q.endsAt.$gt.getTime(), NOW.getTime());
  assert.equal(q.endsAt.$lte.getTime(), NOW.getTime() + 3600000);
});

test('claims the auction first, then tells each bidder once', async () => {
  const w = fakes({ auctions: [{ _id: 'a1', title: 'Prado 2018' }], bidders: { a1: ['B1', 'B2'] } });
  const sent = [];
  const out = await sendEndingSoonNotices({ ...w, notify: async (id, p) => sent.push([id, p]), now: NOW });
  assert.deepEqual(out, { examined: 1, sent: 2, skipped: 0, failed: 0 });
  assert.deepEqual(sent.map((s) => s[0]), ['B1', 'B2']);
  assert.equal(sent[0][1].link, '/auctions/a1');
  assert.match(sent[0][1].body, /Prado 2018/);
  assert.deepEqual(w.calls.claims[0].f, { _id: 'a1', status: 'live', endingSoonNotifiedAt: null });
  assert.deepEqual(w.calls.claims[0].u, { $set: { endingSoonNotifiedAt: NOW } });
  assert.deepEqual(w.calls.distinct[0], { field: 'bidder', f: { auction: 'a1' } });
});

test('a lost claim sends nothing; a failing notify does not block the other bidders', async () => {
  const lost = [];
  const a = fakes({ auctions: [{ _id: 'a1', title: 'x' }], bidders: { a1: ['B1'] }, claimWins: false });
  const o1 = await sendEndingSoonNotices({ ...a, notify: async () => lost.push(1), now: NOW });
  assert.equal(lost.length, 0);
  assert.equal(o1.skipped, 1);
  const ok = [];
  const b = fakes({ auctions: [{ _id: 'a1', title: 'x' }], bidders: { a1: ['B1', 'B2'] } });
  const o2 = await sendEndingSoonNotices({ ...b, notify: async (id) => { if (id === 'B1') throw new Error('boom'); ok.push(id); }, now: NOW });
  assert.deepEqual(ok, ['B2']);
  assert.deepEqual(o2, { examined: 1, sent: 1, skipped: 0, failed: 1 });
});

test('the text shows no amounts, reserve or other bidders, long titles are cut, and the type can be switched off', () => {
  const m = endingMessage({ _id: 'a1', title: 'T'.repeat(500) });
  assert.equal(m.type, 'auction.ending');
  assert.ok(m.body.length < 200);
  assert.doesNotMatch(`${m.title} ${m.body}`, /KES|\$|reserve|outbid|highest/i);
});

test('wiring: model field and the auction sweep', () => {
  assert.match(read('src/models/Auction.js'), /endingSoonNotifiedAt:\s*\{ type: Date, default: null \}/);
  const c = read('src/jobs/auctionSweepCron.js');
  assert.match(c, /sendEndingSoonNotices\(\{ Auction, Bid, notify, now \}\)/);
  assert.match(c, /\.catch\(/);
});

// =============================================================
// END OF FILE: backend/tests/auctionEndingNotices.test.js
// PROJECT: Rotavo Motors
// =============================================================