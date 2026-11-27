// =============================================================
// FILE: backend/src/middleware/requestContext.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Gives every API request an ID and writes one structured log
//   line per request, so a problem a user reports can be found in
//   the logs.
//
//   Request ID
//     - If the caller (or a proxy) sends X-Request-Id and it looks
//       safe, it is reused; otherwise a new one is generated. A
//       sent value is NEVER trusted blindly: only 8-64 letters,
//       digits, dot, dash or underscore are accepted, so it cannot
//       be used to inject text or fake log lines.
//     - It is returned in the X-Request-Id response header, stored
//       as req.id, and included in error responses, so a user can
//       quote it to support.
//
//   Access log (one JSON line per finished request)
//     - Logged: requestId, method, path WITHOUT the query string
//       (query strings can carry tokens), status, duration in ms,
//       and the user id when signed in.
//     - Never logged: bodies, headers, cookies, IP addresses.
//     - Skipped for /api/health and /api/ready (they are polled
//       constantly) and when NODE_ENV is "test".
//     - Requests slower than SLOW_MS are marked slow:true.
// =============================================================

'use strict';

const crypto = require('crypto');
const logger = require('../utils/logger');

const SAFE_ID = /^[A-Za-z0-9._-]{8,64}$/;
const SLOW_MS = 2000;
const QUIET_PATHS = new Set(['/api/health', '/api/ready']);

/** A new random request id, e.g. "req_3f9c1a2b7d4e8f60". */
function newRequestId() {
  return `req_${crypto.randomBytes(8).toString('hex')}`;
}

/** Use the caller's id only if it is safe; otherwise make a new one. */
function pickRequestId(incoming) {
  const value = Array.isArray(incoming) ? incoming[0] : incoming;
  return typeof value === 'string' && SAFE_ID.test(value) ? value : newRequestId();
}

function requestContext(req, res, next) {
  req.id = pickRequestId(req.headers['x-request-id']);
  res.setHeader('X-Request-Id', req.id);

  const startedAt = process.hrtime.bigint();

  res.on('finish', () => {
    if (process.env.NODE_ENV === 'test') return;
    const path = (req.originalUrl || req.url || '').split('?')[0];
    if (QUIET_PATHS.has(path)) return;

    const ms = Math.round(Number(process.hrtime.bigint() - startedAt) / 1e6);
    const line = {
      requestId: req.id,
      method: req.method,
      path: path.slice(0, 200),
      status: res.statusCode,
      ms,
    };
    if (req.userId) line.userId = String(req.userId);
    if (ms >= SLOW_MS) line.slow = true;

    logger.info('request', line);
  });

  next();
}

module.exports = requestContext;
module.exports.SAFE_ID = SAFE_ID;
module.exports.newRequestId = newRequestId;
module.exports.pickRequestId = pickRequestId;

// =============================================================
// END OF FILE: backend/src/middleware/requestContext.js
// =============================================================
