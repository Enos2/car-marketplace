// =============================================================
// FILE: backend/tests/offerReminders.test.js
// PROJECT: Rotavo Motors
// =============================================================
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { isDue, whoActs, hoursLeft, messageFor, sendOfferReminders } = require('../src/services/offerReminders');

const NOW = new Date('2026-12-23T10:00:00Z');
const inHours = (h) => new Date(NOW.getTime() + h * 3600000);
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

function offer(over = {}) {
  return {
    _id: 'o' + Math.random(), status: 'pending', open: true, expiresAt: inHours(5), reminderSentAt: null,
    seller: 'S1', buyer: 'B1', amount: 123456700, vehicle: { year: 2019, make: 'Toyota', model: 'Prado' }, ...over,
  };
}

function fakeOffer(rows, { claimWins = true } = {}) {
  const calls = { find: null, updates: [] };
  return {
    calls,
    find(q) { calls.find = q; return { populate() { return this; }, limit: async () => rows }; },
    async updateOne(filter, upd) { calls.updates.push({ filter, upd }); return { modifiedCount: claimWins ? 1 : 0 }; },
  };
}

test('whoActs: pending -> seller, countered -> buyer, others nobody', () => {
  assert.equal(whoActs({ status: 'pending' }), 'seller');
  assert.equal(whoActs({ status: 'countered' }), 'buyer');
  assert.equal(whoActs({ status: 'accepted' }), null);
  assert.equal(whoActs(null), null);
});

test('isDue: only inside the final 12 hours, once', () => {
  assert.equal(isDue(offer({ expiresAt: inHours(11) }), NOW), true);
  assert.equal(isDue(offer({ expiresAt: inHours(13) }), NOW), false);
  assert.equal(isDue(offer({ expiresAt: inHours(-1) }), NOW), false);
  assert.equal(isDue(offer({ reminderSentAt: NOW }), NOW), false);
  assert.equal(isDue(offer({ status: 'accepted' }), NOW), false);
});

test('hoursLeft rounds up and is at least 1', () => {
  assert.equal(hoursLeft({ expiresAt: inHours(4.2) }, NOW), 5);
  assert.equal(hoursLeft({ expiresAt: new Date(NOW.getTime() + 60000) }, NOW), 1);
});

test('pending offer reminds the seller; counter reminds the buyer', () => {
  const s = messageFor(offer(), NOW);
  assert.equal(s.userId, 'S1');
  assert.equal(s.link, '/seller/offers');
  const b = messageFor(offer({ status: 'countered' }), NOW);
  assert.equal(b.userId, 'B1');
  assert.equal(b.link, '/offers');
});

test('message names the car and hours but carries no amount', () => {
  const m = messageFor(offer(), NOW);
  assert.match(m.body, /2019 Toyota Prado/);
  assert.match(m.body, /about 5 hours/);
  assert.doesNotMatch(JSON.stringify(m), /123456700|1,234,567/);
  assert.match(messageFor(offer({ expiresAt: new Date(NOW.getTime() + 1800000) }), NOW).body, /about 1 hour\b/);
});

test('sendOfferReminders claims atomically then notifies the right person', async () => {
  const rows = [offer({ _id: 'a' }), offer({ _id: 'b', status: 'countered' })];
  const M = fakeOffer(rows);
  const sent = [];
  const out = await sendOfferReminders({ Offer: M, notify: async (id, p) => sent.push([id, p]), now: NOW });
  assert.deepEqual(out, { examined: 2, sent: 2, skipped: 0, failed: 0 });
  assert.deepEqual(sent.map((x) => x[0]), ['S1', 'B1']);
  assert.equal(sent[0][1].type, 'offer.update');
  assert.equal(M.calls.find.open, true);
  assert.equal(M.calls.find.reminderSentAt, null);
  assert.equal(M.calls.updates[0].filter.reminderSentAt, null);
  assert.equal(M.calls.updates[0].filter.status, 'pending');
  assert.deepEqual(M.calls.updates[0].upd, { $set: { reminderSentAt: NOW } });
});

test('lost claim means no notification', async () => {
  const sent = [];
  const out = await sendOfferReminders({ Offer: fakeOffer([offer()], { claimWins: false }), notify: async () => sent.push(1), now: NOW });
  assert.equal(sent.length, 0);
  assert.equal(out.skipped, 1);
});

test('one failing notification does not stop the others', async () => {
  const rows = [offer({ seller: 'BAD' }), offer({ seller: 'OK' })];
  const sent = [];
  const out = await sendOfferReminders({
    Offer: fakeOffer(rows),
    notify: async (id) => { if (id === 'BAD') throw new Error('x'); sent.push(id); },
    now: NOW,
  });
  assert.deepEqual(sent, ['OK']);
  assert.equal(out.failed, 1);
  assert.equal(out.sent, 1);
});

test('rows that are not due are skipped without a claim', async () => {
  const M = fakeOffer([offer({ expiresAt: inHours(30) })]);
  const out = await sendOfferReminders({ Offer: M, notify: async () => { throw new Error('no'); }, now: NOW });
  assert.equal(out.skipped, 1);
  assert.equal(M.calls.updates.length, 0);
});

test('wiring: model field, counter reset, cron', () => {
  assert.match(read('src/models/Offer.js'), /reminderSentAt:\s*\{ type: Date, default: null \}/);
  assert.match(read('src/controllers/offerController.js'), /set\.reminderSentAt = null/);
  const cron = read('src/jobs/offerExpiryCron.js');
  assert.match(cron, /sendOfferReminders\(\{ Offer, notify \}\)/);
  assert.match(cron, /sendLeadNudges\(\{ Inquiry, notify \}\)/);
  assert.match(cron, /withLock\('offer-expiry'/);
});

// =============================================================
// END OF FILE: backend/tests/offerReminders.test.js
// PROJECT: Rotavo Motors
// =============================================================