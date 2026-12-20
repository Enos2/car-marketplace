// =============================================================
// FILE: backend/tests/supportContact.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   SUPPORT_EMAIL: only one plain address is accepted (anything else,
//   such as several addresses or a line break that could inject mail
//   headers, is ignored), the account emails use it when set, and with
//   it empty they point to the website instead of inventing an address.
//   Run: cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { supportHint } = require('../src/services/supportContact');

function envValue(value) {
  const r = spawnSync(process.execPath, ['-e', "process.stdout.write(JSON.stringify(require('./src/config/env').SUPPORT_EMAIL))"], {
    cwd: path.join(__dirname, '..'),
    env: {
      PATH: process.env.PATH,
      NODE_ENV: 'test',
      MONGODB_URI: 'mongodb://127.0.0.1:1/rotavo-test',
      JWT_ACCESS_SECRET: 'test-access-secret-0123456789abcdef0123456789',
      SESSION_SECRET: 'test-session-secret-0123456789abcdef0123456789',
      CLIENT_URL: 'https://rotavo-motors.web.app',
      STORAGE_DRIVER: 'local',
      SUPPORT_EMAIL: value,
    },
    encoding: 'utf8',
  });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

test('a plain address is kept (spaces around it are trimmed)', () => {
  assert.equal(envValue('  help@example.com '), 'help@example.com');
});

test('anything that is not one plain address is ignored', () => {
  for (const bad of ['', 'not an email', 'a@b', 'a@b.com, c@d.com', 'a@b.com\r\nBcc: x@y.com', 'Help <a@b.com>', 'a b@c.com', '<script>@x.com']) {
    assert.equal(envValue(bad), '', `should ignore: ${JSON.stringify(bad)}`);
  }
});

test('the hint uses the address when set and the website when not', () => {
  assert.equal(supportHint({ SUPPORT_EMAIL: 'help@example.com' }), 'contact us at help@example.com');
  assert.equal(supportHint({ SUPPORT_EMAIL: '' }), 'use the support contact on our website');
  assert.equal(supportHint({}), 'use the support contact on our website');
});

test('with nothing set, no address is made up', () => {
  assert.doesNotMatch(supportHint(), /@/);
});

test('both account emails use the hint, and .env.example lists the setting', () => {
  const src = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
  assert.match(src('src/controllers/accountController.js'), /supportHint\(undefined, /);
  assert.match(src('src/controllers/adminController.js'), /supportHint\(undefined, /);
  assert.match(fs.readFileSync(path.join(__dirname, '..', '..', '.env.example'), 'utf8'), /^SUPPORT_EMAIL=/m);
});

test('the hint is also written in Kiswahili, and unknown languages give English', () => {
  assert.equal(supportHint({ SUPPORT_EMAIL: 'help@example.com' }, 'sw'), 'wasiliana nasi kupitia help@example.com');
  assert.equal(supportHint({}, 'sw'), 'tumia mawasiliano ya msaada kwenye tovuti yetu');
  assert.equal(supportHint({ SUPPORT_EMAIL: 'help@example.com' }, 'zz'), 'contact us at help@example.com');
  assert.equal(supportHint({ SUPPORT_EMAIL: 'help@example.com' }), 'contact us at help@example.com');
});

// =============================================================
// END OF FILE: backend/tests/supportContact.test.js
// PROJECT: Rotavo Motors
// =============================================================