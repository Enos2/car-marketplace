/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/pages/SellerOffers.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Seller's offer inbox at /seller/offers. For each offer: the amount,
//   the buyer's message, how it compares with the asking price, and
//   Accept, Decline or Counter. Accepting reserves the car and declines
//   the car's other open offers (the server does this). A counter has to
//   sit above the buyer's offer and not above asking. Filter by status.
//   Uses GET /api/offers/received and POST /api/offers/:id/respond.
// =============================================================

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { offerApi } from '../services/api';
import { formatPrice } from '../utils/formatPrice';
import OfferStatus from '../components/OfferStatus';
import { toMinor, timeLeft } from '../utils/offerFormat';

const FILTERS = [['', 'All'], ['pending', 'Waiting'], ['countered', 'Countered'], ['accepted', 'Accepted'], ['declined', 'Declined'], ['expired', 'Expired']];

export default function SellerOffers() {
  const [status, setStatus] = useState('');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [counterFor, setCounterFor] = useState(null);
  const [counterAmount, setCounterAmount] = useState('');
  const [counterMsg, setCounterMsg] = useState('');
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await offerApi.received({ limit: 50, ...(status ? { status } : {}) });
      setItems(r.data || []);
    } catch (e) {
      setMsg({ kind: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => { load(); }, [load]);

  async function act(o, action, extra = {}) {
    setBusyId(o._id);
    setMsg(null);
    try {
      await offerApi.respond(o._id, { action, ...extra });
      setCounterFor(null);
      setCounterAmount('');
      setCounterMsg('');
      setMsg({ kind: 'success', text: { accept: 'Offer accepted. The car is now reserved.', decline: 'Offer declined.', counter: 'Counter offer sent. The buyer has 72 hours to reply.' }[action] });
      await load();
    } catch (e) {
      setMsg({ kind: 'error', text: e.message });
    } finally {
      setBusyId(null);
    }
  }

  function sendCounter(o) {
    const minor = toMinor(counterAmount);
    if (!minor) return setMsg({ kind: 'error', text: 'Enter the counter offer as a whole number, for example 4800000.' });
    if (minor <= o.amount) return setMsg({ kind: 'error', text: 'A counter offer must be higher than the buyer\'s offer.' });
    if (minor > o.listPrice) return setMsg({ kind: 'error', text: 'A counter offer cannot be higher than your asking price.' });
    act(o, 'counter', { amount: minor, message: counterMsg.trim() });
  }

  return (
    <div className="mx-auto max-w-4xl px-6 py-10">
      <Link to="/seller" className="text-xs font-semibold uppercase tracking-wider text-zinc-500 hover:text-zinc-900">← Dashboard</Link>
      <h1 className="mt-2 text-3xl font-extrabold text-graphite-900">Offers</h1>
      <p className="mt-2 text-sm text-slate">Price offers from buyers. Unanswered offers close after 72 hours.</p>

      <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Filter by status">
        {FILTERS.map(([value, text]) => (
          <button
            key={value || 'all'}
            type="button"
            onClick={() => setStatus(value)}
            aria-pressed={status === value}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${status === value ? 'border-graphite-900 bg-graphite-900 text-white' : 'border-zinc-300 text-zinc-700'}`}
          >
            {text}
          </button>
        ))}
      </div>

      {msg && <p className={`notice notice-${msg.kind} mt-6`} role={msg.kind === 'error' ? 'alert' : 'status'}>{msg.text}</p>}
      {loading && <div className="skeleton mt-8 h-40 w-full" role="status" aria-label="Loading" />}
      {!loading && items.length === 0 && <div className="card mt-8 p-10 text-center text-sm text-slate">No offers here yet.</div>}

      <ul className="mt-8 space-y-4">
        {items.map((o) => {
          const v = o.vehicle || {};
          const pct = o.listPrice ? Math.round((o.amount / o.listPrice) * 100) : null;
          return (
            <li key={o._id} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Link to={`/vehicles/${v._id}`} className="text-base font-bold text-graphite-900 hover:underline">
                    {[v.year, v.make, v.model].filter(Boolean).join(' ') || 'Listing'}
                  </Link>
                  <p className="mt-1 text-xs text-slate">From {o.buyer && o.buyer.name ? o.buyer.name : 'a buyer'} · Asking {formatPrice(o.listPrice, o.currency)}</p>
                </div>
                <OfferStatus status={o.status} />
              </div>
              <p className="mt-3 text-sm text-graphite-900">
                Offer: <strong>{formatPrice(o.amount, o.currency)}</strong>
                {pct !== null && <span className="ml-2 text-xs text-slate">{pct}% of asking</span>}
                {(o.status === 'pending' || o.status === 'countered') && <span className="ml-2 text-xs text-slate">{timeLeft(o.expiresAt)}</span>}
              </p>
              {o.message && <p className="mt-2 rounded-lg bg-ivory p-3 text-sm text-graphite-900">“{o.message}”</p>}
              {o.status === 'countered' && <p className="mt-2 text-sm text-slate">You countered at <strong>{formatPrice(o.counterAmount, o.currency)}</strong>. Waiting for the buyer.</p>}
              {o.status === 'accepted' && <p className="notice notice-success mt-3">Agreed at {formatPrice(o.agreedAmount, o.currency)}. The car is reserved; mark it sold from your listings once paid and handed over.</p>}

              {o.status === 'pending' && counterFor !== o._id && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" className="btn btn-primary !py-2" disabled={busyId === o._id} onClick={() => act(o, 'accept')}>Accept</button>
                  <button type="button" className="btn btn-outline !py-2" disabled={busyId === o._id} onClick={() => { setCounterFor(o._id); setMsg(null); }}>Counter</button>
                  <button type="button" className="btn btn-outline !py-2" disabled={busyId === o._id} onClick={() => act(o, 'decline')}>Decline</button>
                </div>
              )}
              {o.status === 'countered' && (
                <div className="mt-4">
                  <button type="button" className="btn btn-outline !py-2" disabled={busyId === o._id} onClick={() => act(o, 'decline')}>Take counter back</button>
                </div>
              )}
              {counterFor === o._id && (
                <div className="mt-4 rounded-lg border border-zinc-200 p-4">
                  <label className="label" htmlFor={`c-${o._id}`}>Your counter offer ({o.currency})</label>
                  <input id={`c-${o._id}`} className="field" inputMode="numeric" autoComplete="off" value={counterAmount} onChange={(e) => setCounterAmount(e.target.value)} />
                  <label className="label mt-3" htmlFor={`m-${o._id}`}>Message (optional)</label>
                  <textarea id={`m-${o._id}`} className="field" rows={2} maxLength={500} value={counterMsg} onChange={(e) => setCounterMsg(e.target.value)} />
                  <div className="mt-3 flex gap-2">
                    <button type="button" className="btn btn-primary !py-2" disabled={busyId === o._id} onClick={() => sendCounter(o)}>Send counter</button>
                    <button type="button" className="btn btn-outline !py-2" onClick={() => setCounterFor(null)}>Cancel</button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/SellerOffers.jsx
// PROJECT: Rotavo Motors
// =============================================================
