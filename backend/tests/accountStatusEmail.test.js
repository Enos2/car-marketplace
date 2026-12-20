// =============================================================
// FILE: backend/tests/accountStatusEmail.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   When an administrator suspends or reactivates an account, the person
//   is emailed, in the language saved on their account. The administrator's
//   written reason (which may come from a report) is never in the email.
//   Refused changes send nothing and a broken mail server cannot break the
//   admin action. Database calls are replaced by stand-ins.
//   Run: cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const emails = [];
let mailBroken = false;
const id = require.resolve(path.join('..', 'src', 'services', 'emailService.js'));
require.cache[id] = {
  id, filename: id, loaded: true,
  exports: {
    buttonEmail: async (p) => { if (mailBroken) throw new Error('smtp down'); emails.push(p); },
    send: async () => ({}), smtpConfigured: () => false, listUnsubscribeHeaders: () => ({}),
  },
};

const User = require('../src/models/User');
const AuditLog = require('../src/models/AuditLog');
const sessions = require('../src/services/sessionService');
const { setUserStatus } = require('../src/controllers/adminController');

const ADMIN = 'b'.repeat(24);
const TARGET = 'c'.repeat(24);
const SECRET_REASON = 'Reported by buyer Wanjiru for a fake car';

function stubAll(target) {
  const saved = [];
  const put = (obj, name, fn) => { saved.push([obj, name, obj[name]]); obj[name] = fn; };
  put(User, 'findById', async () => target);
  put(User, 'updateOne', async () => ({}));
  put(AuditLog, 'create', async () => ({}));
  put(sessions, 'revokeAllForUser', async () => {});
  return () => saved.reverse().forEach(([o, n, f]) => { o[n] = f; });
}

function makeTarget(overrides = {}) {
  const t = { _id: TARGET, role: 'seller', status: 'active', email: 'seller@example.com', name: 'Seller One', save: async () => {}, toJSON() { return { id: TARGET }; }, ...overrides };
  return t;
}

const settle = () => new Promise((r) => setTimeout(r, 10));
function run(body, target) {
  const restore = stubAll(target);
  return new Promise((resolve) => {
    const req = { userId: ADMIN, params: { id: TARGET }, body, ip: '', get: () => '' };
    setUserStatus(req, { json: (b) => resolve({ body: b, restore }) }, (err) => resolve({ err, restore }));
  }).then(async (r) => { await settle(); r.restore(); return r; });
}

test('suspending emails the person and never includes the administrator reason', async () => {
  emails.length = 0; mailBroken = false;
  const out = await run({ status: 'suspended', reason: SECRET_REASON }, makeTarget());
  assert.ok(out.body, 'the action worked');
  assert.equal(emails.length, 1);
  assert.equal(emails[0].to, 'seller@example.com');
  assert.match(emails[0].heading, /suspended/);
  const text = JSON.stringify(emails[0]);
  assert.ok(!text.includes('Wanjiru'));
  assert.ok(!text.includes('fake car'));
  assert.ok(!text.includes('Seller One'));
});

test('switching an account back on emails the person too', async () => {
  emails.length = 0; mailBroken = false;
  const out = await run({ status: 'active' }, makeTarget({ status: 'suspended' }));
  assert.ok(out.body);
  assert.equal(emails.length, 1);
  assert.match(emails[0].heading, /active again/);
});

test('refused changes send nothing (own account, admin, closed account, missing reason)', async () => {
  emails.length = 0; mailBroken = false;
  assert.ok((await run({ status: 'suspended', reason: 'abc' }, makeTarget())).err, 'short reason refused');
  assert.ok((await run({ status: 'suspended', reason: SECRET_REASON }, makeTarget({ role: 'admin' }))).err, 'admin refused');
  assert.ok((await run({ status: 'active' }, makeTarget({ status: 'deleted' }))).err, 'closed account refused');
  assert.equal(emails.length, 0);
});

test('a broken mail server does not break the suspension', async () => {
  mailBroken = true; emails.length = 0;
  const out = await run({ status: 'suspended', reason: SECRET_REASON }, makeTarget());
  mailBroken = false;
  assert.ok(out.body, 'the admin action still succeeds');
});

test('a Kiswahili account gets the notice in Kiswahili, still without the reason', async () => {
  emails.length = 0; mailBroken = false;
  await run({ status: 'suspended', reason: SECRET_REASON }, makeTarget({ language: 'sw' }));
  await run({ status: 'active' }, makeTarget({ status: 'suspended', language: 'sw' }));
  assert.match(emails[0].heading, /imesimamishwa/);
  assert.match(emails[0].subject, /Taarifa/);
  assert.match(emails[0].paragraphs[1], /wasiliana nasi|tumia mawasiliano/);
  assert.ok(!JSON.stringify(emails[0]).includes('Wanjiru'));
  assert.match(emails[1].heading, /imerudi kuwa hai/);
});

// =============================================================
// END OF FILE: backend/tests/accountStatusEmail.test.js
// PROJECT: Rotavo Motors
// =============================================================