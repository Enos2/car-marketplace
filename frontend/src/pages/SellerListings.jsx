/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/pages/SellerListings.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Table of the seller's own vehicles (all of them, paged), with a
//   status filter. Uses GET /api/vehicles/mine. A "Payments" link at the
//   top opens the seller's promotion payment history (/seller/payments).
//   Actions per listing:
//     Edit            always
//     Stats           opens the listing's performance page (views, saves, tips)
//     Submit          draft or rejected listings
//     Reserve / Back on sale / Mark sold   published or reserved
//     Renew           published listings (extends the expiry date)
//     Promote / Stop promoting   published listings: shown first in search for a
//                     few days, labelled "Promoted". Promote opens the promote page,
//                     which asks for an M-Pesa payment when promoting costs money.
//     Duplicate       starts a new draft from the listing (no photos, VIN or history),
//                     opened straight in the edit page
//     Delete
//   Dealer staff open this page with ?dealer=<owner id> to manage the dealer's
//   listings. Promote, stop promoting and Delete are owner-only, so they are
//   hidden in that view (the server enforces it too).
//   A sold listing cannot be put back on sale (the server enforces
//   this; the button is simply not shown).
// =============================================================

import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { vehicleApi, saleApi } from '../services/api';
import api from '../services/api';
import { formatPrice } from '../utils/formatPrice';
import Reveal from '../components/Reveal';
import Pagination from '../components/Pagination';

const STATUS_STYLE = {
  draft: 'bg-zinc-100 text-zinc-700',
  pending: 'bg-amber-100 text-amber-800',
  approved: 'bg-blue-100 text-blue-800',
  published: 'bg-emerald-100 text-emerald-800',
  reserved: 'bg-purple-100 text-purple-800',
  sold: 'bg-zinc-900 text-white',
  rejected: 'bg-red-100 text-red-800',
  expired: 'bg-orange-100 text-orange-800',
  removed: 'bg-zinc-100 text-zinc-500',
};

const FILTERS = ['', 'draft', 'pending', 'published', 'reserved', 'sold', 'rejected', 'expired'];

function daysLeft(iso) {
  if (!iso) return null;
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000);
}

