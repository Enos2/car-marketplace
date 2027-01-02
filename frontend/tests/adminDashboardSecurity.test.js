// =============================================================
// FILE: frontend/tests/adminDashboardSecurity.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The security line on the admin dashboard: the summary counts warnings by
//   level and never copies a warning's text, the page links to the security
//   page and to the locked-out user list, and a failed security request does
//   not break the dashboard.
//   Run: cd frontend && npm test
// =============================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { summariseWarnings } from '../src/utils/securitySummary.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8');

test('no warnings reads as calm', () => {
  const s = summariseWarnings([], 0);
  assert.deepEqual([s.tone, s.text, s.warn, s.info, s.locked], ['ok', 'No security warnings', 0, 0, 0]);
});

test('warnings and notes are counted by level, with the right grammar', () => {
  assert.equal(summariseWarnings([{ level: 'warn' }], 0).text, '1 warning needs attention');
  assert.equal(summariseWarnings([{ level: 'warn' }, { level: 'warn' }], 0).text, '2 warnings need attention');
  const mixed = summariseWarnings([{ level: 'warn' }, { level: 'info' }, { level: 'info' }], 0);
  assert.equal(mixed.tone, 'warn');
  assert.equal(mixed.text, '1 warning needs attention, 2 notes to read');
  const only = summariseWarnings([{ level: 'info' }], 0);
  assert.deepEqual([only.tone, only.text], ['info', '1 note to read']);
});

test('the summary never copies a warning message', () => {
  const s = summariseWarnings([{ level: 'warn', code: 'admins_without_mfa', message: '1 administrator has no two-factor authentication: Jane Doe.' }], 0);
  assert.doesNotMatch(JSON.stringify(s), /Jane|administrator has/);
});

test('bad input is harmless and locked counts are clean whole numbers', () => {
  assert.equal(summariseWarnings(null, undefined).text, 'No security warnings');
  assert.equal(summariseWarnings([null, {}], 'x').tone, 'info');
  assert.equal(summariseWarnings([], 3.9).locked, 3);
  assert.equal(summariseWarnings([], -2).locked, 0);
});

test('the dashboard shows the line, links to both pages and survives a failed request', () => {
  const page = read('src/pages/AdminDashboard.jsx');
  assert.match(page, /import api, \{ adminApi \} from '\.\.\/services\/api'/);
  assert.match(page, /summariseWarnings\(r\.data\.warnings, r\.data\.lockedNow\)/);
  assert.match(page, /to="\/admin\/users\?locked=1"/);
  assert.match(page, /to="\/admin\/security"/);
  assert.match(page, /\.catch\(\(\) => \{\}\)/);
  assert.match(page, /role="status"/);
});

// =============================================================
// END OF FILE: frontend/tests/adminDashboardSecurity.test.js
// PROJECT: Rotavo Motors
// =============================================================