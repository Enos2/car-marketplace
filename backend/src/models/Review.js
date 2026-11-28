// =============================================================
// FILE: backend/src/models/Review.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   A buyer's rating of a seller (1 to 5 stars + optional comment).
//   Only buyers who really dealt with the seller can write one (see
//   services/reviewService.js), and each buyer can review each seller
//   once. The seller may post ONE public reply. An administrator can
//   remove a review that breaks the rules (it is hidden, not deleted,
//   so there is a record).
// =============================================================

'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const reviewSchema = new Schema(
  {
    seller: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    buyer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    vehicle: { type: Schema.Types.ObjectId, ref: 'Vehicle', default: null },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, trim: true, default: '', maxlength: 1000 },
    // How the buyer qualified: 'viewing' (completed visit) or 'conversation'
    verifiedBy: { type: String, enum: ['viewing', 'conversation'], required: true },

    sellerReply: { type: String, trim: true, default: '', maxlength: 1000 },
    repliedAt: { type: Date, default: null },

    status: { type: String, enum: ['published', 'removed'], default: 'published' },
    removal: {
      by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      at: { type: Date, default: null },
      reason: { type: String, default: '' },
    },
  },
  { timestamps: true, versionKey: false }
);

reviewSchema.index({ seller: 1, buyer: 1 }, { unique: true });
reviewSchema.index({ seller: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('Review', reviewSchema);

// =============================================================
// END OF FILE: backend/src/models/Review.js
// PROJECT: Rotavo Motors
// =============================================================
