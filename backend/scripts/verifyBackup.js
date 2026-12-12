// =============================================================
// FILE: backend/scripts/verifyBackup.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   `npm run backup:verify -- <file>` checks a backup file made by
//   `npm run backup`: is it a real Rotavo backup, is every line readable,
//   how old is it, how many records per collection. It needs NO database
//   and changes nothing, so you can run it any time (also on your laptop
//   after copying the file away).
//
//   Usage (from the backend folder):
//     npm run backup:verify -- backups/rotavo-2026-12-06-10-00-00.ndjson.gz
//     npm run backup:verify                 (checks the newest file in backups/)
//
//   Exit code 0 = restorable, 1 = not. The report shows counts only, never
//   document contents. It also warns if the file can be read by other users
//   of the computer (backups hold private data; they should be mode 600).
// =============================================================

'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const readline = require('readline');
const { verifyLines, formatReport } = require('../src/services/backupVerify');

function newestBackup(dir) {
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir)
    .filter((f) => f.endsWith('.ndjson.gz'))
    .map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  return files.length ? path.join(dir, files[0].f) : null;
}

async function main() {
  const arg = process.argv.slice(2).find((a) => !a.startsWith('--'));
  const file = arg ? path.resolve(arg) : newestBackup(path.resolve(__dirname, '../backups'));
  if (!file) throw new Error('No backup file given and none found in backend/backups. Run: npm run backup');
  if (!fs.existsSync(file)) throw new Error(`File not found: ${file}`);

  const stat = fs.statSync(file);
  // Group/other permission bits only mean something on Linux and macOS.
  const looseMode = process.platform !== 'win32' && (stat.mode & 0o077) !== 0;

  let result;
  try {
    const gunzip = zlib.createGunzip();
    const input = fs.createReadStream(file);
    const lines = readline.createInterface({ input: input.pipe(gunzip), crlfDelay: Infinity });
    // A cut-off or corrupt gzip file raises an error on the stream; surface it as a problem.
    const failure = new Promise((_, reject) => { gunzip.on('error', reject); input.on('error', reject); });
    failure.catch(() => {});
    result = await Promise.race([verifyLines(lines), failure]);
  } catch (err) {
    result = { ok: false, createdAt: null, ageDays: null, records: 0, perCollection: {}, warnings: [], problems: [`The file could not be read as a backup (${err.code || err.message})`] };
  }

  console.log(formatReport(result, { file: path.basename(file), sizeBytes: stat.size, looseMode }));
  process.exit(result.ok ? 0 : 1);
}

main().catch((err) => {
  console.error(`Verify failed: ${err.message}`);
  process.exit(1);
});

// =============================================================
// END OF FILE: backend/scripts/verifyBackup.js
// PROJECT: Rotavo Motors
// =============================================================