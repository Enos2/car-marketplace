// =============================================================
// FILE: backend/src/services/paymentProviders/index.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Picks the payment provider named by PAYMENT_PROVIDER ('mpesa' or
//   'mock'). Returns null when none is configured, so callers can answer
//   "payments are not available" instead of crashing. The provider object
//   is created once and reused (it caches the M-Pesa access token).
//
//   To add another provider (card, for example), write an adapter with
//   the same two functions, startPayment() and queryStatus(), and add it
//   to the switch below.
// =============================================================

'use strict';

const env = require('../../config/env');
const mpesa = require('./mpesaProvider');
const mock = require('./mockProvider');

let instance;

function getProvider() {
  if (instance !== undefined) return instance;
  if (env.PAYMENT_PROVIDER === 'mpesa') {
    instance = mpesa.create({
      env: env.MPESA_ENV,
      consumerKey: env.MPESA_CONSUMER_KEY,
      consumerSecret: env.MPESA_CONSUMER_SECRET,
      shortcode: env.MPESA_SHORTCODE,
      passkey: env.MPESA_PASSKEY,
    });
  } else if (env.PAYMENT_PROVIDER === 'mock') {
    instance = mock.create();
  } else {
    instance = null;
  }
  return instance;
}

module.exports = { getProvider };

// =============================================================
// END OF FILE: backend/src/services/paymentProviders/index.js
// =============================================================
