// =============================================================
// FILE: backend/scripts/smokeTest.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   A real end-to-end check of a RUNNING Rotavo Motors API and database.
//   The unit tests use fake models; this script is the one that proves the
//   real thing works: sign-in cookies, CSRF, roles, the real MongoDB
//   queries and the promoted-listings flow.
//
//   What it does, in order:
//     1. GET /api/health and /api/ready
//     2. Public car list works; a write without a CSRF token is refused (403)
//     3. A protected page without signing in is refused (401)
//     4. Signs in as the demo seller, buyer and admin (cookie jar + CSRF)
//     5. Roles: the buyer cannot reach seller or admin pages (403)
//     6. Seller promotes one of their live cars; promoting it twice is
//        refused (409); the car leads page 1 of the public search with a
//        promoted label and without leaking its promotion dates
//     7. Admin sees it in /api/admin/promotions, then stops it
//     8. The public search no longer shows it as promoted
//   It cleans up after itself (the promotion is always stopped at the end).
//   It only READS and promotes/stops: it never creates or deletes cars.
//
//   Usage (API running, database seeded with `npm run seed:demo`):
//     cd backend
//     SMOKE_PASSWORD='<the demo password printed by seed:demo>' npm run smoke
//   Optional settings:
//     SMOKE_BASE_URL   default http://localhost:5000/api
//     SMOKE_ORIGIN     default http://localhost:5173 (must be in CLIENT_URL)
//     SMOKE_ADMIN_EMAIL / SMOKE_SELLER_EMAIL / SMOKE_BUYER_EMAIL
//                      default the seed:demo addresses
//   It refuses to run against anything but localhost unless
//   SMOKE_ALLOW_REMOTE=true. Admin two-factor must be off (ADMIN_REQUIRE_MFA=false).
// =============================================================

'use strict';

/** Minimal cookie jar: remembers name=value from Set-Cookie headers. */
function createJar() {
  const cookies = new Map();
  return {
    store(setCookieHeaders) {
      for (const line of setCookieHeaders || []) {
        const first = String(line).split(';')[0];
        const i = first.indexOf('=');
        if (i < 1) continue;
        const name = first.slice(0, i).trim();
        const value = first.slice(i + 1).trim();
        const attrs = String(line).toLowerCase();
        if (value === '' || /max-age=0\b/.test(attrs) || /expires=thu, 01 jan 1970/.test(attrs)) cookies.delete(name);
        else cookies.set(name, value);
      }
    },
    header() {
      return [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    },
    has: (name) => cookies.has(name),
  };
}

/** One signed-in (or anonymous) browser-like session against the API. */
function createSession({ baseUrl, origin, fetchImpl = fetch }) {
  const jar = createJar();
  let csrf = null;

  async function call(method, path, { body, withCsrf = true } = {}) {
    const headers = { Accept: 'application/json', Origin: origin };
    const cookie = jar.header();
    if (cookie) headers.Cookie = cookie;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (withCsrf && csrf && method !== 'GET') headers['X-CSRF-Token'] = csrf;
    const res = await fetchImpl(`${baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
    jar.store(typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : []);
    let data = null;
    try { data = await res.json(); } catch { /* empty body */ }
    return { status: res.status, data };
  }

  return {
    jar,
    call,
    get: (p) => call('GET', p),
    post: (p, body, o) => call('POST', p, { body, ...o }),
    del: (p, o) => call('DELETE', p, o),
    setCsrf(t) { csrf = t; },
    async fetchCsrf() {
      const r = await call('GET', '/auth/csrf');
      if (r.data && r.data.csrfToken) csrf = r.data.csrfToken;
      return r;
    },
    async login(email, password) {
      await this.fetchCsrf();
      const r = await call('POST', '/auth/login', { body: { email, password } });
      if (r.data && r.data.csrfToken) csrf = r.data.csrfToken;
      return r;
    },
  };
}

/** Keeps score and prints one line per check. */
function createReporter(log = console.log) {
  const results = [];
  return {
    results,
    check(name, ok, detail = '') {
      results.push({ name, ok: !!ok });
      log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : detail ? `  -> ${detail}` : ''}`);
      return !!ok;
    },
    failed: () => results.filter((r) => !r.ok).length,
  };
}

function isLocal(url) {
  try {
    const h = new URL(url).hostname;
    return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
  } catch { return false; }
}

