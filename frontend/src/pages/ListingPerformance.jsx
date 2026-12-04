/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/pages/ListingPerformance.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   How one of the seller's own listings is doing, at
//   /seller/listings/:id/performance: days online, views, saves,
//   enquiries, offers, the two rates, promotion state and plain tips
//   for improving the listing. Numbers only; no buyer details.
//   Uses GET /api/vehicles/mine/:id/performance.
// =============================================================

import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { vehicleApi } from '../services/api';

function Stat({ label, value, hint }) {
  return (
    <div className="card p-5">
      <p className="text-xs font-semibold uppercase tracking-wider text-slate">{label}</p>
      <p className="mt-2 font-display text-2xl font-bold text-graphite-900">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate">{hint}</p>}
    </div>
  );
}

export default function ListingPerformance() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    vehicleApi
      .performance(id)
      .then((r) => { if (!cancelled) setData(r.data); })
      .catch((e) => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [id]);

  const m = data && data.metrics;

  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <Link to="/seller/listings" className="text-xs font-semibold uppercase tracking-wider text-zinc-500 hover:text-zinc-900">← My listings</Link>
      <h1 className="mt-2 text-3xl font-extrabold text-graphite-900">{data ? data.vehicle.label : 'Listing performance'}</h1>
      {data && <p className="mt-1 text-sm capitalize text-slate">Status: {data.vehicle.status}</p>}

      {error && <p className="notice notice-error mt-6" role="alert">{error}</p>}
      {loading && <p className="mt-8 text-sm text-slate">Loading…</p>}

      {m && (
        <>
          <section className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4" aria-label="Numbers">
            <Stat label="Days online" value={m.daysOnline} />
            <Stat label="Views" value={m.views.toLocaleString('en-KE')} hint={`${m.viewsPerDay} a day`} />
            <Stat label="Saved by" value={m.favorites} hint={`${m.savesPer100Views} per 100 views`} />
            <Stat label="Enquiries" value={m.enquiries} hint={`${m.enquiriesPer100Views} per 100 views`} />
            <Stat label="Offers" value={m.offers} />
            <Stat label="Photos" value={m.photos} />
            <Stat label="Promotion" value={m.promoted ? `${m.promotionDaysLeft} day${m.promotionDaysLeft === 1 ? '' : 's'} left` : 'Not promoted'} />
            <Stat label="Expires in" value={m.expiresInDays === null ? '—' : `${m.expiresInDays} day${m.expiresInDays === 1 ? '' : 's'}`} />
          </section>

          <section className="mt-8">
            <h2 className="text-lg font-bold text-graphite-900">How to improve it</h2>
            {data.tips.length === 0 ? (
              <p className="notice notice-success mt-3" role="status">This listing looks complete. Nothing to fix right now.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {data.tips.map((t) => (
                  <li key={t.code} className="card p-4 text-sm text-graphite-800">{t.text}</li>
                ))}
              </ul>
            )}
            <div className="mt-6 flex flex-wrap gap-3">
              <Link to={`/seller/listings/${id}/edit`} className="btn btn-outline">Edit listing</Link>
              <Link to="/seller/listings" className="btn btn-dark">Renew or promote</Link>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/ListingPerformance.jsx
// PROJECT: Rotavo Motors
// =============================================================
