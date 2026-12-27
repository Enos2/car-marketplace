// =============================================================
// FILE: backend/src/models/JobLock.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   One small document per scheduled job (for example
//   "listing-expiry"). It lets several API instances share the same
//   database while each sweep runs on only ONE of them at a time.
//   See services/jobLockService.js. A lock expires by itself
//   (lockedUntil), so a crashed instance can never block a job forever.
//   Lock documents are tiny and are not removed.
// =============================================================

'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const jobLockSchema = new Schema(
  {
    name: { type: String, required: true, unique: true, trim: true, maxlength: 80 },
    lockedUntil: { type: Date, required: true, default: () => new Date(0) },
    owner: { type: String, default: '', maxlength: 80 },
    // When a server last started this job. The admin overview uses it to notice a job that went quiet.
    lastRunAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);

module.exports = mongoose.model('JobLock', jobLockSchema);

// =============================================================
// END OF FILE: backend/src/models/JobLock.js
// PROJECT: Rotavo Motors
// =============================================================