// =============================================================
// FILE: backend/src/services/paymentReceipt.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Email receipt for a paid promotion.
//
//   buildReceipt(...)       the words of the email (pure, tested)
//   makeReceiptSender(...)  returns sendReceipt(payment, vehicle), which looks
//                           up the seller's email and sends the receipt.
//                           It NEVER throws: a mail problem must not undo or
//                           delay a promotion that was already paid for.
//
//   The receipt number shown is Rotavo Motors' own reference (RM-xxxxxxxx).
//   The M-Pesa receipt is listed beside it. This is an acknowledgement of
//   payment, not a tax invoice. Only the masked phone number is included.
// =============================================================

'use strict';

const logger = require('../utils/logger');
const rules = require('./paymentRules');

function referenceOf(payment) {
  return `RM-${String(payment._id).slice(-8).toUpperCase()}`;
}

function formatKes(amountKes) {
  return `KES ${Number(amountKes).toLocaleString('en-KE')}`;
}

/**
 * @param {{ payment: object, vehicleLabel: string, days: number, appUrl: string, name?: string }} p
 */
function buildReceipt({ payment, vehicleLabel, days, appUrl, name }) {
  const ref = referenceOf(payment);
  const amount = formatKes(rules.toShillings(payment.amountMinor) || 0);
  const when = payment.paidAt ? new Date(payment.paidAt).toUTCString() : '';
  const paragraphs = [
    `${name ? `Hi ${name}, ` : ''}thank you. We received your payment and your listing is promoted for ${days} days.`,
    `Listing: ${vehicleLabel || 'your listing'}`,
    `Amount: ${amount}`,
    `Our reference: ${ref}`,
  ];
  if (payment.receipt) paragraphs.push(`M-Pesa receipt: ${payment.receipt}`);
  if (payment.phoneMasked) paragraphs.push(`Paid from: ${payment.phoneMasked}`);
  if (when) paragraphs.push(`Paid at: ${when}`);
  return {
    subject: `Receipt ${ref}: promotion payment`,
    heading: 'Your promotion is live',
    paragraphs,
    ctaLabel: 'See my listings',
    ctaUrl: `${String(appUrl || '').replace(/\/+$/, '')}/seller/listings`,
    footnote: 'This message confirms your payment. It is not a tax invoice.',
  };
}

/**
 * @param {{ User: object, buttonEmail: Function, appUrl: string }} deps
 * @returns {(payment: object, vehicle: object, days: number) => Promise<boolean>}
 */
function makeReceiptSender({ User, buttonEmail, appUrl }) {
  return async function sendReceipt(payment, vehicle, days) {
    try {
      const user = await User.findById(payment.user).select('email name').lean();
      if (!user || !user.email) return false;
      const label = [vehicle && vehicle.year, vehicle && vehicle.make, vehicle && vehicle.model].filter(Boolean).join(' ');
      const mail = buildReceipt({ payment, vehicleLabel: label, days, appUrl, name: user.name });
      const r = await buttonEmail({ to: user.email, ...mail });
      return !!(r && r.ok);
    } catch (err) {
      logger.warn('Payment receipt email failed', { reason: err && err.message });
      return false;
    }
  };
}

module.exports = { buildReceipt, makeReceiptSender, referenceOf };

// =============================================================
// END OF FILE: backend/src/services/paymentReceipt.js
// PROJECT: Rotavo Motors
// =============================================================
