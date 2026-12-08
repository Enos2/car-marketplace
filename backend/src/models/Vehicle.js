// =============================================================
// FILE: backend/src/models/Vehicle.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Mongoose schema for a vehicle listing (spec §6). Rotavo Motors
//   additions: per-image thumbnail URL, content hash and perceptual
//   hash (used to flag the same photo reused across sellers), and
//   a flags block that moderators can see (duplicate photos plus an
//   advisory risk score and the reasons behind it). Also a VIN or
//   chassis number (see services/vinService.js) and a promotion window
//   (promotedUntil, see services/promotionRules.js) and a stored "Best match"
//   score (rankScore, see services/rankingRules.js).
//   Price-drop badge fields are set on save (services/priceDrop.js).
// =============================================================

'use strict';

const mongoose = require('mongoose');
const { computeDrop } = require('../services/priceDrop');

const { Schema } = mongoose;

const CONDITION = ['new', 'used', 'certified'];
const BODY_TYPE = [
  'sedan', 'suv', 'hatchback', 'pickup', 'van',
  'coupe', 'wagon', 'convertible', 'motorcycle', 'other',
];
const FUEL_TYPE = ['petrol', 'diesel', 'hybrid', 'plug-in-hybrid', 'electric', 'other'];
const TRANSMISSION = ['automatic', 'manual', 'cvt', 'other'];
const STATUS = [
  'draft', 'pending', 'approved', 'published',
  'reserved', 'sold', 'rejected', 'removed', 'expired',
];

const vehicleImageSchema = new Schema(
  {
    storageKey: { type: String, required: true },
    url: { type: String, required: true },
    thumbUrl: { type: String, default: '' },
    width: { type: Number, default: 0 },
    height: { type: Number, default: 0 },
    sizeBytes: { type: Number, default: 0 },
    mimeType: { type: String, default: '' },
    // Fingerprints for fraud detection (not exposed to the public UI).
    sha256: { type: String, default: '' },
    phash: { type: String, default: '' },
    isPrimary: { type: Boolean, default: false },
    order: { type: Number, default: 0 },
  },
  { _id: true, timestamps: false }
);

