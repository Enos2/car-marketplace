// =============================================================
// FILE: backend/src/models/Payment.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   One payment attempt for a paid promotion (M-Pesa STK push).
//
//   status
//     pending   the customer was asked to approve on their phone
//     paid      the provider confirmed the money was taken
//     failed    declined, cancelled, wrong PIN, timed out on the phone
//     expired   no answer within PAYMENT_PENDING_MINUTES (a late "paid"
//               answer is still honoured, because the money was taken)
//     review    the provider reported a different amount than we asked
//               for; an administrator must look at it
//   activation (only meaningful once paid)
//     activated    the promotion started
//     not_applied  money taken but the promotion could not start (listing
//                  sold in the meantime, limit reached); refund needed
//   Only one pending payment can exist per listing (partial unique index).
//   The phone number is stored masked, never in full.
//   Amounts are in minor units (cents), like every price in Rotavo Motors.
// =============================================================

'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const STATUSES = ['pending', 'paid', 'failed', 'expired', 'review'];
const ACTIVATION = ['activated', 'not_applied'];

const paymentSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    vehicle: { type: Schema.Types.ObjectId, ref: 'Vehicle', required: true },
    purpose: { type: String, enum: ['promotion'], default: 'promotion' },
    provider: { type: String, required: true },
    providerRef: { type: String, default: null, index: true }, // M-Pesa CheckoutRequestID
    amountMinor: { type: Number, required: true, min: 1 },
    currency: { type: String, default: 'KES' },
    phoneMasked: { type: String, default: '' },
    status: { type: String, enum: STATUSES, default: 'pending', index: true },
    failureReason: { type: String, default: '' },
    receipt: { type: String, default: '' }, // M-Pesa receipt number
    paidAt: { type: Date, default: null },
    settledBy: { type: String, enum: ['callback', 'query', ''], default: '' },
    activation: { type: String, enum: ACTIVATION, default: undefined },
    activatedAt: { type: Date, default: null },
    refundedAt: { type: Date, default: null },
    refundNote: { type: String, default: '' },
    lastCheckedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// A listing can have only one payment waiting at a time.
paymentSchema.index(
  { vehicle: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' }, name: 'one_pending_per_vehicle' }
);
paymentSchema.index({ createdAt: -1 });

const Payment = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);
Payment.STATUSES = STATUSES;

module.exports = Payment;

// =============================================================
// END OF FILE: backend/src/models/Payment.js
// =============================================================
