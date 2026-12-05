// =============================================================
// FILE: backend/src/models/DigestLog.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   One row per seller per week that a weekly digest email was claimed.
//   The unique index on (user, week) is the lock: inserting the row is the
//   claim, so two servers (or a restarted job) can never email the same
//   seller twice for the same week. Rows delete themselves after 90 days.
//   Holds no email text and no personal data beyond the user id.
// =============================================================

'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const digestLogSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    week: { type: String, required: true, match: /^\d{4}-W\d{2}$/ },
    sentAt: { type: Date, default: null },
    createdAt: { type: Date, default: Date.now, expires: 90 * 24 * 60 * 60 },
  },
  { versionKey: false }
);

digestLogSchema.index({ user: 1, week: 1 }, { unique: true });

module.exports = mongoose.model('DigestLog', digestLogSchema);

// =============================================================
// END OF FILE: backend/src/models/DigestLog.js
// PROJECT: Rotavo Motors
// =============================================================
