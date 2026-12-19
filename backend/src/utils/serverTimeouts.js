// =============================================================
// FILE: backend/src/utils/serverTimeouts.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Time limits for the HTTP server, so a client that connects and then
//   sends nothing (or one byte at a time, "slowloris") cannot hold
//   connections open forever.
//
//     headersTimeout    the browser must finish sending the request
//                       headers within 20 seconds
//     requestTimeout    the whole request, including a photo upload,
//                       must arrive within 2 minutes
//     keepAliveTimeout  an idle connection is kept for 65 seconds.
//                       Hosts such as Render put a load balancer in
//                       front that keeps idle connections for 60
//                       seconds; if the server closed first, the
//                       balancer would sometimes send a request down a
//                       dead connection and show visitors a 502 error.
//     maxRequestsPerSocket  a connection is recycled after 1000 requests
//
//   Rules that must always hold (checked by a test): the keep-alive time
//   is longer than 60 seconds, and the request limit is at least the
//   header limit.
// =============================================================

'use strict';

const LIMITS = Object.freeze({
  headersTimeoutMs: 20_000,
  requestTimeoutMs: 120_000,
  keepAliveTimeoutMs: 65_000,
  maxRequestsPerSocket: 1000,
});

/**
 * Apply the limits to a Node http.Server.
 * @param {import('http').Server} server
 * @returns {import('http').Server} the same server
 */
function applyServerTimeouts(server) {
  server.keepAliveTimeout = LIMITS.keepAliveTimeoutMs;
  // The header limit only counts while a request is being received. (Checked on Node 22: an idle
  // keep-alive connection is NOT cut by a short headersTimeout, see tests/serverTimeouts.test.js.)
  server.headersTimeout = LIMITS.headersTimeoutMs;
  server.requestTimeout = LIMITS.requestTimeoutMs;
  server.maxRequestsPerSocket = LIMITS.maxRequestsPerSocket;
  return server;
}

module.exports = { applyServerTimeouts, LIMITS };

// =============================================================
// END OF FILE: backend/src/utils/serverTimeouts.js
// PROJECT: Rotavo Motors
// =============================================================