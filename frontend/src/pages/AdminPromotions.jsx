/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/pages/AdminPromotions.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Admin tool at /admin/promotions: every promotion running now,
//   soonest-ending first, with the seller's display name, the car, the
//   days left, and whether it currently holds one of the top places in
//   search. A moderator can switch a promotion off; that is audited and
//   the seller is told. Only display names are shown, never emails.
//   Uses GET /api/admin/promotions and DELETE /api/vehicles/:id/promote.
// =============================================================

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi, saleApi } from '../services/api';
import { formatPrice } from '../utils/formatPrice';
import Pagination from '../components/Pagination';

export default function AdminPromotions() {
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [slots, setSlots] = useState(3);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const r = await adminApi.promotions({ page, limit: 20 });
      setItems(r.data || []);
      if (r.slots) setSlots(r.slots);
      setPages((r.pagination && r.pagination.pages) || 1);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => { load(); }, [load]);

  async function stop(p) {
    if (!confirm(`Switch off the promotion of ${p.label}? The seller will be told.`)) return;
    setBusyId(p._id);
    setError('');
    setNotice('');
    try {
      await saleApi.stopPromotion(p._id);
      setNotice('Promotion switched off.');
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <Link to="/admin" className="text-xs font-semibold uppercase tracking-wider text-zinc-500 hover:text-zinc-900">← Admin</Link>
      <h1 className="mt-2 text-3xl font-extrabold text-graphite-900">Promotions</h1>
      <p className="mt-1 text-sm text-slate">
        Listings promoted right now. The {slots} most recently promoted take the top places in search; the rest wait their turn.
        Switching one off is audited and the seller is told.
      </p>

      {notice && <p className="notice notice-success mt-6" role="status">{notice}</p>}
      {error && <p className="notice notice-error mt-6" role="alert">{error}</p>}
      {loading && <p className="mt-8 text-sm text-slate">Loading…</p>}
      {!loading && items.length === 0 && <p className="mt-8 text-sm text-slate">No promotions are running.</p>}

      <ul className="mt-6 space-y-3">
        {items.map((p) => (
          <li key={p._id} className="card p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-graphite-900">
                <Link to={`/vehicles/${p._id}`} className="hover:underline">{p.label}</Link>
                {p.inTopSlots && <span className="badge badge-promoted ml-2">In top places</span>}
              </p>
              <p className="mt-1 text-xs text-slate">
                {p.seller.name || 'Deleted user'} · {formatPrice(p.priceAmount, p.priceCurrency)} ·{' '}
                {p.daysLeft} day{p.daysLeft === 1 ? '' : 's'} left (ends {new Date(p.promotedUntil).toLocaleDateString()})
              </p>
            </div>
            <button type="button" disabled={busyId === p._id} onClick={() => stop(p)}
              className="text-xs font-semibold uppercase tracking-wider text-red-600 hover:text-red-700 disabled:opacity-50">
              {busyId === p._id ? 'Switching off…' : 'Switch off'}
            </button>
          </li>
        ))}
      </ul>

      {pages > 1 && <div className="mt-6"><Pagination page={page} pages={pages} onChange={setPage} /></div>}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/AdminPromotions.jsx
// PROJECT: Rotavo Motors
// =============================================================
