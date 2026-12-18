// =============================================================
// FILE: backend/tests/hostedGuard.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   If the API runs on a hosting service but NODE_ENV was not set to
//   "production", the server behaves like a development machine. Two
//   protections: a loud startup warning, and development-only behaviour
//   that prints emails (which can hold password-reset links) into the
//   host's logs stays OFF on a hosting service. Each case runs in a child
//   process with a made-up environment, so nothing real is touched.
// =============================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const BACKEND = path.join(__dirname, '..');
const BASE_ENV = {
  PATH: process.env.PATH,
  MONGODB_URI: 'mongodb://127.0.0.1:1/test',
  JWT_ACCESS_SECRET: 'a'.repeat(44),
  SESSION_SECRET: 'b'.repeat(44),
  STORAGE_DRIVER: 'local',
};

function run(code, extra) {
  const r = spawnSync(process.execPath, ['-e', code], {
    cwd: BACKEND,
    env: { ...BASE_ENV, ...extra },
    encoding: 'utf8',
  });
  return { out: r.stdout, err: r.stderr, status: r.status };
}

const FLAGS = "const e=require('./src/config/env');console.log(JSON.stringify({h:e.isHosted,p:e.isProd}))";
const MAIL =
  "require('./src/services/emailService').send({to:'a@example.com',subject:'Reset',text:'SECRET-RESET-LINK-123'}).then(r=>console.log('RESULT '+JSON.stringify(r)))";

test('a hosting service without NODE_ENV=production gets a loud warning', () => {
  for (const key of ['RENDER', 'DYNO', 'FLY_APP_NAME', 'K_SERVICE', 'RAILWAY_ENVIRONMENT', 'VERCEL']) {
    const r = run(FLAGS, { [key]: '1' });
    assert.match(r.err, /NODE_ENV is not "production"/, key);
    assert.deepEqual(JSON.parse(r.out.trim().split('\n').pop()), { h: true, p: false }, key);
  }
});

test('no warning on a normal development machine or in production on a host', () => {
  const dev = run(FLAGS, {});
  assert.doesNotMatch(dev.err, /NODE_ENV is not "production"/);
  assert.deepEqual(JSON.parse(dev.out.trim().split('\n').pop()), { h: false, p: false });

  const prod = run(FLAGS, { RENDER: 'true', NODE_ENV: 'production', CLIENT_URL: 'https://example.web.app',
    MFA_ENCRYPTION_KEY: 'c'.repeat(44), RECEIPT_SIGNED_URL_SECRET: 'd'.repeat(44), STORAGE_DRIVER: 'local' });
  assert.doesNotMatch(prod.err, /NODE_ENV is not "production"/);
});

test('on a development machine an unsent email is printed (that is what developers rely on)', () => {
  const r = run(MAIL, {});
  assert.match(r.out, /SECRET-RESET-LINK-123/);
});

test('on a hosting service an email is never printed into the logs, even without NODE_ENV', () => {
  const r = run(MAIL, { RENDER: 'true' });
  assert.doesNotMatch(r.out + r.err, /SECRET-RESET-LINK-123/);
  assert.match(r.out, /"ok":false/);
});

// =============================================================
// END OF FILE: backend/tests/hostedGuard.test.js
// PROJECT: Rotavo Motors
// =============================================================