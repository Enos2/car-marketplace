// =============================================================
// FILE: backend/scripts/auditSummary.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   `npm run audit:summary` prints how big the audit log is, how fast it grows
//   and which kinds of entries fill it (see services/auditSummary.js).
//   READ ONLY: it only counts; it never writes, and it never prints an
//   address, a browser, an email, an account id or the details of an entry.
//
//   Usage (from the backend folder):
//     npm run audit:summary
//     npm run audit:summary -- --days 30      (1 to 365, default 7)
//
//   Needs MONGODB_URI in the project-root .env. Exit code 1 on a problem.
// =============================================================

'use strict';

const path = require('path');

require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const mongoose = require('mongoose');
const AuditLog = require('../src/models/AuditLog');
const { parseDays, buildSummary, formatReport } = require('../src/services/auditSummary');

// Entries written for an address that has no account (no actor): see docs/AUDIT.md.
const STRANGER_ACTIONS = ['auth.login.failed', 'auth.password.reset.requested', 'auth.register.refused'];

async function main() {
  const days = parseDays(process.argv.slice(2));
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set in the project root .env');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  try {
    const since = new Date(Date.now() - days * 24 * 3600000);
    const inRange = { createdAt: { $gte: since } };
    const [total, oldestRow, newestRow, inWindow, byAction, perDay, strangerEntries] = await Promise.all([
      AuditLog.estimatedDocumentCount(),
      AuditLog.findOne().sort({ createdAt: 1 }).select('createdAt').lean(),
      AuditLog.findOne().sort({ createdAt: -1 }).select('createdAt').lean(),
      AuditLog.countDocuments(inRange),
      AuditLog.aggregate([{ $match: inRange }, { $group: { _id: '$action', count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 15 }]),
      AuditLog.aggregate([
        { $match: inRange },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Africa/Nairobi' } }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      AuditLog.countDocuments({ ...inRange, actor: null, action: { $in: STRANGER_ACTIONS } }),
    ]);
    const summary = buildSummary({
      days, total, oldest: oldestRow && oldestRow.createdAt, newest: newestRow && newestRow.createdAt,
      inWindow, byAction, perDay, strangerEntries,
    });
    console.log(formatReport(summary));
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('audit:summary failed:', err && err.message);
  process.exit(1);
});

// =============================================================
// END OF FILE: backend/scripts/auditSummary.js
// PROJECT: Rotavo Motors
// =============================================================