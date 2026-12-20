// =============================================================
// FILE: backend/tests/accountEmails.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The owner is emailed when their data is downloaded and when their
//   account is closed. The closing email goes to the address the account
//   had BEFORE it was erased, holds no personal data, and a failing mail
//   server cannot break either request. A refused closing (wrong
//   password) sends nothing. The emails are written in the language saved
//   on the account. Database calls are replaced by stand-ins.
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
const SellerProfile = require('../src/models/SellerProfile');
const Vehicle = require('../src/models/Vehicle');
const Favorite = require('../src/models/Favorite');
const SavedSearch = require('../src/models/SavedSearch');
const Inquiry = require('../src/models/Inquiry');
const Viewing = require('../src/models/Viewing');
const Auction = require('../src/models/Auction');
const Bid = require('../src/models/Bid');
const Notification = require('../src/models/Notification');
const Message = require('../src/models/Message');
const Block = require('../src/models/Block');
const Review = require('../src/models/Review');
const OneTimeToken = require('../src/models/OneTimeToken');
const AuditLog = require('../src/models/AuditLog');
const ReplyTemplate = require('../src/models/ReplyTemplate');
const TeamMember = require('../src/models/TeamMember');
const sessions = require('../src/services/sessionService');
const { exportMyData, deleteMyAccount } = require('../src/controllers/accountController');

const ME = 'a'.repeat(24);

function chain(rows) {
  const c = {
    select: () => c, sort: () => c, limit: () => c, setOptions: () => c,
    lean: async () => rows, then: (res, rej) => Promise.resolve(rows).then(res, rej),
  };
  return c;
}

function stubAll({ passwordOk = true, language } = {}) {
  const saved = [];
  const put = (obj, name, fn) => { saved.push([obj, name, obj[name]]); obj[name] = fn; };
  const doc = {
    _id: ME, role: 'seller', mfa: {}, status: 'active', name: 'Amina', email: 'amina@example.com', language,
    verifyPassword: async () => passwordOk, set() {}, save: async () => {},
  };
  put(User, 'findById', () => ({
    select: async () => doc,
    lean: async () => ({ _id: ME, name: 'Amina', email: 'amina@example.com', role: 'seller', mfa: {}, language }),
  }));
  for (const M of [Favorite, SavedSearch, Notification, OneTimeToken, SellerProfile, Review, Block, ReplyTemplate, TeamMember]) put(M, 'deleteMany', async () => ({}));
  for (const M of [Inquiry, Message, Viewing, Vehicle]) put(M, 'updateMany', async () => ({}));
  put(Auction, 'exists', async () => null);
  put(Viewing, 'exists', async () => null);
  put(SellerProfile, 'findOne', () => chain(null));
  put(Vehicle, 'find', () => chain([]));
  for (const M of [Favorite, SavedSearch, Viewing, Bid, Notification, Message, AuditLog, Inquiry, ReplyTemplate, TeamMember]) put(M, 'find', () => chain([]));
  put(Inquiry, 'countDocuments', async () => 0);
  put(Viewing, 'countDocuments', async () => 0);
  put(TeamMember, 'countDocuments', async () => 0);
  put(AuditLog, 'create', async () => ({}));
  put(sessions, 'revokeAllForUser', async () => {});
  return { doc, restore: () => saved.reverse().forEach(([o, n, f]) => { o[n] = f; }) };
}

const baseReq = { userId: ME, user: { role: 'seller' }, ip: '', get: () => '', auth: {} };
const makeRes = (resolve) => ({
  cookie() { return this; }, clearCookie() { return this; }, setHeader() {}, set() { return this; }, json: resolve,
});
const call = (fn, req) => new Promise((resolve, reject) => { fn(req, makeRes(resolve), reject); });
const settle = () => new Promise((r) => setTimeout(r, 10));

test('downloading my data emails me, with no personal data in the message', async () => {
  emails.length = 0; mailBroken = false;
  const { restore } = stubAll();
  try {
    await call(exportMyData, baseReq);
    await settle();
    assert.equal(emails.length, 1);
    assert.equal(emails[0].to, 'amina@example.com');
    assert.match(emails[0].heading, /data was downloaded/);
    const text = JSON.stringify(emails[0]);
    assert.ok(!text.includes('Amina'));
  } finally { restore(); }
});

test('closing the account emails the OLD address, once, with nothing personal in it', async () => {
  emails.length = 0; mailBroken = false;
  const { restore, doc } = stubAll();
  try {
    const out = await call(deleteMyAccount, { ...baseReq, body: { password: 'x', confirm: 'DELETE' } });
    await settle();
    assert.deepEqual(out, { ok: true });
    assert.match(doc.email, /@deleted\.invalid$/, 'the account was really erased');
    assert.equal(emails.length, 1);
    assert.equal(emails[0].to, 'amina@example.com');
    assert.match(emails[0].heading, /account was closed/);
    const text = JSON.stringify(emails[0]);
    assert.ok(!text.includes('Amina'));
    assert.ok(!text.includes('deleted.invalid'));
  } finally { restore(); }
});

test('a refused closing (wrong password) sends nothing', async () => {
  emails.length = 0; mailBroken = false;
  const { restore } = stubAll({ passwordOk: false });
  try {
    const err = await new Promise((resolve) => {
      deleteMyAccount({ ...baseReq, body: { password: 'bad', confirm: 'DELETE' } }, makeRes(() => resolve(null)), resolve);
    });
    assert.ok(err && err.code === 'BAD_PASSWORD', 'the closing must be refused');
  } finally { restore(); }
  await settle();
  assert.equal(emails.length, 0);
});

test('a broken mail server cannot break the export or the closing', async () => {
  mailBroken = true; emails.length = 0;
  const { restore } = stubAll();
  try {
    const exported = await call(exportMyData, baseReq);
    assert.ok(exported.profile);
    const closed = await call(deleteMyAccount, { ...baseReq, body: { password: 'x', confirm: 'DELETE' } });
    assert.deepEqual(closed, { ok: true });
    await settle();
  } finally { mailBroken = false; restore(); }
});

test('a Kiswahili account gets the export and closing emails in Kiswahili', async () => {
  emails.length = 0; mailBroken = false;
  const a = stubAll({ language: 'sw' });
  try {
    await call(exportMyData, baseReq);
    await settle();
  } finally { a.restore(); }
  const b = stubAll({ language: 'sw' });
  try {
    await call(deleteMyAccount, { ...baseReq, body: { password: 'x', confirm: 'DELETE' } });
    await settle();
  } finally { b.restore(); }
  assert.equal(emails.length, 2);
  assert.match(emails[0].heading, /Data yako imepakuliwa/);
  assert.match(emails[0].subject, /Tahadhari ya usalama/);
  assert.match(emails[1].heading, /Akaunti yako imefungwa/);
  assert.match(emails[1].paragraphs[1], /tumia mawasiliano|wasiliana nasi/);
  const text = JSON.stringify(emails[1]);
  assert.ok(!text.includes('Amina') && !text.includes('deleted.invalid'));
});

// =============================================================
// END OF FILE: backend/tests/accountEmails.test.js
// PROJECT: Rotavo Motors
// =============================================================