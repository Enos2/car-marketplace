// =============================================================
// FILE: backend/src/services/paymentProviders/mpesaProvider.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Safaricom Daraja "Lipa na M-Pesa Online" (STK push) adapter.
//
//     startPayment({ phone, amountKes, reference, description, callbackUrl })
//         asks the customer's phone to approve the payment.
//         -> { providerRef (CheckoutRequestID), customerMessage }
//     queryStatus(providerRef)
//         asks Safaricom what happened to a request.
//         -> { state: 'success' | 'failed' | 'pending', desc }
//
//   Safaricom does not sign its callbacks, so Rotavo Motors never trusts a
//   callback alone: the callback URL carries a secret token, the amount is
//   compared, and the result is confirmed with queryStatus() before a
//   promotion starts (see paymentService.js).
//
//   Uses the built-in fetch (Node 20+) with a timeout on every call.
//   Secrets and the Authorization header are never logged.
// =============================================================

'use strict';

const ApiError = require('../../utils/ApiError');
const logger = require('../../utils/logger');

const HOSTS = {
  sandbox: 'https://sandbox.safaricom.co.ke',
  production: 'https://api.safaricom.co.ke',
};
const TIMEOUT_MS = 15000;

/** YYYYMMDDHHmmss in Nairobi time (UTC+3), the format Daraja expects. */
function timestamp(now = new Date()) {
  const d = new Date(now.getTime() + 3 * 3600000);
  const p = (n, l = 2) => String(n).padStart(l, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
}

function password(shortcode, passkey, ts) {
  return Buffer.from(`${shortcode}${passkey}${ts}`).toString('base64');
}

/** Maps a Daraja query answer to one of three states. */
function mapQueryAnswer(httpOk, body) {
  const b = body && typeof body === 'object' ? body : {};
  if (b.errorCode === '500.001.1001' || /being processed/i.test(String(b.errorMessage || ''))) {
    return { state: 'pending', desc: 'Waiting for the customer' };
  }
  if (httpOk && b.ResultCode !== undefined && b.ResultCode !== null) {
    const code = String(b.ResultCode);
    if (code === '0') return { state: 'success', desc: String(b.ResultDesc || '') };
    return { state: 'failed', desc: String(b.ResultDesc || `code ${code}`).slice(0, 200) };
  }
  return { state: 'pending', desc: 'No clear answer yet' };
}

function create(cfg) {
  const base = HOSTS[cfg.env === 'production' ? 'production' : 'sandbox'];
  let cached = null; // { token, expiresAt }

  async function call(path, { method = 'GET', headers = {}, body } = {}) {
    let res;
    try {
      res = await fetch(`${base}${path}`, {
        method,
        headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      logger.error('M-Pesa request failed', { path, reason: err && err.name });
      throw new ApiError(502, 'Could not reach M-Pesa. Please try again.').withCode('PROVIDER_UNREACHABLE');
    }
    let json = null;
    try { json = await res.json(); } catch { json = null; }
    return { ok: res.ok, status: res.status, json };
  }

  async function accessToken() {
    if (cached && cached.expiresAt > Date.now() + 30000) return cached.token;
    const basic = Buffer.from(`${cfg.consumerKey}:${cfg.consumerSecret}`).toString('base64');
    const r = await call('/oauth/v1/generate?grant_type=client_credentials', { headers: { Authorization: `Basic ${basic}` } });
    if (!r.ok || !r.json || !r.json.access_token) {
      logger.error('M-Pesa sign-in failed', { status: r.status });
      throw new ApiError(502, 'Payments are temporarily unavailable.').withCode('PROVIDER_AUTH');
    }
    cached = { token: r.json.access_token, expiresAt: Date.now() + (Number(r.json.expires_in) || 3000) * 1000 };
    return cached.token;
  }

  async function startPayment({ phone, amountKes, reference, description, callbackUrl }) {
    const token = await accessToken();
    const ts = timestamp();
    const r = await call('/mpesa/stkpush/v1/processrequest', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: {
        BusinessShortCode: cfg.shortcode,
        Password: password(cfg.shortcode, cfg.passkey, ts),
        Timestamp: ts,
        TransactionType: 'CustomerPayBillOnline',
        Amount: amountKes,
        PartyA: phone,
        PartyB: cfg.shortcode,
        PhoneNumber: phone,
        CallBackURL: callbackUrl,
        AccountReference: String(reference).slice(0, 12),
        TransactionDesc: String(description).slice(0, 13),
      },
    });
    if (!r.ok || !r.json || String(r.json.ResponseCode) !== '0' || !r.json.CheckoutRequestID) {
      logger.error('M-Pesa refused the payment request', { status: r.status, code: r.json && r.json.errorCode });
      throw new ApiError(502, 'M-Pesa did not accept the request. Check the phone number and try again.').withCode('PROVIDER_REFUSED');
    }
    return { providerRef: String(r.json.CheckoutRequestID), customerMessage: String(r.json.CustomerMessage || 'Check your phone to approve the payment.') };
  }

  async function queryStatus(providerRef) {
    const token = await accessToken();
    const ts = timestamp();
    const r = await call('/mpesa/stkpushquery/v1/query', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: {
        BusinessShortCode: cfg.shortcode,
        Password: password(cfg.shortcode, cfg.passkey, ts),
        Timestamp: ts,
        CheckoutRequestID: providerRef,
      },
    });
    return mapQueryAnswer(r.ok, r.json);
  }

  return { name: 'mpesa', startPayment, queryStatus };
}

module.exports = { create, _internal: { timestamp, password, mapQueryAnswer } };

// =============================================================
// END OF FILE: backend/src/services/paymentProviders/mpesaProvider.js
// =============================================================
