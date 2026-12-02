/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/pages/AdminOffers.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Admin tool for price offers at /admin/offers. Filter by status, or
//   show only deals that need attention (accepted a week ago and still
//   only reserved). Open an offer to see its history, and cancel it with
//   a written reason (5 to 300 characters). Both people are told the
//   reason; cancelling an accepted deal puts the car back on sale.
//   Only display names are shown, never emails or phone numbers.
//   Uses GET /api/admin/offers and POST /api/admin/offers/:id/cancel.
// =============================================================

import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { adminApi } from '../services/api';
import { formatPrice } from '../utils/formatPrice';
import OfferStatus from '../components/OfferStatus';
import Pagination from '../components/Pagination';

const FILTERS = [
  ['all', 'All'],
  ['attention', 'Needs attention'],
  ['pending', 'Pending'],
  ['countered', 'Countered'],
  ['accepted', 'Accepted'],
  ['declined', 'Declined'],
  ['withdrawn', 'Withdrawn'],
  ['expired', 'Expired'],
];
const CANCELLABLE = ['pending', 'countered', 'accepted'];
const FLAG_TEXT = {
  stale_deal: 'Accepted over a week ago and the car is still reserved',
  vehicle_unavailable: 'The car is no longer on sale',
};
const ACTION_TEXT = { offer: 'made an offer', accept: 'accepted', decline: 'declined', counter: 'countered', withdraw: 'withdrew', expire: 'offer expired', admin_cancel: 'cancelled the offer' };

export default function AdminOffers() {
  const [params, setParams] = useSearchParams();
  const filter = FILTERS.some(([k]) => k === params.get('filter')) ? params.get('filter') : 'all';
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [openId, setOpenId] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const q = { page, limit: 20 };
      if (filter === 'attention') q.attention = 'true';
      else if (filter !== 'all') q.status = filter;
      const r = await adminApi.offers(q);
      setItems(r.data || []);
      setPages((r.pagination && r.pagination.pages) || 1);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [filter, page]);

  useEffect(() => { load(); }, [load]);

  function pick(k) {
    setPage(1);
    setOpenId(null);
    setParams(k === 'all' ? {} : { filter: k });
  }

  function toggle(id) {
    setOpenId((cur) => (cur === id ? null : id));
    setReason('');
    setError('');
    setNotice('');
  }

  async function cancel(offer) {
    const text = reason.trim();
    if (text.length < 5) { setError('Write a reason of at least 5 characters.'); return; }
    setBusy(true);
    setError('');
    try {
      const r = await adminApi.cancelOffer(offer._id, text);
      setNotice(r.releasedReservation ? 'Offer cancelled and the car is back on sale.' : 'Offer cancelled.');
      setOpenId(null);
      setReason('');
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <Link to="/admin" className="text-xs font-semibold uppercase tracking-wider text-zinc-500 hover:text-zinc-900">← Admin</Link>
      <h1 className="mt-2 text-3xl font-extrabold text-graphite-900">Offers</h1>
      <p className="mt-1 text-sm text-slate">Resolve stuck or disputed offers. Every cancellation is audited and both people are told the reason.</p>

      <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Filter offers">
        {FILTERS.map(([k, text]) => (
          <button key={k} type="button" onClick={() => pick(k)} aria-pressed={filter === k}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${filter === k ? 'border-graphite-900 bg-graphite-900 text-white' : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500'}`}>
            {text}
          </button>
        ))}
      </div>

      {notice && <p className="notice notice-success mt-6" role="status">{notice}</p>}
      {error && <p className="notice notice-error mt-6" role="alert">{error}</p>}
      {loading && <p className="mt-8 text-sm text-slate">Loading…</p>}
      {!loading && items.length === 0 && <p className="mt-8 text-sm text-slate">No offers here.</p>}

      <ul className="mt-6 space-y-4">
        {items.map((o) => {
          const open = openId === o._id;
          const price = o.agreedAmount || o.counterAmount || o.amount;
          return (
            <li key={o._id} className="card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-graphite-900">
                  {o.vehicle.status ? <Link to={`/vehicles/${o.vehicle._id}`} className="hover:underline">{o.vehicle.label}</Link> : o.vehicle.label}
                </p>
                <OfferStatus status={o.status} />
              </div>
              <p className="mt-1 text-sm text-graphite-700">
                {o.buyer.name || 'Deleted user'} <span className="text-slate">to</span> {o.seller.name || 'Deleted user'} ·{' '}
                <span className="font-semibold">{formatPrice(price, o.currency)}</span>
                <span className="text-slate"> (asking {formatPrice(o.listPrice, o.currency)})</span>
              </p>
              <p className="mt-1 text-xs text-slate">Made {new Date(o.createdAt).toLocaleDateString()}{o.vehicle.status ? ` · car is ${o.vehicle.status}` : ''}</p>

              {o.attention.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {o.attention.map((f) => <li key={f} className="text-xs font-semibold text-amber-800">⚠ {FLAG_TEXT[f] || f}</li>)}
                </ul>
              )}

              <button type="button" onClick={() => toggle(o._id)} aria-expanded={open}
                className="mt-3 text-xs font-semibold uppercase tracking-wider text-zinc-600 hover:text-zinc-900">
                {open ? 'Hide details' : 'Details'}
              </button>

              {open && (
                <div className="mt-3 border-t border-zinc-200 pt-3">
                  {o.message && <p className="whitespace-pre-wrap break-words text-sm text-graphite-700"><span className="font-semibold">Buyer note:</span> {o.message}</p>}
                  {o.counterMessage && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-graphite-700"><span className="font-semibold">Seller note:</span> {o.counterMessage}</p>}
                  <ol className="mt-3 space-y-1 text-xs text-slate">
                    {o.history.map((h, i) => (
                      <li key={i}>
                        {h.at ? new Date(h.at).toLocaleString() : ''} · <span className="font-semibold text-graphite-700">{h.by}</span> {ACTION_TEXT[h.action] || h.action}
                        {h.amount ? ` (${formatPrice(h.amount, o.currency)})` : ''}
                        {h.note ? ` — ${h.note}` : ''}
                      </li>
                    ))}
                  </ol>

                  {CANCELLABLE.includes(o.status) && (
                    <div className="mt-4">
                      <label className="label" htmlFor={`reason-${o._id}`}>Reason (both people will see it)</label>
                      <textarea id={`reason-${o._id}`} className="field" rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
                      <button type="button" disabled={busy} onClick={() => cancel(o)}
                        className="mt-2 text-xs font-semibold uppercase tracking-wider text-red-600 hover:text-red-700 disabled:opacity-50">
                        {busy ? 'Cancelling…' : o.status === 'accepted' ? 'Cancel deal and release the car' : 'Cancel offer'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {pages > 1 && <div className="mt-6"><Pagination page={page} pages={pages} onChange={setPage} /></div>}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/AdminOffers.jsx
// PROJECT: Rotavo Motors
// =============================================================
