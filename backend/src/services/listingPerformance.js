// =============================================================
// FILE: backend/src/services/listingPerformance.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Pure rules that turn one listing's counts into a performance summary
//   and plain tips for the seller (no database here, fully tested).
//
//   Numbers: days online, views, views per day, saves, enquiries, offers,
//   and two rates (saves per 100 views, enquiries per 100 views).
//   Tips are only given for things the data really shows or that the
//   listing visibly lacks. Nothing is invented: a tip never quotes a
//   statistic about other sellers' cars.
// =============================================================

'use strict';

const DAY = 86400000;

function round1(n) {
  return Math.round(n * 10) / 10;
}

/**
 * @param {{ vehicle: object, favorites: number, enquiries: number, offers: number, now?: Date }} p
 */
function build({ vehicle, favorites, enquiries, offers, now = new Date() }) {
  const views = Number(vehicle && vehicle.stats && vehicle.stats.views) || 0;
  const startedAt = vehicle.publishedAt || vehicle.createdAt || now;
  const daysOnline = Math.max(0, Math.floor((now.getTime() - new Date(startedAt).getTime()) / DAY));
  const live = vehicle.status === 'published';
  const photos = Array.isArray(vehicle.images) ? vehicle.images.length : 0;
  const descLen = String(vehicle.description || '').trim().length;
  const promotedLeft = vehicle.promotedUntil ? Math.ceil((new Date(vehicle.promotedUntil).getTime() - now.getTime()) / DAY) : 0;
  const expiresIn = vehicle.expiresAt ? Math.ceil((new Date(vehicle.expiresAt).getTime() - now.getTime()) / DAY) : null;

  const metrics = {
    daysOnline,
    views,
    viewsPerDay: daysOnline > 0 ? round1(views / daysOnline) : views,
    favorites,
    enquiries,
    offers,
    savesPer100Views: views > 0 ? round1((favorites / views) * 100) : 0,
    enquiriesPer100Views: views > 0 ? round1((enquiries / views) * 100) : 0,
    photos,
    promoted: live && promotedLeft > 0,
    promotionDaysLeft: live && promotedLeft > 0 ? promotedLeft : 0,
    expiresInDays: live && expiresIn !== null ? Math.max(0, expiresIn) : null,
  };

  const tips = [];
  if (photos < 6) tips.push({ code: 'photos', text: `Only ${photos} photo${photos === 1 ? '' : 's'}. Add more angles (front, back, sides, interior, dashboard, engine). Buyers trust cars they can see properly.` });
  if (descLen < 200) tips.push({ code: 'description', text: 'The description is short. Mention service history, number of owners, tyres and any repairs. It answers questions before they are asked.' });
  if (!vehicle.vin) tips.push({ code: 'vin', text: 'Add the VIN or chassis number. Buyers see it partly hidden, and a listing with one looks more trustworthy.' });
  if (live && views >= 50 && enquiries === 0 && offers === 0) tips.push({ code: 'price_or_details', text: 'Many people look but nobody has asked or offered. Check the price against similar cars and make sure the details are complete.' });
  if (live && daysOnline >= 14 && views < 10) tips.push({ code: 'low_views', text: 'Very few views after two weeks. Better photos, a clear title and promoting the listing can help.' });
  if (live && !metrics.promoted && daysOnline >= 7 && views < 25) tips.push({ code: 'promote', text: 'Promote this listing to show it at the top of search for a few days.' });
  if (live && expiresIn !== null && expiresIn <= 7) tips.push({ code: 'renew', text: `The listing expires in ${Math.max(0, expiresIn)} day${expiresIn === 1 ? '' : 's'}. Renew it to keep it online.` });

  return { metrics, tips };
}

module.exports = { build };

// =============================================================
// END OF FILE: backend/src/services/listingPerformance.js
// PROJECT: Rotavo Motors
// =============================================================
