// =============================================================
// FILE: backend/scripts/checkLive.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   `npm run check:live` checks the DEPLOYED site (see
//   services/liveCheck.js). Needs no password or secret.
//   It also reads the public car, auction and seller pages and fails when
//   one carries a private field (fraud flags, full VIN, phone number, ...).
//
//   Usage:
//     npm run check:live
//     npm run check:live -- --api https://your-api.onrender.com/api --site https://your-site.web.app
//   The defaults are the live Rotavo Motors addresses. Exit code 1 when
//   any must-fix check fails. The first call can take up to a minute when
//   the server is asleep.
// =============================================================

'use strict';

const { runLiveChecks, summarize } = require('../src/services/liveCheck');

const DEFAULT_API = 'https://car-marketplace-api-sw94.onrender.com/api';
const DEFAULT_SITE = 'https://rotavo-motors.web.app';

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

async function main() {
  const apiBase = arg('--api', DEFAULT_API);
  const siteBase = arg('--site', DEFAULT_SITE);
  console.log(`Checking API  ${apiBase}\nChecking site ${siteBase}\n(the first answer can take up to a minute if the server is asleep)\n`);

  const results = await runLiveChecks({ apiBase, siteBase });
  for (const r of results) {
    const mark = r.ok ? 'OK  ' : r.level === 'fail' ? 'FAIL' : 'WARN';
    console.log(`${mark}  ${r.name} - ${r.detail}`);
  }
  const s = summarize(results);
  console.log(`\n${s.passed} passed, ${s.warned} warnings, ${s.failed} failed.`);
  if (s.failed) {
    console.log('Fix the FAIL lines first. For CORS problems check CLIENT_URL on Render; for "database" problems check MONGODB_URI.');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('check:live crashed:', err && err.message);
  process.exit(1);
});

// =============================================================
// END OF FILE: backend/scripts/checkLive.js
// PROJECT: Rotavo Motors
// =============================================================