// =============================================================
// FILE: backend/tests/notificationEmail.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for email copies of notifications, without a database or
//   a mail server: who may be emailed, what the email may contain,
//   the hourly cap and failure handling.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const svc = require('../src/services/notificationEmailService');
const prefs = require('../src/services/notificationPrefsService');

const BASE = 'https://rotavo-motors.web.app';
const owner = (over = {}) => ({
  email: 'jane@example.com',
  emailVerifiedAt: new Date(),
  notificationPrefs: { muted: [], emailAlerts: true },
  ...over,
});

test('baseUrl: prefers the first https origin and strips trailing slashes', () => {
  assert.equal(svc.baseUrl(['http://localhost:5173', 'https://rotavo-motors.web.app/']), 'https://rotavo-motors.web.app');
  assert.equal(svc.baseUrl(['http://localhost:5173']), 'http://localhost:5173');
  assert.equal(svc.baseUrl([]), '');
  assert.equal(svc.baseUrl(undefined), '');
});

test('wantsEmail: needs opt-in, a verified address, an emailable type and no mute', () => {
  assert.equal(svc.wantsEmail(owner(), 'alert.priceDrop'), true);
  assert.equal(svc.wantsEmail(owner({ notificationPrefs: { muted: [] } }), 'alert.priceDrop'), false, 'default is off');
  assert.equal(svc.wantsEmail(owner({ notificationPrefs: { emailAlerts: false } }), 'alert.priceDrop'), false);
  assert.equal(svc.wantsEmail(owner({ emailVerifiedAt: null }), 'alert.priceDrop'), false, 'unverified address');
  assert.equal(svc.wantsEmail(owner({ email: '' }), 'alert.priceDrop'), false);
  assert.equal(svc.wantsEmail(owner({ notificationPrefs: { emailAlerts: true, muted: ['alert.priceDrop'] } }), 'alert.priceDrop'), false, 'muted');
  assert.equal(svc.wantsEmail(null, 'alert.priceDrop'), false);
});

test('wantsEmail: security and account notices are never emailed by this service', () => {
  for (const t of ['security.alert', 'verification.approved', 'listing.removed', 'system', 'review.new']) {
    assert.equal(svc.wantsEmail(owner(), t), false, t);
  }
});

test('buildEmail: alert emails carry the text and an absolute link on our own site', () => {
  const m = svc.buildEmail({ type: 'alert.priceDrop', title: 'Price drop: 2020 Toyota Harrier', body: 'Now KES 5,100,000', link: '/vehicles/abc', base: BASE });
  assert.equal(m.subject, 'Price drop: 2020 Toyota Harrier');
  assert.deepEqual(m.paragraphs, ['Now KES 5,100,000']);
  assert.equal(m.ctaUrl, `${BASE}/vehicles/abc`);
  assert.match(m.footnote, /notification settings/);
  assert.match(m.footnote, new RegExp(`${BASE}/notifications/preferences`));
});

test('buildEmail: private text (messages, enquiries) is never copied into the email', () => {
  for (const type of ['message.new', 'enquiry.new']) {
    const m = svc.buildEmail({ type, title: 'New message', body: 'My phone is 0712 345 678, call me', link: '/messages/1', base: BASE });
    assert.ok(!m.paragraphs.join(' ').includes('0712'), type);
    assert.match(m.paragraphs[0], /Open Rotavo Motors/);
  }
});

test('buildEmail: off-site or odd links fall back to the inbox', () => {
  for (const link of ['https://evil.example/x', '//evil.example', '/\\evil', 'javascript:alert(1)', '']) {
    const m = svc.buildEmail({ type: 'alert.priceDrop', title: 'T', link, base: BASE });
    assert.equal(m.ctaUrl, `${BASE}/notifications`, link);
  }
});

test('deliver: sends once, marks it, and skips people who did not opt in', async () => {
  const calls = { send: 0, marked: 0 };
  const deps = {
    base: BASE,
    countRecent: async () => 0,
    markEmailed: async () => { calls.marked += 1; },
    send: async (p) => { calls.send += 1; assert.equal(p.to, 'jane@example.com'); return { ok: true }; },
  };
  const n = { _id: '1', user: 'u1', type: 'alert.savedSearch', title: 'New match', body: 'A car', link: '/vehicles/1' };
  assert.equal(await svc.deliver({ ...deps, owner: owner(), notification: n }), 'sent');
  assert.deepEqual(calls, { send: 1, marked: 1 });
  assert.equal(await svc.deliver({ ...deps, owner: owner({ notificationPrefs: {} }), notification: n }), 'skipped');
  assert.equal(await svc.deliver({ ...deps, owner: owner(), notification: n, base: '' }), 'skipped');
  assert.deepEqual(calls, { send: 1, marked: 1 });
});

test('deliver: works with document-like objects whose fields are getters (Mongoose documents)', async () => {
  class DocLike {
    constructor() { this._doc = { _id: '9', user: 'u1', type: 'auction.outbid', title: 'You were outbid', body: 'Now KES 900,000', link: '/auctions/5' }; }
    get type() { return this._doc.type; }
    get title() { return this._doc.title; }
    get body() { return this._doc.body; }
    get link() { return this._doc.link; }
    get user() { return this._doc.user; }
  }
  let mail = null;
  const r = await svc.deliver({
    owner: owner(), notification: new DocLike(), base: BASE,
    countRecent: async () => 0, markEmailed: async () => {}, send: async (p) => { mail = p; return { ok: true }; },
  });
  assert.equal(r, 'sent');
  assert.equal(mail.subject, 'You were outbid');
  assert.equal(mail.ctaUrl, `${BASE}/auctions/5`);
  assert.deepEqual(mail.paragraphs, ['Now KES 900,000']);
});

test('deliver: the hourly cap stops a flood', async () => {
  let sent = 0;
  const base = { owner: owner(), notification: { _id: '1', user: 'u1', type: 'alert.priceDrop', title: 'T' }, base: BASE, markEmailed: async () => {}, send: async () => { sent += 1; return { ok: true }; } };
  assert.equal(await svc.deliver({ ...base, countRecent: async () => svc.HOURLY_CAP - 1 }), 'sent');
  assert.equal(await svc.deliver({ ...base, countRecent: async () => svc.HOURLY_CAP }), 'throttled');
  assert.equal(sent, 1);
});

test('deliver: a failed send is reported and not marked as emailed', async () => {
  let marked = 0;
  const r = await svc.deliver({
    owner: owner(), notification: { _id: '1', user: 'u1', type: 'auction.outbid', title: 'Outbid' }, base: BASE,
    countRecent: async () => 0, markEmailed: async () => { marked += 1; }, send: async () => ({ ok: false }),
  });
  assert.equal(r, 'failed');
  assert.equal(marked, 0);
});

test('cleanEmailAlerts: only real booleans, or nothing', () => {
  assert.equal(prefs.cleanEmailAlerts(undefined), undefined);
  assert.equal(prefs.cleanEmailAlerts(true), true);
  assert.equal(prefs.cleanEmailAlerts(false), false);
  for (const bad of ['true', 1, 0, null, {}, []]) assert.throws(() => prefs.cleanEmailAlerts(bad), /true or false/, String(bad));
});

// =============================================================
// END OF FILE: backend/tests/notificationEmail.test.js
// PROJECT: Rotavo Motors
// =============================================================