async function run(env = process.env, log = console.log) {
  const baseUrl = String(env.SMOKE_BASE_URL || 'http://localhost:5000/api').replace(/\/+$/, '');
  const origin = env.SMOKE_ORIGIN || 'http://localhost:5173';
  const password = env.SMOKE_PASSWORD;
  if (!password) throw new Error('Set SMOKE_PASSWORD to the demo password printed by `npm run seed:demo`.');
  if (!isLocal(baseUrl) && env.SMOKE_ALLOW_REMOTE !== 'true') {
    throw new Error(`Refusing to run against ${baseUrl}. This script changes data; use a local database (or set SMOKE_ALLOW_REMOTE=true).`);
  }
  const emails = {
    admin: env.SMOKE_ADMIN_EMAIL || 'admin@rotavo.local',
    seller: env.SMOKE_SELLER_EMAIL || 'dealer@rotavo.local',
    buyer: env.SMOKE_BUYER_EMAIL || 'buyer@rotavo.local',
  };
  const t = createReporter(log);
  const mk = () => createSession({ baseUrl, origin });

  // 1-3 public checks
  const anon = mk();
  const health = await anon.get('/health');
  t.check('API is up (/health)', health.status === 200 && health.data && health.data.ok, `status ${health.status}`);
  const ready = await anon.get('/ready');
  t.check('Database answers (/ready)', ready.status === 200, `status ${ready.status} (is MongoDB running?)`);
  const list = await anon.get('/vehicles?limit=5');
  t.check('Public car list works', list.status === 200 && Array.isArray(list.data && list.data.data), `status ${list.status}`);
  t.check('Public list shows no promotion dates or VIN', !JSON.stringify(list.data || {}).match(/promotedUntil|"vin"/));
  const noCsrf = await anon.post('/auth/logout', undefined, { withCsrf: false });
  t.check('A write without a CSRF token is refused (403)', noCsrf.status === 403, `status ${noCsrf.status}`);
  const noAuth = await anon.get('/vehicles/mine');
  t.check('A seller page without signing in is refused (401)', noAuth.status === 401, `status ${noAuth.status}`);

  // 4 sign in
  const seller = mk();
  const buyer = mk();
  const adminS = mk();
  for (const [label, s, email] of [['seller', seller, emails.seller], ['buyer', buyer, emails.buyer], ['admin', adminS, emails.admin]]) {
    const r = await s.login(email, password);
    const ok = r.status === 200 && r.data && r.data.user && !r.data.mfaRequired;
    t.check(`Sign in as ${label}`, ok, r.data && r.data.mfaRequired ? 'two-factor is on; set ADMIN_REQUIRE_MFA=false for this check' : `status ${r.status}`);
    if (!ok) return finish(t, log);
  }
  t.check('Sign-in sets cookies', seller.jar.header().length > 0);

  // 5 roles
  const b1 = await buyer.get('/vehicles/mine');
  t.check('Buyer cannot open seller pages (403)', b1.status === 403, `status ${b1.status}`);
  const b2 = await buyer.get('/admin/promotions');
  t.check('Buyer cannot open admin pages (403)', b2.status === 403, `status ${b2.status}`);
  const s2 = await seller.get('/admin/promotions');
  t.check('Seller cannot open admin pages (403)', s2.status === 403, `status ${s2.status}`);

  // 6 promotion flow
  const mine = await seller.get('/vehicles/mine?status=published&limit=50');
  const live = ((mine.data && mine.data.data) || []).filter((v) => !(v.promotedUntil && new Date(v.promotedUntil) > new Date()));
  t.check('Seller has a live car to promote (run seed:demo)', mine.status === 200 && live.length > 0, `status ${mine.status}, ${live.length} candidates`);
  if (!live.length) return finish(t, log);
  const car = live[0];

  try {
    const p1 = await seller.post(`/vehicles/${car._id}/promote`);
    t.check('Seller promotes a live car', p1.status === 200 && p1.data && p1.data.data && p1.data.data.promotedUntil, `status ${p1.status} ${p1.data && p1.data.error}`);
    const p2 = await seller.post(`/vehicles/${car._id}/promote`);
    t.check('Promoting it twice is refused (409)', p2.status === 409, `status ${p2.status}`);
    const buyerTry = await buyer.post(`/vehicles/${car._id}/promote`);
    t.check('A buyer cannot promote it (403)', buyerTry.status === 403, `status ${buyerTry.status}`);

    const page1 = await anon.get('/vehicles?limit=12');
    const rows = (page1.data && page1.data.data) || [];
    const first = rows[0];
    t.check('The promoted car leads page 1 with a label', first && first._id === car._id && first.promoted === true, first ? `first is ${first._id}` : 'empty page');
    t.check('The public result hides promotion dates', first && first.promotedUntil === undefined && first.promotedAt === undefined);
    const ids = rows.map((r) => r._id);
    t.check('No car appears twice on page 1', new Set(ids).size === ids.length);

    const page2 = await anon.get('/vehicles?limit=2&page=2');
    const rows2 = (page2.data && page2.data.data) || [];
    t.check('Page 2 does not repeat the promoted car', !rows2.some((r) => r._id === car._id));
    const sorted = await anon.get('/vehicles?sort=price-asc&limit=50');
    t.check('Price sorting ignores promotion', !((sorted.data && sorted.data.data) || []).some((r) => r.promoted));

    // 7 admin overview and stop
    const overview = await adminS.get('/admin/promotions?limit=50');
    const listed = ((overview.data && overview.data.data) || []).find((r) => r._id === car._id);
    t.check('Admin sees the promotion', overview.status === 200 && !!listed, `status ${overview.status}`);
    t.check('Admin view shows no email', !JSON.stringify(overview.data || {}).includes('@'));
    const stop = await adminS.del(`/vehicles/${car._id}/promote`);
    t.check('Admin stops the promotion', stop.status === 200 && stop.data && stop.data.stopped === true, `status ${stop.status}`);
  } finally {
    await seller.del(`/vehicles/${car._id}/promote`).catch(() => {});
  }

  // 8 after
  const after = await anon.get('/vehicles?limit=12');
  t.check('The car is no longer promoted', !((after.data && after.data.data) || []).some((r) => r._id === car._id && r.promoted));
  const audit = await adminS.get('/admin/audit-logs?action=listing.unpromote&limit=5');
  t.check('The admin stop was audited', audit.status === 200 && JSON.stringify(audit.data || {}).includes('listing.unpromote'), `status ${audit.status}`);
  return finish(t, log);
}

function finish(t, log) {
  const failed = t.failed();
  log(failed === 0 ? `\nAll ${t.results.length} checks passed.` : `\n${failed} of ${t.results.length} checks FAILED.`);
  return failed;
}

module.exports = { createJar, createSession, createReporter, isLocal, run };

if (require.main === module) {
  run().then((failed) => process.exit(failed ? 1 : 0)).catch((err) => {
    console.error(`Smoke test could not run: ${err.message}`);
    process.exit(2);
  });
}

// =============================================================
// END OF FILE: backend/scripts/smokeTest.js
// PROJECT: Rotavo Motors
// =============================================================
