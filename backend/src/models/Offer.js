// =============================================================
// FILE: backend/src/models/Offer.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   A buyer's price offer on a listing, with the seller's reply
//   (accept, decline or counter). Amounts are minor units (cents).
//   `open` is true while the offer is pending or countered; a partial
//   unique index on it means a buyer can have only ONE open offer per
//   car, even when two requests arrive at the same moment.
//   `history` keeps a short trail of who did what and when (an administrator's
//   action also carries a short note with the reason).
//   Offers are removed automatically 1 year after they were created.
// =============================================================

'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const STATUSES = ['pending', 'countered', 'accepted', 'declined', 'withdrawn', 'expired'];

const offerSchema = new Schema(
  {
    vehicle: { type: Schema.Types.ObjectId, ref: 'Vehicle', required: true },
    seller: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    buyer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    amount: { type: Number, required: true, min: 1 },
    currency: { type: String, default: 'KES', maxlength: 8 },
    listPrice: { type: Number, required: true, min: 1 },
    message: { type: String, trim: true, default: '', maxlength: 500 },
    status: { type: String, enum: STATUSES, default: 'pending' },
    open: { type: Boolean, default: true },
    counterAmount: { type: Number, default: null },
    counterMessage: { type: String, trim: true, default: '', maxlength: 500 },
    expiresAt: { type: Date, required: true },
    respondedAt: { type: Date, default: null },
    // Set when the "about to close" reminder went out; a counter-offer clears it.
    reminderSentAt: { type: Date, default: null },
    history: {
      type: [{ by: String, action: String, amount: Number, note: { type: String, maxlength: 300 }, at: Date, _id: false }],
      default: [],
    },
  },
  { timestamps: true, versionKey: false }
);

offerSchema.index({ vehicle: 1, buyer: 1 }, { unique: true, partialFilterExpression: { open: true } });
offerSchema.index({ buyer: 1, createdAt: -1 });
offerSchema.index({ seller: 1, status: 1, createdAt: -1 });
offerSchema.index({ open: 1, expiresAt: 1 });
offerSchema.index({ createdAt: 1 }, { expireAfterSeconds: 365 * 24 * 60 * 60 });

const Offer = mongoose.model('Offer', offerSchema);
Offer.STATUSES = STATUSES;

module.exports = Offer;

// =============================================================
// END OF FILE: backend/src/models/Offer.js
// PROJECT: Rotavo Motors
// =============================================================