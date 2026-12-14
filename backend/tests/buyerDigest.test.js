// =============================================================
// FILE: backend/tests/buyerDigest.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for the weekly buyer digest email: which saved cars count as a
//   price drop or a sale (last 7 days only), the wording (nothing is sent
//   when nothing changed, an opt-out line, no phone numbers), and sending
//   (only opted-in verified buyers are asked for, each buyer is claimed
//   once per week, a second run sends nothing, one failure does not stop
//   the others). No database and no network are used.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const { pickChanges, buildBuyerDigest, sendBuyerDigests } = require('../src/services/buyerDigest');

const now = new Date('2026-12-12T06:00:00Z'); // Saturday 09:00 Nairobi
const daysAgo = (n) => new Date(now.getTime() - n * 86400000);

const cars = [
  { _id: 'd1', year: 2018, make: 'Toyota', model: 'Prado', status: 'published', priceAmount: 550000000, priceCurrency: 'KES', priceDroppedAt: daysAgo(2), priceDropPercent: 5 },
  { _id: 'd2', year: 2016, make: 'Mazda', model: 'CX-5', status: 'published', priceAmount: 250000000, priceCurrency: 'KES', priceDroppedAt: daysAgo(1), priceDropPercent: 8.5 },
  { _id: 'old', year: 2015, make: 'Honda', model: 'Fit', status: 'published', priceAmount: 90000000, priceCurrency: 'KES', priceDroppedAt: daysAgo(10), priceDropPercent: 4 },
  { _id: 's1', year: 2019, make: 'Subaru', model: 'Forester', status: 'sold', soldAt: daysAgo(3) },
  { _id: 'sold-long-ago', year: 2014, make: 'Nissan', model: 'Note', status: 'sold', soldAt: daysAgo(30) },
  { _id: 'plain', year: 2020, make: 'Kia', model: 'Sportage', status: 'published', priceDropPercent: 0 },
];

test('pickChanges: recent drops (biggest first) and recent sales only', () => {
  const { drops, sold } = pickChanges(cars, now);
  assert.deepEqual(drops.map((v) => v._id), ['d2', 'd1']);
  assert.deepEqual(sold.map((v) => v._id), ['s1']);
  assert.deepEqual(pickChanges(null, now), { drops: [], sold: [] });
});

test('buildBuyerDigest: wording, links and opt-out line', () => {
  const m = buildBuyerDigest({ ...pickChanges(cars, now), name: 'Amina Wanjiru', base: 'https://rotavo.test/' });
  const all = [m.subject, ...m.paragraphs].join('\n');
  assert.match(m.subject, /Price drop on 2 cars you saved/);
  assert.match(all, /Hi Amina,/);
  assert.match(all, /2016 Mazda CX-5: now KES 2,500,000 \(down 8.5%\)\. https:\/\/rotavo.test\/vehicles\/d2/);
  assert.match(all, /Sold this week:\n- 2019 Subaru Forester/);
  assert.equal(m.ctaUrl, 'https://rotavo.test/favorites');
  assert.match(m.footnote, /https:\/\/rotavo.test\/notifications\/preferences/);
  assert.doesNotMatch(all, /phone|\+254|07\d{8}/i);
});

test('buildBuyerDigest: only sales gives a sold subject; nothing changed sends nothing', () => {
  const m = buildBuyerDigest({ drops: [], sold: [cars[3]], base: 'https://x' });
  assert.equal(m.subject, 'A car you saved has been sold');
  assert.equal(buildBuyerDigest({ drops: [], sold: [], base: 'https://x' }), null);
});

test('buildBuyerDigest: long lists are cut with a "more" line', () => {
  const many = Array.from({ length: 11 }, (_, i) => ({ _id: `v${i}`, year: 2020, make: 'A', model: 'B', priceAmount: 100, priceCurrency: 'KES', priceDropPercent: 3 }));
  const m = buildBuyerDigest({ drops: many, sold: [], base: 'https://x' });
  assert.equal(m.paragraphs.filter((p) => p.startsWith('- ')).length, 8);
  assert.match(m.paragraphs.join('\n'), /…and 3 more\./);
});

function world({ buyers, saved = {}, failFor = [] }) {
  const logs = new Set();
  const asked = [];
  const User = { find: (f) => { asked.push(f); return { select() { return this; }, limit() { return this; }, lean: async () => buyers }; } };
  const BuyerDigestLog = {
    create: async ({ user, week }) => {
      const k = `${user}:${week}`;
      if (logs.has(k)) { const e = new Error('dup'); e.code = 11000; throw e; }
      logs.add(k);
    },
    updateOne: async () => ({}),
  };
  const Favorite = { find: ({ user }) => ({ select() { return this; }, limit() { return this; }, lean: async () => (saved[user] || []).map((vehicle) => ({ vehicle })) }) };
  const Vehicle = { find: (f) => ({ select() { return this; }, lean: async () => cars.filter((c) => f._id.$in.includes(c._id)) }) };
  const mails = [];
  const buttonEmail = async (m) => {
    if (failFor.includes(m.to)) return { ok: false };
    mails.push(m);
    return { ok: true };
  };
  return { User, Favorite, Vehicle, BuyerDigestLog, buttonEmail, base: 'https://rotavo.test', now, asked, mails };
}

test('send: asks only for active, verified buyers who opted in to email alerts', async () => {
  const w = world({ buyers: [] });
  await sendBuyerDigests(w);
  const f = w.asked[0];
  assert.equal(f.role, 'buyer');
  assert.equal(f.status, 'active');
  assert.deepEqual(f.emailVerifiedAt, { $ne: null });
  assert.equal(f['notificationPrefs.emailAlerts'], true);
});

test('send: one email per buyer per week; a second run sends nothing', async () => {
  const w = world({
    buyers: [{ _id: 'a', email: 'a@x.test', name: 'A' }, { _id: 'b', email: 'b@x.test' }],
    saved: { a: ['d1'], b: ['s1'] },
  });
  assert.deepEqual(await sendBuyerDigests(w), { examined: 2, sent: 2, skipped: 0, failed: 0 });
  assert.deepEqual(w.mails.map((m) => m.to), ['a@x.test', 'b@x.test']);
  assert.deepEqual(await sendBuyerDigests(w), { examined: 2, sent: 0, skipped: 2, failed: 0 });
  assert.equal(w.mails.length, 2);
});

test('send: buyers with no saved cars or no changes get nothing', async () => {
  const w = world({
    buyers: [{ _id: 'a', email: 'a@x.test' }, { _id: 'b', email: 'b@x.test' }],
    saved: { b: ['old', 'plain'] },
  });
  assert.deepEqual(await sendBuyerDigests(w), { examined: 2, sent: 0, skipped: 2, failed: 0 });
});

test('send: a failing buyer does not stop others; no email address is skipped; a throwing sender is counted', async () => {
  const w = world({
    buyers: [{ _id: 'a', email: 'a@x.test' }, { _id: 'b', email: 'b@x.test' }, { _id: 'c' }],
    saved: { a: ['d1'], b: ['d1'] },
    failFor: ['a@x.test'],
  });
  assert.deepEqual(await sendBuyerDigests(w), { examined: 3, sent: 1, skipped: 1, failed: 1 });
  const w2 = world({ buyers: [{ _id: 'a', email: 'a@x.test' }], saved: { a: ['d1'] } });
  w2.buttonEmail = async () => { throw new Error('smtp down'); };
  assert.equal((await sendBuyerDigests(w2)).failed, 1);
});

// =============================================================
// END OF FILE: backend/tests/buyerDigest.test.js
// PROJECT: Rotavo Motors
// =============================================================