// =============================================================
// FILE: backend/tests/cookieSecurity.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guards the flags on the sign-in cookies.
//   - Sign-in (access) cookie and CSRF cookie are HttpOnly, so page
//     scripts cannot read them, and follow the Secure / SameSite
//     settings; clearing cookies on sign-out uses the same flags.
//   - Production defaults: SameSite=None only together with Secure
//     (browsers drop it otherwise), refresh cookie limited to the auth
//     path, administrators required to use two-factor.
//   - Setting SameSite=None can never leave Secure off, even if
//     COOKIE_SECURE=false is set by mistake.
//   Settings are checked by loading the config in a child process with a
//   made-up environment: no real secrets, no database.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const sessions = require('../src/services/sessionService');
const { issueCsrfToken } = require('../src/middleware/csrf');

const BACKEND = path.join(__dirname, '..');
const BASE_ENV = {
  PATH: process.env.PATH,
  MONGODB_URI: 'mongodb://127.0.0.1:1/test',
  JWT_ACCESS_SECRET: 'a'.repeat(44),
  SESSION_SECRET: 'b'.repeat(44),
  STORAGE_DRIVER: 'local',
};

/** Load config/env.js with the given settings and return the cookie-related values. */
function loadConfig(extra) {
  const out = execFileSync(
    process.execPath,
    ['-e', "const e=require('./src/config/env');console.log(JSON.stringify({s:e.COOKIE_SAMESITE,c:e.COOKIE_SECURE,p:e.REFRESH_COOKIE_PATH,m:e.ADMIN_REQUIRE_MFA}))"],
    { cwd: BACKEND, env: { ...BASE_ENV, ...extra }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
  );
  return JSON.parse(out.trim().split('\n').pop());
}

function fakeRes() {
  const calls = [];
  return {
    calls,
    cookie(name, value, opts) { calls.push({ kind: 'set', name, opts }); return this; },
    clearCookie(name, opts) { calls.push({ kind: 'clear', name, opts }); return this; },
  };
}

test('sign-in cookie is HttpOnly and set for the whole site', () => {
  const res = fakeRes();
  sessions.reissueAccessCookie(res, { _id: 'u1', role: 'buyer', tokenVersion: 0 }, { mfa: false, sid: 'f1' });
  const c = res.calls.find((x) => x.name === sessions.ACCESS_COOKIE);
  assert.ok(c, 'access cookie not set');
  assert.equal(c.opts.httpOnly, true);
  assert.equal(c.opts.path, '/');
  assert.ok(['lax', 'strict', 'none'].includes(c.opts.sameSite));
  if (c.opts.sameSite === 'none') assert.equal(c.opts.secure, true);
});

test('CSRF cookie is HttpOnly', () => {
  const res = fakeRes();
  issueCsrfToken(res);
  const c = res.calls.find((x) => x.kind === 'set');
  assert.ok(c, 'csrf cookie not set');
  assert.equal(c.opts.httpOnly, true);
});

test('signing out clears every sign-in cookie with the same flags', () => {
  const res = fakeRes();
  sessions.clearAuthCookies(res);
  const names = res.calls.filter((x) => x.kind === 'clear').map((x) => x.name);
  for (const wanted of [sessions.ACCESS_COOKIE, sessions.REFRESH_COOKIE, 'rm_csrf']) {
    assert.ok(names.includes(wanted), `${wanted} not cleared`);
  }
  for (const c of res.calls.filter((x) => x.kind === 'clear')) assert.equal(c.opts.httpOnly, true, `${c.name}: HttpOnly missing`);
});

test('production defaults: SameSite=None with Secure, refresh cookie on the auth path, admin two-factor required', () => {
  const cfg = loadConfig({
    NODE_ENV: 'production',
    CLIENT_URL: 'https://rotavo-motors.web.app',
    STORAGE_DRIVER: 's3', S3_BUCKET: 'b', S3_ACCESS_KEY: 'k', S3_SECRET_KEY: 's', S3_PUBLIC_BASE_URL: 'https://cdn.example',
  });
  assert.equal(cfg.s, 'none');
  assert.equal(cfg.c, true);
  assert.equal(cfg.p, '/api/auth');
  assert.equal(cfg.m, true);
});

test('SameSite=None can never be combined with Secure=false', () => {
  const cfg = loadConfig({ NODE_ENV: 'development', CLIENT_URL: 'http://localhost:5173', COOKIE_SAMESITE: 'none', COOKIE_SECURE: 'false' });
  assert.equal(cfg.s, 'none');
  assert.equal(cfg.c, true);
});

test('development defaults are the relaxed local ones', () => {
  const cfg = loadConfig({ NODE_ENV: 'development', CLIENT_URL: 'http://localhost:5173' });
  assert.equal(cfg.s, 'lax');
  assert.equal(cfg.c, false);
});

// =============================================================
// END OF FILE: backend/tests/cookieSecurity.test.js
// PROJECT: Rotavo Motors
// =============================================================