// =============================================================
// FILE: backend/src/models/Message.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   One message in a buyer/seller conversation. A conversation is an
//   Inquiry (the buyer's first message) plus the Messages that follow
//   it. Only the buyer and the seller of that enquiry can read or
//   write in it (checked in messageController).
//
//   readAt is set when the OTHER person opens the conversation, which
//   gives the unread counters. Messages are kept 2 years, then removed
//   by the database itself (TTL index).
// =============================================================

'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const messageSchema = new Schema(
  {
    inquiry: { type: Schema.Types.ObjectId, ref: 'Inquiry', required: true },
    sender: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    senderRole: { type: String, enum: ['buyer', 'seller'], required: true },
    body: { type: String, required: true, trim: true, maxlength: 2000 },
    readAt: { type: Date, default: null },
    // True when the wording looks like an advance-payment scam. The
    // receiver is shown a warning; nothing is blocked automatically.
    flaggedScam: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false }
);

messageSchema.index({ inquiry: 1, createdAt: 1 });
messageSchema.index({ inquiry: 1, readAt: 1, sender: 1 });
messageSchema.index({ createdAt: 1 }, { expireAfterSeconds: 2 * 365 * 24 * 60 * 60 });

module.exports = mongoose.model('Message', messageSchema);

// =============================================================
// END OF FILE: backend/src/models/Message.js
// PROJECT: Rotavo Motors
// =============================================================
