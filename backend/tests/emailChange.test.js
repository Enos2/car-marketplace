// =============================================================
// FILE: backend/tests/emailChange.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Changing the email address of an account:
//     - the helpers mask an address and check its shape;
//     - asking needs the right password, and a two-factor session when
//       two-factor is on; the same address is refused;
//     - the link goes to the NEW address only (in the account language),
//       the OLD address is warned, and the answer is identical whether or
//       not the new address already has an account (nothing is sent to a
//       taken address);
//     - opening the link switches the address, marks it confirmed, ends
//       every session, cancels old reset links and warns the OLD address
//       with a masked copy of the new one;
//     - a used, expired, damaged or raced link changes nothing;
//     - the routes and rate limits are in place.
//   Database calls are replaced by stand-ins. Run: cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const emails = [];
const notes = [];
const tokens = { created: [], next: null };
function stub(rel, exportsObj) {
  const id = require.resolve(path.join('..', 'src', rel));
  require.cache[id] = { id, filename: id, loaded: true, exports: exportsObj };
}
stub('services/emailService.js', { buttonEmail: async (p) => { emails.push(p); }, send: async () => ({}), smtpConfigured: () => false, listUnsubscribeHeaders: () => ({}) });
stub('services/notificationService.js', { notify: (...a) => { notes.push(a); } });
stub('services/oneTimeTokenService.js', {
  createToken: async (...a) => { tokens.created.push(a); return 'RAW-CHANGE-TOKEN-123456'; },
  consumeToken: async () => tokens.next,
});
stub('services/passwordBreachService.js', { assertNotBreached: async () => {} });

const User = require('../src/models/User');
const AuditLog = require('../src/models/AuditLog');
const OneTimeToken = require('../src/models/OneTimeToken');
const sessions = require('../src/services/sessionService');
const { maskEmail, looksLikeEmail } = require('../src/services/emailChange');
const { changeEmailRequest, confirmEmailChange } = require('../src/controllers/authController');
const validators = require('../src/validators/authValidators');

const settle = () => new Promise((r) => setTimeout(r, 10));
const call = (fn, req) => new Promise((resolve) => {
  fn(req, { clearCookie() { return this; }, cookie() { return this; }, json: (b) => resolve({ body: b }) }, (err) => resolve({ err }));
});

function makeUser(over = {}) {
  const u = {
    _id: 'u1', email: 'old@example.com', name: 'Amina', status: 'active', language: 'en', mfa: { enabled: false },
    tokenVersion: 0, emailVerifiedAt: null,
    verifyPassword: async (p) => p === 'right-password',
    save: async function save() { u.saved = true; return u; },
    ...over,
  };
  return u;
}

function stubDb({ user, taken = false, saveError = null }) {
  const saved = [];
  const put = (obj, name, fn) => { saved.push([obj, name, obj[name]]); obj[name] = fn; };
  const seen = { audits: [], revoked: [], resetTokensCancelled: false, existsQuery: null };
  put(AuditLog, 'create', async (d) => { seen.audits.push(d); return {}; });
  put(User, 'findById', (id) => { const c = { select: async () => user, then: (a, b) => Promise.resolve(user).then(a, b) }; return c; });
  put(User, 'exists', async (q) => { seen.existsQuery = q; return taken ? { _id: 'other' } : null; });
  put(sessions, 'revokeAllForUser', async (id, why) => { seen.revoked.push([id, why]); });
  put(sessions, 'clearAuthCookies', () => {});
  put(OneTimeToken, 'updateMany', async (f) => { seen.resetTokensCancelled = f.purpose === 'password-reset' && f.usedAt === null; return {}; });
  if (saveError) user.save = async () => { throw saveError; };
  return { seen, restore: () => saved.reverse().forEach(([o, n, f]) => { o[n] = f; }) };
}

const reqOf = (body, extra = {}) => ({ userId: 'u1', auth: { mfa: true }, body, ip: '1.2.3.4', get: () => '', ...extra });
const reset = () => { emails.length = 0; notes.length = 0; tokens.created.length = 0; tokens.next = null; };

test('maskEmail hides all but the first letter, and copes with odd input', () => {
  assert.equal(maskEmail('amina.w@example.com'), 'a***@example.com');
  assert.equal(maskEmail('x@y.co'), 'x***@y.co');
  assert.equal(maskEmail('weird'), '***');
  assert.equal(maskEmail(''), '***');
  assert.equal(maskEmail(null), '***');
  assert.equal(maskEmail('élan@example.com'), 'é***@example.com');
});

