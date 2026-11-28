// =============================================================
// FILE: backend/src/models/Block.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   "I do not want messages from this person." One row per pair
//   (blocker, blocked). While a block exists the blocked person cannot
//   send messages to the blocker or start a new enquiry with them.
//   The blocked person is NOT told they were blocked.
// =============================================================

'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const blockSchema = new Schema(
  {
    blocker: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    blocked: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false }
);

blockSchema.index({ blocker: 1, blocked: 1 }, { unique: true });
blockSchema.index({ blocked: 1 });

module.exports = mongoose.model('Block', blockSchema);

// =============================================================
// END OF FILE: backend/src/models/Block.js
// PROJECT: Rotavo Motors
// =============================================================
