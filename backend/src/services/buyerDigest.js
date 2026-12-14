// =============================================================
// FILE: backend/src/services/buyerDigest.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The weekly buyer digest email: what happened in the last 7 days to the
//   cars a buyer saved (favourites).
//
//   pickChanges(vehicles, now)  splits saved cars into price drops (still
//                               for sale, price lowered in the last 7 days)
//                               and sold cars (sold in the last 7 days).
//   buildBuyerDigest(...)       the words of the email. Returns null when
//                               nothing changed, so a buyer is never sent
//                               an empty email.
//   sendBuyerDigests(...)       finds buyers who turned on email alerts (and
//                               have a verified email), claims the week for
//                               each by inserting a BuyerDigestLog row
//                               (unique per buyer per week, so it is sent
//                               at most once), looks at their saved cars and
//                               sends. One buyer failing never stops the
//                               rest. The models and the sender are passed
//                               in, so it is tested without a database.
//
//   Consent: only buyers who opted in to email alerts, and every email says
//   how to stop (a one-click link made by services/unsubscribeToken.js when
//   the job passes makeUnsubscribeUrl, plus the notification settings page).
//   The same link is passed to the sender as unsubscribeUrl, which adds the
//   List-Unsubscribe header that mail apps use for their own "Unsubscribe"
//   link. Only public listing facts are included (car name, price, link).
//   Nothing about other buyers, and no phone numbers.
// =============================================================

'use strict';

const logger = require('../utils/logger');
const { isoWeek } = require('./sellerDigest');
const { formatMoney } = require('./offerRules');

const DAY_MS = 24 * 60 * 60 * 1000;
const WINDOW_DAYS = 7;
const BATCH = 500;
const MAX_SAVED = 100;
const MAX_LINES = 8;

function carName(v) {
  return [v.year, v.make, v.model].filter(Boolean).join(' ') || 'A saved car';
}

/**
 * @param {object[]} vehicles saved cars (lean objects)
 * @param {Date} now
 * @returns {{ drops: object[], sold: object[] }}
 */
function pickChanges(vehicles, now = new Date()) {
  const since = now.getTime() - WINDOW_DAYS * DAY_MS;
  const drops = [];
  const sold = [];
  for (const v of Array.isArray(vehicles) ? vehicles : []) {
    if (!v) continue;
    if (v.status === 'published' && v.priceDroppedAt && v.priceDropPercent > 0) {
      const at = new Date(v.priceDroppedAt).getTime();
      if (at >= since && at <= now.getTime()) drops.push(v);
    } else if (v.status === 'sold' && v.soldAt) {
      const at = new Date(v.soldAt).getTime();
      if (at >= since && at <= now.getTime()) sold.push(v);
    }
  }
  drops.sort((a, b) => b.priceDropPercent - a.priceDropPercent);
  return { drops, sold };
}

/**
 * @param {{ drops: object[], sold: object[], name?: string, base: string, unsubscribeUrl?: string }} p
 * @returns {null | { subject: string, heading: string, paragraphs: string[], ctaLabel: string, ctaUrl: string, unsubscribeUrl?: string, footnote: string }}
 */