test('looksLikeEmail accepts one plain address and nothing else', () => {
  assert.ok(looksLikeEmail('a@b.co'));
  for (const bad of ['', 'a@b', 'a b@c.co', 'a@b.co\r\nBcc: x@y.co', null, 5, `${'a'.repeat(250)}@b.co`]) assert.equal(looksLikeEmail(bad), false, String(bad));
});

test('a wrong password is refused and nothing is sent', async () => {
  reset();
  const db = stubDb({ user: makeUser() });
  try {
    const out = await call(changeEmailRequest, reqOf({ password: 'nope', newEmail: 'new@example.com' }));
    assert.equal(out.err.code, 'BAD_PASSWORD');
    await settle();
    assert.equal(emails.length, 0);
    assert.equal(tokens.created.length, 0);
    assert.equal(db.seen.audits[0].action, 'auth.email.change.failed');
  } finally { db.restore(); }
});

test('with two-factor on, a session that has not passed it is refused', async () => {
  reset();
  const db = stubDb({ user: makeUser({ mfa: { enabled: true } }) });
  try {
    const out = await call(changeEmailRequest, reqOf({ password: 'right-password', newEmail: 'new@example.com' }, { auth: { mfa: false } }));
    assert.equal(out.err.code, 'MFA_REQUIRED');
    assert.equal(emails.length, 0);
    const ok = await call(changeEmailRequest, reqOf({ password: 'right-password', newEmail: 'new@example.com' }, { auth: { mfa: true } }));
    assert.ok(ok.body.ok);
  } finally { db.restore(); }
});

test('the same address is refused', async () => {
  reset();
  const db = stubDb({ user: makeUser() });
  try {
    const out = await call(changeEmailRequest, reqOf({ password: 'right-password', newEmail: 'old@example.com' }));
    assert.equal(out.err.status, 400);
    assert.equal(emails.length, 0);
  } finally { db.restore(); }
});

test('the link goes to the NEW address; the OLD address is warned with a masked copy', async () => {
  reset();
  const db = stubDb({ user: makeUser() });
  try {
    const out = await call(changeEmailRequest, reqOf({ password: 'right-password', newEmail: 'brand.new@example.com' }));
    await settle();
    assert.ok(out.body.ok);
    const [linkMail] = emails.filter((e) => e.to === 'brand.new@example.com');
    const [warnMail] = emails.filter((e) => e.to === 'old@example.com');
    assert.ok(linkMail && warnMail);
    assert.match(linkMail.ctaUrl, /\/confirm-email-change\?token=RAW-CHANGE-TOKEN-123456$/);
    assert.match(linkMail.heading, /Confirm your new email/);
    assert.ok(!JSON.stringify(warnMail).includes('RAW-CHANGE'), 'the old address never gets the link');
    assert.ok(!JSON.stringify(warnMail).includes('brand.new@example.com'), 'the old address only sees a masked copy');
    assert.match(JSON.stringify(warnMail), /b\*\*\*@example\.com/);
    assert.deepEqual(tokens.created[0].slice(1, 3), ['email-change', 60]);
    assert.equal(tokens.created[0][4], 'brand.new@example.com');
    assert.ok(!JSON.stringify(db.seen.audits).includes('brand.new@example.com'), 'the audit record keeps only the masked address');
  } finally { db.restore(); }
});

test('Kiswahili account: both emails are in Kiswahili', async () => {
  reset();
  const db = stubDb({ user: makeUser({ language: 'sw' }) });
  try {
    await call(changeEmailRequest, reqOf({ password: 'right-password', newEmail: 'new@example.com' }));
    await settle();
    assert.match(emails.find((e) => e.to === 'new@example.com').heading, /Thibitisha anwani yako mpya/);
    assert.match(emails.find((e) => e.to === 'old@example.com').heading, /Ombi la kubadilisha/);
  } finally { db.restore(); }
});

test('the answer is the same when the new address is already registered, and nothing goes to it', async () => {
  reset();
  const free = stubDb({ user: makeUser(), taken: false });
  let a; try { a = await call(changeEmailRequest, reqOf({ password: 'right-password', newEmail: 'free@example.com' })); } finally { free.restore(); }
  reset();
  const busy = stubDb({ user: makeUser(), taken: true });
  let b; try { b = await call(changeEmailRequest, reqOf({ password: 'right-password', newEmail: 'busy@example.com' })); await settle(); } finally { busy.restore(); }
  assert.deepEqual(a, b);
  assert.equal(tokens.created.length, 0, 'no link is made for a taken address');
  assert.equal(emails.filter((e) => e.to === 'busy@example.com').length, 0, 'nothing is sent to the taken address');
  assert.equal(emails.filter((e) => e.to === 'old@example.com').length, 1, 'the owner is still warned');
});

