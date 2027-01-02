// =============================================================
// FILE: backend/tests/auditSummary.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   `npm run audit:summary`: the option is checked, the report is built from
//   counts only, the command never writes to the database and never selects
//   addresses, browsers or entry details, and it is listed in COMMANDS.md and
//   package.json.
// =============================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { parseDays, buildSummary, formatReport } = require('../src/services/auditSummary');

test('--days defaults to 7 and accepts 1 to 365', () => {
  assert.equal(parseDays([]), 7);
  assert.equal(parseDays(['--days', '30']), 30);
  assert.equal(parseDays(['--days', '1']), 1);
  assert.equal(parseDays(['--days', '365']), 365);
  for (const bad of [['--days'], ['--days', '0'], ['--days', '366'], ['--days', 'abc'], ['--days', '2.5'], ['--days', '-3']]) {
    assert.throws(() => parseDays(bad), /--days must be a whole number from 1 to 365/);
  }
});

test('the summary keeps only well-formed rows, sorted, with a yearly estimate', () => {
  const s = buildSummary({
    days: 7, total: 123456, oldest: '2026-06-01T10:00:00Z', newest: '2027-01-02T08:00:00Z', inWindow: 700,
    byAction: [{ _id: 'auth.login.success', count: 300 }, { _id: 'auth.login.failed', count: 300 }, { _id: '', count: 9 }, { _id: 'x', count: 0 }, null, { _id: 'vehicle.approve', count: 5 }],
    perDay: [{ _id: '2027-01-02', count: 120 }, { _id: 'bad', count: 5 }, { _id: '2027-01-01', count: 80 }],
    strangerEntries: 42,
  });
  assert.deepEqual(s.byAction, [
    { action: 'auth.login.failed', count: 300 },
    { action: 'auth.login.success', count: 300 },
    { action: 'vehicle.approve', count: 5 },
  ]);
  assert.deepEqual(s.perDay, [{ day: '2027-01-01', count: 80 }, { day: '2027-01-02', count: 120 }]);
  assert.equal(s.perDayAverage, 100);
  assert.equal(s.perYearEstimate, 36500);
  assert.equal(s.strangerEntries, 42);
});

test('the report is readable, has thousands separators and holds no personal data', () => {
  const s = buildSummary({ days: 7, total: 123456, oldest: '2026-06-01T10:00:00Z', newest: '2027-01-02T08:00:00Z', inWindow: 700, byAction: [{ _id: 'auth.login.failed', count: 300 }], perDay: [{ _id: '2027-01-02', count: 120 }], strangerEntries: 42 });
  const t = formatReport(s);
  assert.match(t, /Entries in the log:\s+123,456/);
  assert.match(t, /Oldest entry:\s+2026-06-01/);
  assert.match(t, /Newest entry:\s+2027-01-02/);
  assert.match(t, /Last 7 days:\s+700 entries, about 100 a day/);
  assert.match(t, /about 36,500 entries a year/);
  assert.match(t, /From strangers:\s+42 entries/);
  assert.match(t, /300\s+auth\.login\.failed/);
  assert.match(t, /2027-01-02\s+120/);
  assert.match(t, /policy choice for the owner/);
  assert.doesNotMatch(t, /@|\d+\.\d+\.\d+\.\d+/);
});

test('an empty log reads sensibly', () => {
  const t = formatReport(buildSummary({ days: 1, total: 0, inWindow: 0 }));
  assert.match(t, /Entries in the log:\s+0/);
  assert.match(t, /Oldest entry:\s+none/);
  assert.match(t, /Last 1 day:\s+0 entries, about 0 a day/);
  assert.match(t, /none/);
});

test('the command only reads: no writes, and no address, browser or details selected', () => {
  const code = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'auditSummary.js'), 'utf8');
  assert.doesNotMatch(code, /\b(create|insertMany|insertOne|updateOne|updateMany|deleteOne|deleteMany|findOneAndUpdate|findOneAndDelete|bulkWrite|drop|remove|save)\s*\(/);
  assert.doesNotMatch(code, /select\(['"][^'"]*(ip|userAgent|metadata|actor|targetId)/);
  assert.doesNotMatch(code, /\$ip|\$userAgent|\$metadata|\$actor|\$targetId/);
});

test('the command is in package.json and in COMMANDS.md', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['audit:summary'], 'node scripts/auditSummary.js');
  const doc = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'COMMANDS.md'), 'utf8');
  assert.match(doc, /`npm run audit:summary` \(backend\)/);
});

// =============================================================
// END OF FILE: backend/tests/auditSummary.test.js
// PROJECT: Rotavo Motors
// =============================================================