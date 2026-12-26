// =============================================================
// FILE: backend/src/models/Notification.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   In-app notification for a user (new enquiry, listing decision,
//   price offer, outbid alert, viewing booked, auction result, saved-search match,
//   price drop, security alert).
//   Notifications older than 180 days are removed automatically.
// =============================================================

'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const TYPES = [
  'enquiry.new',
  'message.new',
  'review.new',
  'listing.sold',
  'listing.approved',
  'listing.rejected',
  'listing.removed',
  'listing.resubmitted',
  'listing.expiring',
  'listing.expired',
  'listing.renewed',
  'viewing.booked',
  'viewing.cancelled',
  'viewing.reminder',
  'viewing.followup',
  'offer.new',
  'offer.update',
  'auction.outbid',
  'auction.won',
  'auction.ended',
  'auction.approved',
  'auction.rejected',
  'alert.savedSearch',
  'alert.priceDrop',
  'alert.savedCar',
  'review.reply',
  'auction.ending',
  'auction.bid',
  'verification.approved',
  'verification.rejected',
  'verification.revoked',
  'security.alert',
  'system',
];

const notificationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: TYPES, default: 'system' },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    body: { type: String, trim: true, default: '', maxlength: 500 },
    // In-app path only (for example /vehicles/abc), never an external URL.
    link: { type: String, trim: true, default: '', maxlength: 300 },
    readAt: { type: Date, default: null },
    // Set when an email copy was sent (see services/notificationEmailService.js)
    emailedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false }
);

notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, readAt: 1 });
notificationSchema.index({ user: 1, emailedAt: 1 }, { sparse: true });
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 });

const Notification = mongoose.model('Notification', notificationSchema);
Notification.TYPES = TYPES;

module.exports = Notification;

// =============================================================
// END OF FILE: backend/src/models/Notification.js
// =============================================================