test('opening the link switches the address and ends everything else', async () => {
  reset();
  const user = makeUser();
  const db = stubDb({ user });
  tokens.next = { user: 'u1', data: 'New.Address@Example.com' };
  try {
    const out = await call(confirmEmailChange, reqOf({ token: 'x'.repeat(30) }, { userId: undefined }));
    await settle();
    assert.deepEqual(out.body, { ok: true });
    assert.equal(user.email, 'new.address@example.com');
    assert.ok(user.emailVerifiedAt instanceof Date);
    assert.equal(user.tokenVersion, 1);
    assert.deepEqual(db.seen.revoked, [['u1', 'user-revoked']]);
    assert.ok(db.seen.resetTokensCancelled, 'old reset links are cancelled');
    const warn = emails.find((e) => e.to === 'old@example.com');
    assert.ok(warn, 'the OLD address is told');
    assert.match(warn.heading, /email address was changed/);
    assert.ok(!JSON.stringify(warn).includes('new.address@example.com'));
    assert.equal(emails.filter((e) => e.to === 'new.address@example.com').length, 0);
    assert.equal(db.seen.audits.at(-1).action, 'auth.email.changed');
  } finally { db.restore(); }
});

test('an invalid, used, damaged, taken or raced link changes nothing', async () => {
  const cases = [
    ['unknown or used link', { tokens: null }],
    ['damaged address', { tokens: { user: 'u1', data: 'not-an-email' } }],
    ['address taken meanwhile', { tokens: { user: 'u1', data: 'new@example.com' }, taken: true }],
    ['same as current', { tokens: { user: 'u1', data: 'old@example.com' } }],
    ['suspended account', { tokens: { user: 'u1', data: 'new@example.com' }, user: makeUser({ status: 'suspended' }) }],
    ['account gone', { tokens: { user: 'u1', data: 'new@example.com' }, user: null }],
    ['unique-index race', { tokens: { user: 'u1', data: 'new@example.com' }, saveError: Object.assign(new Error('dup'), { code: 11000 }) }],
  ];
  for (const [name, c] of cases) {
    reset();
    const user = 'user' in c ? c.user : makeUser();
    const db = stubDb({ user, taken: !!c.taken, saveError: c.saveError });
    tokens.next = c.tokens;
    try {
      const out = await call(confirmEmailChange, reqOf({ token: 'x'.repeat(30) }, { userId: undefined }));
      await settle();
      assert.equal(out.err && out.err.code, 'TOKEN_INVALID', name);
      assert.equal(emails.length, 0, `${name}: nothing sent`);
      assert.equal(db.seen.revoked.length, 0, `${name}: sessions untouched`);
      if (user && !c.saveError) assert.equal(user.email, 'old@example.com', `${name}: address unchanged`);
    } finally { db.restore(); }
  }
});

test('the validators check the address and the password field', async () => {
  const { validationResult } = require('express-validator');
  const run = async (rules, body) => { const r = { body }; for (const rule of rules) await rule.run(r); return [...new Set(validationResult(r).array().map((e) => e.path))]; };
  assert.deepEqual(await run(validators.changeEmailRules, { password: 'x', newEmail: 'ok@example.com' }), []);
  assert.deepEqual(await run(validators.changeEmailRules, { password: 'x', newEmail: 'nope' }), ['newEmail']);
  assert.deepEqual(await run(validators.changeEmailRules, { newEmail: 'ok@example.com' }), ['password']);
  assert.deepEqual(await run(validators.confirmEmailChangeRules, { token: 'short' }), ['token']);
  assert.deepEqual(await run(validators.confirmEmailChangeRules, { token: 'x'.repeat(30) }), []);
});

test('the routes need a signed-in user (asking) and have rate limits', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'routes', 'authRoutes.js'), 'utf8');
  assert.match(src, /router\.post\('\/change-email', requireAuth, authLimiter, v\.changeEmailRules, validate, c\.changeEmailRequest\)/);
  assert.match(src, /router\.post\('\/confirm-email-change', passwordResetLimiter, v\.confirmEmailChangeRules, validate, c\.confirmEmailChange\)/);
});

test('the link token can carry the new address, and only "email-change" tokens use it', () => {
  assert.ok(OneTimeToken.PURPOSES.includes('email-change'));
  assert.ok(OneTimeToken.schema.path('data'));
  assert.equal(OneTimeToken.schema.path('data').defaultValue, '');
});

// =============================================================
// END OF FILE: backend/tests/emailChange.test.js
// PROJECT: Rotavo Motors
// =============================================================