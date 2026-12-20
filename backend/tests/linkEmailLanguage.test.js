// =============================================================
// FILE: backend/tests/linkEmailLanguage.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The two emails that carry a link ("confirm your email" and "reset your
//   password") are written in the right language: sign-up saves the
//   language the person was reading, "forgot password" uses the language
//   of the request (or the account's when none is sent), unknown values
//   fall back safely, the English text is unchanged, the link and the
//   one-time token are still in the email, and the answer to "forgot
//   password" is the same whether or not the account exists. Database
//   calls are replaced by stand-ins. Run: cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const emails = [];
function stub(rel, exportsObj) {
  const id = require.resolve(path.join('..', 'src', rel));
  require.cache[id] = { id, filename: id, loaded: true, exports: exportsObj };
}
stub('services/emailService.js', { buttonEmail: async (p) => { emails.push(p); }, send: async () => ({}), smtpConfigured: () => false, listUnsubscribeHeaders: () => ({}) });
stub('services/notificationService.js', { notify: () => {} });
stub('services/oneTimeTokenService.js', { createToken: async () => 'RAW-TOKEN-123', consumeToken: async () => null });
stub('services/passwordBreachService.js', { assertNotBreached: async () => {} });

const User = require('../src/models/User');
const AuditLog = require('../src/models/AuditLog');
const SellerProfile = require('../src/models/SellerProfile');
const sessions = require('../src/services/sessionService');
const { messagesFor } = require('../src/services/securityMessages');
const validators = require('../src/validators/authValidators');
const { register, forgotPassword } = require('../src/controllers/authController');

const settle = () => new Promise((r) => setTimeout(r, 10));
const makeRes = (resolve) => ({ statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { resolve({ status: this.statusCode, body: b }); return this; } });
const call = (fn, req) => new Promise((resolve, reject) => { fn(req, makeRes(resolve), reject); });

function stubDb({ existingUser = null } = {}) {
  const saved = [];
  const put = (obj, name, fn) => { saved.push([obj, name, obj[name]]); obj[name] = fn; };
  const created = [];
  put(AuditLog, 'create', async () => ({}));
  put(SellerProfile, 'create', async () => ({}));
  put(User, 'findOne', (q) => {
    const row = q && q.status === 'active' ? existingUser : null;
    const chain = { select: () => chain, lean: async () => row, then: (a, b) => Promise.resolve(row).then(a, b) };
    return chain;
  });
  put(User, 'create', async (doc) => { created.push(doc); return { _id: 'u1', role: doc.role, name: doc.name, email: doc.email, language: doc.language, toJSON() { return { _id: 'u1' }; } }; });
  put(sessions, 'issueSession', async () => ({ csrfToken: 'c' }));
  return { created, restore: () => saved.reverse().forEach(([o, n, f]) => { o[n] = f; }) };
}

const req = (body) => ({ body, ip: '1.2.3.4', get: () => '' });

test('English text is unchanged', () => {
  const m = messagesFor('en').links;
  assert.equal(m.verify.subject({ appName: 'X' }), 'Verify your email for X');
  assert.deepEqual(m.verify.paragraphs({ appName: 'X', name: 'Amina' }), ['Hi Amina, welcome to X.', 'Please confirm your email address so we can keep your account secure.']);
  assert.equal(m.reset.subject({ appName: 'X' }), 'Reset your X password');
  assert.equal(m.reset.ctaLabel, 'Choose a new password');
});

test('sign-up saves the language and sends the confirmation in it', async () => {
  for (const [given, saved, headingRx] of [['sw', 'sw', /Thibitisha/], ['en', 'en', /Confirm your email/], [undefined, 'en', /Confirm your email/], ['fr', 'en', /Confirm your email/], [{ $ne: 1 }, 'en', /Confirm your email/]]) {
    emails.length = 0;
    const db = stubDb();
    try {
      await call(register, req({ name: 'Amina', email: 'a@example.com', password: 'x', role: 'buyer', language: given }));
      await settle();
    } finally { db.restore(); }
    assert.equal(db.created[0].language, saved, `saved for ${JSON.stringify(given)}`);
    assert.match(emails[0].heading, headingRx);
    assert.ok(emails[0].ctaUrl.includes('/verify-email?token=RAW-TOKEN-123'), 'the link is still there');
    assert.ok(emails[0].ctaUrl.startsWith('http'));
  }
});

test('the Kiswahili confirmation greets the person by name and has a Kiswahili button', async () => {
  emails.length = 0;
  const db = stubDb();
  try { await call(register, req({ name: 'Amina', email: 'a@example.com', password: 'x', language: 'sw' })); await settle(); } finally { db.restore(); }
  assert.match(emails[0].paragraphs[0], /Habari Amina/);
  assert.equal(emails[0].ctaLabel, 'Thibitisha barua pepe');
});

test('forgot password: the language of the request wins, then the account language, then English', async () => {
  const user = { _id: 'u1', email: 'a@example.com', language: 'en' };
  const cases = [
    [{ email: 'a@example.com', language: 'sw' }, user, /Weka upya/],
    [{ email: 'a@example.com' }, { ...user, language: 'sw' }, /Weka upya/],
    [{ email: 'a@example.com' }, user, /Reset your password/],
    [{ email: 'a@example.com', language: 'zz' }, { ...user, language: 'sw' }, /Weka upya/],
  ];
  for (const [body, existingUser, rx] of cases) {
    emails.length = 0;
    const db = stubDb({ existingUser });
    try { await call(forgotPassword, req(body)); await settle(); } finally { db.restore(); }
    assert.equal(emails.length, 1);
    assert.match(emails[0].heading, rx);
    assert.ok(emails[0].ctaUrl.includes('/reset-password?token=RAW-TOKEN-123'));
    assert.equal(emails[0].to, 'a@example.com');
  }
});

test('forgot password answers the same whether or not the account exists, and sends nothing for a stranger', async () => {
  emails.length = 0;
  const db1 = stubDb({ existingUser: { _id: 'u1', email: 'a@example.com' } });
  let known; try { known = await call(forgotPassword, req({ email: 'a@example.com', language: 'sw' })); } finally { db1.restore(); }
  const db2 = stubDb({ existingUser: null });
  let unknown; try { unknown = await call(forgotPassword, req({ email: 'nobody@example.com', language: 'sw' })); await settle(); } finally { db2.restore(); }
  assert.deepEqual(known, unknown);
  assert.equal(emails.length, 1, 'only the real account gets an email');
});

test('the validators accept en, sw or nothing, and refuse other languages', async () => {
  const run = async (rules, body) => {
    const r = { body };
    for (const rule of rules) await rule.run(r);
    const { validationResult } = require('express-validator');
    return validationResult(r).array().filter((e) => e.path === 'language');
  };
  for (const rules of [validators.registerRules, validators.forgotPasswordRules]) {
    const base = { name: 'Amina', email: 'a@example.com', password: 'Str0ngPassw0rd!' };
    assert.equal((await run(rules, { ...base, language: 'sw' })).length, 0);
    assert.equal((await run(rules, { ...base, language: 'en' })).length, 0);
    assert.equal((await run(rules, { ...base })).length, 0);
    assert.equal((await run(rules, { ...base, language: 'fr' })).length, 1);
  }
});

// =============================================================
// END OF FILE: backend/tests/linkEmailLanguage.test.js
// PROJECT: Rotavo Motors
// =============================================================