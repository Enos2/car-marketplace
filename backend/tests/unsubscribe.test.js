// =============================================================
// FILE: backend/tests/unsubscribe.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for the one-click "stop these emails" link: the signed token
//   (valid, tampered, expired, wrong secret, junk), the controller (turns
//   alerts off, the same answer for a bad link, never touches the database
//   on a bad link) and the digest emails (the link is in the footnote only
//   when one is supplied). No database and no network are used.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const { signUnsubscribeToken, verifyUnsubscribeToken, LIFETIME_DAYS } = require('../src/services/unsubscribeToken');
const { buildDigest } = require('../src/services/sellerDigest');
const { buildBuyerDigest } = require('../src/services/buyerDigest');

const ID = '64b7f0c2a1b2c3d4e5f60718';
const SECRET = 'unit-test-secret-unit-test-secret-1234';
const now = new Date('2026-12-14T06:00:00Z');

test('token: a fresh token verifies and returns the same user id', () => {
  const t = signUnsubscribeToken(ID, { secret: SECRET, now });
  assert.match(t, /^[a-f0-9]{24}\.\d+\.[a-f0-9]{64}$/);
  assert.deepEqual(verifyUnsubscribeToken(t, { secret: SECRET, now }), { ok: true, userId: ID });
});

test('token: works with the real configured secret when none is passed', () => {
  const t = signUnsubscribeToken(ID);
  assert.equal(verifyUnsubscribeToken(t).ok, true);
});

test('token: expires after the lifetime but not before', () => {
  const t = signUnsubscribeToken(ID, { secret: SECRET, now });
  const day = 86400000;
  assert.equal(verifyUnsubscribeToken(t, { secret: SECRET, now: new Date(now.getTime() + (LIFETIME_DAYS - 1) * day) }).ok, true);
  assert.equal(verifyUnsubscribeToken(t, { secret: SECRET, now: new Date(now.getTime() + (LIFETIME_DAYS + 1) * day) }).ok, false);
});

test('token: changing the user id, the expiry or the signature, or using another secret, fails', () => {
  const t = signUnsubscribeToken(ID, { secret: SECRET, now });
  const [id, exp, sig] = t.split('.');
  const other = '64b7f0c2a1b2c3d4e5f60719';
  assert.equal(verifyUnsubscribeToken(`${other}.${exp}.${sig}`, { secret: SECRET, now }).ok, false);
  assert.equal(verifyUnsubscribeToken(`${id}.${Number(exp) + 100000}.${sig}`, { secret: SECRET, now }).ok, false);
  assert.equal(verifyUnsubscribeToken(`${id}.${exp}.${'0'.repeat(64)}`, { secret: SECRET, now }).ok, false);
  assert.equal(verifyUnsubscribeToken(t, { secret: 'a-different-secret-a-different-secret-99', now }).ok, false);
});

test('token: junk is refused without throwing', () => {
  for (const junk of [undefined, null, 42, {}, '', 'abc', 'a.b', 'a.b.c.d', `${ID}.x.y`, 'x'.repeat(500)]) {
    assert.deepEqual(verifyUnsubscribeToken(junk, { secret: SECRET, now }), { ok: false });
  }
  assert.throws(() => signUnsubscribeToken('not-an-id'));
});

// ---------- controller ---------------------------------------------------
function loadController(updates) {
  const modelPath = require.resolve('../src/models/User');
  const real = require.cache[modelPath];
  require.cache[modelPath] = { id: modelPath, filename: modelPath, loaded: true, exports: { updateOne: async (...a) => { updates.push(a); return {}; } } };
  const ctrlPath = require.resolve('../src/controllers/unsubscribeController');
  delete require.cache[ctrlPath];
  const ctrl = require('../src/controllers/unsubscribeController');
  delete require.cache[ctrlPath];
  if (real) require.cache[modelPath] = real; else delete require.cache[modelPath];
  return ctrl;
}

