// =============================================================
// FILE: backend/tests/rateLimitCoverage.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guards the brake on guessing and spamming. It walks every route of
//   the API (no server, no database) and checks that:
//     1. Every route anyone can call WITHOUT signing in and that changes
//        data has its own rate limiter, except ending a session (logout),
//        which must always work.
//     2. Password and second-factor routes (sign-in, sign-up, password
//        change/reset, two-factor steps) have the matching limiter.
//   A new open route with no limiter makes this test fail, so it cannot
//   be forgotten. If a route is meant to be unlimited, add it to
//   NO_LIMIT below in the same change, and say why.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

// Remember where each router is mounted (the router keeps no copy of its own path).
const routerProto = Object.getPrototypeOf(Object.getPrototypeOf(express.Router()));
const mounts = new Map();
const originalUse = routerProto.use;
routerProto.use = function recordMounts(first, ...rest) {
  if (typeof first === 'string') {
    for (const fn of [first, ...rest].flat()) if (fn && Array.isArray(fn.stack)) mounts.set(fn, first);
  }
  return originalUse.apply(this, arguments); // eslint-disable-line prefer-rest-params
};
const auth = require('../src/middleware/auth');
const limiters = require('../src/middleware/rateLimiters');
const root = require('../src/routes');
routerProto.use = originalUse;

const isAuthGuard = (h) => h === auth.requireAuth || h === auth.requireVerifiedEmail || h.name === 'roleGuard';
const limiterName = new Map(Object.entries(limiters).filter(([, fn]) => typeof fn === 'function').map(([k, fn]) => [fn, k]));

const routes = [];
function walk(router, prefix, signedIn, limited) {
  let a = signedIn;
  let l = limited;
  for (const layer of router.stack) {
    if (layer.route) {
      const chain = layer.route.stack.map((s) => s.handle);
      for (const method of Object.keys(layer.route.methods)) {
        routes.push({
          method: method.toUpperCase(),
          path: (prefix + layer.route.path).replace(/\/+$/, '') || '/',
          signedIn: a || chain.some(isAuthGuard),
          limiters: [...l, ...chain.filter((h) => limiterName.has(h)).map((h) => limiterName.get(h))],
        });
      }
    } else if (layer.handle && Array.isArray(layer.handle.stack)) {
      assert.ok(mounts.has(layer.handle), 'a router is mounted in a way this test cannot follow');
      walk(layer.handle, prefix + mounts.get(layer.handle), a, l);
    } else if (isAuthGuard(layer.handle)) {
      a = true;
    } else if (limiterName.has(layer.handle)) {
      l = [...l, limiterName.get(layer.handle)];
    }
  }
}
walk(root, '/api', false, []);

const label = (r) => `${r.method} ${r.path}`;
const changing = routes.filter((r) => r.method !== 'GET' && r.method !== 'HEAD' && r.method !== 'OPTIONS');

/** Open, data-changing routes that are allowed to have no limiter, and why. */
const NO_LIMIT = [
  'POST /api/auth/logout', // ending a session must always work
];

/** Routes that must use a specific limiter (the password and second-factor ones). */
const REQUIRED = {
  'POST /api/auth/register': 'authLimiter',
  'POST /api/auth/login': 'authLimiter',
  'POST /api/auth/login/mfa': 'mfaLimiter',
  'POST /api/auth/forgot-password': 'passwordResetLimiter',
  'POST /api/auth/reset-password': 'passwordResetLimiter',
  'POST /api/auth/change-password': 'authLimiter',
  'POST /api/auth/mfa/setup': 'authLimiter',
  'POST /api/auth/mfa/enable': 'mfaLimiter',
  'POST /api/auth/mfa/disable': 'mfaLimiter',
  'POST /api/auth/mfa/backup-codes': 'mfaLimiter',
};

test('the walker found the API and the limiters', () => {
  assert.ok(routes.length > 120, `only ${routes.length} routes found`);
  assert.ok(limiterName.size >= 10, 'rate limiters were not found');
  assert.ok(routes.some((r) => r.path === '/api/auth/login' && r.limiters.length > 0), 'login limiter not seen');
});

test('every open route that changes data has a rate limiter', () => {
  const unlimited = changing
    .filter((r) => !r.signedIn && r.limiters.length === 0)
    .map(label)
    .sort();
  assert.deepEqual(unlimited, [...NO_LIMIT].sort());
});

test('password and second-factor routes use the matching limiter', () => {
  for (const [route, wanted] of Object.entries(REQUIRED)) {
    const found = changing.find((r) => label(r) === route);
    assert.ok(found, `${route}: route not found`);
    assert.ok(found.limiters.includes(wanted), `${route} must use ${wanted}, has [${found.limiters.join(', ')}]`);
  }
});

// =============================================================
// END OF FILE: backend/tests/rateLimitCoverage.test.js
// PROJECT: Rotavo Motors
// =============================================================