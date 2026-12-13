// =============================================================
// FILE: backend/src/services/secretScan.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Looks through text for things that should never be committed to
//   GitHub: private keys, database addresses that contain a password, cloud
//   and API keys, signed tokens, and real-looking values assigned to
//   names like SECRET, PASSWORD or TOKEN. Used by `npm run check:secrets`.
//
//     scanText(text, filePath)  -> [{ file, line, rule }]
//     isEnvFile(filePath)       -> true for .env, .env.local ... but not .env.example
//     shouldSkip(filePath)      -> true for binaries, lock files, build output
//
//   Findings hold the file, line number and rule name ONLY. The matched value
//   itself is never returned or printed, so running the check cannot leak
//   what it finds. Obvious placeholders ("your-secret-here", "<password>",
//   "${SECRET}", "changeme", test values) are ignored to keep it quiet.
// =============================================================

'use strict';

const PLACEHOLDER = /(your|example|sample|placeholder|changeme|change-me|replace|dummy|fake|test|xxxx|\*\*\*|<[^>]*>|\$\{|\$[A-Z_]+|process\.env|password123|secret123|long-random|random-string)/i;

const RULES = [
  { name: 'Private key block', re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----/ },
  { name: 'AWS access key id', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'GitHub token', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b/ },
  { name: 'Slack token', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { name: 'Google API key', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: 'Live payment key', re: /\b(?:sk|rk)_live_[0-9A-Za-z]{16,}\b/ },
  { name: 'Signed token (JWT)', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
  {
    name: 'Database address with a password',
    re: /\b(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|redis|amqps?):\/\/[^\s:@/'"`<>]+:([^\s@/'"`<>]+)@/,
    valueGroup: 1,
  },
  {
    name: 'Secret-looking value',
    re: /\b[A-Z0-9_]*(?:SECRET|PASSWORD|PASSWD|(?<![A-Z])PASS(?![A-Z])|TOKEN|API_?KEY|PRIVATE_?KEY|ACCESS_?KEY|CONSUMER_?KEY|PASSKEY)[A-Z0-9_]*\s*[=:]\s*['"`]?([A-Za-z0-9+/_=.-]{20,})['"`]?/,
    valueGroup: 1,
    needsMixedCharacters: true,
  },
];

const SKIP_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.pdf', '.zip', '.gz', '.woff', '.woff2', '.ttf', '.eot', '.mp4',
  '.map', '.lock',
]);
const SKIP_NAMES = new Set(['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml']);
const SKIP_DIRS = ['node_modules/', 'dist/', 'build/', 'coverage/', '.git/', 'backups/', 'uploads/'];

function norm(filePath) {
  return String(filePath || '').replace(/\\/g, '/');
}

function shouldSkip(filePath) {
  const p = norm(filePath);
  const name = p.split('/').pop();
  if (SKIP_NAMES.has(name)) return true;
  const dot = name.lastIndexOf('.');
  if (dot > 0 && SKIP_EXTENSIONS.has(name.slice(dot).toLowerCase())) return true;
  return SKIP_DIRS.some((d) => p.startsWith(d) || p.includes(`/${d}`));
}

/** .env, .env.local, .env.production, .env.old ... but not .env.example / .env.sample / .env.template */
function isEnvFile(filePath) {
  const name = norm(filePath).split('/').pop();
  if (!/^\.env(\.|$)/.test(name)) return false;
  return !/\.(example|sample|template)$/i.test(name);
}

function looksReal(value) {
  if (!value || value.length < 12) return false;
  if (PLACEHOLDER.test(value)) return false;
  return true;
}

/** A real random secret mixes letters and digits (or symbols); words and plain numbers do not. */
function mixedCharacters(value) {
  return /[A-Za-z]/.test(value) && /[0-9+/_=]/.test(value);
}

function scanText(text, filePath = '') {
  const findings = [];
  const file = norm(filePath);
  if (isEnvFile(file)) findings.push({ file, line: 1, rule: 'Environment file tracked in the repository' });
  const lines = String(text || '').split(/\r?\n/);
  lines.forEach((line, i) => {
    if (line.length > 2000) return; // minified or data lines: not worth the risk of noise
    for (const rule of RULES) {
      const m = rule.re.exec(line);
      if (!m) continue;
      if (rule.valueGroup) {
        const value = m[rule.valueGroup];
        if (!looksReal(value)) continue;
        if (rule.needsMixedCharacters && !mixedCharacters(value)) continue;
        if (PLACEHOLDER.test(line.slice(0, m.index))) continue;
      } else if (PLACEHOLDER.test(m[0])) {
        continue;
      }
      findings.push({ file, line: i + 1, rule: rule.name });
      break; // one finding per line is enough
    }
  });
  return findings;
}

module.exports = { scanText, isEnvFile, shouldSkip };

// =============================================================
// END OF FILE: backend/src/services/secretScan.js
// PROJECT: Rotavo Motors
// =============================================================