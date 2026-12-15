// =============================================================
// FILE: backend/src/services/liveCheck.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Read-only checks of a DEPLOYED Rotavo Motors site, used by
//   `npm run check:live` (scripts/checkLive.js). It answers "is the
//   thing I just deployed up, and are the basic protections on?"
//   without needing any password or secret.
//
//   runLiveChecks({ apiBase, siteBase, fetchFn }) returns a list of
//   { name, level, ok, detail } where level is 'fail' (must fix) or
//   'warn' (worth a look). Checks:
//     health / ready      the API answers and the database is connected
//     headers             no X-Powered-By, nosniff, HSTS on https
//     no-store            API responses are not cacheable
//     cors                a stranger's website is NOT allowed to read the
//                         API with cookies; the real site IS allowed
//     csrf                a write without a CSRF token is refused
//     protected           sign-in required for account and admin routes
//     errors              an unknown address returns 404 without a stack
//     site / robots       the website loads and robots.txt points to the
//                         sitemap
//     site headers        the website sends a Content-Security-Policy that
//                         does not allow inline or eval scripts, blocks
//                         framing, and (on https) HSTS and nosniff
//     manifest            the "Add to Home screen" file loads and lists
//                         the 192 and 512 pixel icons
//     public data         the public car list, one car, the auction list, one
//                         seller and that seller's cars contain none of the
//                         private fields (fraud flags, photo fingerprints,
//                         full VIN, phone number, administrator notes, ...).
//                         Only the NAMES of fields are looked at and shown,
//                         never the values.
//   Only GET requests plus ONE write request that must be refused (it has
//   no CSRF token and no sign-in, so it can never change anything).
//   The fetch function is passed in so this is tested without a network.
//   Nothing secret is ever sent or printed.
// =============================================================

'use strict';

const EVIL_ORIGIN = 'https://evil.example';
const TIMEOUT_MS = 60000; // a sleeping free-tier server can take a while to wake

async function call(fetchFn, url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetchFn(url, { redirect: 'manual', ...options, signal: controller.signal });
    let body = '';
    try { body = await res.text(); } catch { body = ''; }
    return { ok: true, status: res.status, headers: res.headers, body };
  } catch (err) {
    return { ok: false, error: err && err.name === 'AbortError' ? 'timed out' : (err && err.message) || 'request failed' };
  } finally {
    clearTimeout(timer);
  }
}

// Field names that must never appear in a public answer.
const PRIVATE_KEYS = [
  'flags', 'riskScore', 'riskLevel', 'riskReasons', 'moderation', 'sha256', 'phash', 'storageKey',
  'vin', 'publicPhone', 'adminNote', 'slotKeys', 'passwordHash', 'ipHash', 'userAgent',
  'promotedUntil', 'promotedAt', 'reserveMinor', 'currentBidder', 'verification', 'tokenHash',
  'secretEnc', 'backupCodeHashes', 'tokenVersion',
];

/** Names (never values) of private fields found anywhere inside a parsed answer. */
function findPrivateKeys(value, found = new Set(), depth = 0) {
  if (depth > 12 || value === null || typeof value !== 'object') return [...found].sort();
  if (Array.isArray(value)) {
    for (const item of value) findPrivateKeys(item, found, depth + 1);
  } else {
    for (const [k, v] of Object.entries(value)) {
      if (PRIVATE_KEYS.includes(k)) found.add(k);
      findPrivateKeys(v, found, depth + 1);
    }
  }
  return [...found].sort();
}

const header = (r, name) => (r.ok && r.headers && r.headers.get ? r.headers.get(name) : null);

function join(base, path) {
  return `${String(base).replace(/\/+$/, '')}${path}`;
}

/**
 * @param {{ apiBase: string, siteBase: string, fetchFn?: Function }} p
 * @returns {Promise<Array<{ name: string, level: 'fail'|'warn', ok: boolean, detail: string }>>}
 */
