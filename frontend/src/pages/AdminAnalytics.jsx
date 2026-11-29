/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/pages/AdminAnalytics.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Site activity at /admin/analytics, from GET /api/admin/analytics.
//   Period selector (7, 30, 90 days). Shows daily bars for new users,
//   new listings, published listings and enquiries, listings by status,
//   top makes, how fast sellers answer enquiries, and how long listings
//   wait for moderation. All days are UTC. Bars are plain HTML (no
//   chart library); each bar has a text label so the numbers are
//   readable without seeing colour.
// =============================================================

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi } from '../services/api';

const PERIODS = [7, 30, 90];

function Bars({ title, series }) {
  const values = Array.isArray(series) ? series : [];
  const max = Math.max(1, ...values.map((v) => (typeof v === 'number' ? v : v.count || 0)));
  const nums = values.map((v) => (typeof v === 'number' ? v : v.count || 0));
  const total = nums.reduce((a, b) => a + b, 0);
  return (
    <section className="card p-5" aria-label={title}>
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-bold text-graphite-900">{title}</h2>
        <p className="text-sm text-slate">Total {total.toLocaleString('en-KE')}</p>
      </div>
      <div className="mt-4 flex h-24 items-end gap-px" role="img" aria-label={`${title}: ${total} in this period`}>
        {nums.map((n, i) => (
          <div key={i} className="flex-1 rounded-t bg-brand-500/80" style={{ height: `${Math.max(2, (n / max) * 100)}%` }} title={values[i] && values[i].day ? `${values[i].day}: ${n}` : `${n}`} />
        ))}
      </div>
    </section>
  );
}

function Fact({ label, value, hint }) {
  return (
    <div className="card p-5">
      <p className="text-xs font-semibold uppercase tracking-wider text-slate">{label}</p>
      <p className="mt-2 text-2xl font-extrabold text-graphite-900">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate">{hint}</p>}
    </div>
  );
}

const fmt = (v, suffix = '') => (v === null || v === undefined ? '—' : `${typeof v === 'number' ? v.toLocaleString('en-KE') : v}${suffix}`);

export default function AdminAnalytics() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    adminApi
      .analytics(days)
      .then((r) => { if (!cancelled) setData(r.data); })
      .catch((e) => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [days]);

  const statuses = data ? Object.entries(data.listingsByStatus || {}).sort((a, b) => b[1] - a[1]) : [];
  const maxMake = data ? Math.max(1, ...(data.topMakes || []).map((m) => m.live)) : 1;

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <Link to="/admin" className="text-xs font-semibold uppercase tracking-wider text-zinc-500 hover:text-zinc-900">← Admin</Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl font-extrabold text-graphite-900">Analytics</h1>
        <div className="flex gap-2" role="group" aria-label="Period">
          {PERIODS.map((p) => (
            <button key={p} type="button" onClick={() => setDays(p)} aria-pressed={days === p}
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${days === p ? 'border-graphite-900 bg-graphite-900 text-white' : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500'}`}>
              {p} days
            </button>
          ))}
        </div>
      </div>
      {data && <p className="mt-1 text-sm text-slate">{data.from} to {data.to} (UTC)</p>}

      {error && <p className="notice notice-error mt-6" role="alert">{error}</p>}
      {loading && <div className="skeleton mt-8 h-48 w-full" role="status" aria-label="Loading analytics" />}

      {data && !loading && (
        <>
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            <Bars title="New users" series={data.daily.newUsers} />
            <Bars title="New listings" series={data.daily.newListings} />
            <Bars title="Listings published" series={data.daily.publishedListings} />
            <Bars title="Enquiries" series={data.daily.enquiries} />
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Fact label="Enquiries answered" value={fmt(data.enquiryResponse.answeredPercent, '%')} hint={`${fmt(data.enquiryResponse.total)} enquiries in period`} />
            <Fact label="Median first reply" value={data.enquiryResponse.medianMinutes === null ? '—' : `${fmt(data.enquiryResponse.medianMinutes)} min`} hint={`${fmt(data.enquiryResponse.within24hPercent, '%')} within 24 hours`} />
            <Fact label="Waiting for review" value={fmt(data.moderation.waiting)} hint={data.moderation.oldestWaitingHours === null ? 'Queue is empty' : `Oldest waiting ${fmt(data.moderation.oldestWaitingHours)} h`} />
            <Fact label="Median time to publish" value={data.moderation.medianHoursToPublish === null ? '—' : `${fmt(data.moderation.medianHoursToPublish)} h`} />
          </div>

          <div className="mt-8 grid gap-4 md:grid-cols-2">
            <section className="card p-5" aria-label="Listings by status">
              <h2 className="text-sm font-bold text-graphite-900">Listings by status</h2>
              <dl className="mt-4 space-y-2 text-sm">
                {statuses.map(([s, n]) => (
                  <div key={s} className="flex justify-between"><dt className="capitalize text-slate">{s}</dt><dd className="font-semibold">{n.toLocaleString('en-KE')}</dd></div>
                ))}
              </dl>
            </section>
            <section className="card p-5" aria-label="Top makes">
              <h2 className="text-sm font-bold text-graphite-900">Top makes (live listings)</h2>
              <ul className="mt-4 space-y-2 text-sm">
                {(data.topMakes || []).map((m) => (
                  <li key={m.make}>
                    <div className="flex justify-between"><span>{m.make}</span><span className="font-semibold">{m.live}</span></div>
                    <div className="mt-1 h-1.5 rounded bg-ivory-200"><div className="h-1.5 rounded bg-brand-500/80" style={{ width: `${(m.live / maxMake) * 100}%` }} /></div>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </>
      )}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/AdminAnalytics.jsx
// PROJECT: Rotavo Motors
// =============================================================
