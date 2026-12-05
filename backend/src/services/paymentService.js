// =============================================================
// FILE: backend/src/services/paymentService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Paid promotions, end to end. Every dependency (models, provider,
//   notifier, clock) is passed in, so the whole flow is tested without a
//   database or a network.
//
//   startPromotionPayment   checks the listing BEFORE asking for money
//                           (live, not already promoted, seller under the
//                           limit), creates one pending payment, and asks
//                           the customer's phone to approve.
//   handleCallback          Safaricom's result. The secret in the URL is
//                           checked, the amount is compared, and the result
//                           is CONFIRMED with the provider before anything
//                           starts. Always answers "accepted".
//   refreshPayment          asks the provider what happened to a payment
//                           whose callback never arrived (also used by the
//                           status page and the sweep).
//   sweepPayments           the safety net: settles or expires every
//                           payment that stayed pending.
//   toSeller                what a seller sees in their payment history.
//   An optional sendReceipt(payment, vehicle, days) is called once when a
//   promotion starts (services/paymentReceipt.js); it must never throw and
//   its failure never affects the payment.
//
//   Money safety rules:
//     - A payment is claimed with one conditional update, so a callback
//       that arrives twice, or at the same time as a status check, starts
//       the promotion exactly once.
//     - A "paid" answer for an EXPIRED payment is still honoured.
//     - If money was taken but the promotion cannot start (the car was
//       sold meanwhile, or the seller hit the limit), the payment is marked
//       "not_applied", the seller is told, and it appears in the admin
//       list for a refund. It is never silently kept.
// =============================================================

'use strict';

const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');
const rules = require('./paymentRules');
const promo = require('./promotionRules');

// ---------- the same atomic start as the free route -----------------
/** @returns {Promise<{ok:true}|{ok:false, code:string}>} */
async function activatePromotion({ Vehicle, vehicleId, seller, now, days, maxActive }) {
  const until = promo.endsAt(now, days);
  const started = await Vehicle.findOneAndUpdate(
    { _id: vehicleId, status: 'published', $or: [{ promotedUntil: null }, { promotedUntil: { $lte: now } }] },
    { $set: { promotedUntil: until, promotedAt: now } },
    { new: true }
  );
  if (!started) return { ok: false, code: 'NOT_AVAILABLE' };
  const active = await Vehicle.countDocuments({ seller: seller || started.seller, status: 'published', promotedUntil: { $gt: now } });
  if (active > maxActive) {
    await Vehicle.updateOne({ _id: vehicleId, promotedAt: now }, { $set: { promotedUntil: null, promotedAt: null } });
    return { ok: false, code: 'PROMOTION_LIMIT' };
  }
  return { ok: true, until };
}

// ---------- what the browser may see --------------------------------
function toClient(p) {
  return {
    _id: p._id,
    vehicle: p.vehicle,
    status: p.status,
    amountKes: rules.toShillings(p.amountMinor),
    phoneMasked: p.phoneMasked || '',
    receipt: p.receipt || '',
    activation: p.activation || null,
    failureReason: p.status === 'failed' ? p.failureReason || 'The payment was not completed.' : '',
    createdAt: p.createdAt,
    paidAt: p.paidAt || null,
  };
}

/** One row of a seller's payment history (the vehicle may be populated). */
function toSeller(p) {
  const car = p.vehicle && typeof p.vehicle === 'object' && p.vehicle.make ? p.vehicle : null;
  return {
    ...toClient({ ...p, vehicle: car ? car._id : p.vehicle }),
    vehicleLabel: car ? [car.year, car.make, car.model].filter(Boolean).join(' ') : '',
    refunded: !!p.refundedAt,
    reference: `RM-${String(p._id).slice(-8).toUpperCase()}`,
  };
}

function label(v) {
  return [v && v.year, v && v.make, v && v.model].filter(Boolean).join(' ') || 'your listing';
}

