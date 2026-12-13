// =============================================================
// FILE: backend/scripts/scanSecrets.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   `npm run check:secrets` looks through the project's files for passwords,
//   keys and tokens that should not be on GitHub (see
//   src/services/secretScan.js for what it recognises). It reads files only:
//   no database, no network, nothing is changed.
//
//   It scans the files git tracks (`git ls-files`), because those are the
//   ones that reach GitHub. Outside a git checkout it walks the project
//   folder instead, skipping node_modules, build output and backups.
//
//   Exit code 0 = nothing found, 1 = something found. The report lists the
//   file, line and kind only. It never prints the value it matched.
// =============================================================

'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { scanText, shouldSkip, isEnvFile } = require('../src/services/secretScan');

const ROOT = path.resolve(__dirname, '..', '..');
const MAX_BYTES = 1024 * 1024;

function listTracked() {
  try {
    const out = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
    return out.toString('utf8').split('\0').filter(Boolean);
  } catch {
    return null;
  }
}

function walk(dir, base = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (shouldSkip(`${rel}/x`)) continue;
      out.push(...walk(path.join(dir, entry.name), rel));
    } else if (entry.isFile()) {
      out.push(rel);
    }
  }
  return out;
}

function main() {
  const tracked = listTracked();
  const files = tracked || walk(ROOT);
  const mode = tracked ? 'files tracked by git' : 'project folder (not a git checkout)';
  const findings = [];
  let scanned = 0;

  for (const rel of files) {
    const envHit = isEnvFile(rel) && tracked;
    if (shouldSkip(rel) && !envHit) continue;
    // In a plain folder walk, real .env files are expected on a developer's computer and are git-ignored.
    const full = path.join(ROOT, rel);
    let stat;
    try { stat = fs.statSync(full); } catch { continue; }
    if (!stat.isFile() || stat.size > MAX_BYTES) continue;
    const text = fs.readFileSync(full, 'utf8');
    scanned += 1;
    let hits = scanText(text, rel);
    if (!tracked) hits = hits.filter((h) => h.rule !== 'Environment file tracked in the repository');
    findings.push(...hits);
  }

  console.log(`Secret scan: ${scanned} files checked (${mode}).`);
  if (findings.length === 0) {
    console.log('OK: nothing that looks like a committed secret.');
    return 0;
  }
  console.log(`\nFOUND ${findings.length} possible secret${findings.length === 1 ? '' : 's'} (values are not shown):\n`);
  for (const f of findings) console.log(`  ${f.file}:${f.line}  ${f.rule}`);
  console.log('\nWhat to do: remove the value from the file and load it from the environment instead.');
  console.log('If it was ever pushed to GitHub, treat it as leaked: change it at the provider (see docs/INCIDENT_RESPONSE.md).');
  console.log('A false alarm can be fixed by making the value an obvious placeholder, for example "your-secret-here".');
  return 1;
}

process.exit(main());

// =============================================================
// END OF FILE: backend/scripts/scanSecrets.js
// PROJECT: Rotavo Motors
// =============================================================