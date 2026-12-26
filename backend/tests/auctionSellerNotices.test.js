// =============================================================
// FILE: backend/tests/auctionSellerNotices.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The seller of a live auction is told once when it gets its first bid and
//   once when the hidden reserve price is met (one message if both happen at
//   the same time). Claimed atomically, no amounts or bidder names, a failing
//   notification never blocks the rest, and the sweep carries the wiring.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { sendSellerBidNotices, firstBidMessage, reserveMetMessage } = require('../src/services/auctionSellerNotices');
const { MUTABLE_TYPES } = require('../src/services/notificationPrefsService');
const Notification = require('../src/models/Notification');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const NOW = new Date('2026-12-25T10:00:00Z');

// First find() answers the reserve query, second one the first-bid query.
function fakes({ reserve = [], first = [], claimWins = true } = {}) {
  const calls = { finds: [], updates: [] };
  const lists = [reserve, first];
  const Auction = {
    find(q) {
      calls.finds.push(q);
      const rows = lists[calls.finds.length - 1] || [];
      const c = { select() { return c; }, limit() { return c; }, lean: async () => rows };
      return c;
    },
    async updateOne(f, u) { calls.updates.push({ f, u }); return { modifiedCount: claimWins ? 1 : 0 }; },
  };
  return { Auction, calls };
}

test('the new type is a real, switchable notification type', () => {
  assert.ok(Notification.TYPES.includes('auction.bid'));
  assert.ok(MUTABLE_TYPES.includes('auction.bid'));
});

test('asks for live auctions with bids: reserve reached first, then first bid not announced yet', async () => {
  const w = fakes();
  const out = await sendSellerBidNotices({ Auction: w.Auction, notify: async () => {}, now: NOW });
  assert.deepEqual(out, { examined: 0, sent: 0, skipped: 0, failed: 0 });
  const [r, f] = w.calls.finds;
  assert.equal(r.status, 'live');
  assert.deepEqual(r.bidCount, { $gt: 0 });
  assert.equal(r.reserveMetNotifiedAt, null);
  assert.deepEqual(r.$expr, { $gte: ['$currentBidMinor', '$reserveMinor'] });
  assert.equal(f.status, 'live');
  assert.deepEqual(f.bidCount, { $gt: 0 });
  assert.equal(f.firstBidNotifiedAt, null);
});

test('reserve met: claims it, marks the first-bid notice as done, sends ONE message to the seller', async () => {
  const w = fakes({ reserve: [{ _id: 'a1', title: 'Prado 2018', seller: 'S1' }] });
  const sent = [];
  const out = await sendSellerBidNotices({ Auction: w.Auction, notify: async (id, p) => sent.push([id, p]), now: NOW });
  assert.deepEqual(out, { examined: 1, sent: 1, skipped: 0, failed: 0 });
  assert.equal(sent[0][0], 'S1');
  assert.match(sent[0][1].title, /reserve price/);
  assert.equal(sent[0][1].type, 'auction.bid');
  assert.equal(sent[0][1].link, '/auctions/a1');
  assert.deepEqual(w.calls.updates[0], { f: { _id: 'a1', status: 'live', reserveMetNotifiedAt: null }, u: { $set: { reserveMetNotifiedAt: NOW } } });
  assert.deepEqual(w.calls.updates[1], { f: { _id: 'a1', firstBidNotifiedAt: null }, u: { $set: { firstBidNotifiedAt: NOW } } });
});

test('first bid: claims it, tells the seller once', async () => {
  const w = fakes({ first: [{ _id: 'a2', title: 'Vitz', seller: 'S2' }] });
  const sent = [];
  const out = await sendSellerBidNotices({ Auction: w.Auction, notify: async (id, p) => sent.push([id, p]), now: NOW });
  assert.deepEqual(out, { examined: 1, sent: 1, skipped: 0, failed: 0 });
  assert.equal(sent[0][0], 'S2');
  assert.match(sent[0][1].title, /first bid/);
  assert.deepEqual(w.calls.updates[0], { f: { _id: 'a2', status: 'live', firstBidNotifiedAt: null }, u: { $set: { firstBidNotifiedAt: NOW } } });
});

test('a lost claim sends nothing; a failing notify does not block the next auction', async () => {
  const lost = fakes({ first: [{ _id: 'a1', title: 'x', seller: 'S' }], claimWins: false });
  const sent = [];
  const out = await sendSellerBidNotices({ Auction: lost.Auction, notify: async (...a) => sent.push(a), now: NOW });
  assert.equal(out.skipped, 1);
  assert.equal(sent.length, 0);

  const w = fakes({ first: [{ _id: 'a1', title: 'x', seller: 'S1' }, { _id: 'a2', title: 'y', seller: 'S2' }] });
  const got = [];
  const res = await sendSellerBidNotices({
    Auction: w.Auction, now: NOW,
    notify: async (id) => { if (id === 'S1') throw new Error('boom'); got.push(id); },
  });
  assert.equal(res.failed, 1);
  assert.equal(res.sent, 1);
  assert.deepEqual(got, ['S2']);
});

test('texts carry no amounts, no bidder names and never reveal the reserve value', () => {
  for (const m of [firstBidMessage({ _id: 'a', title: 'Prado' }), reserveMetMessage({ _id: 'a', title: 'Prado' })]) {
    assert.doesNotMatch(`${m.title} ${m.body}`, /KES|Ksh|\d{3}|@/);
    assert.ok(m.title.length <= 140 && m.body.length <= 500);
  }
});

test('the sweep, the model and the document carry the wiring', () => {
  const cron = read('src/jobs/auctionSweepCron.js');
  assert.match(cron, /sendSellerBidNotices\(\{ Auction, notify, now \}\)\.catch/);
  const model = read('src/models/Auction.js');
  assert.match(model, /firstBidNotifiedAt: \{ type: Date, default: null \}/);
  assert.match(model, /reserveMetNotifiedAt: \{ type: Date, default: null \}/);
});

// =============================================================
// END OF FILE: backend/tests/auctionSellerNotices.test.js
// PROJECT: Rotavo Motors
// =============================================================