// ---------- start ---------------------------------------------------
async function startPromotionPayment({ Payment, Vehicle, provider, userId, vehicleId, phone, cfg, now = new Date() }) {
  if (!provider || !(cfg.priceKes > 0)) {
    throw new ApiError(503, 'Paid promotions are not available right now.').withCode('PAYMENTS_UNAVAILABLE');
  }
  const msisdn = rules.normalizePhone(phone);
  if (!msisdn) throw ApiError.badRequest('Enter a Safaricom number like 0712 345 678.');

  const vehicle = await Vehicle.findById(vehicleId).select('seller status promotedUntil year make model');
  if (!vehicle) throw ApiError.notFound('Vehicle not found');
  if (String(vehicle.seller) !== String(userId)) throw ApiError.forbidden('Not your listing');
  promo.assertCanPromote(vehicle, now);

  const active = await Vehicle.countDocuments({ seller: vehicle.seller, status: 'published', promotedUntil: { $gt: now } });
  if (active >= cfg.maxActive) {
    throw ApiError.conflict(`You can promote at most ${cfg.maxActive} listings at the same time`).withCode('PROMOTION_LIMIT');
  }

  // A payment nobody answered must not block a fresh attempt for ever.
  await Payment.updateMany(
    { vehicle: vehicle._id, status: 'pending', createdAt: { $lte: new Date(now.getTime() - cfg.pendingMinutes * 60000) } },
    { $set: { status: 'expired' } }
  );

  let payment;
  try {
    payment = await Payment.create({
      user: userId,
      vehicle: vehicle._id,
      provider: provider.name,
      amountMinor: rules.toMinor(cfg.priceKes),
      currency: 'KES',
      phoneMasked: rules.maskPhone(msisdn),
      status: 'pending',
    });
  } catch (err) {
    if (err && err.code === 11000) {
      throw ApiError.conflict('A payment for this listing is already waiting. Approve it on your phone, or try again in a few minutes.').withCode('PAYMENT_IN_PROGRESS');
    }
    throw err;
  }

  const token = rules.callbackToken(payment._id, cfg.secret);
  const callbackUrl = `${cfg.callbackBase}/api/payments/webhook/${provider.name}/${payment._id}/${token}`;
  try {
    const started = await provider.startPayment({
      phone: msisdn,
      amountKes: cfg.priceKes,
      reference: `RM${String(payment._id).slice(-8)}`,
      description: 'Promotion',
      callbackUrl,
    });
    await Payment.updateOne({ _id: payment._id }, { $set: { providerRef: started.providerRef } });
    payment.providerRef = started.providerRef;
    return { payment: toClient(payment), message: started.customerMessage };
  } catch (err) {
    await Payment.updateOne({ _id: payment._id, status: 'pending' }, { $set: { status: 'failed', failureReason: 'Could not reach the payment provider.' } });
    throw err;
  }
}

// ---------- settle (the only place a payment changes state) ----------
/**
 * @param {{success:boolean, receipt?:string, desc?:string, review?:string}} outcome
 * @param {'callback'|'query'} source
 * @returns {Promise<{result:'activated'|'not_applied'|'failed'|'review'|'already'}>}
 */
async function settle({ Payment, Vehicle, notify, audit, sendReceipt, payment, outcome, source, cfg, now = new Date() }) {
  const id = payment._id;

  if (outcome.review) {
    const r = await Payment.findOneAndUpdate(
      { _id: id, status: { $in: ['pending', 'expired'] } },
      { $set: { status: 'review', failureReason: String(outcome.review).slice(0, 200), settledBy: source } },
      { new: true }
    );
    if (!r) return { result: 'already' };
    await audit.record(null, { actor: null, action: 'payment.review', targetType: 'payment', targetId: id, metadata: { reason: outcome.review } });
    return { result: 'review' };
  }

  if (!outcome.success) {
    const r = await Payment.findOneAndUpdate(
      { _id: id, status: 'pending' },
      { $set: { status: 'failed', failureReason: String(outcome.desc || '').slice(0, 200), settledBy: source } },
      { new: true }
    );
    return { result: r ? 'failed' : 'already' };
  }

  // Claim the payment once. Anyone who loses this race does nothing.
  const claimed = await Payment.findOneAndUpdate(
    { _id: id, status: { $in: ['pending', 'expired'] } },
    { $set: { status: 'paid', paidAt: now, receipt: outcome.receipt || '', settledBy: source } },
    { new: true }
  );
  if (!claimed) return { result: 'already' };

  const vehicle = await Vehicle.findById(claimed.vehicle).select('seller year make model');
  const seller = vehicle ? vehicle.seller : claimed.user;
  let activation = { ok: false, code: 'NOT_AVAILABLE' };
  try {
    activation = vehicle
      ? await activatePromotion({ Vehicle, vehicleId: claimed.vehicle, seller, now, days: cfg.days, maxActive: cfg.maxActive })
      : activation;
  } catch (err) {
    logger.error('Promotion could not be started after payment', { paymentId: String(id), reason: err.message });
  }

  if (activation.ok) {
    await Payment.updateOne({ _id: id }, { $set: { activation: 'activated', activatedAt: now } });
    await audit.record(null, { actor: claimed.user, action: 'payment.paid', targetType: 'payment', targetId: id, metadata: { vehicle: String(claimed.vehicle), source } });
    notify(claimed.user, {
      type: 'system',
      title: 'Your promotion is live',
      body: `Payment received. ${label(vehicle)} now shows first in search for ${cfg.days} days.`,
      link: '/seller/listings',
    }).catch(() => {});
    if (typeof sendReceipt === 'function') {
      try {
        Promise.resolve(sendReceipt(typeof claimed.toObject === 'function' ? claimed.toObject() : claimed, vehicle, cfg.days)).catch(() => {});
      } catch (err) {
        logger.warn('Receipt could not be started', { reason: err.message });
      }
    }
    return { result: 'activated' };
  }

  await Payment.updateOne({ _id: id }, { $set: { activation: 'not_applied' } });
  await audit.record(null, { actor: claimed.user, action: 'payment.not_applied', targetType: 'payment', targetId: id, metadata: { vehicle: String(claimed.vehicle), code: activation.code } });
  notify(claimed.user, {
    type: 'system',
    title: 'Payment received, promotion not started',
    body: `We received your payment for ${label(vehicle)} but could not start the promotion. It will be refunded. Contact support with receipt ${outcome.receipt || 'on your M-Pesa message'}.`,
    link: '/seller/listings',
  }).catch(() => {});
  return { result: 'not_applied' };
}

