// =============================================================
// FILE: backend/src/middleware/rateLimitStore.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Lets rate limits be SHARED between several API servers by keeping
//   the counters in Redis. Without a shared store each server counts on
//   its own, so spreading requests over servers would weaken the limits.
//
//   - No REDIS_URL set      -> returns undefined; express-rate-limit then
//                              uses its in-memory counters (single server).
//   - REDIS_URL set         -> every limiter gets a Redis store with its
//                              own key prefix. Needs the optional packages
//                              "ioredis" and "rate-limit-redis".
//   If REDIS_URL is set but the packages are missing, start-up stops
//   with a clear message instead of silently running unprotected.
//   If Redis goes down while running, limiters FAIL OPEN (requests are
//   allowed and an error is logged) so an outage does not take the site
//   down. The sign-in lockout on the user account still applies.
// =============================================================

'use strict';

const logger = require('../utils/logger');

let client = null;

function loadDeps(requireFn = require) {
  try {
    return { Redis: requireFn('ioredis'), RedisStore: requireFn('rate-limit-redis').RedisStore || requireFn('rate-limit-redis') };
  } catch (err) {
    throw new Error('REDIS_URL is set but the packages "ioredis" and "rate-limit-redis" are not installed. Run: npm install ioredis rate-limit-redis');
  }
}

/**
 * @param {string} prefix short name of the limiter, for example "auth"
 * @param {{ url?: string, requireFn?: Function }} [opts] injectable for tests
 * @returns {object|undefined} a store, or undefined for in-memory counting
 */
function makeStore(prefix, { url = process.env.REDIS_URL, requireFn } = {}) {
  if (!url) return undefined;
  const { Redis, RedisStore } = loadDeps(requireFn);
  if (!client) {
    client = new Redis(url, { maxRetriesPerRequest: 2, enableOfflineQueue: false });
    client.on('error', (err) => logger.error('Redis (rate limits) error', { message: err.message }));
  }
  return new RedisStore({
    prefix: `rotavo:rl:${prefix}:`,
    sendCommand: (...args) => client.call(...args),
  });
}

/** Test helper */
function _reset() {
  client = null;
}

module.exports = { makeStore, loadDeps, _reset };

// =============================================================
// END OF FILE: backend/src/middleware/rateLimitStore.js
// PROJECT: Rotavo Motors
// =============================================================
