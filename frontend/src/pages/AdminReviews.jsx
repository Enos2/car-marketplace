/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/pages/AdminReviews.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Admin moderation of seller reviews at /admin/reviews.
//   Tabs: published, removed. An admin can hide a review (remove) or
//   put it back (restore); both need a written reason (5+ characters),
//   which is saved with the review and in the audit log.
//   Uses GET /api/admin/reviews and PATCH /api/admin/reviews/:id.
// =============================================================

import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { adminApi } from '../services/api';
import Pagination from '../components/Pagination';

const TABS = ['published', 'removed'];

function Stars({ n }) {
  return <span aria-label={`${n} out of 5`} className="text-amber-500">{'★'.repeat(n)}<span className="text-zinc-300">{'★'.repeat(5 - n)}</span></span>;
}

export default function AdminReviews() {
  const [params, setParams] = useSearchParams();
  const status = TABS.includes(params.get('status')) ? params.get('status') : 'published';
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const r = await adminApi.reviews({ status, page, limit: 20 });
      setItems(r.data || []);
      setPages((r.pagination && r.pagination.pages) || 1);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [status, page]);

  useEffect(() => { load(); }, [load]);

  async function act(review, action) {
    const reason = window.prompt(`Reason to ${action} this review (at least 5 characters, saved in the audit log):`) || '';
    if (reason.trim().length < 5) {
      if (reason) setError('A reason of at least 5 characters is required.');
      return;
    }
    setBusyId(review.id);
    setError('');
    setNotice('');
    try {
      await adminApi.moderateReview(review.id, action, reason.trim());
      setNotice(action === 'remove' ? 'Review hidden.' : 'Review restored.');
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId(null);
    }
  }

  function pick(t) {
    setPage(1);
    setParams({ status: t });
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <Link to="/admin" className="text-xs font-semibold uppercase tracking-wider text-zinc-500 hover:text-zinc-900">← Admin</Link>
      <h1 className="mt-2 text-3xl font-extrabold text-graphite-900">Seller reviews</h1>

      <div className="mt-6 flex gap-2" role="group" aria-label="Filter by status">
        {TABS.map((t) => (
          <button key={t} type="button" onClick={() => pick(t)} aria-pressed={status === t}
            className={`rounded-full border px-3 py-1 text-xs font-semibold capitalize ${status === t ? 'border-graphite-900 bg-graphite-900 text-white' : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500'}`}>
            {t}
          </button>
        ))}
      </div>

      {notice && <p className="notice notice-success mt-6" role="status">{notice}</p>}
      {error && <p className="notice notice-error mt-6" role="alert">{error}</p>}
      {loading && <p className="mt-8 text-sm text-slate">Loading…</p>}
      {!loading && items.length === 0 && <p className="mt-8 text-sm text-slate">No {status} reviews.</p>}

      <ul className="mt-6 space-y-4">
        {items.map((r) => (
          <li key={r.id} className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm"><Stars n={r.rating} /> <span className="ml-2 font-semibold text-graphite-900">{r.buyer ? r.buyer.name : 'Deleted user'}</span> <span className="text-slate">about</span> <span className="font-semibold text-graphite-900">{r.seller ? r.seller.name : 'Deleted user'}</span></p>
              <p className="text-xs text-slate">{new Date(r.createdAt).toLocaleDateString()} · verified by {r.verifiedBy}</p>
            </div>
            {r.comment && <p className="mt-3 whitespace-pre-wrap break-words text-sm text-graphite-700">{r.comment}</p>}
            {r.sellerReply && <p className="mt-2 rounded bg-ivory px-3 py-2 text-sm text-graphite-700"><span className="font-semibold">Seller reply:</span> {r.sellerReply}</p>}
            {r.status === 'removed' && r.removalReason && <p className="mt-2 text-xs text-danger">Removed: {r.removalReason}</p>}
            <div className="mt-3">
              {r.status === 'published' ? (
                <button type="button" disabled={busyId === r.id} onClick={() => act(r, 'remove')} className="text-xs font-semibold uppercase tracking-wider text-red-600 hover:text-red-700 disabled:opacity-50">Hide review</button>
              ) : (
                <button type="button" disabled={busyId === r.id} onClick={() => act(r, 'restore')} className="text-xs font-semibold uppercase tracking-wider text-emerald-700 hover:text-emerald-800 disabled:opacity-50">Restore review</button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {pages > 1 && <div className="mt-6"><Pagination page={page} pages={pages} onChange={setPage} /></div>}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/AdminReviews.jsx
// PROJECT: Rotavo Motors
// =============================================================
