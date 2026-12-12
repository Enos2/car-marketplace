// =============================================================
// FILE: backend/src/services/backupVerify.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks a backup file WITHOUT any database (tested). A backup you have
//   never opened is a hope, not a backup; this reads the whole thing and
//   says whether it could be restored.
//
//   verifyLines(lines, { now, expect }) takes the text lines of a backup
//   (an array or an async iterable) and returns
//     { ok, createdAt, ageDays, records, perCollection, problems, warnings }
//   - problems (make ok false): not a Rotavo backup, wrong version, a
//     damaged line, a collection used but not listed in the header, empty
//     file, or no records at all.
//   - warnings (ok stays true): the backup is older than 7 days, or one of
//     the collections you expect (default: users, vehicles) has no records.
//   It only COUNTS records. It never returns or prints document contents,
//   so the report is safe to paste into a chat or a ticket.
// =============================================================

'use strict';

const fmt = require('./backupFormat');

const MAX_AGE_DAYS = 7;
const DEFAULT_EXPECT = ['users', 'vehicles'];
const MAX_REPORTED = 20;

async function verifyLines(lines, { now = new Date(), expect = DEFAULT_EXPECT } = {}) {
  const problems = [];
  const warnings = [];
  const perCollection = {};
  let header = null;
  let records = 0;
  let damaged = 0;
  let unlisted = 0;
  let listed = null;

  for await (const line of lines) {
    if (!line) continue;
    if (!header) {
      try {
        header = fmt.parseHeader(line);
        listed = new Set(header.collections);
      } catch (err) {
        problems.push(err.message);
        break;
      }
      continue;
    }
    try {
      const { collection } = fmt.decodeLine(line);
      records += 1;
      perCollection[collection] = (perCollection[collection] || 0) + 1;
      if (!listed.has(collection)) unlisted += 1;
    } catch {
      damaged += 1;
    }
  }

  if (!header && problems.length === 0) problems.push('The backup file is empty');
  if (damaged > 0) problems.push(`${damaged} line${damaged === 1 ? '' : 's'} of the backup ${damaged === 1 ? 'is' : 'are'} damaged`);
  if (unlisted > 0) problems.push(`${unlisted} record${unlisted === 1 ? '' : 's'} belong to a collection the header does not list`);
  if (header && records === 0) problems.push('The backup has a header but no records');

  let ageDays = null;
  if (header) {
    const created = new Date(header.createdAt);
    if (Number.isNaN(created.getTime())) {
      warnings.push('The backup has no readable date');
    } else {
      ageDays = Math.max(0, Math.floor((now.getTime() - created.getTime()) / 86400000));
      if (ageDays > MAX_AGE_DAYS) warnings.push(`This backup is ${ageDays} days old (older than ${MAX_AGE_DAYS})`);
    }
    if (records > 0) {
      for (const name of expect) {
        if (!perCollection[name]) warnings.push(`No "${name}" records in this backup`);
      }
    }
  }

  return {
    ok: problems.length === 0,
    createdAt: header ? header.createdAt : null,
    ageDays,
    records,
    perCollection,
    problems: problems.slice(0, MAX_REPORTED),
    warnings,
  };
}

/** Plain-text report of the result of verifyLines (counts only). */
function formatReport(result, { file = '', sizeBytes = null, looseMode = false } = {}) {
  const out = [];
  if (file) out.push(`File: ${file}${sizeBytes != null ? ` (${(sizeBytes / 1024).toFixed(1)} KB)` : ''}`);
  if (result.createdAt) out.push(`Made: ${result.createdAt}${result.ageDays != null ? ` (${result.ageDays} day${result.ageDays === 1 ? '' : 's'} ago)` : ''}`);
  out.push(`Records: ${result.records}`);
  for (const [name, n] of Object.entries(result.perCollection).sort()) out.push(`  ${name}: ${n}`);
  for (const w of result.warnings) out.push(`WARN  ${w}`);
  if (looseMode) out.push('WARN  This file can be read by other users of this computer. Run: chmod 600 <file>');
  for (const p of result.problems) out.push(`FAIL  ${p}`);
  out.push(result.ok ? 'RESULT: this backup can be restored.' : 'RESULT: this backup CANNOT be restored safely.');
  return out.join('\n');
}

module.exports = { verifyLines, formatReport, MAX_AGE_DAYS, DEFAULT_EXPECT };

// =============================================================
// END OF FILE: backend/src/services/backupVerify.js
// PROJECT: Rotavo Motors
// =============================================================