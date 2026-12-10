// =============================================================
// FILE: backend/tests/away.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks seller away mode: date and note rules (Kenya-time end of day,
//   not in the past, at most 90 days, note length), what buyers see, and
//   the profile update and public seller endpoints with stand-in database
//   calls.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const User = require('../src/models/User');
const SellerProfile = require('../src/models/SellerProfile');
const Inquiry = require('../src/models/Inquiry');
const Review = require('../src/models/Review');
const { parseAway, publicAway, endOfDay, MAX_NOTE } = require('../src/services/awayService');
const { getPublicSeller, updateMyProfile } = require('../src/controllers/sellerController');

const NOW = new Date('2026-12-10T10:00:00Z');

test('the date means the end of that day in Kenya time', () => {
  assert.equal(endOfDay('2026-12-20').toISOString(), '2026-12-20T20:59:59.000Z');
  assert.equal(endOfDay('2026-02-31'), null);
  assert.equal(endOfDay('20-12-2026'), null);
  assert.equal(endOfDay(20261220), null);
});

test('a valid date and note are accepted', () => {
  const out = parseAway({ awayUntil: '2026-12-20', awayNote: '  On safari,   back soon  ' }, NOW);
  assert.equal(out.awayUntil.toISOString(), '2026-12-20T20:59:59.000Z');
  assert.equal(out.awayNote, 'On safari, back soon');
});

test('today is still allowed, yesterday is not', () => {
  assert.ok(parseAway({ awayUntil: '2026-12-10' }, NOW).awayUntil);
  assert.throws(() => parseAway({ awayUntil: '2026-12-09' }, NOW), /past/);
});

test('more than 90 days ahead is rejected', () => {
  assert.ok(parseAway({ awayUntil: '2027-03-09' }, NOW).awayUntil);
  assert.throws(() => parseAway({ awayUntil: '2027-03-30' }, NOW), /90 days/);
});

test('a bad date, a long note or a note without a date is rejected', () => {
  assert.throws(() => parseAway({ awayUntil: 'tomorrow' }, NOW), /not valid/);
  assert.throws(() => parseAway({ awayUntil: '2026-12-20', awayNote: 'x'.repeat(MAX_NOTE + 1) }, NOW), /at most/);
  assert.throws(() => parseAway({ awayUntil: '2026-12-20', awayNote: { a: 1 } }, NOW), /text/);
  assert.throws(() => parseAway({ awayNote: 'hello' }, NOW), /date/);
});

test('control characters are removed from the note', () => {
  const out = parseAway({ awayUntil: '2026-12-20', awayNote: 'Back\u0000\nsoon\t!' }, NOW);
  assert.equal(out.awayNote, 'Back soon !');
});

test('an empty date clears the notice and the note; no fields changes nothing', () => {
  assert.deepEqual(parseAway({ awayUntil: '' }, NOW), { awayUntil: null, awayNote: '' });
  assert.deepEqual(parseAway({ awayUntil: null, awayNote: 'ignored' }, NOW), { awayUntil: null, awayNote: '' });
  assert.deepEqual(parseAway({ about: 'x' }, NOW), {});
  assert.deepEqual(parseAway(undefined, NOW), {});
});

test('buyers see the notice only until the date has passed', () => {
  const profile = { awayUntil: new Date('2026-12-20T20:59:59Z'), awayNote: 'Travelling' };
  const out = publicAway(profile, NOW);
  assert.equal(out.untilDate, '2026-12-20');
  assert.equal(out.note, 'Travelling');
  assert.equal(publicAway(profile, new Date('2026-12-21T00:00:00Z')), null);
  assert.equal(publicAway({ awayUntil: null }, NOW), null);
  assert.equal(publicAway({}, NOW), null);
  assert.equal(publicAway(null, NOW), null);
});

const SELLER = 'a'.repeat(24);

function stubs(profile) {
  const saved = [];
  const put = (o, n, f) => { saved.push([o, n, o[n]]); o[n] = f; };
  put(User, 'findById', () => ({ select: () => ({ lean: async () => ({ _id: SELLER, name: 'Amina', role: 'seller', verificationStatus: 'verified', contactPreferences: {} }) }) }));
  put(SellerProfile, 'findOne', () => ({ lean: async () => profile }));
  put(Review, 'aggregate', async () => []);
  put(Review, 'find', () => ({ select: () => ({ lean: async () => [] }), lean: async () => [] }));
  put(Review, 'countDocuments', async () => 0);
  put(Inquiry, 'find', () => { const c = { select: () => c, sort: () => c, limit: () => c, lean: async () => [] }; return c; });
  return () => saved.reverse().forEach(([o, n, f]) => { o[n] = f; });
}

const callPublic = () => new Promise((resolve, reject) => getPublicSeller({ params: { id: SELLER } }, { json: resolve }, reject));

test('public seller page carries the away notice while it applies', async () => {
  const future = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
  const restore = stubs({ sellerType: 'dealer', businessName: 'K', about: '', location: {}, awayUntil: future, awayNote: 'Back Monday' });
  try {
    const out = await callPublic();
    assert.equal(out.data.away.note, 'Back Monday');
  } finally { restore(); }
});

test('public seller page has no away notice once it has passed', async () => {
  const restore = stubs({ sellerType: 'dealer', businessName: 'K', about: '', location: {}, awayUntil: new Date(Date.now() - 1000), awayNote: 'old' });
  try {
    assert.equal((await callPublic()).data.away, null);
  } finally { restore(); }
});

test('updating the profile saves the away fields and rejects bad ones', async () => {
  const saved = [];
  const original = SellerProfile.findOneAndUpdate;
  SellerProfile.findOneAndUpdate = async (filter, update) => { saved.push(update); return { ok: true }; };
  const call = (body) => new Promise((resolve, reject) => updateMyProfile({ userId: SELLER, body }, { json: resolve }, reject));
  try {
    const day = new Date(Date.now() + 5 * 86400000 + 3 * 3600000).toISOString().slice(0, 10);
    await call({ awayUntil: day, awayNote: 'Holiday' });
    assert.equal(saved[0].$set.awayNote, 'Holiday');
    assert.ok(saved[0].$set.awayUntil instanceof Date);
    await call({ awayUntil: '' });
    assert.equal(saved[1].$set.awayUntil, null);
    const before = saved.length;
    await assert.rejects(call({ awayUntil: '2001-01-01' }), (e) => e.statusCode === 400 || e.status === 400);
    assert.equal(saved.length, before);
  } finally { SellerProfile.findOneAndUpdate = original; }
});

// =============================================================
// END OF FILE: backend/tests/away.test.js
// PROJECT: Rotavo Motors
// =============================================================