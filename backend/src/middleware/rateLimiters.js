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
//
//   NOTE: these counters live in this server's memory. If you run
//   more than one instance, move them to a shared store such as
//   Redis (see rate-limit-redis) or limits can be bypassed by
//   spreading requests across instances.
// =============================================================

'use strict';

const rateLimit = require('express-rate-limit');

const base = {
  standardHeaders: true,
  legacyHeaders: false,
};

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: 'Too many attempts. Try again later.' },
  ...base,
});

const mfaLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8,
  message: { error: 'Too many verification attempts. Try again later.' },
  ...base,
});

const passwordResetLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 6,
  message: { error: 'Too many requests. Try again later.' },
  ...base,
});

const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: { error: 'Too many session refresh attempts.' },
  ...base,
});

const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 60,
  message: { error: 'Upload limit reached.' },
  ...base,
});

const inquiryLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 15,
  message: { error: 'Too many enquiries.' },
  ...base,
});

const bookingLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  message: { error: 'Too many booking attempts.' },
  ...base,
});

const bidLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  message: { error: 'Too many bids. Slow down.' },
  ...base,
});

const markViewedLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  message: { error: 'Too many requests.' },
  ...base,
});

const messageLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 40,
  message: { error: 'You are sending messages too fast. Slow down.' },
  ...base,
});

const reviewLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  message: { error: 'Too many review actions. Try again later.' },
  ...base,
});

const accountLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: { error: 'Too many account requests. Try again later.' },
  ...base,
});

module.exports = {
  accountLimiter,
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
