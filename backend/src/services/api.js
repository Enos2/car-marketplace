// =============================================================
// FILE: backend/src/services/api.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The single, hardened HTTP client for every call the SERVER makes to
//   an outside service (exchange rates today; payment, SMS and email
//   providers next). Server code never calls fetch() directly.
//   (The browser has its own client in frontend/src/services/api.js.)
//
//   Protections, so each integration does not have to re-invent them:
//     - Only https:// (plain http only when allowInsecure is set, for tests).
//     - Only hosts on the client's allowlist (default: the base URL's host).
//     - No credentials inside the URL.
//     - Private, loopback and link-local addresses are refused (SSRF guard),
//       checked on the address the host name really resolves to.
//     - Redirects are never followed; a 3xx answer is an error.
//     - A timeout on every call and a cap on the response size.
//     - Safe retries with backoff: only idempotent calls (GET, HEAD, PUT,
//       DELETE) or calls marked { idempotent: true }, only on network
//       errors, 429 and 502/503/504.
//     - Failures become ApiError 502 UPSTREAM_ERROR (504 UPSTREAM_TIMEOUT)
//       with a generic message. The provider's body is never sent to users.
//
//   Usage:
//     const client = createClient({ baseUrl: 'https://api.example.com' });
//     const { data } = await client.get('/rates', { query: { base: 'USD' } });
//     await client.post('/charge', { json: { amount: 100 }, idempotent: true });
//
//   Test seams: fetchImpl, lookup, sleep.
// =============================================================

'use strict';

const dns = require('node:dns').promises;
const net = require('node:net');
const ApiError = require('../utils/ApiError');

const DEFAULTS = {
  timeoutMs: 8000,
  maxBytes: 1024 * 1024,
  retries: 2,
  backoffMs: 200,
};
const IDEMPOTENT_METHODS = new Set(['GET', 'HEAD', 'PUT', 'DELETE']);
const RETRY_STATUSES = new Set([429, 502, 503, 504]);

/** True for addresses that must never be reached from the server. */
function isPrivateAddress(address) {
  const ip = String(address || '').toLowerCase();
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 ||
      (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
      (a === 169 && b === 254) || // link-local, cloud metadata
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224 // multicast and reserved
    );
  }
  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    return /^(fc|fd|fe[89ab])/.test(ip) || ip.startsWith('ff');
  }
  return true; // not an IP at all: treat as unsafe
}

