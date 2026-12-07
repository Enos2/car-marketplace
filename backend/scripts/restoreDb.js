// =============================================================
// FILE: backend/scripts/restoreDb.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Load a backup made by backupDb.js into a database.
//
//   Usage (from the backend folder):
//     node scripts/restoreDb.js backups/rotavo-2026-12-06-10-00-00.ndjson.gz
//     node scripts/restoreDb.js <file> --replace          # empty each collection first
//     node scripts/restoreDb.js <file> --replace --yes-production
//
//   Safe by default:
//     - A collection that already holds documents is SKIPPED (nothing is
//       overwritten) unless you pass --replace, which empties it first.
//     - With NODE_ENV=production it refuses to run unless you also pass
//       --yes-production, so a restore cannot be started by accident.
//     - The file is checked before anything is written; a damaged or
//       foreign file stops the restore.
//   Practise on a TEST database first: set MONGODB_URI in .env to an empty
//   test database, restore, then check the site and the counts printed here.
//   After a restore run:  node scripts/syncIndexes.js --apply
//   Photos are not part of a backup; restore them separately.
// =============================================================

'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const readline = require('readline');

require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const mongoose = require('mongoose');
const fmt = require('../src/services/backupFormat');

const BATCH = 500;

async function main() {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith('--'));
  const replace = args.includes('--replace');
  if (!file) throw new Error('Give the backup file: node scripts/restoreDb.js <file> [--replace]');
  if (process.env.NODE_ENV === 'production' && !args.includes('--yes-production')) {
    throw new Error('NODE_ENV is production. Add --yes-production if you really mean to restore here.');
  }
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set in the project root .env');
  const src = path.resolve(file);
  if (!fs.existsSync(src)) throw new Error(`File not found: ${src}`);

  const lines = () => readline.createInterface({
    input: fs.createReadStream(src).pipe(zlib.createGunzip()),
    crlfDelay: Infinity,
  });

  // Pass 1: check the whole file before touching the database.
  let header = null;
  let records = 0;
  for await (const line of lines()) {
    if (!line) continue;
    if (!header) { header = fmt.parseHeader(line); continue; }
    fmt.decodeLine(line);
    records += 1;
  }
  if (!header) throw new Error('The backup file is empty');
  console.log(`Backup from ${header.createdAt}: ${records} records in ${header.collections.length} collections. File looks fine.`);

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  const db = mongoose.connection.db;
  console.log(`Restoring into database "${db.databaseName}"${replace ? ' (replacing existing data)' : ''}...`);

  const skip = new Set();
  for (const name of header.collections) {
    const n = await db.collection(name).estimatedDocumentCount();
    if (n > 0 && !replace) { skip.add(name); console.log(`  ${name}: skipped (already has ${n} documents; use --replace)`); }
    else if (n > 0) await db.collection(name).deleteMany({});
  }

  // Pass 2: write.
  const counts = {};
  const pending = {};
  const flush = async (name) => {
    const batch = pending[name];
    if (!batch || batch.length === 0) return;
    pending[name] = [];
    await db.collection(name).insertMany(batch, { ordered: false });
  };
  let first = true;
  for await (const line of lines()) {
    if (!line) continue;
    if (first) { first = false; continue; }
    const { collection, doc } = fmt.decodeLine(line);
    if (skip.has(collection)) continue;
    (pending[collection] = pending[collection] || []).push(doc);
    counts[collection] = (counts[collection] || 0) + 1;
    if (pending[collection].length >= BATCH) await flush(collection);
  }
  for (const name of Object.keys(pending)) await flush(name);

  for (const name of header.collections) {
    if (skip.has(name)) continue;
    const have = await db.collection(name).countDocuments({});
    const want = counts[name] || 0;
    console.log(`  ${name}: restored ${want}, now ${have}${have === want ? '' : '  <-- check this one'}`);
  }
  await mongoose.disconnect();
  console.log('\nDone. Next: node scripts/syncIndexes.js --apply');
}

main().catch(async (err) => {
  console.error(`Restore failed: ${err.message}`);
  try { await mongoose.disconnect(); } catch { /* ignore */ }
  process.exit(1);
});

// =============================================================
// END OF FILE: backend/scripts/restoreDb.js
// PROJECT: Rotavo Motors
// =============================================================
