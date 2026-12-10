// =============================================================
// FILE: backend/tests/auditExport.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks the audit-log CSV download: the filter (action prefix, day range,
//   bad dates refused), the file (layout, safe cells, cut details), the
//   controller with stand-in database calls (it audits itself and sends a
//   no-store download) and that the route needs an administrator.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const AuditLog = require('../src/models/AuditLog');
const { buildFilter, buildAuditCsv, COLUMNS } = require('../src/services/auditCsv');
const { exportAuditLogs } = require('../src/controllers/adminAuditExportController');

test('buildFilter: action prefix is escaped, days become a half-open range', () => {
  const f = buildFilter({ action: 'user.login (x)', from: '2026-12-01', to: '2026-12-31' });
  assert.ok(f.action instanceof RegExp);
  assert.ok(f.action.test('user.login (x) ok'));
  assert.ok(!f.action.test('xuser.login (x)'));
  assert.equal(f.createdAt.$gte.toISOString(), '2026-12-01T00:00:00.000Z');
  assert.equal(f.createdAt.$lt.toISOString(), '2027-01-01T00:00:00.000Z');
  assert.deepEqual(buildFilter({}), {});
  assert.deepEqual(buildFilter({ action: '   ' }), {});
});

test('buildFilter: regex tricks are just text; bad or backwards dates are a 400', () => {
  assert.ok(!buildFilter({ action: '.*' }).action.test('anything'));
  for (const bad of [{ from: 'yesterday' }, { to: '2026-13-01' }, { from: '2026-02-30' }, { from: 20261201 }, { from: '2026-12-31', to: '2026-12-01' }]) {
    assert.throws(() => buildFilter(bad), (e) => e.status === 400, JSON.stringify(bad));
  }
});

const log = (over = {}) => ({
  createdAt: new Date('2026-12-10T06:00:00Z'), actor: { email: 'a@x.com', name: 'Amina' }, action: 'vehicle.approve',
  targetType: 'vehicle', targetId: 'c'.repeat(24), ip: '1.2.3.4', metadata: { reason: 'ok' }, ...over,
});

test('the file has a header, one line per entry, CRLF and a BOM', () => {
  const text = buildAuditCsv([log(), log({ actor: null, metadata: {}, targetId: null })]);
  assert.equal(text.charCodeAt(0), 0xfeff);
  const lines = text.slice(1).split('\r\n');
  assert.equal(lines[0], COLUMNS.join(','));
  assert.equal(lines.length, 4);
  assert.equal(lines[1], `2026-12-10T06:00:00.000Z,a@x.com,Amina,vehicle.approve,vehicle,${'c'.repeat(24)},1.2.3.4,"{""reason"":""ok""}"`);
  assert.equal(lines[2], '2026-12-10T06:00:00.000Z,,,vehicle.approve,vehicle,,1.2.3.4,');
});

test('hostile names cannot become formulas; long details are cut', () => {
  const text = buildAuditCsv([log({ actor: { email: '=cmd|x', name: '@evil' }, metadata: { big: 'x'.repeat(2000) } })]);
  assert.ok(text.includes("'=cmd|x"));
  assert.ok(text.includes("'@evil"));
  const detailsCell = text.split('\r\n')[1].split(',').slice(7).join(',');
  assert.ok(detailsCell.length < 600);
});

test('junk input is safe', () => {
  assert.equal(buildAuditCsv(null).slice(1).trim(), COLUMNS.join(','));
  assert.doesNotThrow(() => buildAuditCsv([{}]));
});

test('controller: sends a no-store CSV and records its own download', async () => {
  const saved = { f: AuditLog.find, c: AuditLog.create };
  const seen = {};
  AuditLog.find = (filter) => {
    seen.filter = filter;
    return { sort: () => ({ limit: (n) => { seen.limit = n; return { populate: () => ({ lean: async () => [log()] }) }; } }) };
  };
  AuditLog.create = async (d) => { seen.audit = d; return {}; };
  try {
    const out = await new Promise((resolve, reject) => {
      const headers = {};
      const res = { set(h) { Object.assign(headers, h); }, send: (body) => resolve({ body, headers }) };
      exportAuditLogs({ userId: 'd'.repeat(24), user: { role: 'admin' }, query: { action: 'vehicle', from: '2026-12-01' }, ip: '', headers: {} }, res, reject);
    });
    assert.equal(seen.limit, 5000);
    assert.ok(seen.filter.createdAt.$gte);
    assert.equal(seen.audit.action, 'audit.exported');
    assert.equal(seen.audit.metadata.rows, 1);
    assert.match(out.headers['Content-Disposition'], /^attachment; filename="rotavo-audit-\d{4}-\d{2}-\d{2}\.csv"$/);
    assert.equal(out.headers['Cache-Control'], 'no-store');
    assert.ok(out.body.includes('vehicle.approve'));
  } finally {
    AuditLog.find = saved.f; AuditLog.create = saved.c;
  }
});

test('GET /api/admin/audit-logs.csv needs a sign-in', async () => {
  const app = require('../src/app');
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/admin/audit-logs.csv`);
    assert.equal(res.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// =============================================================
// END OF FILE: backend/tests/auditExport.test.js
// PROJECT: Rotavo Motors
// =============================================================