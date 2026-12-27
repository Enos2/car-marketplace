// =============================================================
// FILE: backend/src/services/sellerSummaryRules.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Pure rules for the seller dashboard "needs your attention" list
//   (no database here, fully tested).
//
//   buildAttention(counts) turns plain counts into an ordered list of
//   items { code, severity, count, text, link }, most urgent first:
//     high    money or deadlines (a payment to refund, offers waiting, offers that
//             run out within 24 hours, follow-ups that are due)
//     medium  things that cost sales if ignored (new enquiries, buyer messages left
//             unread for over a day, viewings whose outcome is not recorded, cars
//             reserved for over 14 days, listings about to expire, a rejected listing,
//             auctions waiting for approval for over a day)
//     low     nice to do (reviews without a reply, listings nobody looks at, listings with
//             fewer than 5 photos, live auctions with no bids after a day, drafts not submitted, a promotion ending soon)
//   Items with a zero count are left out, so a tidy seller sees an empty
//   list. Text is plain language and uses the right singular or plural.
// =============================================================

'use strict';

const ORDER = { high: 0, medium: 1, low: 2 };

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * @param {{ refundsDue?:number, pendingOffers?:number, expiringOffers?:number, dueFollowUps?:number, newEnquiries?:number,
 *           unreadMessages?:number, viewingsToRecord?:number, staleReserved?:number, unrepliedReviews?:number, quietListings?:number, fewPhotos?:number, auctionsNoBids?:number, auctionsPending?:number, expiringListings?:number, rejectedListings?:number, draftListings?:number,
 *           endingPromotions?:number }} c
 * @returns {Array<{code:string, severity:'high'|'medium'|'low', count:number, text:string, link:string}>}
 */
function buildAttention(c = {}) {
  const n = (k) => Math.max(0, Math.floor(Number(c[k]) || 0));
  const items = [];
  const add = (code, severity, count, text, link) => {
    if (count > 0) items.push({ code, severity, count, text, link });
  };

  const refunds = n('refundsDue');
  add('refund_due', 'high', refunds,
    `${plural(refunds, 'payment is', 'payments are')} being refunded because the promotion could not start`, '/seller/payments');
  const offers = n('pendingOffers');
  add('offers_waiting', 'high', offers, `${plural(offers, 'offer is', 'offers are')} waiting for your answer`, '/seller/offers');
  const offersSoon = n('expiringOffers');
  add('offers_expiring', 'high', offersSoon,
    `${plural(offersSoon, 'offer expires', 'offers expire')} within 24 hours. Answer ${offersSoon === 1 ? 'it' : 'them'} before ${offersSoon === 1 ? 'it runs' : 'they run'} out`, '/seller/offers');
  const due = n('dueFollowUps');
  add('followups_due', 'high', due, `${plural(due, 'follow-up is', 'follow-ups are')} due`, '/seller/inquiries');

  const enq = n('newEnquiries');
  add('new_enquiries', 'medium', enq, `${plural(enq, 'new enquiry has', 'new enquiries have')} not been answered`, '/seller/inquiries');
  const unread = n('unreadMessages');
  add('unread_messages', 'medium', unread,
    `${plural(unread, 'conversation has', 'conversations have')} buyer messages you have not read for over a day`, '/seller/inquiries');
  const rec = n('viewingsToRecord');
  add('record_viewings', 'medium', rec,
    `${plural(rec, 'viewing has', 'viewings have')} passed. Record how ${rec === 1 ? 'it' : 'they'} went`, '/seller/viewings');
  const stale = n('staleReserved');
  add('stale_reserved', 'medium', stale,
    `${plural(stale, 'car has', 'cars have')} been reserved for over 14 days. Mark ${stale === 1 ? 'it' : 'them'} sold or put ${stale === 1 ? 'it' : 'them'} back on sale`,
    '/seller/listings?status=reserved');
  const exp = n('expiringListings');
  add('expiring', 'medium', exp, `${plural(exp, 'listing expires', 'listings expire')} within 7 days. Renew to keep ${exp === 1 ? 'it' : 'them'} online`, '/seller/listings?status=published');
  const rej = n('rejectedListings');
  add('rejected', 'medium', rej, `${plural(rej, 'listing was', 'listings were')} rejected. Fix and submit again`, '/seller/listings?status=rejected');

  const pendingAuctions = n('auctionsPending');
  add('auctions_pending', 'medium', pendingAuctions,
    `${plural(pendingAuctions, 'auction has', 'auctions have')} been waiting for approval for over a day. Check ${pendingAuctions === 1 ? 'it is' : 'they are'} complete`,
    '/auctions');

  const reviews = n('unrepliedReviews');
  add('unreplied_reviews', 'low', reviews,
    `${plural(reviews, 'review is', 'reviews are')} waiting for your reply`, '/seller/reviews');
  const quiet = n('quietListings');
  add('quiet_listings', 'low', quiet,
    `${plural(quiet, 'listing has', 'listings have')} had almost no views in a week. Check ${quiet === 1 ? 'its' : 'their'} photos and price`,
    '/seller/listings?status=published');
  const few = n('fewPhotos');
  add('few_photos', 'low', few,
    `${plural(few, 'listing has', 'listings have')} fewer than 5 photos. Add more so buyers can see ${few === 1 ? 'the car' : 'the cars'} properly`,
    '/seller/listings?status=published');
  const noBids = n('auctionsNoBids');
  add('auctions_no_bids', 'low', noBids,
    `${plural(noBids, 'live auction has', 'live auctions have')} had no bids for over a day. Check the starting price and the photos`,
    '/auctions');
  const drafts = n('draftListings');
  add('drafts', 'low', drafts, `${plural(drafts, 'draft is', 'drafts are')} not submitted yet`, '/seller/listings?status=draft');
  const promo = n('endingPromotions');
  add('promo_ending', 'low', promo, `${plural(promo, 'promotion ends', 'promotions end')} within 3 days`, '/seller/listings?status=published');

  return items.sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
}

module.exports = { buildAttention };

// =============================================================
// END OF FILE: backend/src/services/sellerSummaryRules.js
// PROJECT: Rotavo Motors
// =============================================================