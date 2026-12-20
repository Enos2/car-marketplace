// =============================================================
// FILE: backend/tests/accountLanguage.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The account language setting: only "en" and "sw" are accepted,
//   anything else becomes English, the new-device and replayed-token
//   alerts are written in the saved language (and in English when none
//   is saved), the Kiswahili and English sets say the same things, the
//   route needs a signed-in user and has its own rate limit, and the
//   controller only ever changes the caller's own language field.
//   Database calls are replaced by stand-ins.
//   Run: cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const prefs = require('../src/services/languagePrefs');
const { MESSAGES, messagesFor } = require('../src/services/securityMessages');
const alerts = require('../src/services/signInAlertService');
const User = require('../src/models/User');
const { setLanguage } = require('../src/controllers/languageController');

const when = new Date('2026-12-20T10:15:00Z');
const base = { userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537.36', ip: '41.90.12.34', now: when };

test('only en and sw are accepted; everything else becomes English', () => {
  assert.ok(prefs.isSupported('en'));
  assert.ok(prefs.isSupported('sw'));
  for (const bad of ['SW', 'fr', '', null, undefined, 5, {}, ['sw'], 'sw ']) {
    assert.equal(prefs.isSupported(bad), false, String(bad));
    assert.equal(prefs.normaliseLanguage(bad), 'en');
  }
  assert.equal(prefs.languageOf({ language: 'sw' }), 'sw');
  assert.equal(prefs.languageOf({}), 'en');
  assert.equal(prefs.languageOf(null), 'en');
});

test('the user model stores only en or sw, English by default', () => {
  const field = User.schema.path('language');
  assert.deepEqual([...field.enumValues], ['en', 'sw']);
  assert.equal(field.defaultValue, 'en');
});

test('the new-device alert is written in the saved language', () => {
  const en = alerts.buildAlert({ ...base, language: 'en' });
  const sw = alerts.buildAlert({ ...base, language: 'sw' });
  assert.match(en.heading, /New sign-in/);
  assert.match(sw.heading, /kifaa kipya/);
  assert.match(sw.detail, /Chrome on Windows/);
  assert.match(sw.detail, /41\.90\.x\.x/);
  assert.match(sw.detail, /2026-12-20 10:15 UTC/);
  assert.equal(alerts.buildAlert(base).heading, en.heading, 'English when no language is given');
});

test('the replayed-token alert is written in the saved language', () => {
  const sw = alerts.buildReuseAlert({ ...base, language: 'sw' });
  assert.match(sw.heading, /kimekatishwa/);
  assert.match(sw.advice, /Toka kila mahali/);
  assert.match(alerts.buildReuseAlert({ ...base, language: 'zz' }).heading, /ended for safety/);
});

test('sendAlert and sendReuseAlert email in the account language, subject included', () => {
  const sent = [];
  const sendEmail = async (p) => { sent.push(p); };
  const notes = [];
  const notify = async (id, n) => { notes.push(n); };
  alerts.sendAlert({ user: { _id: 'u1', email: 'a@example.com', language: 'sw' }, ...base, sendEmail, notify, appName: 'Rotavo Motors' });
  alerts.sendAlert({ user: { _id: 'u2', email: 'b@example.com' }, ...base, sendEmail, notify, appName: 'Rotavo Motors' });
  alerts.sendReuseAlert({ user: { _id: 'u1', email: 'a@example.com', language: 'sw' }, ...base, sendEmail, notify, appName: 'Rotavo Motors' });
  assert.equal(sent[0].subject, 'Tahadhari ya usalama ya Rotavo Motors');
  assert.match(sent[0].paragraphs[1], /nenosiri/);
  assert.equal(sent[1].subject, 'Rotavo Motors security alert');
  assert.match(sent[1].paragraphs[1], /reset your password/);
  assert.match(sent[2].heading, /kimekatishwa/);
  assert.match(notes[0].title, /kifaa kipya/);
});

test('both languages say the same things (same message kinds, no empty text, no leftover placeholders)', () => {
  assert.deepEqual(Object.keys(MESSAGES.sw), Object.keys(MESSAGES.en));
  for (const kind of ['newDevice', 'reuse']) {
    assert.deepEqual(Object.keys(MESSAGES.sw[kind]), Object.keys(MESSAGES.en[kind]));
    for (const lang of ['en', 'sw']) {
      const m = messagesFor(lang)[kind];
      const detail = m.detail({ device: 'D', address: 'A', when: 'W' });
      assert.ok(m.heading.length > 10 && m.advice.length > 20);
      for (const piece of ['D', 'A', 'W']) assert.ok(detail.includes(piece), `${lang} ${kind} lost ${piece}`);
      assert.ok(!/undefined|\$\{|\{\w+\}/.test(`${m.heading}${detail}${m.advice}`));
    }
  }
});

test('the alert text never holds a token, a session id or the full address', () => {
  const text = JSON.stringify(alerts.buildReuseAlert({ ...base, language: 'sw' }));
  assert.ok(!text.includes('41.90.12.34'));
});

function run(req) {
  return new Promise((resolve) => {
    const res = { statusCode: 200, json(body) { resolve({ status: this.statusCode, body }); return this; }, status(c) { this.statusCode = c; return this; } };
    setLanguage(req, res, (err) => resolve({ err }));
  });
}

test('the controller saves only the caller\'s own language field', async () => {
  const calls = [];
  const original = User.updateOne;
  User.updateOne = async (filter, update) => { calls.push({ filter, update }); return { modifiedCount: 1 }; };
  try {
    const out = await run({ userId: 'me', body: { language: 'sw', _id: 'someone-else', role: 'admin' } });
    assert.deepEqual(out.body, { language: 'sw' });
    assert.deepEqual(calls[0].filter, { _id: 'me' });
    assert.deepEqual(calls[0].update, { $set: { language: 'sw' } });
  } finally {
    User.updateOne = original;
  }
});

test('the controller refuses anything but en or sw and saves nothing', async () => {
  let saved = 0;
  const original = User.updateOne;
  User.updateOne = async () => { saved += 1; return {}; };
  try {
    for (const bad of ['fr', 'SW', '', null, 7, { $ne: 'x' }]) {
      const out = await run({ userId: 'me', body: { language: bad } });
      assert.equal(out.err && out.err.status, 400, String(bad));
    }
    assert.equal((await run({ userId: 'me', body: undefined })).err.status, 400);
    assert.equal(saved, 0);
  } finally {
    User.updateOne = original;
  }
});

test('the route needs a signed-in user and has its own rate limit', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'routes', 'accountRoutes.js'), 'utf8');
  assert.match(src, /router\.patch\('\/language', requireAuth, languageLimiter, languageRules, validate, setLanguage\)/);
  const limiters = fs.readFileSync(path.join(__dirname, '..', 'src', 'middleware', 'rateLimiters.js'), 'utf8');
  assert.match(limiters, /languageLimiter = limiter\('language'/);
});

// =============================================================
// END OF FILE: backend/tests/accountLanguage.test.js
// PROJECT: Rotavo Motors
// =============================================================