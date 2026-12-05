// =============================================================
// FILE: frontend/src/pages/SellerPayments.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   A seller's payment history at /seller/payments: each promotion payment
//   with the car, amount, our reference, the M-Pesa receipt and a plain
//   status (paid, waiting, failed, refunded, being checked). Uses
//   GET /api/payments/mine. Only the masked phone number is ever shown.
// =============================================================

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { paymentApi } from '../services/api';

function statusOf(p) {
  if (p.refunded) return { text: 'Refunded', cls: '' };
  if (p.status === 'paid' && p.activation === 'activated') return { text: 'Paid, promotion started', cls: 'badge-verified' };
  if (p.status === 'paid') return { text: 'Paid, refund due', cls: 'badge-featured' };
  if (p.status === 'pending') return { text: 'Waiting for payment', cls: '' };
  if (p.status === 'review') return { text: 'Being checked by our team', cls: 'badge-featured' };
  if (p.status === 'expired') return { text: 'Expired', cls: '' };
  return { text: 'Not completed', cls: '' };
}

export default function SellerPayments() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    paymentApi.mine()
      .then((r) => { if (!cancelled) setRows(r.data || []); })
      .catch((e) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="mx-auto max-w-4xl px-6 py-10">
      <Link to="/seller/listings" className="text-xs font-semibold uppercase tracking-wider text-zinc-500 hover:text-zinc-900">← My listings</Link>
      <h1 className="mt-2 text-3xl font-extrabold text-graphite-900">Payments</h1>
      <p className="mt-1 text-sm text-slate">Your promotion payments. Keep the reference if you need to contact us.</p>

      {error && <p className="notice notice-error mt-6" role="alert">{error}</p>}
      {!rows && !error && <p className="mt-8 text-sm text-slate">Loading…</p>}
      {rows && rows.length === 0 && <p className="card mt-6 p-6 text-sm text-slate">No payments yet.</p>}

      {rows && rows.length > 0 && (
        <ul className="mt-6 space-y-3">
          {rows.map((p) => {
            const s = statusOf(p);
            return (
              <li key={p._id} className="card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-graphite-900">{p.vehicleLabel || 'Listing removed'}</p>
                  <span className={`badge ${s.cls || "bg-zinc-100 text-graphite-800"} rounded-full px-2 py-0.5 text-xs font-semibold`}>{s.text}</span>
                </div>
                <p className="mt-1 text-sm text-graphite-800">KES {Number(p.amountKes).toLocaleString('en-KE')} · {new Date(p.paidAt || p.createdAt).toLocaleString('en-KE')}</p>
                <p className="mt-1 text-xs text-slate">
                  Reference {p.reference}{p.receipt ? ` · M-Pesa ${p.receipt}` : ''}{p.phoneMasked ? ` · ${p.phoneMasked}` : ''}
                </p>
                {p.failureReason && <p className="mt-1 text-xs text-slate">{p.failureReason}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/SellerPayments.jsx
// PROJECT: Rotavo Motors
// =============================================================