async function runLiveChecks({ apiBase, siteBase, fetchFn = fetch }) {
  const results = [];
  const add = (name, level, ok, detail) => results.push({ name, level, ok: !!ok, detail });
  const origin = String(siteBase).replace(/\/+$/, '');
  const isHttps = /^https:/i.test(String(apiBase));

  // 1. health (this also wakes a sleeping server for the checks below)
  const health = await call(fetchFn, join(apiBase, '/health'));
  if (!health.ok) {
    add('health', 'fail', false, `API did not answer: ${health.error}`);
    return results; // nothing else can work
  }
  add('health', 'fail', health.status === 200, `GET /health returned ${health.status}`);

  // 2. ready (database)
  const ready = await call(fetchFn, join(apiBase, '/ready'));
  add('ready', 'fail', ready.ok && ready.status === 200, ready.ok ? `GET /ready returned ${ready.status} (200 means the database is connected)` : `no answer: ${ready.error}`);

  // 3. headers
  const xp = header(health, 'x-powered-by');
  add('header: X-Powered-By hidden', 'warn', !xp, xp ? `server announces "${xp}"` : 'not sent');
  const nosniff = header(health, 'x-content-type-options');
  add('header: nosniff', 'warn', /nosniff/i.test(nosniff || ''), nosniff ? `X-Content-Type-Options: ${nosniff}` : 'missing');
  if (isHttps) {
    const hsts = header(health, 'strict-transport-security');
    add('header: HSTS', 'warn', !!hsts, hsts ? 'present' : 'missing (NODE_ENV should be production)');
  }

  // 4. no-store + a public list
  const list = await call(fetchFn, join(apiBase, '/vehicles?limit=1'));
  add('public car list', 'fail', list.ok && list.status === 200, list.ok ? `GET /vehicles returned ${list.status}` : `no answer: ${list.error}`);
  const cc = header(list, 'cache-control');
  add('API not cacheable', 'warn', /no-store/i.test(cc || ''), cc ? `Cache-Control: ${cc}` : 'Cache-Control missing');

  // 5. CORS: a stranger must not be allowed
  const evil = await call(fetchFn, join(apiBase, '/vehicles?limit=1'), { headers: { Origin: EVIL_ORIGIN } });
  const evilAllow = header(evil, 'access-control-allow-origin');
  add('CORS: other websites refused', 'fail', evil.ok && evilAllow !== EVIL_ORIGIN && evilAllow !== '*', evil.ok ? (evilAllow ? `allows "${evilAllow}"` : 'no CORS header for a stranger (good)') : `no answer: ${evil.error}`);

  // 6. CORS: the real site must be allowed with cookies
  const good = await call(fetchFn, join(apiBase, '/vehicles?limit=1'), { headers: { Origin: origin } });
  const goodAllow = header(good, 'access-control-allow-origin');
  const goodCreds = header(good, 'access-control-allow-credentials');
  add('CORS: your website allowed', 'fail', good.ok && goodAllow === origin && /true/i.test(goodCreds || ''),
    good.ok ? (goodAllow === origin ? (/true/i.test(goodCreds || '') ? 'allowed with cookies' : 'allowed but cookies are not') : `CLIENT_URL on the server does not include ${origin}`) : `no answer: ${good.error}`);

  // 7. CSRF: a write without a token must be refused (never changes anything)
  const csrf = await call(fetchFn, join(apiBase, '/reports'), {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: '{}',
  });
  const csrfOk = csrf.ok && csrf.status >= 400 && csrf.status < 500;
  add('write without CSRF token refused', 'fail', csrfOk, csrf.ok ? `POST /reports returned ${csrf.status}${csrf.status === 403 ? '' : ' (expected 403)'}` : `no answer: ${csrf.error}`);

  // 8. protected routes
  const me = await call(fetchFn, join(apiBase, '/auth/me'));
  add('account route needs sign-in', 'fail', me.ok && (me.status === 401 || me.status === 403), me.ok ? `GET /auth/me returned ${me.status}` : `no answer: ${me.error}`);
  const admin = await call(fetchFn, join(apiBase, '/admin/users'));
  add('admin route needs sign-in', 'fail', admin.ok && (admin.status === 401 || admin.status === 403), admin.ok ? `GET /admin/users returned ${admin.status}` : `no answer: ${admin.error}`);

  // 9. errors do not leak internals
  const missing = await call(fetchFn, join(apiBase, '/this-does-not-exist-check'));
  const leaks = missing.ok && /(node_modules|\bat\s+\S+\s+\(|"stack")/i.test(missing.body || '');
  add('unknown address: 404, no stack trace', 'fail', missing.ok && missing.status === 404 && !leaks,
    missing.ok ? (leaks ? 'the response contains a stack trace' : `returned ${missing.status}`) : `no answer: ${missing.error}`);

  // 10. the website itself
  const site = await call(fetchFn, origin + '/');
  add('website loads', 'fail', site.ok && site.status === 200, site.ok ? `GET / returned ${site.status}` : `no answer: ${site.error}`);
  const robots = await call(fetchFn, join(origin, '/robots.txt'));
  const robotsOk = robots.ok && robots.status === 200 && /sitemap:/i.test(robots.body || '') && /text\/plain/i.test(header(robots, 'content-type') || '');
  add('robots.txt points to the sitemap', 'warn', robotsOk, robots.ok ? (robotsOk ? 'found' : 'missing, or served as a web page instead of text') : `no answer: ${robots.error}`);

  // 11. the website's own protections (sent by the host, e.g. firebase.json)
  const home = await call(fetchFn, origin + '/');
  const csp = header(home, 'content-security-policy') || '';
  const scriptSrc = (/(?:^|;)\s*script-src\s+([^;]*)/i.exec(csp) || [])[1] || (/(?:^|;)\s*default-src\s+([^;]*)/i.exec(csp) || [])[1] || '';
  const cspStrong = !!csp && !!scriptSrc && !/'unsafe-inline'|'unsafe-eval'|(^|\s)\*(\s|$)|(^|\s)https?:(\s|$)/i.test(scriptSrc);
  add('website: strong Content-Security-Policy', 'warn', cspStrong,
    !home.ok ? `no answer: ${home.error}` : !csp ? 'no Content-Security-Policy header' : cspStrong ? 'scripts only from this site' : 'script rules allow inline, eval or any website');
  const framed = /frame-ancestors\s+(?:'none'|'self')/i.test(csp) || /^(deny|sameorigin)$/i.test(header(home, 'x-frame-options') || '');
  add('website: cannot be put in a frame', 'warn', home.ok && framed, home.ok ? (framed ? 'framing blocked' : 'neither frame-ancestors nor X-Frame-Options set') : `no answer: ${home.error}`);
  const siteHttps = /^https:/i.test(origin);
  const siteHeadersOk = home.ok && /nosniff/i.test(header(home, 'x-content-type-options') || '') && (!siteHttps || /max-age=\d+/i.test(header(home, 'strict-transport-security') || ''));
  add('website: nosniff' + (siteHttps ? ' and HSTS' : ''), 'warn', siteHeadersOk, home.ok ? (siteHeadersOk ? 'present' : 'missing X-Content-Type-Options or Strict-Transport-Security') : `no answer: ${home.error}`);

  // 12. the "Add to Home screen" manifest
  const man = await call(fetchFn, join(origin, '/manifest.webmanifest'));
  let manifest = null;
  if (man.ok && man.status === 200) { try { manifest = JSON.parse(man.body); } catch { manifest = null; } }
  const sizes = manifest && Array.isArray(manifest.icons) ? manifest.icons.map((i) => String(i && i.sizes)) : [];
  const manifestOk = !!manifest && !!manifest.name && sizes.includes('192x192') && sizes.includes('512x512');
  add('web-app manifest with 192 and 512 icons', 'warn', manifestOk, man.ok ? (manifestOk ? 'found' : (manifest ? 'manifest lacks a name or the 192x192 / 512x512 icons (run npm run make:icons)' : 'missing or not JSON')) : `no answer: ${man.error}`);

  // 13. public data must not carry private fields (reads only; field names only)
  const idOf = (x) => (x && typeof x === 'object' ? x._id || x.id : x);
  const json = (r) => { try { return JSON.parse(r.body); } catch { return null; } };
  const cars = await call(fetchFn, join(apiBase, '/vehicles?limit=5'));
  const carList = cars.ok && cars.status === 200 ? json(cars) : null;
  const firstCar = carList && Array.isArray(carList.data) ? carList.data[0] : null;
  if (!firstCar) {
    add('public data: no private fields', 'fail', cars.ok && cars.status === 200, cars.ok ? (cars.status === 200 ? 'no cars are listed yet, so there was nothing to check' : `GET /vehicles returned ${cars.status}`) : `no answer: ${cars.error}`);
  } else {
    const carId = idOf(firstCar);
    const sellerId = idOf(firstCar.seller);
    const pages = [['/vehicles?limit=5', carList]];
    const wanted = [
      [`/vehicles/${carId}`, '/vehicles/:id'],
      ['/auctions?limit=5', '/auctions'],
    ];
    if (sellerId) {
      wanted.push([`/sellers/${sellerId}`, '/sellers/:id'], [`/sellers/${sellerId}/vehicles`, '/sellers/:id/vehicles']);
    }
    const labels = { '/vehicles?limit=5': '/vehicles' };
    for (const [path, label] of wanted) {
      const r = await call(fetchFn, join(apiBase, path));
      if (r.ok && r.status === 200) { pages.push([path, json(r)]); labels[path] = label; }
    }
    const bad = pages
      .map(([path, body]) => ({ label: labels[path] || path, keys: findPrivateKeys(body) }))
      .filter((x) => x.keys.length);
    add('public data: no private fields', 'fail', bad.length === 0,
      bad.length === 0
        ? `${pages.length} public answers checked, none carries a private field`
        : bad.map((x) => `GET ${x.label} contains: ${x.keys.join(', ')}`).join('; '));
  }

  return results;
}

/** Summary used for the exit code and the closing line. */
function summarize(results) {
  const failed = results.filter((r) => !r.ok && r.level === 'fail');
  const warned = results.filter((r) => !r.ok && r.level === 'warn');
  return { failed: failed.length, warned: warned.length, passed: results.length - failed.length - warned.length };
}

module.exports = { runLiveChecks, summarize, findPrivateKeys, PRIVATE_KEYS, EVIL_ORIGIN };

// =============================================================
// END OF FILE: backend/src/services/liveCheck.js
// PROJECT: Rotavo Motors
// =============================================================