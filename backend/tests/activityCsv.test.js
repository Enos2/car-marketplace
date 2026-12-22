// =============================================================
// FILE: backend/tests/activityCsv.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   "Download my security activity":
//     - the file has fixed columns and only the safe fields of each event;
//     - a spreadsheet can never run a cell as a formula;
//     - the download holds more events than the page (up to 500), in the same
//       fixed list of actions;
//     - the route is signed-in only and rate limited; the controller only reads
//       the caller's own events and never caches the file.
//   Database calls are replaced by stand-ins. Run: cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { buildActivityCsv, COLUMNS } = require('../src/services/activityCsv');
const { buildActivity, LIMIT, EXPORT_LIMIT } = require('../src/services/accountActivity');
const AuditLog = require('../src/models/AuditLog');
const { exportMyActivity } = require('../src/controllers/accountActivityController');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

test('the file has fixed columns, a byte-order mark and CRLF lines', () => {
  const csv = buildActivityCsv([]);
  assert.equal(csv, '\uFEFFtime,event,needs_attention,device,address\r\n');
  assert.deepEqual(COLUMNS, ['time', 'event', 'needs_attention', 'device', 'address']);
});

test('each event gives time, label, attention, device and a shortened address only', () => {
  const rows = [
    { action: 'auth.login.success', createdAt: new Date('2026-12-01T10:00:00Z'), ip: '41.80.12.34', userAgent: UA, metadata: { secret: 'x' }, targetId: 'zzz', actor: 'u1' },
    { action: 'auth.login.failed', createdAt: new Date('2026-12-02T10:00:00Z'), ip: '41.80.12.35', userAgent: UA },
  ];
  const csv = buildActivityCsv(buildActivity(rows));
  const lines = csv.replace('\uFEFF', '').split('\r\n');
  assert.equal(lines[1], '2026-12-01T10:00:00.000Z,Signed in,no,Chrome on Windows,41.80.x.x');
  assert.equal(lines[2], '2026-12-02T10:00:00.000Z,Wrong password entered,yes,Chrome on Windows,41.80.x.x');
  assert.doesNotMatch(csv, /41\.80\.12|zzz|secret|Mozilla/);
});

test('a cell can never run as a spreadsheet formula', () => {
  const csv = buildActivityCsv([{ at: new Date('2026-12-01T00:00:00Z'), label: '=HYPERLINK("http://x")', attention: false, device: '+cmd', address: '@a,b' }]);
  assert.match(csv, /'=HYPERLINK\(""http:\/\/x""\)/);
  assert.match(csv, /,'\+cmd,/);
  assert.match(csv, /"'@a,b"/);
});

test('the download holds more events than the page, and unknown actions are still dropped', () => {
  const many = Array.from({ length: 600 }, (_, i) => ({ action: 'auth.login.success', createdAt: new Date(Date.now() - i * 1000) }));
  assert.equal(buildActivity(many).length, LIMIT);
  assert.equal(buildActivity(many, EXPORT_LIMIT).length, 500);
  assert.equal(buildActivity([{ action: 'vehicle.approve', createdAt: new Date() }], EXPORT_LIMIT).length, 0);
  assert.equal(EXPORT_LIMIT, 500);
});

test('the controller reads only the caller\'s own events, up to 500, and never caches', async () => {
  let query; let limit;
  const old = AuditLog.find;
  AuditLog.find = (q) => {
    query = q;
    const chain = { sort: () => chain, limit: (n) => { limit = n; return chain; }, select: () => chain, lean: async () => [{ action: 'auth.login.success', createdAt: new Date('2026-12-01T10:00:00Z'), ip: '1.2.3.4', userAgent: UA }] };
    return chain;
  };
  try {
    const out = await new Promise((resolve) => {
      const headers = {};
      exportMyActivity({ userId: 'u1' }, { set: (h) => Object.assign(headers, h), send: (body) => resolve({ body, headers }) }, (err) => resolve({ err }));
    });
    assert.equal(query.actor, 'u1');
    assert.ok(Array.isArray(query.action.$in) && query.action.$in.includes('auth.login.success'));
    assert.equal(limit, 500);
    assert.match(out.headers['Content-Type'], /^text\/csv/);
    assert.match(out.headers['Content-Disposition'], /^attachment; filename="rotavo-security-activity-\d{4}-\d{2}-\d{2}\.csv"$/);
    assert.equal(out.headers['Cache-Control'], 'no-store');
    assert.match(out.body, /Signed in/);
  } finally { AuditLog.find = old; }
});

test('the route is signed in and rate limited', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'routes', 'authRoutes.js'), 'utf8');
  assert.match(src, /router\.get\('\/activity\.csv', requireAuth, importLimiter, activity\.exportMyActivity\)/);
});

// =============================================================
// END OF FILE: backend/tests/activityCsv.test.js
// PROJECT: Rotavo Motors
// =============================================================