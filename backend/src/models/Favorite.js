// =============================================================
// FILE: backend/src/models/Favorite.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Server-side favorite (spec §12). Stored per user so it works
//   across devices. Compound unique index prevents duplicates.
//   Also remembers the price at the time it was saved and an optional
//   target price the buyer wants to be told about.
// =============================================================

'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const favoriteSchema = new Schema(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    vehicle: {
      type: Schema.Types.ObjectId,
      ref: 'Vehicle',
      required: true,
      index: true,
    },
    // The price when the car was saved, so the list can say "down 5% since you saved it".
    savedAmount: { type: Number, default: 0, min: 0 },
    savedCurrency: { type: String, enum: ['KES', 'USD'], default: 'KES' },
    // "Tell me when it reaches this price" (services/targetPrice.js).
    targetAmount: { type: Number, default: 0, min: 0 },
    targetCurrency: { type: String, enum: ['KES', 'USD'], default: 'KES' },
    targetNotifiedAt: { type: Date, default: null },
    // Set once when the buyer was told the saved car got reserved / sold (services/savedCarNotices.js).
    reservedNotifiedAt: { type: Date, default: null },
    soldNotifiedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

favoriteSchema.index({ user: 1, vehicle: 1 }, { unique: true });

module.exports = mongoose.model('Favorite', favoriteSchema);

// =============================================================
// END OF FILE: backend/src/models/Favorite.js
// =============================================================