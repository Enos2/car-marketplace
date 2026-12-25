// =============================================================
// FILE: backend/tests/securityRound15.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for: the new-device sign-in alert (device rules, history check,
//   alert wording and sending), the admin security overview (warning rules,
//   gathering with fake models, sign-in rules) and the per-listing
//   performance summary (numbers, tips, owner-only access).
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const alerts = require('../src/services/signInAlertService');
const sec = require('../src/services/securityOverview');
const perf = require('../src/services/listingPerformance');
const secCtl = require('../src/controllers/adminSecurityController');
const perfCtl = require('../src/controllers/listingPerformanceController');
const sessions = require('../src/services/sessionService');
const AuditLog = require('../src/models/AuditLog');
const RefreshToken = require('../src/models/RefreshToken');
const User = require('../src/models/User');
const Vehicle = require('../src/models/Vehicle');
const Favorite = require('../src/models/Favorite');
const Inquiry = require('../src/models/Inquiry');
const Offer = require('../src/models/Offer');
const Message = require('../src/models/Message');
const app = require('../src/app');

const CHROME_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const CHROME_WIN_NEWER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const SAFARI_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1';
const FIREFOX_LINUX = 'Mozilla/5.0 (X11; Linux x86_64; rv:120.0) Gecko/20100101 Firefox/120.0';

// ---- new-device alert ---------------------------------------------------
test('device label reads browser and system; session labels match', () => {
  assert.equal(alerts.deviceLabel(CHROME_WIN), 'Chrome on Windows');
  assert.equal(alerts.deviceLabel(SAFARI_IOS), 'Safari on iOS');
  assert.equal(alerts.deviceLabel(FIREFOX_LINUX), 'Firefox on Linux');
  assert.equal(alerts.deviceLabel(''), 'Browser on unknown device');
  assert.equal(sessions.describeDevice(CHROME_WIN), 'Chrome on Windows');
});

test('isNewDevice: first ever sign-in is quiet, a browser update is not new, a new browser or system is', () => {
  assert.equal(alerts.isNewDevice([], CHROME_WIN), false);
  assert.equal(alerts.isNewDevice(null, CHROME_WIN), false);
  const history = [{ userAgent: CHROME_WIN }, { userAgent: SAFARI_IOS }];
  assert.equal(alerts.isNewDevice(history, CHROME_WIN_NEWER), false);
  assert.equal(alerts.isNewDevice(history, SAFARI_IOS), false);
  assert.equal(alerts.isNewDevice(history, FIREFOX_LINUX), true);
});

test('maskIp hides the end of an address', () => {
  assert.equal(alerts.maskIp('41.90.12.34'), '41.90.x.x');
  assert.equal(alerts.maskIp('::ffff:41.90.12.34'), '41.90.x.x');
  assert.equal(alerts.maskIp('2001:db8:85a3::8a2e'), '2001:db8::');
  assert.equal(alerts.maskIp(''), 'unknown');
});

test('detectNewDevice looks 90 days back, and says false when the history cannot be read', async () => {
  let seen;
  const model = { find: (f) => { seen = f; return { select() { return this; }, limit() { return this; }, lean: async () => [{ userAgent: CHROME_WIN }] }; } };
  const now = new Date('2026-12-04T10:00:00Z');
  assert.equal(await alerts.detectNewDevice({ RefreshToken: model, userId: 'u1', userAgent: FIREFOX_LINUX, now }), true);
  assert.equal(seen.user, 'u1');
  assert.equal(seen.createdAt.$gte.getTime(), now.getTime() - 90 * 86400000);
  const broken = { find: () => { throw new Error('db down'); } };
  assert.equal(await alerts.detectNewDevice({ RefreshToken: broken, userId: 'u1', userAgent: FIREFOX_LINUX }), false);
});

test('sendAlert emails and notifies, never throws, and does not reveal the full address', async () => {
  const emails = []; const notes = [];
  alerts.sendAlert({
    user: { _id: 'u1', email: 'a@b.c' }, userAgent: FIREFOX_LINUX, ip: '41.90.12.34', appName: 'Rotavo Motors',
    sendEmail: async (m) => { emails.push(m); }, notify: async (id, p) => { notes.push({ id, ...p }); },
  });
  assert.equal(emails.length, 1);
  assert.equal(emails[0].to, 'a@b.c');
  assert.match(emails[0].paragraphs[0], /Firefox on Linux/);
  assert.match(emails[0].paragraphs[0], /41\.90\.x\.x/);
  assert.equal(emails[0].paragraphs[0].includes('41.90.12.34'), false);
  assert.equal(notes[0].type, 'security.alert');
  assert.doesNotThrow(() => alerts.sendAlert({ user: { _id: 'u', email: 'x' }, userAgent: '', ip: '', appName: 'A', sendEmail: () => { throw new Error('smtp'); }, notify: () => Promise.reject(new Error('x')) }));
});

