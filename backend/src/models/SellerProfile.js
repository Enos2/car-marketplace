// =============================================================
// FILE: backend/src/models/SellerProfile.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Extended profile for seller/dealer accounts. Publicly visible
//   fields (businessName, location, about) render on the seller
//   profile page (spec §5). Private fields are only used for
//   verification and admin review.
// =============================================================

'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const sellerProfileSchema = new Schema(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },

    sellerType: {
      type: String,
      enum: ['private', 'dealer'],
      default: 'private',
    },

    // Public address: /dealers/<slug>. Unique; see services/slugService.js
    slug: { type: String, trim: true, lowercase: true, default: undefined },
    businessName: { type: String, trim: true, default: '' },

    // Public location
    location: {
      country: { type: String, default: 'Kenya', trim: true },
      county: { type: String, trim: true, default: '' },
      city: { type: String, trim: true, default: '' },
    },

    // Public blurb
    about: { type: String, trim: true, default: '', maxlength: 2000 },

    // Public contact (only shown if user enables in contactPreferences)
    publicEmail: { type: String, trim: true, lowercase: true, default: '' },
    publicPhone: { type: String, trim: true, default: '' },

    // Away mode: shown on the public page until this moment (see services/awayService.js)
    awayUntil: { type: Date, default: null },
    awayNote: { type: String, trim: true, default: '', maxlength: 140 },

    // Private verification details
    verification: {
      businessRegNumber: { type: String, trim: true, default: '' },
      // Legacy plain-text field. No longer written; ID numbers are stored encrypted below.
      nationalId: { type: String, trim: true, default: '', select: false },
      legalName: { type: String, trim: true, default: '' },
      nationalIdEnc: { type: String, default: '', select: false },
      nationalIdLast3: { type: String, default: '' },
      identityHash: { type: String, default: '', select: false },
      submittedAt: { type: Date, default: null },
      // Shown to the seller when a request is rejected or revoked.
      decisionReason: { type: String, trim: true, default: '', maxlength: 500 },
      documents: { type: [String], default: [] },
      reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      reviewedAt: { type: Date, default: null },
      notes: { type: String, trim: true, default: '' },
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

sellerProfileSchema.index({ slug: 1 }, { unique: true, sparse: true });

// Finds other accounts using the same ID number (duplicate-identity check).
sellerProfileSchema.index({ 'verification.identityHash': 1 }, { sparse: true });

module.exports = mongoose.model('SellerProfile', sellerProfileSchema);

// =============================================================
// END OF FILE: backend/src/models/SellerProfile.js
// PROJECT: Rotavo Motors
// =============================================================