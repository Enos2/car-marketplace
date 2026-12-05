// =============================================================
// FILE: backend/tests/sellerDigest.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for the weekly seller digest email: the Kenyan week label,
//   the wording (quiet sellers get nothing, no personal data about
//   buyers, an opt-out line), and sending (only opted-in verified
//   sellers are asked for, each seller is claimed once per week, a second
//   run sends nothing, one failure does not stop the others).
//   No database and no network are used.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const { isoWeek, buildDigest, sendWeeklyDigests } = require('../src/services/sellerDigest');

test('isoWeek: Kenyan weeks, year boundaries and Sunday night', () => {
  assert.equal(isoWeek(new Date('2026-12-05T10:00:00Z')), '2026-W49');
  assert.equal(isoWeek(new Date('2026-12-06T20:59:00Z')), '2026-W49'); // Sunday 23:59 Nairobi
  assert.equal(isoWeek(new Date('2026-12-06T21:00:00Z')), '2026-W50'); // Monday 00:00 Nairobi
  assert.equal(isoWeek(new Date('2027-01-01T10:00:00Z')), '2026-W53');
  assert.equal(isoWeek(new Date('2024-12-30T10:00:00Z')), '2025-W01');
});

const busy = {
  week: { enquiries: 3, offers: 1, sold: 0 },
  attention: [{ code: 'offers_waiting', severity: 'high', count: 1, text: '1 offer is waiting for your answer', link: '/seller/offers' }],
  promotions: { running: 2, soonestEndsInDays: 1 },
  spend: { last30DaysKes: 600, totalKes: 900 },
};

test('buildDigest: wording, link and opt-out line', () => {
  const m = buildDigest({ summary: busy, name: 'Amina Wanjiru', base: 'https://rotavo.test/' });
  const all = [m.subject, ...m.paragraphs].join('\n');
  assert.match(m.subject, /1 thing needs you/);
  assert.match(all, /^.*Hi Amina,/m);
  assert.match(all, /3 enquiries, 1 offer, 0 sold/);
  assert.match(all, /- 1 offer is waiting/);
  assert.match(all, /next ends in 1 day\)/);
  assert.match(all, /KES 600/);
  assert.equal(m.ctaUrl, 'https://rotavo.test/seller');
  assert.match(m.footnote, /https:\/\/rotavo.test\/notifications\/preferences/);
});

test('buildDigest: a quiet week sends nothing', () => {
  const quiet = { week: { enquiries: 0, offers: 0, sold: 0 }, attention: [], promotions: { running: 0, soonestEndsInDays: null }, spend: { last30DaysKes: 0 } };
  assert.equal(buildDigest({ summary: quiet, base: 'https://x' }), null);
  assert.equal(buildDigest({ summary: null, base: 'https://x' }), null);
});

// ---------- sending ------------------------------------------------------
const now = new Date('2026-12-07T05:00:00Z'); // Monday 08:00 Nairobi

function world({ sellers, failFor = [] }) {
  const logs = new Set();
  const asked = [];
  const User = { find: (f) => { asked.push(f); return { select() { return this; }, limit() { return this; }, lean: async () => sellers }; } };
  const DigestLog = {
    create: async ({ user, week }) => {
      const k = `${user}:${week}`;
      if (logs.has(k)) { const e = new Error('dup'); e.code = 11000; throw e; }
      logs.add(k);
    },
    updateOne: async () => ({}),
  };
  const count = (v) => async () => v;
  const Vehicle = {
    countDocuments: count(0),
    find: () => ({ sort() { return this; }, limit() { return this; }, select() { return this; }, lean: async () => [] }),
  };
  const Inquiry = { countDocuments: async (f) => (f.createdAt ? 2 : 0) };
  const Offer = { countDocuments: count(0) };
  const Payment = { countDocuments: count(0), find: () => ({ select() { return this; }, limit() { return this; }, lean: async () => [] }) };
  const mails = [];
  const buttonEmail = async (m) => {
    if (failFor.includes(m.to)) return { ok: false };
    mails.push(m);
    return { ok: true };
  };
  return { User, DigestLog, Vehicle, Inquiry, Offer, Payment, buttonEmail, base: 'https://rotavo.test', now, asked, mails };
}

test('send: asks only for active, verified sellers who opted in to email alerts', async () => {
  const w = world({ sellers: [] });
  await sendWeeklyDigests(w);
  const f = w.asked[0];
  assert.equal(f.role, 'seller');
  assert.equal(f.status, 'active');
  assert.deepEqual(f.emailVerifiedAt, { $ne: null });
  assert.equal(f['notificationPrefs.emailAlerts'], true);
});

test('send: one email per seller per week; a second run sends nothing', async () => {
  const w = world({ sellers: [{ _id: 'a', email: 'a@x.test', name: 'A' }, { _id: 'b', email: 'b@x.test', name: 'B' }] });
  const first = await sendWeeklyDigests(w);
  assert.deepEqual(first, { examined: 2, sent: 2, skipped: 0, failed: 0 });
  assert.deepEqual(w.mails.map((m) => m.to), ['a@x.test', 'b@x.test']);
  const second = await sendWeeklyDigests(w);
  assert.deepEqual(second, { examined: 2, sent: 0, skipped: 2, failed: 0 });
  assert.equal(w.mails.length, 2);
});

test('send: one failing seller does not stop the others; a seller without email is skipped', async () => {
  const w = world({
    sellers: [{ _id: 'a', email: 'a@x.test' }, { _id: 'b', email: 'b@x.test' }, { _id: 'c' }],
    failFor: ['a@x.test'],
  });
  const out = await sendWeeklyDigests(w);
  assert.deepEqual(out, { examined: 3, sent: 1, skipped: 1, failed: 1 });
  assert.deepEqual(w.mails.map((m) => m.to), ['b@x.test']);
});

test('send: a throwing sender is counted as failed, never thrown', async () => {
  const w = world({ sellers: [{ _id: 'a', email: 'a@x.test' }] });
  w.buttonEmail = async () => { throw new Error('smtp down'); };
  const out = await sendWeeklyDigests(w);
  assert.equal(out.failed, 1);
});

// =============================================================
// END OF FILE: backend/tests/sellerDigest.test.js
// PROJECT: Rotavo Motors
// =============================================================
