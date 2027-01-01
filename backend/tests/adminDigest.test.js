// =============================================================
// FILE: backend/tests/adminDigest.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The daily administrator security email: it is sent only when there is
//   a "warn" level warning, it never names an administrator, it does
//   nothing without ALERT_EMAIL, and a failed send is reported honestly.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { buildAdminDigest, sendAdminDigest } = require('../src/services/adminDigest');

const warn = (code, message) => ({ level: 'warn', code, message });
const info = (code, message) => ({ level: 'info', code, message });

test('no warning, or only notes, sends nothing', () => {
  assert.equal(buildAdminDigest({ warnings: [] }), null);
  assert.equal(buildAdminDigest({ warnings: [info('reports_waiting', '2 reports have been open.')] }), null);
  assert.equal(buildAdminDigest({ warnings: undefined }), null);
});

test('warnings are listed, notes are only counted, and the link points to the security page', () => {
  const m = buildAdminDigest({
    warnings: [warn('reset_flood', '31 password-reset requests were made.'), warn('signups_burst', '40 new accounts were created.'), info('many_locked', '5 accounts are locked.')],
    base: 'https://rotavo-motors.web.app/',
  });
  assert.equal(m.count, 2);
  assert.equal(m.subject, '[Rotavo Motors] 2 security warnings');
  assert.match(m.text, /^Rotavo Motors: 2 security warnings need a look\./);
  assert.match(m.text, /- 31 password-reset requests were made\./);
  assert.match(m.text, /- 40 new accounts were created\./);
  assert.match(m.text, /There is also 1 lower-priority note on the security page\./);
  assert.match(m.text, /Security page: https:\/\/rotavo-motors\.web\.app\/admin\/security/);
  assert.doesNotMatch(m.text, /5 accounts are locked/);
});

test('one warning reads in the singular', () => {
  const m = buildAdminDigest({ warnings: [warn('reset_flood', 'x')] });
  assert.equal(m.subject, '[Rotavo Motors] 1 security warning');
  assert.match(m.text, /1 security warning needs a look\./);
  assert.match(m.text, /Open the security page in the admin area\./);
});

test('administrator names never reach the email', () => {
  const m = buildAdminDigest({
    warnings: [warn('admins_without_mfa', '2 administrators have no two-factor authentication: Jane Doe, John Roe.')],
    adminsWithoutMfa: [{ _id: 1, name: 'Jane Doe' }, { _id: 2, name: 'John Roe' }],
  });
  assert.match(m.text, /2 administrators have no two-factor authentication\. Open the security page to see who\./);
  assert.doesNotMatch(m.text, /Jane|John|Doe|Roe/);
});

test('a long list is cut at 12 lines with a count of the rest', () => {
  const many = Array.from({ length: 15 }, (_, i) => warn(`c${i}`, `warning number ${i}`));
  const m = buildAdminDigest({ warnings: many });
  assert.equal(m.count, 15);
  assert.equal(m.text.split('\n').filter((l) => l.startsWith('- warning number')).length, 12);
  assert.match(m.text, /- And 3 more on the security page\./);
});

test('nothing is gathered or sent without a recipient', async () => {
  let gathered = false;
  const out = await sendAdminDigest({ gather: async () => { gathered = true; return { warnings: [] }; }, send: async () => ({ ok: true }), to: '' });
  assert.deepEqual(out, { sent: false, reason: 'no-recipient' });
  assert.equal(gathered, false);
});

test('a quiet day sends nothing', async () => {
  let sentCount = 0;
  const out = await sendAdminDigest({ gather: async () => ({ warnings: [info('many_locked', 'x')], adminsWithoutMfa: [] }), send: async () => { sentCount += 1; return { ok: true }; }, to: 'owner@example.com' });
  assert.deepEqual(out, { sent: false, reason: 'no-warnings' });
  assert.equal(sentCount, 0);
});

test('a warning day sends one email to the recipient', async () => {
  const sent = [];
  const now = new Date('2027-01-02T04:30:00Z');
  let asked;
  const out = await sendAdminDigest({
    gather: async (n) => { asked = n; return { warnings: [warn('reset_flood', '31 requests.')], adminsWithoutMfa: [] }; },
    send: async (m) => { sent.push(m); return { ok: true }; },
    to: 'owner@example.com', base: 'https://example.com', now,
  });
  assert.deepEqual(out, { sent: true, warnings: 1 });
  assert.equal(asked.getTime(), now.getTime());
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'owner@example.com');
  assert.match(sent[0].subject, /1 security warning/);
});

test('a failed send is reported as not sent', async () => {
  const out = await sendAdminDigest({
    gather: async () => ({ warnings: [warn('reset_flood', 'x')], adminsWithoutMfa: [] }),
    send: async () => ({ ok: false, error: 'Email delivery failed' }),
    to: 'owner@example.com',
  });
  assert.deepEqual(out, { sent: false, reason: 'send-failed', warnings: 1 });
});

test('the job is switched on by default, skips without ALERT_EMAIL, and uses a lock', () => {
  const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'jobs', 'adminDigestCron.js'), 'utf8');
  assert.match(code, /ADMIN_DIGEST_ENABLED === 'false'/);
  assert.match(code, /ALERT_EMAIL/);
  assert.match(code, /withLock\('admin-digest'/);
  assert.match(code, /'30 7 \* \* \*'/);
  assert.match(code, /timezone: 'Africa\/Nairobi'/);
});

// =============================================================
// END OF FILE: backend/tests/adminDigest.test.js
// PROJECT: Rotavo Motors
// =============================================================