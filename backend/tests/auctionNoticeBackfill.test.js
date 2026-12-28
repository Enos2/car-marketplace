// =============================================================
// FILE: backend/tests/auctionNoticeBackfill.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The one-off helper that marks already-running auctions as notified, so the
//   seller "first bid" and "reserve met" notices do not burst on first deploy.
//   Report-only by default, touches only live auctions with bids that are not
//   marked yet, and prints counts only.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { plan, apply, FIRST_BID, RESERVE_MET } = require('../src/services/auctionNoticeBackfill');

test('the filters match what the notice sweep looks for', () => {
  assert.deepEqual(FIRST_BID, { status: 'live', bidCount: { $gt: 0 }, firstBidNotifiedAt: null });
  assert.equal(RESERVE_MET.status, 'live');
  assert.equal(RESERVE_MET.reserveMetNotifiedAt, null);
  assert.deepEqual(RESERVE_MET.$expr, { $gte: ['$currentBidMinor', '$reserveMinor'] });
  const sweep = fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'auctionSellerNotices.js'), 'utf8');
  assert.match(sweep, /firstBidNotifiedAt: null/);
  assert.match(sweep, /reserveMetNotifiedAt: null/);
  assert.match(sweep, /\$expr: \{ \$gte: \['\$currentBidMinor', '\$reserveMinor'\] \}/);
});

test('plan counts and changes nothing', async () => {
  const calls = [];
  const Auction = {
    countDocuments: async (f) => { calls.push(['count', f]); return f.firstBidNotifiedAt === null ? 4 : 2; },
    updateMany: async () => { throw new Error('plan must not write'); },
  };
  assert.deepEqual(await plan({ Auction }), { firstBid: 4, reserveMet: 2 });
  assert.equal(calls.length, 2);
});

test('apply marks both kinds with the given time and reports how many', async () => {
  const when = new Date('2026-12-28T07:00:00Z');
  const writes = [];
  const Auction = {
    updateMany: async (f, u) => { writes.push([f, u]); return { modifiedCount: f.firstBidNotifiedAt === null ? 5 : 3 }; },
  };
  assert.deepEqual(await apply({ Auction, now: when }), { firstBid: 5, reserveMet: 3 });
  assert.equal(writes[0][1].$set.firstBidNotifiedAt, when);
  assert.equal(writes[1][1].$set.reserveMetNotifiedAt, when);
  assert.equal(writes[0][0].status, 'live');
  assert.equal(writes[1][0].status, 'live');
});

test('the script is report-only unless --apply is given, and prints counts only', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'markAuctionNoticesSent.js'), 'utf8');
  assert.match(src, /process\.argv\.includes\('--apply'\)/);
  assert.match(src, /if \(!doApply\)/);
  assert.doesNotMatch(src, /console\.log\([^)]*(seller|bidder|title|email|amount)/i);
});

test('the helper is described in docs/COMMANDS.md', () => {
  const doc = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'COMMANDS.md'), 'utf8');
  assert.match(doc, /node scripts\/markAuctionNoticesSent\.js/);
});

// =============================================================
// END OF FILE: backend/tests/auctionNoticeBackfill.test.js
// PROJECT: Rotavo Motors
// =============================================================