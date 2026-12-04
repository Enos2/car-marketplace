// =============================================================
// FILE: backend/src/services/paymentProviders/mockProvider.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   A pretend payment provider for development and tests
//   (PAYMENT_PROVIDER=mock). It is refused in production by env.js.
//
//   Behaviour: a payment "succeeds" a few seconds after it is started,
//   unless the phone number ends in 0000, which "fails" (so the failure
//   screen can be tried). No money, no network.
// =============================================================

'use strict';

const crypto = require('crypto');

const SUCCEED_AFTER_MS = 4000;

function create({ now = () => Date.now() } = {}) {
  const started = new Map(); // providerRef -> { at, phone }

  async function startPayment({ phone }) {
    const providerRef = `ws_MOCK_${crypto.randomBytes(8).toString('hex')}`;
    started.set(providerRef, { at: now(), phone: String(phone) });
    return { providerRef, customerMessage: 'Pretend payment started. It will complete in a few seconds.' };
  }

  async function queryStatus(providerRef) {
    const s = started.get(providerRef);
    if (!s) return { state: 'pending', desc: 'Unknown reference' };
    if (now() - s.at < SUCCEED_AFTER_MS) return { state: 'pending', desc: 'Waiting for the customer' };
    return s.phone.endsWith('0000')
      ? { state: 'failed', desc: 'Request cancelled by user' }
      : { state: 'success', desc: 'The service request is processed successfully.' };
  }

  return { name: 'mock', startPayment, queryStatus };
}

module.exports = { create };

// =============================================================
// END OF FILE: backend/src/services/paymentProviders/mockProvider.js
// =============================================================
