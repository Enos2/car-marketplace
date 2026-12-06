// =============================================================
// FILE: frontend/src/pages/AdminRevenue.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Admin report at /admin/revenue: promotion money for the last 7, 30
//   or 90 days. Shows received, refunded, net, number of payments, the
//   average payment, money still owed back (with a link to the payments
//   list) and a bar for each day. Days are Kenyan days. A "Download CSV"
//   button saves the same report as a spreadsheet file. Uses
//   GET /api/admin/revenue?days= and /revenue.csv?days=. The report holds
//   no personal data.
// =============================================================

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi } from '../services/api';

const RANGES = [7, 30, 90];
const kes = (n) => `KES ${Number(n || 0).toLocaleString('en-KE')}`;

export default function AdminRevenue() {
  const [days, setDays] = useState(30);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    adminApi.revenue(days)
      .then((r) => { if (!cancelled) { setReport(r.data); setError(''); } })
      .catch((e) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [days]);

  const download = () => {
    setDownloading(true);
    adminApi.revenueCsv(days)
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `rotavo-revenue-${days}d.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      })
      .catch((e) => setError(e.message))
      .finally(() => setDownloading(false));
  };

  const max = report ? Math.max(1, ...report.byDay.map((d) => d.amountKes)) : 1;

  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <Link to="/admin" className="text-xs font-semibold uppercase tracking-wider text-zinc-500 hover:text-zinc-900">← Admin</Link>
      <h1 className="mt-2 text-3xl font-extrabold text-zinc-900">Promotion revenue</h1>

      <div className="mt-6 flex gap-2" role="group" aria-label="Time range">
        {RANGES.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => { setReport(null); setDays(r); }}
            aria-pressed={days === r}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${
              days === r ? 'border-graphite-900 bg-graphite-900 text-white' : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500'
            }`}
          >
            Last {r} days
          </button>
        ))}
        <button type="button" onClick={download} disabled={downloading} className="ml-auto btn btn-outline">
          {downloading ? 'Preparing…' : 'Download CSV'}
        </button>
      </div>

      {error && <p className="notice notice-error mt-6" role="alert">{error}</p>}
      {!report && !error && <p className="mt-8 text-sm text-zinc-500">Loading…</p>}

      {report && (
        <>
          <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card label="Received" value={kes(report.gross)} />
            <Card label="Refunded" value={kes(report.refunded)} />
            <Card label="Net" value={kes(report.net)} strong />
            <Card label="Payments" value={`${report.count} · avg ${kes(report.averageKes)}`} />
          </div>

          {report.toRefund.count > 0 && (
            <Link to="/admin/payments" className="notice notice-warn mt-4 block" role="status">
              {report.toRefund.count} payment{report.toRefund.count === 1 ? '' : 's'} ({kes(report.toRefund.amountKes)}) still to be refunded. Open the payments list.
            </Link>
          )}
          {report.truncated && <p className="notice notice-info mt-4" role="status">Only the newest 5,000 payments are included.</p>}

          <section className="mt-8" aria-label="Daily revenue">
            <h2 className="text-lg font-bold text-zinc-900">Per day</h2>
            <ol className="mt-3 flex items-end gap-px h-40" aria-label="Bars, oldest day first">
              {report.byDay.map((d) => (
                <li key={d.date} className="flex-1 h-full flex items-end" title={`${d.date}: ${kes(d.amountKes)} (${d.count})`}>
                  <span
                    className="block w-full rounded-t bg-brand-500"
                    style={{ height: `${d.amountKes === 0 ? 2 : Math.max(4, Math.round((d.amountKes / max) * 100))}%`, opacity: d.amountKes === 0 ? 0.25 : 1 }}
                  />
                </li>
              ))}
            </ol>
            <div className="mt-1 flex justify-between text-xs text-zinc-500">
              <span>{report.byDay[0].date}</span>
              <span>{report.byDay[report.byDay.length - 1].date}</span>
            </div>
            <table className="sr-only">
              <caption>Revenue per day</caption>
              <thead><tr><th>Date</th><th>Amount</th><th>Payments</th></tr></thead>
              <tbody>
                {report.byDay.map((d) => <tr key={d.date}><td>{d.date}</td><td>{kes(d.amountKes)}</td><td>{d.count}</td></tr>)}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}

function Card({ label, value, strong }) {
  return (
    <div className={`rounded-xl border bg-white p-5 ${strong ? 'border-brand-500' : 'border-zinc-200'}`}>
      <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">{label}</p>
      <p className="mt-2 text-xl font-extrabold text-zinc-900">{value}</p>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/AdminRevenue.jsx
// PROJECT: Rotavo Motors
// PROJECT: Rotavo Motors
// =============================================================
