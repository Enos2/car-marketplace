// =============================================================
// FILE: backend/tests/codeHygiene.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Simple rules that keep risky habits out of the server code. They read the
//   source files as text, so a new file that breaks a rule fails the build:
//     - no eval() and no new Function();
//     - no Math.random() (tokens must come from crypto);
//     - no child_process (the server never runs shell commands);
//     - console.* only in the few start-up files that run before the logger
//       exists, and in the development-only email preview;
//     - no message that sends people to a "backend/.env" file (settings live in
//       the project-root .env, and in the Render dashboard on the live server).
// =============================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '..', 'src');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : e.name.endsWith('.js') ? [p] : [];
  });
}

const rel = (p) => path.relative(src, p).split(path.sep).join('/');
// Comments are not code: strip // and /* */ comments before looking for patterns.
const code = (p) => fs.readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const files = walk(src);

test('the source files are found', () => {
  assert.ok(files.length > 100);
});

test('no eval, no new Function, no child_process, no Math.random', () => {
  for (const f of files) {
    const c = code(f);
    assert.doesNotMatch(c, /\beval\s*\(/, `${rel(f)} uses eval`);
    assert.doesNotMatch(c, /new\s+Function\s*\(/, `${rel(f)} uses new Function`);
    assert.doesNotMatch(c, /require\(\s*['"](node:)?child_process['"]\s*\)/, `${rel(f)} runs shell commands`);
    assert.doesNotMatch(c, /Math\.random\s*\(/, `${rel(f)} uses Math.random (use crypto)`);
  }
});

test('console is used only where the logger does not exist yet', () => {
  const allowed = new Set([
    'config/db.js', 'config/env.js', 'services/emailService.js',
    'jobs/seedDemo.js', 'jobs/seedImages.js', 'jobs/seedUsers.js', 'jobs/seedVehicles.js',
  ]);
  for (const f of files) {
    if (allowed.has(rel(f))) continue;
    assert.doesNotMatch(code(f), /\bconsole\.(log|error|warn|info|debug)\s*\(/, `${rel(f)} uses console (use utils/logger)`);
  }
});

test('the development email preview never runs on a hosting service', () => {
  const email = fs.readFileSync(path.join(src, 'services', 'emailService.js'), 'utf8');
  assert.match(email, /env\.isDev && !env\.isHosted/);
});

test('no message sends people to a backend .env file', () => {
  const scripts = fs.readdirSync(path.join(__dirname, '..', 'scripts')).filter((f) => f.endsWith('.js')).map((f) => path.join(__dirname, '..', 'scripts', f));
  for (const f of [...files, ...scripts]) {
    const text = fs.readFileSync(f, 'utf8');
    for (const line of text.split('\n')) {
      if (/backend[\\/]\.env/.test(line) && !/\b(no|not|never|there is no)\b/i.test(line)) {
        assert.fail(`${path.basename(f)} mentions backend/.env: ${line.trim().slice(0, 80)}`);
      }
    }
  }
});

// =============================================================
// END OF FILE: backend/tests/codeHygiene.test.js
// PROJECT: Rotavo Motors
// =============================================================