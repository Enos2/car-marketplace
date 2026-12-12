// =============================================================
// FILE: backend/scripts/rehearseRestore.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   `npm run restore:rehearse -- <backup file>` practises a restore the
//   safe way. It:
//     1. checks the backup file (same checks as `npm run backup:verify`);
//     2. restores it into a SEPARATE scratch database on your MongoDB server
//        (named "<live name>_restore_rehearsal"), never the live one;
//     3. compares the number of documents in every collection with the
//        backup and prints OK or a warning per collection;
//     4. drops the scratch database (add --keep to leave it for inspection).
//   Run it after `npm run backup`, and again whenever you change hosting.
//   Nothing in the live database is read or changed by the restore; the
//   script only connects to it to learn its name.
//
//   Usage (from the backend folder):
//     npm run restore:rehearse -- backups/rotavo-2026-12-06-10-00-00.ndjson.gz
//     npm run restore:rehearse                       (newest file in backups/)
//     npm run restore:rehearse -- <file> --keep
//
//   Your MongoDB user must be allowed to create databases (the Atlas default
//   "Atlas admin" or "read and write to any database" is). If MongoDB answers
//   "not authorized", give the user that permission or rehearse on a local
//   MongoDB. Exit code 0 = every collection matched.
// =============================================================

'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const readline = require('readline');

require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const mongoose = require('mongoose');
const { verifyLines, formatReport } = require('../src/services/backupVerify');
const rehearsal = require('../src/services/restoreRehearsal');

function newestBackup(dir) {
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir)
    .filter((f) => f.endsWith('.ndjson.gz'))
    .map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  return files.length ? path.join(dir, files[0].f) : null;
}

function openLines(file) {
  const gunzip = zlib.createGunzip();
  const input = fs.createReadStream(file);
  const lines = readline.createInterface({ input: input.pipe(gunzip), crlfDelay: Infinity });
  const failure = new Promise((_, reject) => { gunzip.on('error', reject); input.on('error', reject); });
  failure.catch(() => {});
  return { lines, failure };
}

async function main() {
  const args = process.argv.slice(2);
  const arg = args.find((a) => !a.startsWith('--'));
  const keep = args.includes('--keep');
  const file = arg ? path.resolve(arg) : newestBackup(path.resolve(__dirname, '../backups'));
  if (!file) throw new Error('No backup file given and none found in backend/backups. Run: npm run backup');
  if (!fs.existsSync(file)) throw new Error(`File not found: ${file}`);
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set in the project root .env');

  // Step 1: the file itself.
  const a = openLines(file);
  const check = await Promise.race([verifyLines(a.lines), a.failure]);
  console.log(formatReport(check, { file: path.basename(file) }));
  if (!check.ok) throw new Error('The backup file failed its check, so no rehearsal was started.');

  // Step 2: a scratch database next to the live one.
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  const liveName = mongoose.connection.db.databaseName;
  const scratchName = rehearsal.rehearsalDbName(liveName);
  rehearsal.assertSafeTarget(liveName, scratchName);
  const db = mongoose.connection.getClient().db(scratchName);
  console.log(`\nRehearsing into scratch database "${scratchName}" (the live database "${liveName}" is not touched)...`);

  const b = openLines(file);

  let result;
  try {
    result = await Promise.race([rehearsal.restoreInto(db, b.lines), b.failure]);
  } finally {
    if (!keep) {
      try { await db.dropDatabase(); console.log(`Scratch database "${scratchName}" deleted.`); } catch (err) { console.log(`Could not delete "${scratchName}": ${err.message}`); }
    } else {
      console.log(`Kept scratch database "${scratchName}". Drop it when you are done.`);
    }
  }

  for (const name of Object.keys(result).sort()) {
    const r = result[name];
    console.log(`  ${name}: expected ${r.expected}, restored ${r.actual}${r.ok ? '  OK' : '  <-- MISMATCH'}`);
  }
  const summary = rehearsal.summarise(result);
  console.log(summary.ok
    ? `\nRESULT: rehearsal passed. All ${summary.collections} collections came back complete.`
    : `\nRESULT: rehearsal FAILED for: ${summary.bad.join(', ')}`);
  await mongoose.disconnect();
  process.exit(summary.ok ? 0 : 1);
}

main().catch(async (err) => {
  const hint = /not authorized|requires authentication|Unauthorized/i.test(err.message)
    ? '\nYour MongoDB user may not be allowed to create other databases. Give it "read and write to any database" or rehearse on a local MongoDB.'
    : '';
  console.error(`Rehearsal failed: ${err.message}${hint}`);
  try { await mongoose.disconnect(); } catch { /* ignore */ }
  process.exit(1);
});

// =============================================================
// END OF FILE: backend/scripts/rehearseRestore.js
// PROJECT: Rotavo Motors
// =============================================================