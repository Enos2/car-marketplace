/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/pages/MyOffers.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Buyer's list of price offers at /offers: status, the seller's
//   counter offer if there is one, and buttons to accept a counter or
//   withdraw an open offer. Uses GET /api/offers/mine and
//   POST /api/offers/:id/respond.
// =============================================================

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { offerApi } from '../services/api';
import { formatPrice } from '../utils/formatPrice';
import OfferStatus from '../components/OfferStatus';
import { timeLeft } from '../utils/offerFormat';

export default function MyOffers() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    try {
      const r = await offerApi.mine({ limit: 50 });
      setItems(r.data || []);
    } catch (e) {
      setMsg({ kind: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function act(id, action) {
    setBusyId(id);
    setMsg(null);
    try {
      const r = await offerApi.respond(id, { action });
      setItems((list) => list.map((o) => (o._id === id ? { ...o, ...r.data, vehicle: o.vehicle } : o)));
      setMsg({ kind: 'success', text: action === 'accept' ? 'Agreed. The car is reserved for you. Message the seller to arrange the next step.' : 'Offer withdrawn.' });
    } catch (e) {
      setMsg({ kind: 'error', text: e.message });
      load();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-6 py-10">
      <p className="eyebrow eyebrow-dark">Buying</p>
      <h1 className="mt-1 text-3xl font-extrabold text-graphite-900">My offers</h1>
      <p className="mt-2 text-sm text-slate">Sellers have 72 hours to reply to an offer. Make new offers from a car's page.</p>

      {msg && <p className={`notice notice-${msg.kind} mt-6`} role={msg.kind === 'error' ? 'alert' : 'status'}>{msg.text}</p>}
      {loading && <div className="skeleton mt-8 h-40 w-full" role="status" aria-label="Loading" />}
      {!loading && items.length === 0 && (
        <div className="card mt-8 p-10 text-center text-sm text-slate">
          You have not made any offers yet. <Link to="/vehicles" className="font-semibold text-brand-500">Browse cars</Link>
        </div>
      )}

      <ul className="mt-8 space-y-4">
        {items.map((o) => {
          const v = o.vehicle || {};
          const open = o.status === 'pending' || o.status === 'countered';
          return (
            <li key={o._id} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Link to={`/vehicles/${v._id}`} className="text-base font-bold text-graphite-900 hover:underline">
                    {[v.year, v.make, v.model].filter(Boolean).join(' ') || 'Listing'}
                  </Link>
                  <p className="mt-1 text-xs text-slate">
                    Seller: {o.seller && o.seller.name ? o.seller.name : 'Seller'} · Asking {formatPrice(o.listPrice, o.currency)}
                  </p>
                </div>
                <OfferStatus status={o.status} />
              </div>
              <p className="mt-3 text-sm text-graphite-900">
                Your offer: <strong>{formatPrice(o.amount, o.currency)}</strong>
                {open && <span className="ml-2 text-xs text-slate">{timeLeft(o.expiresAt)}</span>}
              </p>
              {o.status === 'countered' && (
                <p className="notice notice-info mt-3">
                  Counter offer: <strong>{formatPrice(o.counterAmount, o.currency)}</strong>
                  {o.counterMessage ? ` — “${o.counterMessage}”` : ''}
                </p>
              )}
              {o.status === 'accepted' && (
                <p className="notice notice-success mt-3">
                  Agreed at <strong>{formatPrice(o.agreedAmount, o.currency)}</strong>. <Link to="/messages" className="font-semibold underline">Message the seller</Link> to arrange payment and handover.
                  Never pay before you have seen the car and the paperwork.
                </p>
              )}
              {open && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {o.status === 'countered' && (
                    <button type="button" className="btn btn-primary !py-2" disabled={busyId === o._id} onClick={() => act(o._id, 'accept')}>
                      Accept counter
                    </button>
                  )}
                  <button type="button" className="btn btn-outline !py-2" disabled={busyId === o._id} onClick={() => act(o._id, 'withdraw')}>
                    Withdraw
                  </button>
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
// END OF FILE: frontend/src/pages/MyOffers.jsx
// PROJECT: Rotavo Motors
// =============================================================
