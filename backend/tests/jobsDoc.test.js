// =============================================================
// FILE: backend/tests/jobsDoc.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   docs/JOBS.md must list every background job file, every job must be
//   started in app.js, and a fixed cron schedule written in the document must
//   be the one used in the code. The "how to tell a job has stopped" table
//   must only name warnings that exist, for jobs that exist.
// =============================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildWarnings } = require('../src/services/securityOverview');
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '..', 'src');
const doc = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'JOBS.md'), 'utf8');
const app = fs.readFileSync(path.join(src, 'app.js'), 'utf8');

const jobFiles = fs.readdirSync(path.join(src, 'jobs')).filter((f) => /Cron\.js$/.test(f)).sort();
const rows = new Map();
for (const line of doc.split('\n')) {
  const m = /^\|\s*`(\w+Cron\.js)`\s*\|/.exec(line);
  if (m && !rows.has(m[1])) rows.set(m[1], line); // the first table is the main one
}

test('the job files are found', () => {
  assert.ok(jobFiles.length >= 7);
});

test('every job file is listed in the document, and nothing else is', () => {
  assert.deepEqual(jobFiles.filter((f) => !rows.has(f)), [], 'missing from the document');
  assert.deepEqual([...rows.keys()].filter((f) => !jobFiles.includes(f)), [], 'in the document but no such file');
});

test('every job is required and started in app.js', () => {
  for (const f of jobFiles) {
    const name = f.replace(/\.js$/, '');
    assert.match(app, new RegExp(`require\\('\\./jobs/${name}'\\)`), `${name} is not required`);
    assert.match(app, new RegExp(`\\b${name}\\.start\\(\\)`), `${name} is never started`);
  }
});

test('a fixed schedule in the code is the one written in the document', () => {
  let checked = 0;
  for (const f of jobFiles) {
    const code = fs.readFileSync(path.join(src, 'jobs', f), 'utf8');
    const m = /cron\.schedule\(\s*'([^']+)'/.exec(code);
    if (!m) continue; // the interval comes from a setting
    checked += 1;
    assert.ok(rows.get(f).includes(`\`${m[1]}\``), `${f}: the document does not show the schedule ${m[1]}`);
  }
  assert.ok(checked >= 5);
});

test('every switch named in the document exists in the code', () => {
  const all = jobFiles.map((f) => fs.readFileSync(path.join(src, 'jobs', f), 'utf8')).join('\n')
    + fs.readFileSync(path.join(src, 'config', 'env.js'), 'utf8');
  const switches = new Set([...doc.matchAll(/`([A-Z_]+_ENABLED)=false`/g)].map((m) => m[1]));
  assert.ok(switches.size >= 5);
  for (const s of switches) assert.ok(all.includes(s), `${s} is not used by any job`);
});

test('the stopped-job warnings named in the document exist in the code, for jobs that exist', () => {
  const part = doc.split('## How to tell a job has stopped')[1];
  assert.ok(part, 'the section is missing');
  const big = { failed24h: 0, locked24h: 0, mfaFailed24h: 0, failed7d: 0, lockedNow: 0, reuseFamilies7d: 0, adminsWithoutMfa: [], topIps: [], auctionsOverdue: 9, offersOverdue: 9, listingsOverdue: 9, promotionsOverdue: 9 };
  const codes = new Set(buildWarnings(big).map((w) => w.code));
  let rowsSeen = 0;
  for (const line of part.split('\n')) {
    const m = /^\|\s*`(\w+Cron\.js)`\s*\|\s*`(\w+)`\s*\|/.exec(line);
    if (!m) continue;
    rowsSeen += 1;
    assert.ok(jobFiles.includes(m[1]), `${m[1]} is not a job file`);
    assert.ok(codes.has(m[2]), `${m[2]} is not a warning in the code`);
  }
  assert.equal(rowsSeen, 4);
});

// =============================================================
// END OF FILE: backend/tests/jobsDoc.test.js
// PROJECT: Rotavo Motors
// =============================================================