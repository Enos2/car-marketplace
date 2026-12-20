// =============================================================
// FILE: backend/tests/lockoutAlert.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   When repeated wrong guesses lock an account, the owner is told ONCE
//   per streak (not once per further guess), using the real User methods
//   with the email and notification senders replaced by recorders.
//   The alert is written in the language saved on the account.
// =============================================================

'use strict';

require('./helpers/testEnv');
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const emails = [];
const notes = [];

function stub(rel, exportsObj) {
  const id = require.resolve(path.join('..', 'src', rel));
  require.cache[id] = { id, filename: id, loaded: true, exports: exportsObj };
}
stub('services/emailService.js', { buttonEmail: async (p) => { emails.push(p); }, send: async () => ({}), smtpConfigured: () => false, listUnsubscribeHeaders: () => ({}) });
stub('services/notificationService.js', { notify: (...a) => { notes.push(a); } });

const User = require('../src/models/User');
const { _internal } = require('../src/controllers/authController');

function makeUser() {
  const u = new User({ name: 'A', email: 'a@example.com', passwordHash: 'x'.repeat(20) });
  u.save = async () => u; // no database
  return u;
}

test('one alert when the 5th wrong guess locks the account, none for later guesses', async () => {
  emails.length = 0; notes.length = 0;
  const u = makeUser();
  for (let i = 1; i <= 4; i += 1) await _internal.registerFailure(u);
  assert.equal(emails.length, 0, 'no alert before the lock');
  await _internal.registerFailure(u);
  assert.equal(u.isLocked(), true);
  assert.equal(emails.length, 1);
  assert.equal(notes.length, 1);
  assert.match(emails[0].heading, /temporarily locked/);
  for (let i = 0; i < 10; i += 1) await _internal.registerFailure(u);
  assert.equal(emails.length, 1, 'later guesses must not send more');
});

test('a good sign-in resets the streak so a new lock alerts again', async () => {
  emails.length = 0;
  const u = makeUser();
  for (let i = 0; i < 5; i += 1) await _internal.registerFailure(u);
  u.clearFailedLogins();
  for (let i = 0; i < 5; i += 1) await _internal.registerFailure(u);
  assert.equal(emails.length, 2);
});

test('the alert carries no password, code or token', async () => {
  emails.length = 0;
  const u = makeUser();
  for (let i = 0; i < 5; i += 1) await _internal.registerFailure(u);
  const text = JSON.stringify(emails[0]);
  assert.doesNotMatch(text, /passwordHash|token|secret/i);
});

test('the lockout alert is written in the language saved on the account', async () => {
  emails.length = 0; notes.length = 0;
  const u = makeUser();
  u.language = 'sw';
  for (let i = 0; i < 5; i += 1) await _internal.registerFailure(u);
  assert.match(emails[0].heading, /imefungwa kwa muda/);
  assert.match(emails[0].subject, /Tahadhari ya usalama/);
  assert.match(notes[0][1].title, /imefungwa kwa muda/);
});

// =============================================================
// END OF FILE: backend/tests/lockoutAlert.test.js
// PROJECT: Rotavo Motors
// =============================================================