// ---- security overview -----------------------------------------------------
const quiet = { failed24h: 0, failed7d: 0, locked24h: 0, mfaFailed24h: 0, lockedNow: 0, reuseFamilies7d: 0, adminsWithoutMfa: [], topIps: [] };

test('warnings: nothing to say when quiet', () => {
  assert.deepEqual(sec.buildWarnings(quiet), []);
});

test('warnings: each rule fires on its own', () => {
  const codes = (d) => sec.buildWarnings({ ...quiet, ...d }).map((w) => w.code);
  assert.deepEqual(codes({ adminsWithoutMfa: [{ _id: 1, name: 'Ann' }] }), ['admins_without_mfa']);
  assert.deepEqual(codes({ topIps: [{ ip: '1.1.1.1', count: 20 }] }), ['credential_stuffing']);
  assert.deepEqual(codes({ topIps: [{ ip: '1.1.1.1', count: 19 }] }), []);
  assert.deepEqual(codes({ failed24h: 100 }), ['credential_stuffing']);
  assert.deepEqual(codes({ reuseFamilies7d: 1 }), ['token_reuse']);
  assert.deepEqual(codes({ lockedNow: 5 }), ['many_locked']);
  assert.deepEqual(codes({ lockedNow: 4 }), []);
  assert.match(sec.buildWarnings({ ...quiet, adminsWithoutMfa: [{ name: 'Ann' }, { name: 'Bo' }] })[0].message, /2 administrators have no two-factor authentication: Ann, Bo/);
});

test('cleanTopIps drops bad rows, sorts and caps at 5', () => {
  const rows = [{ _id: 'a', count: 3 }, { _id: '', count: 9 }, { _id: 'b', count: 7 }, null, { _id: 'c', count: 0 }, { _id: 'd', count: 1 }, { _id: 'e', count: 2 }, { _id: 'f', count: 5 }, { _id: 'g', count: 4 }];
  assert.deepEqual(sec.cleanTopIps(rows).map((r) => r.ip), ['b', 'f', 'g', 'a', 'e']);
  assert.deepEqual(sec.cleanTopIps(undefined), []);
});

test('gather uses the right windows and never returns emails', async () => {
  const now = new Date('2026-12-04T10:00:00Z');
  const counts = [];
  const orig = {
    cd: AuditLog.countDocuments, agg: AuditLog.aggregate, dist: RefreshToken.distinct, ucd: User.countDocuments, uf: User.find, mc: Message.countDocuments,
  };
  Message.countDocuments = async () => 0;
  AuditLog.countDocuments = async (f) => { counts.push(f); return f.action === 'auth.login.failed' ? 7 : 1; };
  AuditLog.aggregate = async () => [{ _id: '41.90.1.1', count: 4 }];
  RefreshToken.distinct = async (field, f) => { assert.equal(field, 'family'); assert.equal(f.revokedReason, 'reuse-detected'); return ['f1', 'f2']; };
  User.countDocuments = async (f) => { assert.ok(f.lockedUntil.$gt instanceof Date); return 2; };
  User.find = (f) => { assert.equal(f.role, 'admin'); return { select() { return this; }, limit() { return this; }, lean: async () => [{ _id: 'a1', name: 'Ann', email: 'ann@x.y' }] }; };
  try {
    const out = await secCtl._internal.gather(now);
    assert.equal(out.failed24h, 7);
    assert.equal(out.reuseFamilies7d, 2);
    assert.equal(out.lockedNow, 2);
    assert.deepEqual(out.adminsWithoutMfa, [{ _id: 'a1', name: 'Ann' }]);
    assert.deepEqual(out.topIps, [{ ip: '41.90.1.1', count: 4 }]);
    assert.ok(out.warnings.some((w) => w.code === 'admins_without_mfa'));
    assert.equal(JSON.stringify(out).includes('ann@x.y'), false);
    const since = counts.map((c) => c.createdAt.$gte.getTime());
    assert.ok(since.includes(now.getTime() - 24 * 3600000) && since.includes(now.getTime() - 7 * 24 * 3600000));
  } finally {
    AuditLog.countDocuments = orig.cd; AuditLog.aggregate = orig.agg; RefreshToken.distinct = orig.dist; User.countDocuments = orig.ucd; User.find = orig.uf; Message.countDocuments = orig.mc;
  }
});

// ---- listing performance -----------------------------------------------------
const now = new Date('2026-12-04T10:00:00Z');
const day = 86400000;
const goodCar = () => ({
  status: 'published', stats: { views: 100 }, publishedAt: new Date(now - 10 * day), createdAt: new Date(now - 12 * day),
  expiresAt: new Date(now.getTime() + 40 * day), promotedUntil: null, vin: 'JT2AE91A5L0000001',
  description: 'x'.repeat(300), images: [1, 2, 3, 4, 5, 6, 7],
});

