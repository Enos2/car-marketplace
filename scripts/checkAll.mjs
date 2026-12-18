// =============================================================
// FILE: scripts/checkAll.mjs
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   One command that runs every automatic check before you deploy:
//     backend   tests, secret scan
//     frontend  code quality (lint), tests, English/Kiswahili texts, production build
//   It changes no data and needs no database or secrets, never prints a
//   secret, and stops nothing early: every check runs, then a one-line-per-check
//   summary is printed. The exit code is 0 only when everything passed.
//
// Run (from the project root):
//   node scripts/checkAll.mjs
//   node scripts/checkAll.mjs --quick     (skips the production build)
// =============================================================

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const quick = process.argv.includes('--quick');

const CHECKS = [
  { name: 'Backend tests', dir: 'backend', args: ['test'] },
  { name: 'Secret scan', dir: 'backend', args: ['run', 'check:secrets'] },
  { name: 'Frontend lint', dir: 'frontend', args: ['run', 'lint'] },
  { name: 'Frontend tests', dir: 'frontend', args: ['test'] },
  { name: 'English / Kiswahili texts', dir: 'frontend', args: ['run', 'check:i18n'] },
  { name: 'Production build', dir: 'frontend', args: ['run', 'build'], slow: true },
];

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(check) {
  const cwd = path.join(root, check.dir);
  if (!existsSync(path.join(cwd, 'node_modules'))) {
    return { ok: false, note: `run "npm install" in ${check.dir} first`, seconds: 0 };
  }
  const started = Date.now();
  const r = spawnSync(npm, check.args, { cwd, encoding: 'utf8', shell: process.platform === 'win32', maxBuffer: 64 * 1024 * 1024 });
  const seconds = Math.round((Date.now() - started) / 1000);
  const text = `${r.stdout || ''}\n${r.stderr || ''}`;
  return { ok: r.status === 0, seconds, text };
}

function lastLines(text, n) {
  return String(text || '').trim().split('\n').slice(-n).join('\n');
}

const results = [];
for (const check of CHECKS) {
  if (quick && check.slow) {
    results.push({ name: check.name, state: 'skipped' });
    continue;
  }
  process.stdout.write(`Running: ${check.name} ... `);
  const r = run(check);
  process.stdout.write(r.ok ? `ok (${r.seconds}s)\n` : 'FAILED\n');
  results.push({ name: check.name, state: r.ok ? 'passed' : 'FAILED', note: r.note, tail: r.ok ? '' : lastLines(r.text, 25) });
}

console.log('\n=== Summary ===');
for (const r of results) console.log(`${r.state.padEnd(8)} ${r.name}${r.note ? `  (${r.note})` : ''}`);

const failed = results.filter((r) => r.state === 'FAILED');
for (const r of failed) {
  console.log(`\n--- ${r.name}: last lines of output ---\n${r.tail || '(no output)'}`);
}

if (failed.length) {
  console.log(`\n${failed.length} check(s) failed. Fix them before deploying.`);
  process.exit(1);
}
console.log(quick ? '\nAll quick checks passed (the production build was skipped).' : '\nAll checks passed.');

// =============================================================
// END OF FILE: scripts/checkAll.mjs
// PROJECT: Rotavo Motors
// =============================================================