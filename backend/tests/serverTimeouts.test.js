// =============================================================
// FILE: backend/tests/serverTimeouts.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guards the HTTP server's slow-connection limits: the values are
//   applied, the keep-alive time stays above the 60 seconds that hosting
//   load balancers use, a short header limit does not cut an idle
//   keep-alive connection (checked for real with scaled-down times), a
//   client that stalls while sending its headers is disconnected, and
//   app.js really applies the limits and handles uncaught exceptions.
//   Run: cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');

const { applyServerTimeouts, LIMITS } = require('../src/utils/serverTimeouts');

test('the limits are applied to the server', () => {
  const server = applyServerTimeouts(http.createServer());
  assert.equal(server.headersTimeout, LIMITS.headersTimeoutMs);
  assert.equal(server.requestTimeout, LIMITS.requestTimeoutMs);
  assert.equal(server.keepAliveTimeout, LIMITS.keepAliveTimeoutMs);
  assert.equal(server.maxRequestsPerSocket, LIMITS.maxRequestsPerSocket);
});

test('the numbers make sense together', () => {
  assert.ok(LIMITS.keepAliveTimeoutMs > 60_000, 'must outlast a 60-second load balancer');
  assert.ok(LIMITS.headersTimeoutMs <= 30_000, 'slow headers must be cut off quickly');
  assert.ok(LIMITS.requestTimeoutMs >= LIMITS.headersTimeoutMs);
  assert.ok(LIMITS.requestTimeoutMs >= 60_000, 'photo uploads on slow phones need time');
  assert.ok(Object.isFrozen(LIMITS));
});

function listen(server) {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}

test('a short header limit does not cut an idle keep-alive connection (scaled-down check)', async () => {
  const server = http.createServer({ connectionsCheckingInterval: 100 }, (req, res) => res.end('ok'));
  server.keepAliveTimeout = 3000;
  server.headersTimeout = 500; // shorter than the idle gap below
  server.requestTimeout = 5000;
  const port = await listen(server);
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
  const get = () => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, agent }, (res) => {
      const socket = res.socket;
      res.resume();
      res.on('end', () => resolve(socket.localPort));
    }).on('error', reject);
  });
  try {
    const first = await get();
    await new Promise((r) => setTimeout(r, 1200));
    const second = await get();
    assert.equal(second, first, 'the same connection must still be usable');
  } finally {
    agent.destroy();
    server.close();
  }
});

test('a client that stalls while sending headers is disconnected (scaled-down check)', async () => {
  const server = http.createServer({ connectionsCheckingInterval: 100 }, (req, res) => res.end('ok'));
  server.headersTimeout = 400;
  server.requestTimeout = 2000;
  const port = await listen(server);
  try {
    const closedAfterMs = await new Promise((resolve, reject) => {
      const started = Date.now();
      const sock = net.connect(port, '127.0.0.1', () => {
        sock.write('GET / HTTP/1.1\r\nHost: x\r\nX-Slow: a'); // never finishes the headers
      });
      sock.on('data', () => {}); // a 408 answer is fine
      sock.on('close', () => resolve(Date.now() - started));
      sock.on('error', () => {});
      setTimeout(() => { sock.destroy(); reject(new Error('the stalled connection was never closed')); }, 4000).unref();
    });
    assert.ok(closedAfterMs < 3000, `closed after ${closedAfterMs} ms`);
  } finally {
    server.close();
  }
});

test('app.js applies the limits and exits cleanly after an uncaught exception', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
  assert.match(src, /applyServerTimeouts\(server\)/);
  assert.match(src, /process\.on\('uncaughtException'/);
  const handler = src.slice(src.indexOf("process.on('uncaughtException'"), src.indexOf("process.on('unhandledRejection'"));
  assert.match(handler, /process\.exit\(1\)/);
  assert.ok(!/stack/.test(handler), 'the stack must not be logged');
});

// =============================================================
// END OF FILE: backend/tests/serverTimeouts.test.js
// PROJECT: Rotavo Motors
// =============================================================