function buildBuyerDigest({ drops = [], sold = [], name, base, unsubscribeUrl }) {
  if (!drops.length && !sold.length) return null;
  const root = String(base || '').replace(/\/+$/, '');
  const paragraphs = [`${name ? `Hi ${String(name).split(' ')[0]}, ` : ''}here is what changed on the cars you saved this week.`];

  if (drops.length) {
    paragraphs.push(drops.length === 1 ? 'Price dropped:' : `Price dropped on ${drops.length} cars:`);
    drops.slice(0, MAX_LINES).forEach((v) => {
      paragraphs.push(`- ${carName(v)}: now ${formatMoney(v.priceAmount, v.priceCurrency)} (down ${v.priceDropPercent}%). ${root}/vehicles/${v._id}`);
    });
    if (drops.length > MAX_LINES) paragraphs.push(`…and ${drops.length - MAX_LINES} more.`);
  }
  if (sold.length) {
    paragraphs.push(sold.length === 1 ? 'Sold this week:' : `Sold this week (${sold.length} cars):`);
    sold.slice(0, MAX_LINES).forEach((v) => paragraphs.push(`- ${carName(v)}`));
    if (sold.length > MAX_LINES) paragraphs.push(`…and ${sold.length - MAX_LINES} more.`);
  }

  const subject = drops.length
    ? `Price drop on ${drops.length === 1 ? 'a car you saved' : `${drops.length} cars you saved`}`
    : 'A car you saved has been sold';
  return {
    subject,
    heading: 'Your saved cars this week',
    paragraphs,
    ctaLabel: 'See my saved cars',
    ctaUrl: `${root}/favorites`,
    unsubscribeUrl: unsubscribeUrl || undefined,
    footnote: `You get this email because you turned on email alerts. ${unsubscribeUrl ? `Stop these emails with one click: ${unsubscribeUrl}\nOr change` : 'Turn it off any time in'} your notification settings: ${root}/notifications/preferences`,
  };
}

/**
 * @param {object} d
 * @param {object} d.User @param {object} d.Favorite @param {object} d.Vehicle @param {object} d.BuyerDigestLog
 * @param {Function} d.buttonEmail  sends one email; resolves { ok }
 * @param {string} d.base           site address
 * @param {Function} [d.makeUnsubscribeUrl]  (userId) => one-click "stop" link put in the footnote
 * @param {Date} [d.now]
 * @returns {Promise<{ examined: number, sent: number, skipped: number, failed: number }>}
 */
async function sendBuyerDigests({ User, Favorite, Vehicle, BuyerDigestLog, buttonEmail, base, makeUnsubscribeUrl, now = new Date() }) {
  const week = isoWeek(now);
  const buyers = await User.find({
    role: 'buyer',
    status: 'active',
    emailVerifiedAt: { $ne: null },
    'notificationPrefs.emailAlerts': true,
  })
    .select('email name')
    .limit(BATCH)
    .lean();

  const out = { examined: buyers.length, sent: 0, skipped: 0, failed: 0 };
  for (const b of buyers) {
    if (!b.email) { out.skipped += 1; continue; }
    try {
      try {
        await BuyerDigestLog.create({ user: b._id, week });
      } catch (err) {
        if (err && err.code === 11000) { out.skipped += 1; continue; }
        throw err;
      }
      const favs = await Favorite.find({ user: b._id }).select('vehicle').limit(MAX_SAVED).lean();
      const ids = favs.map((f) => f.vehicle).filter(Boolean);
      if (!ids.length) { out.skipped += 1; continue; }
      const cars = await Vehicle.find({ _id: { $in: ids }, status: { $in: ['published', 'sold'] } })
        .select('year make model status priceAmount priceCurrency priceDroppedAt priceDropPercent soldAt')
        .lean();
      const mail = buildBuyerDigest({ ...pickChanges(cars, now), name: b.name, base, unsubscribeUrl: makeUnsubscribeUrl ? makeUnsubscribeUrl(b._id) : undefined });
      if (!mail) { out.skipped += 1; continue; }
      const r = await buttonEmail({ to: b.email, ...mail });
      if (r && r.ok) {
        out.sent += 1;
        await BuyerDigestLog.updateOne({ user: b._id, week }, { $set: { sentAt: now } }).catch(() => {});
      } else {
        out.failed += 1;
      }
    } catch (err) {
      out.failed += 1;
      logger.warn('Buyer digest failed for one buyer', { reason: err && err.message });
    }
  }
  return out;
}

module.exports = { pickChanges, buildBuyerDigest, sendBuyerDigests, WINDOW_DAYS, BATCH };

// =============================================================
// END OF FILE: backend/src/services/buyerDigest.js
// PROJECT: Rotavo Motors
// =============================================================