// ---------- callback ------------------------------------------------
async function handleCallback({ Payment, Vehicle, provider, notify, audit, sendReceipt, paymentId, token, body, cfg, now = new Date() }) {
  if (!rules.verifyCallbackToken(paymentId, token, cfg.secret)) {
    throw ApiError.forbidden('Forbidden');
  }
  const parsed = rules.parseDarajaCallback(body);
  if (!parsed) return { accepted: true, result: 'ignored' };

  const payment = await Payment.findById(paymentId);
  if (!payment) return { accepted: true, result: 'ignored' };

  const decision = rules.decideCallback(payment, parsed);
  if (decision.action === 'ignore') return { accepted: true, result: 'ignored' };

  if (decision.action === 'review') {
    const r = await settle({ Payment, Vehicle, notify, audit, sendReceipt, payment, outcome: { review: decision.reason }, source: 'callback', cfg, now });
    return { accepted: true, result: r.result };
  }

  if (decision.action === 'fail') {
    const r = await settle({ Payment, Vehicle, notify, audit, sendReceipt, payment, outcome: { success: false, desc: decision.reason }, source: 'callback', cfg, now });
    return { accepted: true, result: r.result };
  }

  // activate: never on the callback alone. Ask the provider.
  if (provider && typeof provider.queryStatus === 'function') {
    let answer;
    try {
      answer = await provider.queryStatus(payment.providerRef);
    } catch (err) {
      logger.warn('Could not confirm a payment callback; the sweep will retry', { paymentId: String(paymentId) });
      return { accepted: true, result: 'unconfirmed' };
    }
    if (answer.state !== 'success') {
      logger.warn('Payment callback said paid but the provider does not confirm it', { paymentId: String(paymentId), state: answer.state });
      return { accepted: true, result: 'unconfirmed' };
    }
  }
  const r = await settle({ Payment, Vehicle, notify, audit, sendReceipt, payment, outcome: { success: true, receipt: parsed.receipt }, source: 'callback', cfg, now });
  return { accepted: true, result: r.result };
}

// ---------- reconcile one payment -----------------------------------
async function refreshPayment({ Payment, Vehicle, provider, notify, audit, sendReceipt, payment, cfg, now = new Date(), minGapMs = 5000 }) {
  if (!payment || payment.status !== 'pending' || !payment.providerRef || !provider) return payment;
  if (payment.lastCheckedAt && now.getTime() - new Date(payment.lastCheckedAt).getTime() < minGapMs) return payment;

  await Payment.updateOne({ _id: payment._id }, { $set: { lastCheckedAt: now } });
  let answer;
  try {
    answer = await provider.queryStatus(payment.providerRef);
  } catch {
    answer = { state: 'pending' };
  }

  if (answer.state === 'success') {
    await settle({ Payment, Vehicle, notify, audit, sendReceipt, payment, outcome: { success: true, receipt: '' }, source: 'query', cfg, now });
  } else if (answer.state === 'failed') {
    await settle({ Payment, Vehicle, notify, audit, sendReceipt, payment, outcome: { success: false, desc: answer.desc }, source: 'query', cfg, now });
  } else if (rules.isStale(payment, now, cfg.pendingMinutes)) {
    await Payment.updateOne({ _id: payment._id, status: 'pending' }, { $set: { status: 'expired', failureReason: 'No answer from the phone.' } });
  }
  const fresh = await Payment.findById(payment._id);
  return fresh || payment;
}

// ---------- sweep ---------------------------------------------------
async function sweepPayments({ Payment, Vehicle, provider, notify, audit, sendReceipt, cfg, now = new Date(), limit = 100 }) {
  const cutoff = new Date(now.getTime() - 60000);
  const rows = await Payment.find({ status: 'pending', createdAt: { $lte: cutoff } }).limit(limit);
  const out = { examined: rows.length, paid: 0, failed: 0, expired: 0 };
  for (const p of rows) {
    const after = await refreshPayment({ Payment, Vehicle, provider, notify, audit, sendReceipt, payment: p, cfg, now, minGapMs: 0 });
    if (after && after.status === 'paid') out.paid += 1;
    else if (after && after.status === 'failed') out.failed += 1;
    else if (after && after.status === 'expired') out.expired += 1;
  }
  return out;
}

module.exports = {
  activatePromotion, startPromotionPayment, handleCallback, refreshPayment, sweepPayments, settle, toClient, toSeller,
};

// =============================================================
// END OF FILE: backend/src/services/paymentService.js
// PROJECT: Rotavo Motors
// =============================================================