function call(handler, body) {
  return new Promise((resolve) => {
    const res = { json: (x) => resolve({ ok: true, body: x }) };
    handler({ body }, res, (err) => resolve({ ok: false, err }));
  });
}

test('controller: a valid link switches email alerts off for that user only', async () => {
  const updates = [];
  const { unsubscribe } = loadController(updates);
  const r = await call(unsubscribe, { token: signUnsubscribeToken(ID) });
  assert.equal(r.ok, true);
  assert.deepEqual(r.body, { data: { ok: true } });
  assert.deepEqual(updates, [[{ _id: ID }, { $set: { 'notificationPrefs.emailAlerts': false } }]]);
  await call(unsubscribe, { token: signUnsubscribeToken(ID) });
  assert.equal(updates.length, 2); // same result when run twice
});

test('controller: a bad, expired or missing link gives one generic 400 and changes nothing', async () => {
  const updates = [];
  const { unsubscribe } = loadController(updates);
  const expired = signUnsubscribeToken(ID, { now: new Date('2020-01-01T00:00:00Z') });
  for (const body of [{ token: 'junk' }, { token: expired }, {}, undefined]) {
    const r = await call(unsubscribe, body);
    assert.equal(r.ok, false);
    assert.equal(r.err.status, 400);
    assert.match(r.err.message, /not valid any more/);
  }
  assert.deepEqual(updates, []);
});

// ---------- digest wording -----------------------------------------------
test('digest emails: the one-click link is in the footnote only when given', () => {
  const summary = { week: { enquiries: 1, offers: 0, sold: 0 }, attention: [], promotions: { running: 0 }, spend: {} };
  const link = 'https://rotavo.test/unsubscribe?t=abc';
  assert.match(buildDigest({ summary, base: 'https://rotavo.test', unsubscribeUrl: link }).footnote, /one click: https:\/\/rotavo.test\/unsubscribe\?t=abc\nOr change your notification settings/);
  assert.match(buildDigest({ summary, base: 'https://rotavo.test' }).footnote, /Turn it off any time in your notification settings/);
  const sold = [{ _id: 's', year: 2019, make: 'Subaru', model: 'Forester' }];
  assert.match(buildBuyerDigest({ drops: [], sold, base: 'https://rotavo.test', unsubscribeUrl: link }).footnote, /one click: https:\/\/rotavo.test\/unsubscribe\?t=abc/);
  assert.doesNotMatch(buildBuyerDigest({ drops: [], sold, base: 'https://rotavo.test' }).footnote, /one click/);
});

test('buyer digest sending: each email gets that buyer\'s own link', async () => {
  const { sendBuyerDigests } = require('../src/services/buyerDigest');
  const soldCar = { _id: 'c1', year: 2019, make: 'Subaru', model: 'Forester', status: 'sold', soldAt: new Date(now.getTime() - 86400000) };
  const User = { find: () => ({ select() { return this; }, limit() { return this; }, lean: async () => [{ _id: 'u1', email: 'a@x.test' }, { _id: 'u2', email: 'b@x.test' }] }) };
  const BuyerDigestLog = { create: async () => ({}), updateOne: async () => ({}) };
  const Favorite = { find: () => ({ select() { return this; }, limit() { return this; }, lean: async () => [{ vehicle: 'c1' }] }) };
  const Vehicle = { find: () => ({ select() { return this; }, lean: async () => [soldCar] }) };
  const mails = [];
  await sendBuyerDigests({
    User, Favorite, Vehicle, BuyerDigestLog, now, base: 'https://rotavo.test',
    buttonEmail: async (m) => { mails.push(m); return { ok: true }; },
    makeUnsubscribeUrl: (id) => `https://rotavo.test/unsubscribe?t=for-${id}`,
  });
  assert.match(mails[0].footnote, /t=for-u1/);
  assert.match(mails[1].footnote, /t=for-u2/);
});

// =============================================================
// END OF FILE: backend/tests/unsubscribe.test.js
// PROJECT: Rotavo Motors
// =============================================================