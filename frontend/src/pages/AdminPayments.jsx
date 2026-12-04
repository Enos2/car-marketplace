/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/pages/AdminPayments.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Admin tool at /admin/payments: promotion payments, newest first.
//   "Needs attention" (the default) shows only the ones a person must act
//   on: money taken but the promotion did not start, or an amount that did
//   not match the price. After refunding in the M-Pesa portal, the admin
//   marks the payment refunded here (audited). Rotavo Motors never moves
//   money by itself. Only names and a masked phone number are shown.
//   Uses GET /api/admin/payments and PATCH /api/admin/payments/:id/refunded.
// =============================================================

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi } from '../services/api';
import Pagination from '../components/Pagination';

const STATUS_LABEL = {
  pending: 'Waiting',
  paid: 'Paid',
  failed: 'Failed',
  expired: 'Expired',
  review: 'Amount mismatch',
};

export default function AdminPayments() {
  const [attentionOnly, setAttentionOnly] = useState(true);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [attention, setAttention] = useState(0);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const q = { page, limit: 20 };
      if (attentionOnly) q.attention = 'true';
      const r = await adminApi.payments(q);
      setItems(r.data || []);
      setAttention(r.attention || 0);
      setPages((r.pagination && r.pagination.pages) || 1);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [page, attentionOnly]);

  useEffect(() => { load(); }, [load]);

  async function refunded(p) {
    const note = prompt('Refund reference or note (optional). Only mark this AFTER you have refunded the customer in the M-Pesa portal.', '');
    if (note === null) return;
    setBusyId(p._id);
    setError('');
    setNotice('');
    try {
      await adminApi.markRefunded(p._id, note);
      setNotice('Marked as refunded.');
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId(null);
    }
  }

  function pick(value) {
    setPage(1);
    setAttentionOnly(value);
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <Link to="/admin" className="text-xs font-semibold uppercase tracking-wider text-zinc-500 hover:text-zinc-900">← Admin</Link>
      <h1 className="mt-2 text-3xl font-extrabold text-graphite-900">Payments</h1>
      <p className="mt-1 text-sm text-slate">
        Promotion payments by M-Pesa. {attention > 0
          ? `${attention} need${attention === 1 ? 's' : ''} a person to act.`
          : 'Nothing needs your attention.'}
      </p>

      <div className="mt-5 flex gap-2" role="group" aria-label="Filter payments">
        {[[true, 'Needs attention'], [false, 'All payments']].map(([value, text]) => (
          <button
            key={text}
            type="button"
            aria-pressed={attentionOnly === value}
            onClick={() => pick(value)}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${
              attentionOnly === value ? 'border-graphite-900 bg-graphite-900 text-white' : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500'
            }`}
          >
            {text}
          </button>
        ))}
      </div>

      {notice && <p className="notice notice-success mt-6" role="status">{notice}</p>}
      {error && <p className="notice notice-error mt-6" role="alert">{error}</p>}
      {loading && <p className="mt-8 text-sm text-slate">Loading…</p>}
      {!loading && items.length === 0 && (
        <p className="mt-8 text-sm text-slate">{attentionOnly ? 'No payments need attention.' : 'No payments yet.'}</p>
      )}

      <ul className="mt-6 space-y-3">
        {items.map((p) => (
          <li key={p._id} className="card flex flex-wrap items-center justify-between gap-3 p-5">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-graphite-900">
                KES {Number(p.amountKes || 0).toLocaleString('en-KE')} · {p.vehicle.label || 'Listing'}
                <span className={`badge ml-2 ${p.needsAttention ? 'badge-promoted' : 'badge-used'}`}>
                  {p.refundedAt ? 'Refunded' : STATUS_LABEL[p.status] || p.status}
                </span>
              </p>
              <p className="mt-1 text-xs text-slate">
                {p.seller.name || 'Deleted user'} · {p.phoneMasked || 'no number'} · {new Date(p.createdAt).toLocaleString()}
                {p.receipt ? ` · receipt ${p.receipt}` : ''}
              </p>
              {p.activation === 'not_applied' && !p.refundedAt && (
                <p className="mt-1 text-xs font-semibold text-red-700">Money taken, promotion did not start. Refund needed.</p>
              )}
              {p.status === 'review' && !p.refundedAt && (
                <p className="mt-1 text-xs font-semibold text-red-700">{p.failureReason || 'Amount did not match.'}</p>
              )}
              {p.refundNote && <p className="mt-1 text-xs text-slate">Note: {p.refundNote}</p>}
            </div>
            {p.needsAttention && (
              <button
                type="button"
                disabled={busyId === p._id}
                onClick={() => refunded(p)}
                className="text-xs font-semibold uppercase tracking-wider text-emerald-700 hover:text-emerald-900 disabled:opacity-50"
              >
                {busyId === p._id ? 'Saving…' : 'Mark refunded'}
              </button>
            )}
          </li>
        ))}
      </ul>

      {pages > 1 && <div className="mt-6"><Pagination page={page} pages={pages} onChange={setPage} /></div>}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/AdminPayments.jsx
// PROJECT: Rotavo Motors
// =============================================================
