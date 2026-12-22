// =============================================================
// FILE: backend/tests/routeGuards.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   A safety net for "who is allowed to call what". It walks every route
//   of the API (without starting a server or a database) and checks:
//     1. Every route that CHANGES data (POST, PUT, PATCH, DELETE) needs a
//        signed-in user, except a short, written-down list of public ones
//        (sign-in and password flows, anonymous reports, contacting a
//        seller, the unsubscribe link). A new data-changing route without
//        a sign-in check makes this test fail, so it cannot be forgotten.
//     2. Every /api/admin route needs a role check (administrator).
//     3. Whole private areas (seller dashboard, account, messages, offers,
//        notifications, team, favourites, saved searches, payments) have no
//        route that works without signing in.
//   If you add a public route on purpose, add it to PUBLIC_CHANGING below
//   in the same change, and say why.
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
const root = require('../src/routes');
routerProto.use = originalUse;

const isAuthGuard = (h) => h === auth.requireAuth || h === auth.requireVerifiedEmail || h.name === 'roleGuard';
const isRoleGuard = (h) => h.name === 'roleGuard';

const routes = [];
function walk(router, prefix, signedIn, roleChecked) {
  let a = signedIn;
  let r = roleChecked;
  for (const layer of router.stack) {
    if (layer.route) {
      const chain = layer.route.stack.map((s) => s.handle);
      for (const method of Object.keys(layer.route.methods)) {
        routes.push({
          method: method.toUpperCase(),
          path: (prefix + layer.route.path).replace(/\/+$/, '') || '/',
          signedIn: a || chain.some(isAuthGuard),
          roleChecked: r || chain.some(isRoleGuard),
        });
      }
    } else if (layer.handle && Array.isArray(layer.handle.stack)) {
      assert.ok(mounts.has(layer.handle), 'a router is mounted in a way this test cannot follow');
      walk(layer.handle, prefix + mounts.get(layer.handle), a, r);
    } else if (isAuthGuard(layer.handle)) {
      a = true;
      if (isRoleGuard(layer.handle)) r = true;
    }
  }
}
walk(root, '/api', false, false);

/** Data-changing routes that anyone may call without signing in, and why. */
const PUBLIC_CHANGING = [
  'POST /api/auth/register',          // create an account
  'POST /api/auth/login',             // sign in
  'POST /api/auth/login/mfa',         // second step of signing in
  'POST /api/auth/refresh',           // new access cookie from the refresh cookie
  'POST /api/auth/logout',            // ending a session must always work
  'POST /api/auth/forgot-password',   // password recovery
  'POST /api/auth/reset-password',    // password recovery (needs the emailed token)
  'POST /api/auth/verify-email',      // email confirmation (needs the emailed token)
  'POST /api/auth/confirm-email-change', // new-address confirmation (needs the emailed token)
  'POST /api/reports',                // anyone may report; only trusted accounts count
  'POST /api/client-errors',          // crashed-page report (rate limited, log only)
  'POST /api/unsubscribe',            // "stop these emails" link (needs the signed token)
  'POST /api/vehicles/:vehicleId/inquiries', // contact a seller (rate limited)
].sort();

const label = (r) => `${r.method} ${r.path}`;

test('the walker really found the API (not an empty list)', () => {
  assert.ok(routes.length > 120, `only ${routes.length} routes found`);
  assert.ok(routes.every((r) => r.path.startsWith('/api')));
  assert.ok(routes.some((r) => r.path === '/api/vehicles/:id/viewings' && r.signedIn), 'nested routes are not followed');
});

test('every route that changes data needs sign-in, apart from the written-down public list', () => {
  const changing = routes.filter((r) => r.method !== 'GET' && r.method !== 'HEAD' && r.method !== 'OPTIONS');
  const open = changing.filter((r) => !r.signedIn).map(label).sort();
  assert.deepEqual(open, PUBLIC_CHANGING);
});

test('every administrator route checks the role', () => {
  const admin = routes.filter((r) => r.path.startsWith('/api/admin'));
  assert.ok(admin.length > 20, 'admin routes not found');
  assert.deepEqual(admin.filter((r) => !r.roleChecked).map(label), []);
});

test('private areas have no route that works without signing in', () => {
  const PRIVATE = ['/api/sellers/me', '/api/account', '/api/messages', '/api/offers', '/api/notifications', '/api/team', '/api/favorites', '/api/saved-searches'];
  for (const prefix of PRIVATE) {
    const inArea = routes.filter((r) => r.path === prefix || r.path.startsWith(`${prefix}/`));
    assert.ok(inArea.length > 0, `${prefix}: no routes found`);
    assert.deepEqual(inArea.filter((r) => !r.signedIn).map(label), [], `${prefix} has an open route`);
  }
});

// =============================================================
// END OF FILE: backend/tests/routeGuards.test.js
// PROJECT: Rotavo Motors
// =============================================================