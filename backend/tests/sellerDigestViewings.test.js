// =============================================================
// FILE: backend/tests/sellerDigestViewings.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The weekly seller email lists viewings whose outcome was never recorded
//   (same count as the dashboard), and still works when no Viewing model is given.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { sendWeeklyDigests } = require('../src/services/sellerDigest');

const now = new Date('2026-12-28T05:00:00Z'); // Monday 08:00 Nairobi

function world({ viewings } = {}) {
  const mails = [];
  const viewingCalls = [];
  const zero = async () => 0;
  const w = {
    User: { find: () => ({ select() { return this; }, limit() { return this; }, lean: async () => [{ _id: 'a', email: 'a@x.test', name: 'A' }] }) },
    DigestLog: { create: async () => {}, updateOne: async () => ({}) },
    Vehicle: { countDocuments: zero, find: () => ({ sort() { return this; }, limit() { return this; }, select() { return this; }, lean: async () => [] }) },
    Inquiry: { countDocuments: zero },
    Offer: { countDocuments: zero },
    Payment: { countDocuments: zero, find: () => ({ select() { return this; }, limit() { return this; }, lean: async () => [] }) },
    buttonEmail: async (m) => { mails.push(m); return { ok: true }; },
    base: 'https://rotavo.test',
    now,
    mails,
    viewingCalls,
  };
  if (viewings) {
    w.Viewing = { find: (f) => { viewingCalls.push(f); return { select() { return this; }, limit() { return this; }, lean: async () => viewings }; } };
  }
  return w;
}

test('a seller with unrecorded past viewings gets them in the email', async () => {
  const w = world({ viewings: [{ date: '2026-12-26', startTime: '10:00' }, { date: '2026-12-27', startTime: '15:00' }] });
  const out = await sendWeeklyDigests(w);
  assert.equal(out.sent, 1);
  assert.equal(w.viewingCalls[0].seller, 'a');
  const text = w.mails[0].paragraphs.join('\n');
  assert.match(text, /2 viewings have passed\. Record how they went/);
});

test('future viewings are not listed, and a quiet seller still gets nothing', async () => {
  const w = world({ viewings: [{ date: '2026-12-28', startTime: '14:00' }] });
  const out = await sendWeeklyDigests(w);
  assert.equal(out.sent, 0);
  assert.equal(out.skipped, 1);
});

test('without a Viewing model the digest behaves as before', async () => {
  const w = world();
  const out = await sendWeeklyDigests(w);
  assert.equal(out.skipped, 1);
});

test('the cron passes the model and the time zone offset', () => {
  const c = fs.readFileSync(path.join(__dirname, '..', 'src/jobs/sellerDigestCron.js'), 'utf8');
  assert.match(c, /Payment, Viewing(, Review)?(, Message)?(, Auction)?,\s+offsetMinutes: env\.VIEWING_TZ_OFFSET_MINUTES/);
});

// =============================================================
// END OF FILE: backend/tests/sellerDigestViewings.test.js
// PROJECT: Rotavo Motors
// =============================================================