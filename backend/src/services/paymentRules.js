// =============================================================
// FILE: backend/src/services/paymentRules.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Pure rules for paid promotions (no database, no network), so every
//   decision about money can be tested on its own.
//
//     normalizePhone / maskPhone   Kenyan mobile numbers
//     callbackToken / verifyCallbackToken
//         The result URL given to Safaricom contains an HMAC of the
//         payment id. Nobody who cannot read our secret can forge a
//         valid URL, and the payment id alone is useless.
//     parseDarajaCallback   reads the STK callback body defensively
//     decideCallback        what to do with a callback for a payment:
//                           ignore, fail, activate, or flag for review
//     isStale               has a pending payment waited long enough
//     needsAttention        payments an administrator must look at
//
//   Amounts: stored in minor units (cents). M-Pesa works in whole
//   shillings, so toShillings() refuses anything that is not a whole
//   number of shillings.
// =============================================================

'use strict';

const crypto = require('crypto');

/** '0712 345 678', '+254712345678', '254112345678', '712345678' -> '254712345678' or null */
function normalizePhone(input) {
  const digits = String(input == null ? '' : input).replace(/[\s\-().]/g, '');
  const m = /^(?:\+?254|0)?([71]\d{8})$/.exec(digits);
  return m ? `254${m[1]}` : null;
}

/** '254712345678' -> '2547****5678' (enough for the user to recognise their number) */
function maskPhone(msisdn) {
  const s = String(msisdn || '');
  if (s.length < 8) return '';
  return `${s.slice(0, 4)}****${s.slice(-4)}`;
}

function toMinor(shillings) {
  const n = Number(shillings);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100);
}

/** @returns {number|null} whole shillings, or null when the amount is not a whole number */
function toShillings(minor) {
  const n = Number(minor);
  if (!Number.isFinite(n) || n <= 0 || n % 100 !== 0) return null;
  return n / 100;
}

function callbackToken(paymentId, secret) {
  return crypto.createHmac('sha256', String(secret)).update(`mpesa-callback:${String(paymentId)}`).digest('hex');
}

function verifyCallbackToken(paymentId, token, secret) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return false;
  const expected = Buffer.from(callbackToken(paymentId, secret), 'hex');
  const given = Buffer.from(token, 'hex');
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

/**
 * Daraja STK callback body -> a small flat object, or null when it is not one.
 * Never trusts types: every field is read defensively.
 */
function parseDarajaCallback(body) {
  const cb = body && body.Body && body.Body.stkCallback;
  if (!cb || typeof cb !== 'object') return null;
  const checkoutRequestId = typeof cb.CheckoutRequestID === 'string' ? cb.CheckoutRequestID : '';
  if (!checkoutRequestId || checkoutRequestId.length > 100) return null;
  const resultCode = Number(cb.ResultCode);
  if (!Number.isInteger(resultCode)) return null;

  const items = cb.CallbackMetadata && Array.isArray(cb.CallbackMetadata.Item) ? cb.CallbackMetadata.Item : [];
  const meta = {};
  for (const it of items) {
    if (it && typeof it.Name === 'string') meta[it.Name] = it.Value;
  }
  const amount = Number(meta.Amount);
  return {
    checkoutRequestId,
    resultCode,
    success: resultCode === 0,
    desc: String(cb.ResultDesc || '').slice(0, 200),
    receipt: typeof meta.MpesaReceiptNumber === 'string' ? meta.MpesaReceiptNumber.slice(0, 40) : '',
    amountKes: Number.isFinite(amount) ? amount : null,
  };
}

/**
 * @param {{status:string, providerRef:string, amountMinor:number}} payment
 * @param {ReturnType<typeof parseDarajaCallback>} parsed
 * @returns {{ action: 'ignore'|'fail'|'activate'|'review', reason: string }}
 */
function decideCallback(payment, parsed) {
  if (!payment || !parsed) return { action: 'ignore', reason: 'unreadable' };
  if (!payment.providerRef || parsed.checkoutRequestId !== payment.providerRef) {
    return { action: 'ignore', reason: 'reference-mismatch' };
  }
  if (payment.status === 'paid' || payment.status === 'review') return { action: 'ignore', reason: 'already-settled' };

  if (!parsed.success) {
    // A failure for a payment that is already failed/expired changes nothing.
    return payment.status === 'pending'
      ? { action: 'fail', reason: parsed.desc || `code ${parsed.resultCode}` }
      : { action: 'ignore', reason: 'already-closed' };
  }

  // Money was taken. The amount must be exactly what we asked for.
  const expected = toShillings(payment.amountMinor);
  if (expected === null || parsed.amountKes !== expected) {
    return { action: 'review', reason: `amount ${parsed.amountKes} does not match ${expected}` };
  }
  // pending and expired payments are both honoured: the customer paid.
  return { action: 'activate', reason: 'paid' };
}

function isStale(payment, now, minutes) {
  if (!payment || payment.status !== 'pending') return false;
  return now.getTime() - new Date(payment.createdAt).getTime() >= minutes * 60000;
}

/** Payments an administrator must act on (refund, or look into a mismatch). */
function needsAttention(payment) {
  if (!payment || payment.refundedAt) return false;
  return payment.status === 'review' || (payment.status === 'paid' && payment.activation === 'not_applied');
}

module.exports = {
  normalizePhone, maskPhone, toMinor, toShillings,
  callbackToken, verifyCallbackToken, parseDarajaCallback, decideCallback, isStale, needsAttention,
};

// =============================================================
// END OF FILE: backend/src/services/paymentRules.js
// PROJECT: Rotavo Motors
// =============================================================
