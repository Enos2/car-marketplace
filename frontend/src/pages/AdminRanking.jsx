// =============================================================
// FILE: frontend/src/pages/AdminRanking.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Admin tool at /admin/ranking to check the "Best match" ranking: how
//   many live listings sit in each 10-point score band, how many were never
//   scored, when scores were last refreshed, the top 10 listings, and a
//   look-up of one listing by id showing its full breakdown, including the
//   fraud-risk effects that sellers never see and a warning when the stored
//   score is out of date. Uses GET /api/admin/ranking and
//   /api/admin/ranking/:id. Counts and listing labels only.
// =============================================================

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi } from '../services/api';

const PART_LABELS = [
  ['quality', 'Listing quality (max 30)'],
  ['freshness', 'Freshness (max 25)'],
  ['engagement', 'Buyer interest (max 25)'],
  ['trust', 'Trust: verified and risk (max 20)'],
  ['featured', 'Featured bonus'],
  ['riskPenalty', 'High-risk penalty (subtracted)'],
];

export default function AdminRanking() {
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState('');
  const [lookupId, setLookupId] = useState('');
  const [detail, setDetail] = useState(null);
  const [lookupError, setLookupError] = useState('');

  useEffect(() => {
    let cancelled = false;
    adminApi.ranking()
      .then((r) => { if (!cancelled) setOverview(r.data); })
      .catch((e) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, []);

  const open = (id) => {
    setLookupError('');
    setDetail(null);
    adminApi.listingRanking(id)
      .then((r) => setDetail(r.data))
      .catch((e) => setLookupError(e.message));
  };

  const submit = (e) => {
    e.preventDefault();
    const id = lookupId.trim();
    if (id) open(id);
  };

  const max = overview ? Math.max(1, ...overview.bands.map((b) => b.count)) : 1;

  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <Link to="/admin" className="text-xs font-semibold uppercase tracking-wider text-zinc-500 hover:text-zinc-900">← Admin</Link>
      <h1 className="mt-2 text-3xl font-extrabold text-zinc-900">Best match ranking</h1>

      {error && <p className="notice notice-error mt-6" role="alert">{error}</p>}
      {!overview && !error && <p className="mt-8 text-sm text-zinc-500">Loading…</p>}

      {overview && (
        <>
          <p className="mt-2 text-sm text-zinc-600">
            {overview.live} live listing{overview.live === 1 ? '' : 's'}
            {overview.neverScored > 0 ? ` · ${overview.neverScored} not scored yet` : ''}
            {overview.lastScoredAt ? ` · last refresh ${new Date(overview.lastScoredAt).toLocaleString('en-KE')}` : ' · no refresh has run yet'}
          </p>

          <section className="mt-6" aria-label="Score bands">
            <h2 className="text-lg font-bold text-zinc-900">Spread of scores</h2>
            <ol className="mt-3 flex items-end gap-2 h-40" aria-label="Listings per score band">
              {overview.bands.map((b) => (
                <li key={b.from} className="flex-1 h-full flex flex-col justify-end items-center" title={`${b.from}-${b.to}: ${b.count}`}>
                  <span className="text-xs text-zinc-500">{b.count}</span>
                  <span
                    className="block w-full rounded-t bg-brand-500"
                    style={{ height: `${b.count === 0 ? 2 : Math.max(4, Math.round((b.count / max) * 100))}%`, opacity: b.count === 0 ? 0.25 : 1 }}
                  />
                </li>
              ))}
            </ol>
            <div className="mt-1 flex justify-between text-xs text-zinc-500"><span>0</span><span>Score</span><span>100</span></div>
          </section>

          <section className="mt-8" aria-label="Top listings">
            <h2 className="text-lg font-bold text-zinc-900">Top 10</h2>
            {overview.top.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-500">No live listings yet.</p>
            ) : (
              <ol className="mt-3 space-y-2">
                {overview.top.map((t) => (
                  <li key={t._id} className="card flex items-center justify-between gap-3 p-3 text-sm">
                    <span className="text-zinc-900">{t.label}{t.featured ? ' · featured' : ''}</span>
                    <span className="flex items-center gap-3">
                      <span className="font-semibold text-zinc-900">{t.score}</span>
                      <button type="button" onClick={() => { setLookupId(t._id); open(t._id); }} className="text-xs font-semibold text-brand-500 hover:text-brand-700">Why?</button>
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}

      <section className="mt-10" aria-label="Look up a listing">
        <h2 className="text-lg font-bold text-zinc-900">Look up a listing</h2>
        <form onSubmit={submit} className="mt-3 flex flex-col gap-3 sm:flex-row">
          <label className="sr-only" htmlFor="rank-id">Listing id</label>
          <input id="rank-id" className="field flex-1" value={lookupId} onChange={(e) => setLookupId(e.target.value)} placeholder="Listing id" maxLength={24} />
          <button type="submit" className="btn btn-dark">Explain score</button>
        </form>
        {lookupError && <p className="notice notice-error mt-3" role="alert">{lookupError}</p>}

        {detail && (
          <div className="card mt-4 p-5" aria-live="polite">
            <h3 className="font-bold text-zinc-900">{detail.vehicle.label} <span className="text-sm font-normal capitalize text-zinc-500">({detail.vehicle.status})</span></h3>
            <p className="mt-1 text-sm text-zinc-600">
              Stored score {detail.stored}; fresh calculation {detail.fresh}
              {detail.storedAt ? ` · stored ${new Date(detail.storedAt).toLocaleString('en-KE')}` : ' · never stored'}
              {detail.sellerVerified ? ' · verified seller' : ''}
            </p>
            {detail.stale && <p className="notice notice-warn mt-3" role="status">The stored score is more than 1 point away from a fresh calculation. It updates at the next 15-minute sweep.</p>}
            <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 text-sm">
              {PART_LABELS.map(([key, label]) => (
                <div key={key} className="flex justify-between border-b border-zinc-100 py-1">
                  <dt className="text-zinc-600">{label}</dt>
                  <dd className="font-semibold text-zinc-900">{detail.parts[key]}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-sm text-zinc-600">Fraud risk: {detail.risk.score} ({detail.risk.level}). Moderators only; never shown to sellers.</p>
          </div>
        )}
      </section>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/AdminRanking.jsx
// PROJECT: Rotavo Motors
// =============================================================
