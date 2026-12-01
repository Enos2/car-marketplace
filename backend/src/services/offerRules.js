// =============================================================
// FILE: backend/src/services/offerRules.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Pure rules for price offers (no database). A buyer offers a price
//   on a published listing; the seller accepts, declines or counters;
//   the buyer can accept a counter or withdraw.
//
//       pending   --seller accept---> accepted
//       pending   --seller decline--> declined
//       pending   --seller counter--> countered
//       pending   --buyer withdraw--> withdrawn
//       countered --buyer accept----> accepted   (at the counter price)
//       countered --buyer withdraw--> withdrawn
//       countered --seller decline--> declined   (takes the counter back)
//       pending or countered --time passes--> expired
//
//   Amounts are whole numbers in minor units (cents), like listing prices.
//   An offer must be between 50% and 100% of the asking price, so
//   pointless lowballs and offers above asking are refused up front.
//   Only one open offer per buyer per car (enforced by the database too).
// =============================================================

'use strict';

const ApiError = require('../utils/ApiError');

const MIN_PERCENT = 50;
const MAX_MESSAGE = 500;
const OFFER_LIFETIME_HOURS = 72;
const OPEN_STATUSES = ['pending', 'countered'];
const STATUSES = ['pending', 'countered', 'accepted', 'declined', 'withdrawn', 'expired'];

const TRANSITIONS = {
  pending: {
    seller: { accept: 'accepted', decline: 'declined', counter: 'countered' },
    buyer: { withdraw: 'withdrawn' },
  },
  countered: {
    seller: { decline: 'declined' },
    buyer: { accept: 'accepted', withdraw: 'withdrawn' },
  },
};

function cleanText(value, label) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw ApiError.badRequest(`${label} must be text`);
  // eslint-disable-next-line no-control-regex
  const text = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (text.length > MAX_MESSAGE) throw ApiError.badRequest(`${label} must be at most ${MAX_MESSAGE} characters`);
  return text;
}

function cleanAmount(value, listPrice, label = 'Offer') {
  const amount = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw ApiError.badRequest(`${label} must be a whole amount in minor units`);
  }
  if (!Number.isSafeInteger(listPrice) || listPrice <= 0) throw ApiError.badRequest('This listing has no price to offer against');
  if (amount * 100 < listPrice * MIN_PERCENT) {
    throw ApiError.badRequest(`${label} must be at least ${MIN_PERCENT}% of the asking price`).withCode('OFFER_TOO_LOW');
  }
  if (amount > listPrice) {
    throw ApiError.badRequest(`${label} cannot be higher than the asking price`).withCode('OFFER_TOO_HIGH');
  }
  return amount;
}

/** @returns {{ amount: number, message: string }} */
function cleanNewOffer(input, listPrice) {
  const b = input && typeof input === 'object' ? input : {};
  return { amount: cleanAmount(b.amount, listPrice), message: cleanText(b.message, 'Message') };
}

/** A counter must sit strictly above the buyer's offer and not above asking. */
function cleanCounter(input, offerAmount, listPrice) {
  const b = input && typeof input === 'object' ? input : {};
  const amount = cleanAmount(b.amount, listPrice, 'Counter offer');
  if (amount <= offerAmount) throw ApiError.badRequest('A counter offer must be higher than the buyer\'s offer').withCode('COUNTER_TOO_LOW');
  return { amount, message: cleanText(b.message, 'Message') };
}

/** @param {'seller'|'buyer'} actor */
function nextStatus(current, actor, action) {
  const own = (obj, key) => !!obj && Object.prototype.hasOwnProperty.call(obj, key);
  const byActor = own(TRANSITIONS, current) && own(TRANSITIONS[current], actor) ? TRANSITIONS[current][actor] : null;
  const next = own(byActor, action) ? byActor[action] : null;
  if (!next) {
    throw ApiError.conflict(`A ${current} offer cannot be "${action}" by the ${actor}`).withCode('INVALID_TRANSITION');
  }
  return next;
}

function expiryFrom(now = new Date(), hours = OFFER_LIFETIME_HOURS) {
  return new Date(now.getTime() + hours * 3600 * 1000);
}

function isOpen(offer) {
  return !!offer && OPEN_STATUSES.includes(offer.status);
}

function isExpired(offer, now = new Date()) {
  return isOpen(offer) && !!offer.expiresAt && new Date(offer.expiresAt).getTime() <= now.getTime();
}

/** The price both sides have agreed to, or null when not accepted. */
function agreedAmount(offer) {
  if (!offer || offer.status !== 'accepted') return null;
  return offer.counterAmount || offer.amount;
}

/** "KES 5,200,000" from minor units; used in notification text. */
function formatMoney(minor, currency = 'KES') {
  const major = Math.round(Number(minor) / 100);
  return `${String(currency || 'KES').slice(0, 8)} ${major.toLocaleString('en-US')}`;
}

/** Which side the person is on, or null. */
function roleOf(offer, userId) {
  if (String(offer.buyer) === String(userId)) return 'buyer';
  if (String(offer.seller) === String(userId)) return 'seller';
  return null;
}

module.exports = {
  MIN_PERCENT, MAX_MESSAGE, OFFER_LIFETIME_HOURS, OPEN_STATUSES, STATUSES,
  cleanNewOffer, cleanCounter, nextStatus, expiryFrom, isOpen, isExpired, agreedAmount, roleOf, formatMoney,
};

// =============================================================
// END OF FILE: backend/src/services/offerRules.js
// PROJECT: Rotavo Motors
// =============================================================
