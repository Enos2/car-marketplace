// =============================================================
// FILE: backend/scripts/checkEnv.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   `npm run check:env` tells you, in plain words, whether your settings are
//   ready for a live deploy. It never prints a secret's value.
//
//   Usage (from the backend folder):
//     npm run check:env                      checks the project-root .env file
//     npm run check:env -- --file path\to\file.env
//                                            checks another file, for example a
//                                            copy of what you pasted into Render
//     npm run check:env -- --production      judge it as a live server even if
//                                            NODE_ENV is not "production" in the file
//   Exit code 0 = no errors (warnings may remain), 1 = fix the errors first.
// =============================================================

'use strict';

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const { checkEnv } = require('../src/services/envCheck');

function arg(name) {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

const file = arg('--file') || path.resolve(__dirname, '../../.env');
let vars;
if (fs.existsSync(file)) {
  vars = dotenv.parse(fs.readFileSync(file));
  console.log(`Checking: ${file}`);
} else if (arg('--file')) {
  console.error(`Cannot find ${file}`);
  process.exit(1);
} else {
  vars = process.env;
  console.log('No .env file found in the project root: checking this terminal\'s environment variables.');
}

const forced = process.argv.includes('--production') ? true : undefined;
const result = checkEnv(vars, forced === undefined ? {} : { production: forced });
console.log(`Judged as: ${result.production ? 'a LIVE (production) server' : 'development (add --production to judge it as live)'}\n`);

for (const e of result.errors) console.log(`  ERROR    ${e.key}: ${e.message}`);
for (const w of result.warnings) console.log(`  WARNING  ${w.key}: ${w.message}`);
if (!result.errors.length && !result.warnings.length) console.log('  Everything looks good.');

console.log(`\n${result.errors.length} error(s), ${result.warnings.length} warning(s).`);
if (result.errors.length) {
  console.log('Fix the errors first: the server will not start (or the site will not work) with them.');
  process.exit(1);
}

// =============================================================
// END OF FILE: backend/scripts/checkEnv.js
// PROJECT: Rotavo Motors
// =============================================================