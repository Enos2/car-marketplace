// =============================================================
// FILE: frontend/src/pages/AdminDashboard.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Admin overview. Stats + links to queues (listings, users, reports,
//   verification, reviews, offers, promotions, payments, revenue, Best match
//   ranking, security, analytics, audit log). At the top, one line from the
//   security page: how many warnings need attention (numbers only; the text
//   of a warning is never copied here) and, when there are any, how many
//   accounts are locked out, linking to the filtered user list. If the
//   security numbers cannot be loaded the line is simply left out.
// =============================================================

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { adminApi } from '../services/api';
import { summariseWarnings } from '../utils/securitySummary';
import Reveal from '../components/Reveal';

export default function AdminDashboard() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [security, setSecurity] = useState(null);

  useEffect(() => {
    let cancelled = false;
    api
      .get('/admin/dashboard')
      .then((r) => { if (!cancelled) setStats(r.data.data); })
      .catch((e) => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    // The security line is a bonus: if it fails, the dashboard still works.
    adminApi
      .security()
      .then((r) => { if (!cancelled) setSecurity(summariseWarnings(r.data.warnings, r.data.lockedNow)); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="mx-auto max-w-7xl px-6 py-10">
      <Reveal>
        <h1 className="text-3xl font-extrabold text-zinc-900">Admin</h1>
        <p className="mt-1 text-sm text-zinc-500">
          Moderation, users, reports, and audit.
        </p>
      </Reveal>

      {error && (
        <div className="mt-8 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      {loading && <p className="mt-8 text-sm text-zinc-500">Loading…</p>}

      {security && (
        <div
          role="status"
          className={`mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 text-sm ${
            security.tone === 'warn'
              ? 'border-amber-300 bg-amber-50 text-amber-900'
              : security.tone === 'info'
                ? 'border-sky-200 bg-sky-50 text-sky-900'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          <span>
            <strong>Security:</strong> {security.text}.
            {security.locked > 0 && (
              <>
                {' '}
                <Link to="/admin/users?locked=1" className="underline">
                  {security.locked} {security.locked === 1 ? 'account is' : 'accounts are'} locked out
                </Link>.
              </>
            )}
          </span>
          <Link to="/admin/security" className="font-semibold underline">Open security page</Link>
        </div>
      )}

      {stats && (
        <>
          <div className="mt-8 grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Stat label="Pending review" value={stats.pending} href="/admin/listings?status=pending" accent />
            <Stat label="Published" value={stats.published} href="/admin/listings?status=published" />
            <Stat label="Sold" value={stats.sold} href="/admin/listings?status=sold" />
            <Stat label="Featured" value={stats.featured} href="/admin/listings?featured=true" />
            <Stat label="Active users" value={stats.users} href="/admin/users" />
            <Stat label="Open reports" value={stats.openReports} href="/admin/reports" accent={stats.openReports > 0} />
            <Stat label="New enquiries" value={stats.newInquiries} />
          </div>

          <div className="mt-10 grid md:grid-cols-4 gap-4">
            <Tile to="/admin/listings" title="Listings" desc="Moderate, approve, reject, feature" />
            <Tile to="/admin/viewings" title="Viewings" desc="Receipt review tracking" />
            <Tile to="/admin/users" title="Users" desc="Suspend, restrict, verify" />
            <Tile to="/admin/reports" title="Reports" desc="Buyer-submitted flags" />
            <Tile to="/admin/verifications" title="Seller verification" desc="Check details, approve or reject" />
            <Tile to="/admin/reviews" title="Reviews" desc="Hide or restore seller reviews" />
            <Tile to="/admin/offers" title="Offers" desc="Resolve stuck or disputed offers" />
            <Tile to="/admin/promotions" title="Promotions" desc="See and switch off promoted listings" />
            <Tile to="/admin/payments" title="Payments" desc="Promotion payments and refunds to do" />
            <Tile to="/admin/revenue" title="Revenue" desc="Promotion money received, refunded, per day" />
            <Tile to="/admin/ranking" title="Best match" desc="Score spread, top listings, why a car ranks where it does" />
            <Tile to="/admin/analytics" title="Analytics" desc="Signups, listings, response times" />
            <Tile to="/admin/security" title="Security" desc="Failed sign-ins, lockouts, warnings" />
            <Tile to="/admin/audit-logs" title="Audit log" desc="Every privileged action" />
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, href, accent }) {
  const inner = (
    <div className={`rounded-xl border bg-white p-5 transition-colors hover:border-zinc-400 ${
      accent ? 'border-brand-500' : 'border-zinc-200'
    }`}>
      <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">{label}</p>
      <p className={`mt-2 text-2xl font-extrabold ${accent ? 'text-brand-500' : 'text-zinc-900'}`}>
        {typeof value === 'number' ? value.toLocaleString('en-KE') : value}
      </p>
    </div>
  );
  return href ? <Link to={href}>{inner}</Link> : inner;
}

function Tile({ to, title, desc }) {
  return (
    <Link to={to} className="rounded-xl border border-zinc-200 bg-white p-5 hover:border-brand-500 transition-colors">
      <p className="font-bold text-zinc-900">{title}</p>
      <p className="mt-1 text-sm text-zinc-500">{desc}</p>
    </Link>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/AdminDashboard.jsx
// PROJECT: Rotavo Motors
// =============================================================