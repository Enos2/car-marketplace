// =============================================================
// FILE: backend/src/middleware/rateLimiters.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Per-route rate limits for Rotavo Motors.
//     authLimiter           register and login
//     mfaLimiter            second-factor codes (6-digit codes are
//                           guessable, so this is tight)
//     passwordResetLimiter  forgot/reset password and email links
//     refreshLimiter        session refresh
//     uploadLimiter, inquiryLimiter, bookingLimiter,
//     bidLimiter, markViewedLimiter
//     accountLimiter        data export and account deletion (5/hour)
//     languageLimiter       changing the account language (30/hour)
//
//     importLimiter         bulk CSV import (10/hour)
//     contactRevealLimiter  seller phone lookups (30/hour)
//     offerLimiter          price offers and replies (30/hour)
//     favoriteLimiter       target prices on saved cars (60/hour)
//     clientErrorLimiter    crashed-page reports from the website (20/10 min)
//
//   Counters live in this server's memory unless REDIS_URL is set, in
//   which case they are shared through Redis (see rateLimitStore.js) so
//   several API servers enforce the same limits.
// =============================================================

'use strict';

const rateLimit = require('express-rate-limit');

const { makeStore } = require('./rateLimitStore');

// Counters are shared through Redis when REDIS_URL is set (several servers),
// otherwise kept in this server's memory. If Redis fails, requests pass.
function limiter(name, opts) {
  return rateLimit({ ...opts, store: makeStore(name), passOnStoreError: true });
}

const base = {
  standardHeaders: true,
  legacyHeaders: false,
};

const authLimiter = limiter('auth', {
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: 'Too many attempts. Try again later.' },
  ...base,
});

const mfaLimiter = limiter('mfa', {
  windowMs: 15 * 60 * 1000,
  max: 8,
  message: { error: 'Too many verification attempts. Try again later.' },
  ...base,
});

const passwordResetLimiter = limiter('passwordReset', {
  windowMs: 60 * 60 * 1000,
  max: 6,
  message: { error: 'Too many requests. Try again later.' },
  ...base,
});

const refreshLimiter = limiter('refresh', {
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: { error: 'Too many session refresh attempts.' },
  ...base,
});

const uploadLimiter = limiter('upload', {
  windowMs: 60 * 60 * 1000,
  max: 60,
  message: { error: 'Upload limit reached.' },
  ...base,
});

const inquiryLimiter = limiter('inquiry', {
  windowMs: 60 * 60 * 1000,
  max: 15,
  message: { error: 'Too many enquiries.' },
  ...base,
});

const bookingLimiter = limiter('booking', {
  windowMs: 60 * 60 * 1000,
  max: 20,
  message: { error: 'Too many booking attempts.' },
  ...base,
});

const bidLimiter = limiter('bid', {
  windowMs: 60 * 1000,
  max: 20,
  message: { error: 'Too many bids. Slow down.' },
  ...base,
});

const markViewedLimiter = limiter('markViewed', {
  windowMs: 15 * 60 * 1000,
  max: 120,
  message: { error: 'Too many requests.' },
  ...base,
});

const messageLimiter = limiter('message', {
  windowMs: 10 * 60 * 1000,
  max: 40,
  message: { error: 'You are sending messages too fast. Slow down.' },
  ...base,
});

const reviewLimiter = limiter('review', {
  windowMs: 60 * 60 * 1000,
  max: 20,
  message: { error: 'Too many review actions. Try again later.' },
  ...base,
});

const offerLimiter = limiter('offer', {
  windowMs: 60 * 60 * 1000,
  max: 30,
  message: { error: 'Too many offer actions. Try again later.' },
  ...base,
});

// Phone numbers are shown to signed-in buyers only, a few at a time.
const contactRevealLimiter = limiter('contactReveal', {
  windowMs: 60 * 60 * 1000,
  max: 30,
  message: { error: 'Too many contact requests. Try again later.' },
  ...base,
});

const importLimiter = limiter('import', {
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: { error: 'Too many imports. Try again later.' },
  ...base,
});

const accountLimiter = limiter('account', {
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: { error: 'Too many account requests. Try again later.' },
  ...base,
});

const languageLimiter = limiter('language', {
  windowMs: 60 * 60 * 1000,
  max: 30,
  message: { error: 'Too many language changes. Try again later.' },
  ...base,
});

const teamLimiter = limiter('team', {
  windowMs: 60 * 60 * 1000,
  max: 20,
  message: { error: 'Too many team requests. Try again later.' },
  ...base,
});

// Setting or clearing a target price on a saved car.
const favoriteLimiter = limiter('favorite', {
  windowMs: 60 * 60 * 1000,
  max: 60,
  message: { error: 'Too many changes. Try again later.' },
  ...base,
});

// Crashed-page reports: enough for a real bug, too few to flood the log.
const clientErrorLimiter = limiter('clientError', {
  windowMs: 10 * 60 * 1000,
  max: 20,
  message: { error: 'Too many reports. Try again later.' },
  ...base,
});

module.exports = {
  favoriteLimiter,
  clientErrorLimiter,
  teamLimiter,
  contactRevealLimiter,
  accountLimiter,
  languageLimiter,
  importLimiter,
  offerLimiter,
  reviewLimiter,
  messageLimiter,
  authLimiter,
  mfaLimiter,
  passwordResetLimiter,
  refreshLimiter,
  uploadLimiter,
  inquiryLimiter,
  bookingLimiter,
  bidLimiter,
  markViewedLimiter,
};

// =============================================================
// END OF FILE: backend/src/middleware/rateLimiters.js
// =============================================================