test('performance: numbers and rates', () => {
  const { metrics, tips } = perf.build({ vehicle: goodCar(), favorites: 5, enquiries: 3, offers: 1, now });
  assert.equal(metrics.daysOnline, 10);
  assert.equal(metrics.viewsPerDay, 10);
  assert.equal(metrics.savesPer100Views, 5);
  assert.equal(metrics.enquiriesPer100Views, 3);
  assert.equal(metrics.promoted, false);
  assert.deepEqual(tips, []);
});

test('performance: tips match what the data shows', () => {
  const v = { ...goodCar(), images: [1], description: 'short', vin: '', stats: { views: 60 }, expiresAt: new Date(now.getTime() + 3 * day) };
  const codes = perf.build({ vehicle: v, favorites: 0, enquiries: 0, offers: 0, now }).tips.map((t) => t.code);
  for (const c of ['photos', 'description', 'vin', 'price_or_details', 'renew']) assert.ok(codes.includes(c), c);
  const slow = { ...goodCar(), stats: { views: 3 }, publishedAt: new Date(now - 20 * day) };
  const slowCodes = perf.build({ vehicle: slow, favorites: 0, enquiries: 0, offers: 0, now }).tips.map((t) => t.code);
  assert.ok(slowCodes.includes('low_views') && slowCodes.includes('promote'));
  const promoted = { ...slow, promotedUntil: new Date(now.getTime() + 2 * day) };
  const pr = perf.build({ vehicle: promoted, favorites: 0, enquiries: 0, offers: 0, now });
  assert.equal(pr.metrics.promoted, true);
  assert.equal(pr.metrics.promotionDaysLeft, 2);
  assert.equal(pr.tips.some((t) => t.code === 'promote'), false);
});

test('performance: a sold car gets no sales tips and a zero-view car has zero rates', () => {
  const sold = { ...goodCar(), status: 'sold', stats: { views: 0 } };
  const out = perf.build({ vehicle: sold, favorites: 0, enquiries: 0, offers: 0, now });
  assert.equal(out.metrics.savesPer100Views, 0);
  assert.equal(out.metrics.expiresInDays, null);
  assert.equal(out.tips.some((t) => ['price_or_details', 'low_views', 'promote', 'renew'].includes(t.code)), false);
});

test('performance endpoint: owner only, counts only', async () => {
  const origV = Vehicle.findById; const origCount = Vehicle.countDocuments; const origUser = User.findById; const o = { f: Favorite.countDocuments, i: Inquiry.countDocuments, of: Offer.countDocuments };
  Vehicle.findById = () => ({ select() { return this; }, lean: async () => ({ _id: 'v1', seller: 's1', year: 2018, make: 'Toyota', model: 'Prado', ...goodCar() }) });
  User.findById = () => ({ select() { return this; }, lean: async () => ({ verificationStatus: 'verified' }) });
  Vehicle.countDocuments = async () => 3;
  Favorite.countDocuments = async () => 4; Inquiry.countDocuments = async () => 2; Offer.countDocuments = async () => 1;
  const call = (req) => new Promise((resolve, reject) => perfCtl.getPerformance(req, { json: resolve }, reject));
  try {
    const out = await call({ params: { id: '64b000000000000000000001' }, userId: 's1', user: { role: 'seller' } });
    assert.equal(out.data.vehicle.label, '2018 Toyota Prado');
    assert.equal(out.data.metrics.favorites, 4);
    assert.equal(out.data.ranking.position, 4);
    assert.equal(out.data.ranking.verified, true);
    assert.ok(!/risk/i.test(JSON.stringify(out.data.ranking)));
    await assert.rejects(() => call({ params: { id: '64b000000000000000000001' }, userId: 'other', user: { role: 'seller' } }), { status: 403 });
    assert.ok(await call({ params: { id: '64b000000000000000000001' }, userId: 'a', user: { role: 'admin' } }));
    await assert.rejects(() => call({ params: { id: 'nope' }, userId: 's1', user: { role: 'seller' } }), { status: 400 });
  } finally { Vehicle.findById = origV; Vehicle.countDocuments = origCount; User.findById = origUser; Favorite.countDocuments = o.f; Inquiry.countDocuments = o.i; Offer.countDocuments = o.of; }
});

test('new routes need a sign-in', async () => {
  const server = await new Promise((resolve) => { const sv = app.listen(0, '127.0.0.1', () => resolve(sv)); });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  try {
    for (const p of ['/admin/security', '/vehicles/mine/64b000000000000000000001/performance']) {
      const res = await fetch(base + p);
      assert.equal(res.status, 401, p);
    }
  } finally { await new Promise((resolve) => server.close(resolve)); }
});

// =============================================================
// END OF FILE: backend/tests/securityRound15.test.js
// PROJECT: Rotavo Motors
// =============================================================