export default function SellerListings() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const statusFilter = params.get('status') || '';
  const dealer = params.get('dealer') || '';
  const dealerQuery = dealer ? `?dealer=${encodeURIComponent(dealer)}` : '';

  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const q = { page, limit: 20 };
      if (statusFilter) q.status = statusFilter;
      if (dealer) q.dealer = dealer;
      const r = await vehicleApi.mine(q);
      setItems(r.data || []);
      setPages((r.pagination && r.pagination.pages) || 1);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, dealer]);

  useEffect(() => { load(); }, [load]);

  async function run(id, fn, okMessage) {
    setBusyId(id);
    setNotice('');
    setError(null);
    try {
      await fn();
      if (okMessage) setNotice(okMessage);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId(null);
    }
  }

  const submit = (id) => confirm('Submit this listing for review?') && run(id, () => api.post(`/vehicles/${id}/submit`), 'Sent for review.');
  const remove = (id) => confirm('Remove this listing?') && run(id, () => api.delete(`/vehicles/${id}`), 'Listing removed.');
  async function duplicate(id) {
    setBusyId(id);
    setNotice('');
    setError(null);
    try {
      const r = await api.post(`/vehicles/${id}/duplicate`);
      navigate(`/seller/listings/${r.data.data._id}/edit`);
    } catch (e) {
      setError(e.message);
      setBusyId(null);
    }
  }
  const reserve = (id) => run(id, () => saleApi.set(id, 'reserve'), 'Marked as reserved. It no longer appears in search.');
  const unreserve = (id) => run(id, () => saleApi.set(id, 'unreserve'), 'Back on sale.');
  const sold = (id) =>
    confirm('Mark this vehicle as sold? This cannot be undone, and people who saved it will be told.') &&
    run(id, () => saleApi.set(id, 'sold'), 'Marked as sold.');
  const renew = (id) => run(id, () => saleApi.renew(id), 'Listing renewed.');
  const stopPromo = (id) => run(id, () => saleApi.stopPromotion(id), 'Promotion stopped.');

  function pickFilter(value) {
    setPage(1);
    const next = {};
    if (value) next.status = value;
    if (dealer) next.dealer = dealer;
    setParams(next);
  }

  const linkBtn = 'text-xs font-semibold uppercase tracking-wider disabled:opacity-50';

  return (
    <div className="mx-auto max-w-7xl px-6 py-10">
      <Reveal>
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <Link to="/seller" className="text-xs font-semibold text-zinc-500 hover:text-zinc-900 uppercase tracking-wider">
              ← Dashboard
            </Link>
            <h1 className="mt-2 text-3xl font-extrabold text-zinc-900">My listings</h1>
          </div>
          <div className="flex items-center gap-5">
            {!dealer && <Link to="/seller/payments" className="text-sm font-semibold text-zinc-700 underline hover:text-zinc-900">Payments</Link>}
            <Link
              to={`/seller/listings/new${dealerQuery}`}
              className="rounded-full bg-brand-500 text-white px-6 py-3 text-sm font-semibold hover:bg-brand-hover transition-colors"
            >
              + New listing
            </Link>
          </div>
        </div>
      </Reveal>

      {dealer && (
        <p className="notice mt-6" role="status">
          You are managing a dealer's listings as a team member. Promoting and deleting stay with the owner.
        </p>
      )}

      <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Filter by status">
        {FILTERS.map((f) => (
          <button
            key={f || 'all'}
            type="button"
            onClick={() => pickFilter(f)}
            aria-pressed={statusFilter === f}
            className={`rounded-full border px-3 py-1 text-xs font-semibold capitalize ${
              statusFilter === f ? 'border-graphite-900 bg-graphite-900 text-white' : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500'
            }`}
          >
            {f || 'All'}
          </button>
        ))}
      </div>

      {notice && <p className="notice notice-success mt-6" role="status">{notice}</p>}
      {error && <p className="notice notice-error mt-6" role="alert">{error}</p>}
      {loading && <p className="mt-8 text-sm text-zinc-500">Loading…</p>}

      {!loading && items.length === 0 && (
        <div className="mt-8 rounded-lg border border-zinc-200 bg-white p-10 text-center">
          <p className="text-sm text-zinc-500">{statusFilter ? `No ${statusFilter} listings.` : 'You have no listings yet.'}</p>
          {!statusFilter && (
            <Link to="/seller/listings/new" className="mt-4 inline-block text-sm font-semibold text-brand-500 hover:text-brand-hover">
              Create your first listing →
            </Link>
          )}
        </div>
      )}

      {items.length > 0 && (
        <div className="mt-6 overflow-x-auto rounded-xl border border-zinc-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 text-zinc-500 text-xs uppercase tracking-wider">
              <tr>
                <th className="text-left font-semibold px-5 py-3">Vehicle</th>
                <th className="text-left font-semibold px-5 py-3">Price</th>
                <th className="text-left font-semibold px-5 py-3">Status</th>
                <th className="text-right font-semibold px-5 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((v) => {
                const left = v.status === 'published' ? daysLeft(v.expiresAt) : null;
                const busy = busyId === v._id;
                const promoLeft = v.status === 'published' ? daysLeft(v.promotedUntil) : null;
                const promoted = promoLeft !== null && promoLeft > 0;
                return (
                  <tr key={v._id} className="border-t border-zinc-100">
                    <td className="px-5 py-4">
                      <p className="font-medium text-zinc-900">{v.year} {v.make} {v.model}</p>
                      <p className="text-xs text-zinc-500">
                        {v.images?.length || 0} photo{(v.images?.length || 0) === 1 ? '' : 's'}
                        {left !== null && ` · expires in ${Math.max(left, 0)} day${left === 1 ? '' : 's'}`}
                      </p>
                      {promoted && <p className="mt-1 text-xs font-semibold text-graphite-800">Promoted · {promoLeft} day{promoLeft === 1 ? '' : 's'} left</p>}
                      {v.status === 'rejected' && v.moderation && v.moderation.reason && (
                        <p className="mt-1 text-xs text-red-700">Reason: {v.moderation.reason}</p>
                      )}
                    </td>
                    <td className="px-5 py-4 font-semibold text-zinc-900">{formatPrice(v.priceAmount, v.priceCurrency)}</td>
                    <td className="px-5 py-4">
                      <span className={`text-xs font-semibold uppercase tracking-wider rounded px-2 py-1 ${STATUS_STYLE[v.status] || 'bg-zinc-100 text-zinc-700'}`}>
                        {v.status}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                        <Link to={`/seller/listings/${v._id}/edit`} className={`${linkBtn} text-brand-500 hover:text-brand-hover`}>Edit</Link>
                        <button onClick={() => duplicate(v._id)} disabled={busy} className={`${linkBtn} text-zinc-700 hover:text-zinc-900`}>Duplicate</button>
                        {v.status !== 'draft' && (
                          <Link to={`/seller/listings/${v._id}/performance`} className={`${linkBtn} text-zinc-700 hover:text-zinc-900`}>Stats</Link>
                        )}
                        {(v.status === 'draft' || v.status === 'rejected') && (
                          <button onClick={() => submit(v._id)} disabled={busy} className={`${linkBtn} text-emerald-600 hover:text-emerald-700`}>Submit</button>
                        )}
                        {v.status === 'published' && (
                          <>
                            <button onClick={() => reserve(v._id)} disabled={busy} className={`${linkBtn} text-purple-700 hover:text-purple-900`}>Reserve</button>
                            <button onClick={() => renew(v._id)} disabled={busy} className={`${linkBtn} text-blue-700 hover:text-blue-900`}>Renew</button>
                            {dealer ? null : promoted ? (
                              <button onClick={() => stopPromo(v._id)} disabled={busy} className={`${linkBtn} text-zinc-700 hover:text-zinc-900`}>Stop promoting</button>
                            ) : (
                              <Link to={`/seller/listings/${v._id}/promote`} className={`${linkBtn} text-amber-700 hover:text-amber-900`}>Promote</Link>
                            )}
                          </>
                        )}
                        {v.status === 'reserved' && (
                          <button onClick={() => unreserve(v._id)} disabled={busy} className={`${linkBtn} text-purple-700 hover:text-purple-900`}>Back on sale</button>
                        )}
                        {(v.status === 'published' || v.status === 'reserved') && (
                          <button onClick={() => sold(v._id)} disabled={busy} className={`${linkBtn} text-zinc-900 hover:text-black`}>Mark sold</button>
                        )}
                        {!dealer && v.status !== 'sold' && (
                          <button onClick={() => remove(v._id)} disabled={busy} className={`${linkBtn} text-red-600 hover:text-red-700`}>Delete</button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && <div className="mt-6"><Pagination page={page} pages={pages} onChange={setPage} /></div>}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/SellerListings.jsx
// PROJECT: Rotavo Motors
// =============================================================