// =============================================================
// FILE: backend/src/services/listingLifecycleService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Listing lifetime: published listings EXPIRE after a set number of
//   days unless the seller renews them. This keeps the marketplace
//   free of sold or forgotten cars that buyers keep enquiring about.
//
//   Pure rules (no database) in the top half of this file:
//     - expiryFrom(date, days)          when a listing should expire
//     - classify(vehicle, now, opts)    'expire' | 'remind' | null
//     - assertCanRenew(vehicle, now, opts)
//   The sweep (bottom half) applies them to the database. It is safe
//   to run twice at once (each change is one conditional update).
//
//   Lifecycle:  published --(lifetime passes)--> expired
//               expired / published --renew--> published (new expiry)
//   A seller is reminded once, REMINDER_DAYS before expiry.
//   Renewals are capped (MAX_RENEWALS) so a listing cannot live forever
//   without a person looking at it again; after the cap the seller
//   edits the listing, which sends it back for review.
// =============================================================

'use strict';

const ApiError = require('../utils/ApiError');

const DAY_MS = 24 * 60 * 60 * 1000;

function expiryFrom(from, days) {
  return new Date(new Date(from).getTime() + days * DAY_MS);
}

/**
 * @param {{status:string, expiresAt?:Date|null, publishedAt?:Date|null, expiryReminderSentAt?:Date|null}} v
 * @param {Date} now
 * @param {{lifetimeDays:number, reminderDays:number}} opts
 * @returns {'expire'|'remind'|null}
 */
function classify(v, now, { lifetimeDays, reminderDays }) {
  if (!v || v.status !== 'published') return null;
  const expires = v.expiresAt
    ? new Date(v.expiresAt)
    : v.publishedAt
      ? expiryFrom(v.publishedAt, lifetimeDays)
      : null;
  if (!expires || Number.isNaN(expires.getTime())) return null;
  if (expires.getTime() <= now.getTime()) return 'expire';
  if (!v.expiryReminderSentAt && expires.getTime() - now.getTime() <= reminderDays * DAY_MS) return 'remind';
  return null;
}

/** Throws a 409 when the listing cannot be renewed now. */
function assertCanRenew(v, { maxRenewals }) {
  if (!['published', 'expired'].includes(v.status)) {
    throw ApiError.conflict('Only live or expired listings can be renewed').withCode('NOT_RENEWABLE');
  }
  if ((v.renewalCount || 0) >= maxRenewals) {
    throw ApiError.conflict(
      'This listing has reached its renewal limit. Edit it to update the details and send it for review.'
    ).withCode('RENEWAL_LIMIT');
  }
}

// ---------- sweep (database) -------------------------------------

/**
 * One pass: backfill old listings, send reminders, expire the overdue.
 * @param {object} deps injectable for tests
 */
async function sweepListings({
  Vehicle = require('../models/Vehicle'),
  notify = require('./notificationService').notify,
  now = new Date(),
  lifetimeDays,
  reminderDays,
  batch = 500,
} = {}) {
  const result = { backfilled: 0, reminded: 0, expired: 0 };

  // 1. Listings published before this feature existed have no expiresAt.
  const old = await Vehicle.find({ status: 'published', expiresAt: null }).select('_id publishedAt').limit(batch).lean();
  for (const v of old) {
    const base = v.publishedAt || now;
    const r = await Vehicle.updateOne(
      { _id: v._id, status: 'published', expiresAt: null },
      { $set: { expiresAt: expiryFrom(base, lifetimeDays) } }
    );
    result.backfilled += r.modifiedCount || 0;
  }

  // 2. Expire the overdue. The filter makes a second run a no-op.
  const due = await Vehicle.find({ status: 'published', expiresAt: { $lte: now } })
    .select('_id seller year make model').limit(batch).lean();
  for (const v of due) {
    const r = await Vehicle.updateOne(
      { _id: v._id, status: 'published', expiresAt: { $lte: now } },
      { $set: { status: 'expired', featured: false } }
    );
    if (!r.modifiedCount) continue;
    result.expired += 1;
    await notify(v.seller, {
      type: 'listing.expired',
      title: 'Your listing has expired',
      body: `${v.year} ${v.make} ${v.model} is no longer visible to buyers. Renew it to put it back online.`,
      link: '/seller/listings',
    });
  }

  // 3. Remind once, shortly before expiry.
  const soon = await Vehicle.find({
    status: 'published',
    expiryReminderSentAt: null,
    expiresAt: { $gt: now, $lte: expiryFrom(now, reminderDays) },
  }).select('_id seller year make model expiresAt').limit(batch).lean();
  for (const v of soon) {
    const r = await Vehicle.updateOne(
      { _id: v._id, status: 'published', expiryReminderSentAt: null },
      { $set: { expiryReminderSentAt: now } }
    );
    if (!r.modifiedCount) continue;
    result.reminded += 1;
    await notify(v.seller, {
      type: 'listing.expiring',
      title: 'Your listing expires soon',
      body: `${v.year} ${v.make} ${v.model} expires on ${new Date(v.expiresAt).toISOString().slice(0, 10)}. Renew it to keep it online.`,
      link: '/seller/listings',
    });
  }

  return result;
}

module.exports = { DAY_MS, expiryFrom, classify, assertCanRenew, sweepListings };

// =============================================================
// END OF FILE: backend/src/services/listingLifecycleService.js
// =============================================================
