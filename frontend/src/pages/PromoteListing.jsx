// =============================================================
// FILE: frontend/src/pages/PromoteListing.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Promote one listing, at /seller/listings/:id/promote.
//
//   Free promotions (price 0, or an administrator): one confirmation button.
//   Paid promotions: the seller types their Safaricom number, an M-Pesa
//   prompt appears on that phone, and this page waits for the result
//   (asking the server every 3 seconds, for up to 3 minutes). It then shows
//   one of: live, paid but not started (will be refunded), declined,
//   timed out, or needs a look by a person.
//
//   The page never sees card or PIN details: the PIN is typed on the
//   phone. The server keeps only a masked number.
//   Uses GET /api/payments/config, POST /api/payments/promotions/:id,
//   GET /api/payments/:id, and POST /api/vehicles/:id/promote (free case).
// =============================================================

import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { paymentApi, saleApi, vehicleApi } from '../services/api';

const POLL_MS = 3000;
const GIVE_UP_MS = 3 * 60 * 1000;

export default function PromoteListing() {
  const { id } = useParams();
  const [config, setConfig] = useState(null);
  const [label, setLabel] = useState('');
  const [phone, setPhone] = useState('');
  const [payment, setPayment] = useState(null);
  const [freeDone, setFreeDone] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [hint, setHint] = useState('');
  const [waitedOut, setWaitedOut] = useState(false);
  const startedAt = useRef(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([paymentApi.config(), vehicleApi.getMine(id)])
      .then(([c, v]) => {
        if (cancelled) return;
        setConfig(c.data);
        const car = v.data || v;
        setLabel([car.year, car.make, car.model].filter(Boolean).join(' '));
      })
      .catch((e) => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [id]);

  // Wait for the phone: ask the server until the payment is no longer pending.
  const pendingId = payment && payment.status === 'pending' ? payment._id : null;
  useEffect(() => {
    if (!pendingId) return undefined;
    let cancelled = false;
    let timer;
    async function tick() {
      if (Date.now() - startedAt.current > GIVE_UP_MS) {
        setWaitedOut(true);
        return;
      }
      try {
        const r = await paymentApi.get(pendingId);
        if (cancelled) return;
        setPayment(r.data);
        if (r.data.status !== 'pending') return;
      } catch (e) {
        if (cancelled) return;
        setError(e.message);
      }
      timer = setTimeout(tick, POLL_MS);
    }
    timer = setTimeout(tick, POLL_MS);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [pendingId]);

  async function startPaid(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setWaitedOut(false);
    try {
      const r = await paymentApi.startPromotion(id, phone);
      startedAt.current = Date.now();
      setHint(r.message || 'Check your phone and enter your M-Pesa PIN.');
      setPayment(r.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function startFree() {
    setBusy(true);
    setError('');
    try {
      await saleApi.promote(id);
      setFreeDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function tryAgain() {
    setPayment(null);
    setWaitedOut(false);
    setError('');
  }

  const price = config ? Number(config.priceKes).toLocaleString('en-KE') : '';

  return (
    <div className="mx-auto max-w-xl px-6 py-10">
      <Link to="/seller/listings" className="text-xs font-semibold uppercase tracking-wider text-zinc-500 hover:text-zinc-900">← My listings</Link>
      <h1 className="mt-2 text-3xl font-extrabold text-graphite-900">Promote this listing</h1>
      {label && <p className="mt-1 text-sm text-slate">{label}</p>}

      {loading && <p className="mt-8 text-sm text-slate">Loading…</p>}
      {error && <p className="notice notice-error mt-6" role="alert">{error}</p>}

      {config && !payment && !freeDone && (
        <div className="card mt-6 p-6">
          <p className="text-sm text-graphite-800">
            A promoted listing shows first in search for <strong>{config.days} days</strong> with a “Promoted” label.
            You can promote up to {config.maxActive} listings at a time.
          </p>

          {!config.required && (
            <button type="button" className="btn btn-primary mt-6" disabled={busy} onClick={startFree}>
              {busy ? 'Promoting…' : `Promote for ${config.days} days`}
            </button>
          )}

          {config.required && !config.enabled && (
            <p className="notice notice-warn mt-6" role="status">Paid promotions are not available right now. Please try again later.</p>
          )}

          {config.required && config.enabled && (
            <form onSubmit={startPaid} className="mt-6">
              <p className="text-sm font-semibold text-graphite-900">Price: KES {price}</p>
              <label htmlFor="phone" className="label mt-4 block">M-Pesa phone number</label>
              <input
                id="phone"
                className="field"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="0712 345 678"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
              <p className="field-hint">You will get a prompt on this phone. Enter your M-Pesa PIN there; we never see it.</p>
              <button type="submit" className="btn btn-primary mt-5" disabled={busy || phone.trim().length < 9}>
                {busy ? 'Sending request…' : `Pay KES ${price} with M-Pesa`}
              </button>
            </form>
          )}
        </div>
      )}

      {freeDone && (
        <div className="card mt-6 p-6">
          <p className="notice notice-success" role="status">Promoted. It now shows first in search.</p>
          <Link to="/seller/listings" className="btn btn-outline mt-5">Back to my listings</Link>
        </div>
      )}

      {payment && (
        <div className="card mt-6 p-6" aria-live="polite">
          {payment.status === 'pending' && !waitedOut && (
            <>
              <p className="text-sm font-semibold text-graphite-900">Waiting for your payment…</p>
              <p className="mt-2 text-sm text-slate">{hint}</p>
              <p className="mt-1 text-xs text-slate">Phone {payment.phoneMasked} · KES {Number(payment.amountKes).toLocaleString('en-KE')}</p>
              <div className="skeleton mt-4 h-2 w-40" aria-hidden="true" />
            </>
          )}

          {payment.status === 'pending' && waitedOut && (
            <>
              <p className="notice notice-info" role="status">
                We have not heard back yet. If you approved the payment, your promotion will start by itself within a few minutes.
              </p>
              <Link to="/seller/listings" className="btn btn-outline mt-5">Back to my listings</Link>
            </>
          )}

          {payment.status === 'paid' && payment.activation === 'activated' && (
            <>
              <p className="notice notice-success" role="status">Payment received. Your listing is now promoted.</p>
              {payment.receipt && <p className="mt-3 text-xs text-slate">M-Pesa receipt: {payment.receipt}</p>}
              <Link to="/seller/listings" className="btn btn-outline mt-5">Back to my listings</Link>
            </>
          )}

          {payment.status === 'paid' && payment.activation !== 'activated' && (
            <>
              <p className={`notice ${payment.activation === 'not_applied' ? 'notice-warn' : 'notice-info'}`} role="status">
                {payment.activation === 'not_applied'
                  ? 'We received your payment but could not start the promotion (the listing may have changed). It will be refunded.'
                  : 'Payment received. Starting your promotion…'}
              </p>
              {payment.receipt && <p className="mt-3 text-xs text-slate">M-Pesa receipt: {payment.receipt}</p>}
              <Link to="/seller/listings" className="btn btn-outline mt-5">Back to my listings</Link>
            </>
          )}

          {payment.status === 'failed' && (
            <>
              <p className="notice notice-error" role="alert">{payment.failureReason || 'The payment was not completed.'} You have not been charged.</p>
              <button type="button" className="btn btn-primary mt-5" onClick={tryAgain}>Try again</button>
            </>
          )}

          {payment.status === 'expired' && (
            <>
              <p className="notice notice-info" role="status">The request timed out. If money left your account, it will be sorted out automatically.</p>
              <button type="button" className="btn btn-primary mt-5" onClick={tryAgain}>Try again</button>
            </>
          )}

          {payment.status === 'review' && (
            <>
              <p className="notice notice-warn" role="status">
                We received a payment that does not match the price. A person will look at it and contact you.
                {payment.receipt ? ` Receipt: ${payment.receipt}.` : ''}
              </p>
              <Link to="/seller/listings" className="btn btn-outline mt-5">Back to my listings</Link>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/PromoteListing.jsx
// PROJECT: Rotavo Motors
// =============================================================
