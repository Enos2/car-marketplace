// =============================================================
// FILE: backend/tests/reportHold.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks the report protections: the hold rules (three different trusted
//   people, serious reasons, own seller and guests and young accounts do not
//   count, an approval resets the count), and the controller with stand-in
//   database calls (a repeat report is not stacked; a live listing is held,
//   the seller told and the hold audited; a failure never fails the report).
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const Report = require('../src/models/Report');
const Vehicle = require('../src/models/Vehicle');
const User = require('../src/models/User');
const AuditLog = require('../src/models/AuditLog');
const Notification = require('../src/models/Notification');
const rules = require('../src/services/reportHoldRules');
const { createReport } = require('../src/controllers/reportController');

const NOW = new Date('2026-12-10T09:00:00Z');
const daysAgo = (n) => new Date(NOW.getTime() - n * 86400000);
const id = (c) => c.repeat(24);
const SELLER = id('s').replace(/s/g, '5');
const trusted = { status: 'active', emailVerifiedAt: daysAgo(30), createdAt: daysAgo(30) };
const live = { status: 'published', seller: SELLER, publishedAt: daysAgo(20) };
const rep = (who, over = {}) => ({ reportedBy: who, reason: 'fraud', createdAt: daysAgo(1), ...over });
const users = (...ids) => new Map(ids.map((i) => [i, trusted]));

test('three different trusted people reporting a live listing holds it', () => {
  const a = id('a'); const b = id('b'); const c = id('c');
  assert.deepEqual(rules.evaluate(live, [rep(a), rep(b), rep(c)], users(a, b, c), NOW), { hold: true, count: 3 });
  assert.equal(rules.evaluate(live, [rep(a), rep(b)], users(a, b), NOW).hold, false);
});

test('one person reporting many times counts once', () => {
  const a = id('a');
  assert.deepEqual(rules.evaluate(live, [rep(a), rep(a), rep(a)], users(a), NOW), { hold: false, count: 1 });
});

test('guests, the seller, young, unverified or suspended accounts do not count', () => {
  const a = id('a'); const b = id('b'); const c = id('c'); const d = id('d'); const e = id('e');
  const map = new Map([
    [a, trusted],
    [b, { ...trusted, createdAt: daysAgo(2) }],
    [c, { ...trusted, emailVerifiedAt: null }],
    [d, { ...trusted, status: 'suspended' }],
    [SELLER, trusted],
    [e, trusted],
  ]);
  const reports = [rep(a), rep(b), rep(c), rep(d), rep(SELLER), rep(null), rep(e)];
  assert.deepEqual(rules.evaluate(live, reports, map, NOW), { hold: false, count: 2 });
});

test('only serious reasons, recent reports and reports after the last approval count', () => {
  const a = id('a'); const b = id('b'); const c = id('c');
  const reports = [rep(a, { reason: 'duplicate' }), rep(b, { reason: 'other' }), rep(c, { createdAt: daysAgo(40) })];
  assert.equal(rules.evaluate(live, reports, users(a, b, c), NOW).count, 0);
  const approvedRecently = { ...live, publishedAt: daysAgo(0.5) };
  assert.equal(rules.evaluate(approvedRecently, [rep(a), rep(b), rep(c)], users(a, b, c), NOW).count, 0);
});

test('only live listings are held', () => {
  const a = id('a'); const b = id('b'); const c = id('c');
  for (const status of ['pending', 'draft', 'removed', 'sold']) {
    assert.equal(rules.evaluate({ ...live, status }, [rep(a), rep(b), rep(c)], users(a, b, c), NOW).hold, false, status);
  }
  assert.equal(rules.evaluate(null, [], new Map(), NOW).hold, false);
});

// ---------- controller ----------------------------------------------------

function stubs({ existing = null, reports = [], reporters = [], vehicle = live, failFind = false } = {}) {
  const saved = [];
  const put = (o, n, f) => { saved.push([o, n, o[n]]); o[n] = f; };
  const seen = { created: 0 };
  put(Vehicle, 'exists', async () => ({ _id: 1 }));
  put(Vehicle, 'findById', () => ({ select: () => ({ lean: async () => { if (failFind) throw new Error('db down'); return vehicle; } }) }));
  put(Vehicle, 'findOneAndUpdate', async (f, u) => { seen.hold = { f, u }; return { _id: 1 }; });
  put(Report, 'findOne', () => ({ select: () => ({ lean: async () => existing }) }));
  put(Report, 'find', () => ({ select: () => ({ lean: async () => reports }) }));
  put(Report, 'create', async (d) => { seen.created += 1; return { _id: 'r1', ...d, status: 'open' }; });
  put(User, 'find', () => ({ select: () => ({ lean: async () => reporters }) }));
  put(User, 'findById', () => ({ select: () => ({ lean: async () => ({}) }) }));
  put(AuditLog, 'create', async (d) => { seen.audit = d; return {}; });
  put(Notification, 'create', async (d) => { seen.notice = d; return {}; });
  return { seen, restore: () => saved.reverse().forEach(([o, n, f]) => { o[n] = f; }) };
}

function post(body, userId) {
  return new Promise((resolve, reject) => {
    const res = { status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); } };
    createReport({ userId, body, ip: '', get: () => '', headers: {} }, res, reject);
  });
}

const BODY = { targetType: 'vehicle', targetId: id('9'), reason: 'fraud' };

test('a repeat report from the same person returns the first one and creates nothing', async () => {
  const s = stubs({ existing: { _id: 'old', targetType: 'vehicle', targetId: id('9'), reason: 'fraud', status: 'open' } });
  try {
    const out = await post(BODY, id('a'));
    assert.equal(out.code, 200);
    assert.equal(out.body.data._id, 'old');
    assert.equal(s.seen.created, 0);
  } finally { s.restore(); }
});

test('the third trusted report holds the listing, tells the seller and audits it', async () => {
  const a = id('a'); const b = id('b'); const c = id('c');
  const s = stubs({
    reports: [rep(a), rep(b), rep(c)],
    reporters: [a, b, c].map((i) => ({ _id: i, ...trusted })),
    vehicle: { ...live, year: 2016, make: 'Toyota', model: 'Prado' },
  });
  try {
    const out = await post(BODY, c);
    assert.equal(out.code, 201);
    assert.deepEqual(s.seen.hold.f, { _id: id('9'), status: 'published' });
    assert.equal(s.seen.hold.u.$set.status, 'pending');
    assert.equal(s.seen.audit.action, 'listing.auto_hold');
    assert.equal(s.seen.audit.metadata.reporters, 3);
    assert.match(s.seen.notice.title, /paused for review/);
    assert.ok(!/report(ed)? by (you|[A-Z])/.test(s.seen.notice.body)); // no names of reporters
  } finally { s.restore(); }
});

test('guest reports are saved but never trigger a hold', async () => {
  const s = stubs({ reports: [rep(id('a')), rep(id('b')), rep(id('c'))] });
  try {
    const out = await post(BODY, undefined);
    assert.equal(out.code, 201);
    assert.equal(s.seen.hold, undefined);
  } finally { s.restore(); }
});

test('a failure while checking never fails the report', async () => {
  const s = stubs({ failFind: true });
  try {
    const out = await post(BODY, id('a'));
    assert.equal(out.code, 201);
    assert.equal(s.seen.created, 1);
  } finally { s.restore(); }
});

// =============================================================
// END OF FILE: backend/tests/reportHold.test.js
// PROJECT: Rotavo Motors
// =============================================================