const vehicleSchema = new Schema(
  {
    seller: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },

    make: { type: String, required: true, trim: true, index: true },
    model: { type: String, required: true, trim: true, index: true },
    trim: { type: String, trim: true, default: '' },
    // VIN (17 characters) or chassis number; normalised by services/vinService.js
    vin: { type: String, trim: true, uppercase: true, default: '', maxlength: 20 },
    year: {
      type: Number,
      required: true,
      min: 1950,
      max: new Date().getFullYear() + 1,
      index: true,
    },

    priceAmount: { type: Number, required: true, min: 0, index: true },
    priceCurrency: {
      type: String,
      required: true,
      enum: ['KES', 'USD'],
      default: 'KES',
    },
    negotiable: { type: Boolean, default: false },

    mileage: { type: Number, required: true, min: 0 },
    mileageUnit: { type: String, enum: ['km', 'mi'], default: 'km' },

    condition: { type: String, enum: CONDITION, default: 'used' },
    bodyType: { type: String, enum: BODY_TYPE, default: 'sedan', index: true },
    fuelType: { type: String, enum: FUEL_TYPE, default: 'petrol', index: true },
    transmission: { type: String, enum: TRANSMISSION, default: 'automatic' },

    location: {
      country: { type: String, default: 'Kenya', trim: true },
      county: { type: String, trim: true, default: '', index: true },
      city: { type: String, trim: true, default: '' },
    },

    description: { type: String, trim: true, default: '', maxlength: 5000 },
    features: { type: [String], default: [] },

    // What the SELLER states about the car's history (not verified by us).
    // Always written through services/vehicleHistoryService.cleanHistory().
    history: {
      owners: { type: Number, min: 1, max: 20, default: null },
      serviceHistory: { type: String, enum: ['unknown', 'none', 'partial', 'full'], default: 'unknown' },
      accidentFree: { type: String, enum: ['unknown', 'yes', 'no'], default: 'unknown' },
      logbookInHand: { type: String, enum: ['unknown', 'yes', 'no'], default: 'unknown' },
      origin: { type: String, enum: ['unknown', 'local', 'imported'], default: 'unknown' },
      inspected: { type: Boolean, default: false },
      inspectedBy: { type: String, trim: true, maxlength: 80, default: '' },
      inspectionDate: { type: Date, default: null },
    },

    images: { type: [vehicleImageSchema], default: [] },

    status: { type: String, enum: STATUS, default: 'draft', index: true },

    // Admin curation flag (spec §10 "Manage featured listings").
    featured: { type: Boolean, default: false, index: true },

    moderation: {
      reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      reviewedAt: { type: Date, default: null },
      reason: { type: String, trim: true, default: '' },
    },

    // Automated fraud signals shown to moderators.
    flags: {
      duplicateImage: { type: Boolean, default: false },
      duplicateOf: { type: [{ type: Schema.Types.ObjectId, ref: 'Vehicle' }], default: [] },
      // Scam/quality score from listingRiskService (0-100). Advisory only.
      riskScore: { type: Number, default: 0, min: 0, max: 100, index: true },
      riskLevel: { type: String, enum: ['low', 'medium', 'high'], default: 'low' },
      riskReasons: {
        type: [
          new Schema(
            {
              code: { type: String, required: true },
              message: { type: String, default: '' },
              points: { type: Number, default: 0 },
            },
            { _id: false }
          ),
        ],
        default: [],
      },
      riskAssessedAt: { type: Date, default: null },
    },

    stats: {
      views: { type: Number, default: 0 },
      favorites: { type: Number, default: 0 },
      enquiries: { type: Number, default: 0 },
    },

    publishedAt: { type: Date, default: null },
    reservedAt: { type: Date, default: null },
    soldAt: { type: Date, default: null },
    // Listing lifetime: after this moment a published listing expires unless renewed.
    expiresAt: { type: Date, default: null },
    expiryReminderSentAt: { type: Date, default: null },
    // Price changes over time (newest last). Not sent with listings unless asked for.
    priceHistory: {
      type: [{ amount: Number, currency: String, at: Date, _id: false }],
      default: [],
      select: false,
    },
    // Promoted listing: shown first in search until promotedUntil (see services/promotionRules.js).
    promotedUntil: { type: Date, default: null },
    promotedAt: { type: Date, default: null },
    // When the "your promotion ends soon" notice was sent (once per promotion run).
    promoReminderSentAt: { type: Date, default: null },
    // "Best match" ranking (services/rankingRules.js), refreshed every 15 minutes.
    rankScore: { type: Number, default: 0, min: 0, max: 100 },
    rankUpdatedAt: { type: Date, default: null },
    // Last price drop (services/priceDrop.js); the card shows a badge for 14 days.
    priceDroppedAt: { type: Date, default: null },
    priceDropPercent: { type: Number, default: 0, min: 0, max: 100 },
    renewalCount: { type: Number, default: 0, min: 0 },
    deletedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

vehicleSchema.index({
  make: 'text',
  model: 'text',
  trim: 'text',
  description: 'text',
});

vehicleSchema.index({ 'images.phash': 1 });
vehicleSchema.index({ vin: 1 }, { partialFilterExpression: { vin: { $gt: '' } } });
vehicleSchema.index({ status: 1, promotedUntil: 1 });
vehicleSchema.index({ status: 1, rankScore: -1, _id: -1 });
vehicleSchema.index({ status: 1, rankUpdatedAt: 1 });
vehicleSchema.index({ status: 1, publishedAt: -1 });
vehicleSchema.index({ status: 1, expiresAt: 1 });
vehicleSchema.index({ status: 1, featured: 1, publishedAt: -1 });
vehicleSchema.index({ status: 1, make: 1, model: 1 });
vehicleSchema.index({ status: 1, 'location.county': 1 });
vehicleSchema.index({ status: 1, priceAmount: 1 });

// Keep the price-drop fields in step with the price history.
vehicleSchema.pre('save', function priceDropHook(next) {
  if (this.isModified('priceHistory')) {
    const drop = computeDrop(this.priceHistory);
    this.priceDroppedAt = drop ? drop.at : null;
    this.priceDropPercent = drop ? drop.percent : 0;
  }
  next();
});

vehicleSchema.pre(/^find/, function excludeDeleted() {
  if (!this.getOptions().includeDeleted) {
    this.where({ deletedAt: null });
  }
});

const Vehicle = mongoose.model('Vehicle', vehicleSchema);
Vehicle.CONDITION = CONDITION;
Vehicle.BODY_TYPE = BODY_TYPE;
Vehicle.FUEL_TYPE = FUEL_TYPE;
Vehicle.TRANSMISSION = TRANSMISSION;
Vehicle.STATUS = STATUS;

module.exports = Vehicle;

// =============================================================
// END OF FILE: backend/src/models/Vehicle.js
// PROJECT: Rotavo Motors
// =============================================================