// =============================================================
// FILE: backend/src/services/revenueRules.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Pure maths for the admin revenue report (no database here, tested).
//
//   buildRevenue({ rows, now, days }) takes paid payments
//   ({ amountMinor, paidAt, refundedAt, activation }) and returns
//     gross       money received (KES), refunded ones included
//     refunded    money given back (KES)
//     net         gross minus refunded
//     count       number of payments, averageKes the mean payment
//     toRefund    payments taken but not applied and not yet refunded
//                 (count and KES): money that is owed back
//     byDay       one entry for EVERY day in the window, oldest first:
//                 { date, amountKes, count } (days with no sales are 0)
//   Days are Kenyan days (UTC+3, no daylight saving), so a payment at
//   23:30 Nairobi time counts for that day, not the next one.
//   Amounts are whole shillings (minor units / 100, rounded).
// =============================================================

'use strict';

const DAY = 86400000;
const EAT_OFFSET_MS = 3 * 3600000;
const MIN_DAYS = 1;
const MAX_DAYS = 365;

function clampDays(days) {
  const n = Math.floor(Number(days));
  if (!Number.isFinite(n)) return 30;
  return Math.min(MAX_DAYS, Math.max(MIN_DAYS, n));
}

/** 'YYYY-MM-DD' of the Kenyan calendar day containing this moment. */
function eatDay(date) {
  return new Date(new Date(date).getTime() + EAT_OFFSET_MS).toISOString().slice(0, 10);
}

function kes(minor) {
  return Math.round((Number(minor) || 0) / 100);
}

/**
 * @param {{ rows: Array<object>, now?: Date, days?: number }} p
 */
function buildRevenue({ rows, now = new Date(), days = 30 }) {
  const window = clampDays(days);
  const byDayMap = new Map();
  for (let i = window - 1; i >= 0; i -= 1) {
    byDayMap.set(eatDay(new Date(now.getTime() - i * DAY)), { date: '', amountKes: 0, count: 0 });
  }
  for (const [date, v] of byDayMap) v.date = date;

  let gross = 0;
  let refunded = 0;
  let count = 0;
  let toRefundCount = 0;
  let toRefundKes = 0;

  for (const r of rows || []) {
    if (!r || !r.paidAt) continue;
    const day = eatDay(r.paidAt);
    const bucket = byDayMap.get(day);
    if (!bucket) continue; // outside the window
    const amount = kes(r.amountMinor);
    gross += amount;
    count += 1;
    bucket.amountKes += amount;
    bucket.count += 1;
    if (r.refundedAt) refunded += amount;
    else if (r.activation === 'not_applied') {
      toRefundCount += 1;
      toRefundKes += amount;
    }
  }

  return {
    days: window,
    gross,
    refunded,
    net: gross - refunded,
    count,
    averageKes: count ? Math.round(gross / count) : 0,
    toRefund: { count: toRefundCount, amountKes: toRefundKes },
    byDay: [...byDayMap.values()],
  };
}

module.exports = { buildRevenue, clampDays, eatDay, MAX_DAYS };

// =============================================================
// END OF FILE: backend/src/services/revenueRules.js
// PROJECT: Rotavo Motors
// =============================================================
