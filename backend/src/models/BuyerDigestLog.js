// =============================================================
// FILE: backend/src/models/BuyerDigestLog.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   One row per buyer per week that a weekly buyer digest email was
//   claimed. The unique index on (user, week) is the lock: inserting the
//   row is the claim, so two servers (or a restarted job) can never email
//   the same buyer twice for the same week. It is a separate collection
//   from DigestLog (the seller digest) so no existing index has to change.
//   Rows delete themselves after 90 days. Holds no email text and no
//   personal data beyond the user id.
// =============================================================

'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const buyerDigestLogSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    week: { type: String, required: true, match: /^\d{4}-W\d{2}$/ },
    sentAt: { type: Date, default: null },
    createdAt: { type: Date, default: Date.now, expires: 90 * 24 * 60 * 60 },
  },
  { versionKey: false }
);

buyerDigestLogSchema.index({ user: 1, week: 1 }, { unique: true });

module.exports = mongoose.model('BuyerDigestLog', buyerDigestLogSchema);

// =============================================================
// END OF FILE: backend/src/models/BuyerDigestLog.js
// PROJECT: Rotavo Motors
// =============================================================