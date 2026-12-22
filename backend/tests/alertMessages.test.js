// =============================================================
// FILE: backend/tests/alertMessages.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guards the English and Kiswahili security texts as a set: both
//   languages have the same messages, none is empty or has a leftover
//   placeholder, the Kiswahili words are really different from the
//   English ones, the details are filled in, and an unknown language
//   gives English. Run: cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const { MESSAGES, messagesFor } = require('../src/services/securityMessages');

const ARGS = { maskedEmail: 'MASKED', name: 'NAME', appName: 'APP', when: 'WHEN', support: 'SUPPORT', remaining: 'REMAINING', device: 'DEVICE', address: 'ADDRESS' };

function shape(value) {
  if (typeof value === 'function') return 'fn';
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map((k) => [k, shape(value[k])]));
  return typeof value;
}

function strings(value, out = []) {
  if (typeof value === 'function') {
    const r = value(ARGS);
    if (Array.isArray(r)) out.push(...r); else out.push(r);
  } else if (value && typeof value === 'object') {
    for (const v of Object.values(value)) strings(v, out);
  } else out.push(value);
  return out;
}

test('English and Kiswahili have exactly the same messages', () => {
  assert.deepEqual(shape(MESSAGES.sw), shape(MESSAGES.en));
});

test('no text is empty, and none has a leftover placeholder or "undefined"', () => {
  for (const lang of ['en', 'sw']) {
    for (const text of strings(MESSAGES[lang])) {
      assert.equal(typeof text, 'string');
      assert.ok(text.trim().length > 5, `${lang}: "${text}"`);
      assert.ok(!/undefined|null|\$\{|\{\w+\}/.test(text), `${lang}: ${text}`);
    }
  }
});

test('Kiswahili is really translated (no message is identical to its English one)', () => {
  const en = strings(MESSAGES.en);
  const sw = strings(MESSAGES.sw);
  assert.equal(en.length, sw.length);
  en.forEach((text, i) => assert.notEqual(sw[i], text, `message ${i} is not translated: ${text}`));
});

test('the details are filled in, in both languages', () => {
  for (const lang of ['en', 'sw']) {
    const m = messagesFor(lang);
    assert.ok(m.alerts.backupCodeUsed.detail(ARGS).includes('REMAINING'));
    assert.ok(m.account.exported.detail(ARGS).includes('APP') && m.account.exported.detail(ARGS).includes('WHEN'));
    assert.ok(m.account.closed.detail(ARGS).includes('WHEN'));
    assert.ok(m.account.closed.advice(ARGS).includes('SUPPORT'));
    assert.ok(m.notice.suspended.paragraphs(ARGS)[1].includes('SUPPORT'));
    assert.ok(m.notice.reactivated.paragraphs(ARGS)[0].includes('APP'));
    assert.ok(m.notice.subject('APP').includes('APP'));
  }
});

test('the English text is the text the site has always sent', () => {
  const m = messagesFor('en');
  assert.equal(m.alerts.passwordChanged.heading, 'Your password was changed');
  assert.equal(m.alerts.lockout.detail(), 'There were 5 wrong password or code attempts, so sign-in is paused for 15 minutes.');
  assert.equal(m.notice.subject('X'), 'X account notice');
  assert.equal(m.account.exported.detail({ appName: 'X', when: 'W' }), 'A copy of the data held in your X account was downloaded at W.');
});

test('unknown or missing languages give English', () => {
  for (const bad of [undefined, null, '', 'fr', 'SW', {}]) assert.equal(messagesFor(bad), MESSAGES.en);
});

// =============================================================
// END OF FILE: backend/tests/alertMessages.test.js
// PROJECT: Rotavo Motors
// =============================================================