function upstream(message, code = 'UPSTREAM_ERROR', status = 502) {
  return new ApiError(status, message).withCode(code);
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Read a response body, refusing anything bigger than maxBytes. */
async function readLimited(res, maxBytes) {
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw upstream('The service sent too much data', 'UPSTREAM_TOO_LARGE');
  }
  if (!res.body || typeof res.body.getReader !== 'function') {
    const text = await res.text();
    if (Buffer.byteLength(text) > maxBytes) throw upstream('The service sent too much data', 'UPSTREAM_TOO_LARGE');
    return text;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try { await reader.cancel(); } catch { /* already closed */ }
      throw upstream('The service sent too much data', 'UPSTREAM_TOO_LARGE');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
}

/**
 * @param {{ baseUrl: string, allowedHosts?: string[], headers?: object, timeoutMs?: number,
 *           maxBytes?: number, retries?: number, backoffMs?: number, allowInsecure?: boolean,
 *           allowPrivate?: boolean, fetchImpl?: Function, lookup?: Function, sleep?: Function }} options
 */
function createClient(options = {}) {
  const {
    baseUrl,
    headers: baseHeaders = {},
    timeoutMs = DEFAULTS.timeoutMs,
    maxBytes = DEFAULTS.maxBytes,
    retries: defaultRetries = DEFAULTS.retries,
    backoffMs = DEFAULTS.backoffMs,
    allowInsecure = false,
    allowPrivate = false,
    fetchImpl = (...args) => fetch(...args),
    lookup = (host) => dns.lookup(host, { all: true }),
    sleep = defaultSleep,
  } = options;

  if (!baseUrl) throw new Error('createClient needs a baseUrl');
  const base = new URL(baseUrl);
  const allowedHosts = new Set((options.allowedHosts && options.allowedHosts.length ? options.allowedHosts : [base.hostname]).map((h) => h.toLowerCase()));

  /** Build and vet the final URL. Throws ApiError 502 when it is not allowed. */
  function buildUrl(path, query) {
    const url = new URL(String(path || ''), base.href.endsWith('/') ? base.href : `${base.href}/`);
    if (url.protocol !== 'https:' && !(allowInsecure && url.protocol === 'http:')) {
      throw upstream('Blocked: only https is allowed', 'UPSTREAM_BLOCKED');
    }
    if (url.username || url.password) throw upstream('Blocked: credentials in URL', 'UPSTREAM_BLOCKED');
    if (!allowedHosts.has(url.hostname.toLowerCase())) throw upstream('Blocked: host not allowed', 'UPSTREAM_BLOCKED');
    for (const [k, v] of Object.entries(query || {})) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }
    return url;
  }

  async function assertPublicHost(hostname) {
    if (allowPrivate) return;
    if (net.isIP(hostname)) {
      if (isPrivateAddress(hostname)) throw upstream('Blocked: private address', 'UPSTREAM_BLOCKED');
      return;
    }
    let addresses;
    try {
      addresses = await lookup(hostname);
    } catch {
      throw upstream('The service could not be reached');
    }
    const list = Array.isArray(addresses) ? addresses : [addresses];
    if (list.length === 0 || list.some((a) => isPrivateAddress(a && a.address))) {
      throw upstream('Blocked: private address', 'UPSTREAM_BLOCKED');
    }
  }

  async function once(method, url, init) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url.href, { ...init, method, redirect: 'manual', signal: controller.signal });
      const text = await readLimited(res, maxBytes);
      return { res, text };
    } catch (err) {
      if (err && err.isApiError) throw err;
      if (err && (err.name === 'AbortError' || controller.signal.aborted)) {
        throw upstream('The service took too long to answer', 'UPSTREAM_TIMEOUT', 504);
      }
      const e = upstream('The service could not be reached');
      e.retryable = true;
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * @param {string} method
   * @param {string} path relative to baseUrl
   * @param {{ query?: object, json?: any, headers?: object, retries?: number, idempotent?: boolean }} [opts]
   * @returns {Promise<{ status: number, data: any, headers: Headers }>}
   */
  async function request(method, path, opts = {}) {
    const verb = String(method).toUpperCase();
    const url = buildUrl(path, opts.query);
    await assertPublicHost(url.hostname);

    const headers = { Accept: 'application/json', ...baseHeaders, ...(opts.headers || {}) };
    const init = { headers };
    if (opts.json !== undefined) {
      init.body = JSON.stringify(opts.json);
      headers['Content-Type'] = 'application/json';
    }

    const canRetry = IDEMPOTENT_METHODS.has(verb) || opts.idempotent === true;
    const maxRetries = canRetry ? (opts.retries ?? defaultRetries) : 0;

    for (let attempt = 0; ; attempt += 1) {
      let outcome;
      try {
        outcome = await once(verb, url, init);
      } catch (err) {
        if (err.retryable && attempt < maxRetries) {
          await sleep(backoffMs * 2 ** attempt);
          continue;
        }
        throw err;
      }

      const { res, text } = outcome;
      if (res.status >= 300 && res.status < 400) {
        throw upstream('The service tried to redirect the request', 'UPSTREAM_REDIRECT');
      }
      if (RETRY_STATUSES.has(res.status) && attempt < maxRetries) {
        await sleep(backoffMs * 2 ** attempt);
        continue;
      }
      if (res.status >= 400) {
        const e = upstream(res.status >= 500 || res.status === 429 ? 'The service is unavailable' : 'The service refused the request');
        e.upstreamStatus = res.status; // for logs and callers; never sent to the browser
        throw e;
      }

      let data = null;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          throw upstream('The service sent an unreadable answer', 'UPSTREAM_BAD_RESPONSE');
        }
      }
      return { status: res.status, data, headers: res.headers };
    }
  }

  return {
    request,
    get: (path, opts) => request('GET', path, opts),
    post: (path, opts) => request('POST', path, opts),
    put: (path, opts) => request('PUT', path, opts),
    del: (path, opts) => request('DELETE', path, opts),
  };
}

module.exports = { createClient, isPrivateAddress, DEFAULTS };

// =============================================================
// END OF FILE: backend/src/services/api.js
// PROJECT: Rotavo Motors
// =============================================================
