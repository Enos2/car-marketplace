// =============================================================
// FILE: backend/tests/securityCheckup.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The security checkup: each rule marks done or to-do correctly, the
//   summary counts add up, backup codes are only counted (the hashes never
//   come back), the lookups use the caller's own id, and the route needs a
//   signed-in user. Database calls are replaced by stand-ins.
//   Run: cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const User = require('../src/models/User');
const AuditLog = require('../src/models/AuditLog');
const sessions = require('../src/services/sessionService');
const { buildCheckup, FAILED_ACTIONS } = require('../src/services/securityCheckup');
const { getMyCheckup } = require('../src/controllers/securityCheckupController');

const NOW = new Date('2026-12-20T10:00:00Z');
const daysAgo = (n) => new Date(NOW.getTime() - n * 86400000);
const byId = (c, id) => c.items.find((i) => i.id === id);

const SAFE = { emailVerifiedAt: daysAgo(30), mfa: { enabled: true }, passwordChangedAt: daysAgo(30), createdAt: daysAgo(400) };

test('a well protected account has everything done', () => {
  const c = buildCheckup({ user: SAFE, sessionCount: 2, failedRecent: 0, backupCodesLeft: 8, now: NOW });
  assert.equal(c.done, c.total);
  assert.equal(c.total, 6);
  assert.equal(c.level, 'good');
  assert.ok(c.items.every((i) => i.status === 'ok'));
});

test('a bare account lists what to do', () => {
  const c = buildCheckup({ user: { createdAt: daysAgo(10) }, sessionCount: 1, now: NOW });
  assert.equal(byId(c, 'email').status, 'todo');
  assert.equal(byId(c, 'twoFactor').status, 'todo');
  assert.equal(byId(c, 'backupCodes'), undefined, 'no backup-code check without two-factor');
  assert.equal(c.total, 5);
  assert.equal(c.done, 3);
  assert.equal(c.level, 'fair');
});

test('backup codes: three or more is fine, fewer is a to-do', () => {
  for (const [left, status] of [[8, 'ok'], [3, 'ok'], [2, 'todo'], [0, 'todo']]) {
    assert.equal(byId(buildCheckup({ user: SAFE, backupCodesLeft: left, now: NOW }), 'backupCodes').status, status, `left=${left}`);
  }
  assert.match(byId(buildCheckup({ user: SAFE, backupCodesLeft: 1, now: NOW }), 'backupCodes').detail, /Only 1 backup code is left/);
});

test('password age: over a year is a to-do, and the changed date beats the sign-up date', () => {
  const old = buildCheckup({ user: { ...SAFE, passwordChangedAt: daysAgo(400) }, backupCodesLeft: 8, now: NOW });
  assert.equal(byId(old, 'passwordAge').status, 'todo');
  const edge = buildCheckup({ user: { ...SAFE, passwordChangedAt: daysAgo(365) }, backupCodesLeft: 8, now: NOW });
  assert.equal(byId(edge, 'passwordAge').status, 'ok');
  const neverChanged = buildCheckup({ user: { ...SAFE, passwordChangedAt: null, createdAt: daysAgo(500) }, backupCodesLeft: 8, now: NOW });
  assert.equal(byId(neverChanged, 'passwordAge').status, 'todo');
  const noDates = buildCheckup({ user: { ...SAFE, passwordChangedAt: null, createdAt: null }, backupCodesLeft: 8, now: NOW });
  assert.equal(byId(noDates, 'passwordAge').status, 'ok');
});

test('devices: more than three is a to-do', () => {
  for (const [n, status] of [[0, 'ok'], [3, 'ok'], [4, 'todo'], [20, 'todo']]) {
    assert.equal(byId(buildCheckup({ user: SAFE, sessionCount: n, backupCodesLeft: 8, now: NOW }), 'devices').status, status, `n=${n}`);
  }
});

test('wrong attempts are counted in words that fit one or many', () => {
  const one = byId(buildCheckup({ user: SAFE, failedRecent: 1, backupCodesLeft: 8, now: NOW }), 'failedAttempts');
  assert.equal(one.status, 'todo');
  assert.match(one.detail, /^1 wrong password or code attempt in the last 7 days/);
  const many = byId(buildCheckup({ user: SAFE, failedRecent: 5, backupCodesLeft: 8, now: NOW }), 'failedAttempts');
  assert.match(many.detail, /^5 wrong password or code attempts in the last 7 days/);
});

