// =============================================================
// FILE: frontend/tests/hosting.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guards the security headers the website is sent with (firebase.json) and
//   the rule that index.html runs no inline scripts. If someone weakens one
//   of these by accident (a "*" source, "unsafe-eval", a shorter HSTS time, a
//   missing header, an inline script) `npm test` fails and CI turns red.
//   It reads the two files as text and changes nothing.
//
// Run:  cd frontend && npm test
// =============================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hosting = JSON.parse(readFileSync(path.join(root, 'firebase.json'), 'utf8')).hosting;
const html = readFileSync(path.join(root, 'index.html'), 'utf8');

const allHeaders = (hosting.headers.find((h) => h.source === '**') || { headers: [] }).headers;
const header = (key) => (allHeaders.find((h) => h.key.toLowerCase() === key.toLowerCase()) || {}).value;

function directives(csp) {
  const out = {};
  for (const part of String(csp || '').split(';')) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (name) out[name] = values;
  }
  return out;
}

const csp = directives(header('Content-Security-Policy'));

test('every page is sent all the security headers', () => {
  for (const key of [
    'Content-Security-Policy', 'Strict-Transport-Security', 'X-Content-Type-Options', 'X-Frame-Options',
    'Referrer-Policy', 'Permissions-Policy', 'Cross-Origin-Opener-Policy',
  ]) {
    assert.ok(header(key), `${key} is missing`);
  }
  assert.equal(header('X-Content-Type-Options'), 'nosniff');
  assert.equal(header('X-Frame-Options'), 'DENY');
  assert.match(header('Referrer-Policy'), /^(no-referrer|strict-origin|strict-origin-when-cross-origin|same-origin)$/);
});

test('HSTS lasts at least a year and covers subdomains', () => {
  const m = /max-age=(\d+)/.exec(header('Strict-Transport-Security') || '');
  assert.ok(m && Number(m[1]) >= 31536000, 'HSTS max-age is under one year');
  assert.match(header('Strict-Transport-Security'), /includeSubDomains/);
});

test('scripts may only come from this site: no inline, no eval, no wildcards', () => {
  assert.deepEqual(csp['script-src'], ["'self'"]);
  const whole = header('Content-Security-Policy');
  assert.doesNotMatch(whole, /unsafe-eval/);
  assert.doesNotMatch(whole, /(^|\s)\*(\s|;|$)/, 'a bare * source is allowed');
  assert.doesNotMatch(whole, /\shttp:(\s|;|$)/, 'plain http: is allowed as a source');
});

test('the page cannot be framed, cannot load plugins and only posts forms to itself', () => {
  assert.deepEqual(csp['frame-ancestors'], ["'none'"]);
  assert.deepEqual(csp['object-src'], ["'none'"]);
  assert.deepEqual(csp['base-uri'], ["'self'"]);
  assert.deepEqual(csp['form-action'], ["'self'"]);
  assert.deepEqual(csp['default-src'], ["'self'"]);
  assert.ok('upgrade-insecure-requests' in csp);
});

test('the browser may only call this site and the API (https, exact addresses)', () => {
  const sources = csp['connect-src'];
  assert.ok(sources.includes("'self'"));
  const others = sources.filter((s) => s !== "'self'");
  assert.ok(others.length >= 1, 'the API address is missing from connect-src');
  for (const s of others) assert.match(s, /^https:\/\/[a-z0-9.-]+(:\d+)?$/, `${s} is not an exact https origin`);
});

test('camera, microphone, location and payment are switched off', () => {
  const p = header('Permissions-Policy');
  for (const feature of ['camera', 'microphone', 'geolocation', 'payment']) {
    assert.match(p, new RegExp(`${feature}=\\(\\)`), `${feature} is not disabled`);
  }
});

test('caching: hashed files for a year, index.html always checked again', () => {
  const rule = (src) => (hosting.headers.find((h) => h.source === src) || { headers: [] }).headers;
  const assets = rule('/assets/**').find((h) => h.key === 'Cache-Control');
  assert.match(assets.value, /max-age=31536000/);
  assert.match(assets.value, /immutable/);
  const index = rule('/index.html').find((h) => h.key === 'Cache-Control');
  assert.match(index.value, /no-cache|no-store/);
});

test('unknown addresses go to the app, and nothing secret is published', () => {
  assert.deepEqual(hosting.rewrites, [{ source: '**', destination: '/index.html' }]);
  assert.equal(hosting.public, 'dist');
  assert.ok(hosting.ignore.includes('**/.*'), 'dot files (like .env) must be ignored');
  assert.ok(hosting.ignore.includes('**/node_modules/**'));
});

test('index.html has no inline scripts, inline event handlers or javascript: links', () => {
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length >= 1);
  for (const [, attrs, body] of scripts) {
    assert.match(attrs, /\bsrc=/, 'a <script> without src (inline script)');
    assert.equal(body.trim(), '', 'a <script src> with code inside');
  }
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i, 'an inline event handler');
  assert.doesNotMatch(html, /href\s*=\s*["']\s*javascript:/i);
});

// =============================================================
// END OF FILE: frontend/tests/hosting.test.js
// PROJECT: Rotavo Motors
// =============================================================