test('levels follow the number of to-dos', () => {
  const lvl = (o) => buildCheckup({ user: SAFE, backupCodesLeft: 8, now: NOW, ...o }).level;
  assert.equal(lvl({}), 'good');
  assert.equal(lvl({ failedRecent: 1 }), 'fair');
  assert.equal(lvl({ failedRecent: 1, sessionCount: 9 }), 'fair');
  assert.equal(lvl({ failedRecent: 1, sessionCount: 9, backupCodesLeft: 0 }), 'weak');
});

test('bad inputs never crash or produce NaN', () => {
  const c = buildCheckup({ user: null, sessionCount: 'x', failedRecent: undefined, backupCodesLeft: -5, now: NOW });
  assert.equal(typeof c.done, 'number');
  assert.ok(c.items.every((i) => typeof i.title === 'string' && typeof i.detail === 'string' && !/NaN|undefined/.test(i.detail)));
});

test('the failed-attempt actions are real audit actions of the sign-in flow', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'controllers', 'authController.js'), 'utf8');
  for (const a of FAILED_ACTIONS) assert.ok(src.includes(`'${a}'`), `authController never writes ${a}`);
});

function run(req) {
  return new Promise((resolve) => {
    getMyCheckup(req, { json: (b) => resolve({ body: b }) }, (err) => resolve({ err }));
  });
}

function stubDb({ user, failed = 0, sessionRows = [] }) {
  const saved = [];
  const put = (obj, name, fn) => { saved.push([obj, name, obj[name]]); obj[name] = fn; };
  const seen = { userId: null, select: null, auditFilter: null, sessionsFor: null };
  put(User, 'findById', (id) => {
    seen.userId = id;
    const c = { select: (s) => { seen.select = s; return c; }, lean: async () => user };
    return c;
  });
  put(AuditLog, 'countDocuments', async (f) => { seen.auditFilter = f; return failed; });
  put(sessions, 'listSessions', async (id) => { seen.sessionsFor = id; return sessionRows; });
  return { seen, restore: () => saved.reverse().forEach(([o, n, f]) => { o[n] = f; }) };
}

test('the controller uses only the caller\'s own id and never returns backup-code hashes', async () => {
  const db = stubDb({
    user: { mfa: { enabled: true, backupCodeHashes: ['HASH-ONE', 'HASH-TWO', 'HASH-THREE'] }, emailVerifiedAt: new Date(), createdAt: new Date() },
    failed: 2,
    sessionRows: [{}, {}],
  });
  try {
    const out = await run({ userId: 'me', auth: { sid: 's1' }, query: { userId: 'someone-else' }, body: {} });
    const text = JSON.stringify(out.body);
    assert.ok(!text.includes('HASH'), 'no hash may leave the server');
    assert.ok(!/backupCodeHashes/.test(text));
    assert.equal(db.seen.userId, 'me');
    assert.equal(db.seen.sessionsFor, 'me');
    assert.equal(db.seen.auditFilter.actor, 'me');
    assert.deepEqual(db.seen.auditFilter.action.$in, [...FAILED_ACTIONS]);
    assert.ok(db.seen.auditFilter.createdAt.$gte instanceof Date);
    assert.match(db.seen.select, /\+mfa\.backupCodeHashes/);
    assert.equal(byId(out.body.data, 'backupCodes').status, 'ok');
    assert.equal(byId(out.body.data, 'failedAttempts').status, 'todo');
    assert.equal(byId(out.body.data, 'devices').status, 'ok');
  } finally { db.restore(); }
});

test('a missing account answers "not signed in"', async () => {
  const db = stubDb({ user: null });
  try {
    const out = await run({ userId: 'me', auth: {} });
    assert.equal(out.err.status, 401);
  } finally { db.restore(); }
});

test('the route needs a signed-in user', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'routes', 'authRoutes.js'), 'utf8');
  assert.match(src, /router\.get\('\/checkup', requireAuth, checkup\.getMyCheckup\)/);
});

// =============================================================
// END OF FILE: backend/tests/securityCheckup.test.js
// PROJECT: Rotavo Motors
// =============================================================