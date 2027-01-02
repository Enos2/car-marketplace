/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/pages/AdminSecurity.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Admin security overview at /admin/security. Shows plain warnings
//   first (administrators without two-factor, many failed sign-ins,
//   reused session tokens, refused email-address changes), then the numbers: failed sign-ins and
//   lockouts in the last 24 hours and 7 days, failed two-factor codes,
//   accounts locked now, email-address changes, password-reset requests, two-factor
//   switch-offs and lock-outs, and the addresses with the most failed
//   sign-ins today and, when there are any, the addresses with the most password-reset
//   requests in the last hour. Two more groups of numbers: what is waiting for an administrator
//   (reports, listings, receipts, verifications, auctions, payments, refunds) and
//   what may be stuck (items past their expiry, which means a background job may
//   have stopped, plus new accounts and listings in the last hour, where a sudden
//   jump means automatic sign-ups or spam); each linked card opens the admin page where the work is
//   done. Read-only; emails are never shown.
//   Many number cards open the page that explains them: the locked accounts and
//   administrators open the Users list, and each count taken from the audit log
//   opens the audit log already filtered to that action.
//   Uses GET /api/admin/security.
// =============================================================

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi } from '../services/api';

function Stat({ label, value, hint, to }) {
  const body = (
    <>
      <p className="text-xs font-semibold uppercase tracking-wider text-slate">{label}</p>
      <p className="mt-2 font-display text-2xl font-bold text-graphite-900">{Number(value).toLocaleString('en-KE')}</p>
      {hint && <p className="mt-1 text-xs text-slate">{hint}</p>}
    </>
  );
  // With "to" the whole card opens the admin page where the work is done.
  if (to) return <Link to={to} className="card block p-5 hover:shadow-md focus-visible:outline">{body}</Link>;
  return <div className="card p-5">{body}</div>;
}

export default function AdminSecurity() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const r = await adminApi.security();
      setData(r.data);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <Link to="/admin" className="text-xs font-semibold uppercase tracking-wider text-zinc-500 hover:text-zinc-900">← Admin</Link>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold text-graphite-900">Security</h1>
        <button type="button" onClick={load} disabled={loading} className="btn btn-outline py-2! px-4!">
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {error && <p className="notice notice-error mt-6" role="alert">{error}</p>}
      {loading && !data && <p className="mt-8 text-sm text-slate">Loading…</p>}

      {data && (
        <>
          <section className="mt-6" aria-label="Warnings">
            {data.warnings.length === 0 ? (
              <p className="notice notice-success" role="status">No warnings. Nothing unusual in the last 24 hours.</p>
            ) : (
              <ul className="space-y-3">
                {data.warnings.map((w) => (
                  <li key={w.code} className={`notice ${w.level === 'warn' ? 'notice-warn' : 'notice-info'}`}>{w.message}</li>
                ))}
              </ul>
            )}
          </section>

          <section className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-3" aria-label="Numbers">
            <Stat to="/admin/audit-logs?action=auth.login.failed" label="Failed sign-ins (24h)" value={data.failed24h} hint={`${data.failed7d.toLocaleString('en-KE')} in 7 days`} />
            <Stat label="Blocked while locked (24h)" value={data.locked24h} hint="Attempts on locked accounts" />
            <Stat to="/admin/audit-logs?action=auth.mfa.failed" label="Failed two-factor codes (24h)" value={data.mfaFailed24h} />
            <Stat to="/admin/users?locked=1" label="Accounts locked now" value={data.lockedNow} />
            <Stat label="Sessions ended for token reuse (7d)" value={data.reuseFamilies7d} hint="An old token was used again" />
            <Stat to="/admin/users?role=admin" label="Admins without two-factor" value={data.adminsWithoutMfa.length} />
            <Stat to="/admin/audit-logs?action=auth.email.change.failed" label="Email changes refused (24h)" value={data.emailChangeFailed24h || 0} hint="Wrong password" />
            <Stat label="Email addresses changed (24h)" value={data.emailChanged24h || 0} />
            <Stat to="/admin/audit-logs?action=auth.register.refused" label="Sign-ups refused (1h)" value={data.signupsRefused1h || 0} hint="Address already registered" />
            <Stat to="/admin/audit-logs?action=auth.password.reset.requested" label="Password resets asked (1h)" value={data.resetRequests1h || 0} hint="A sudden jump can mean address testing" />
            <Stat to="/admin/audit-logs?action=auth.mfa.disabled" label="Two-factor switched off (24h)" value={data.mfaDisabled24h || 0} />
            <Stat to="/admin/audit-logs?action=auth.mfa.locked" label="Locked out of two-factor (24h)" value={data.mfaLocked24h || 0} hint="After repeated wrong codes" />
            <Stat to="/admin/audit-logs?action=auth.password.change.failed" label="Password changes refused (24h)" value={data.passwordChangeFailed24h || 0} hint="Wrong current password" />
            <Stat to="/admin/audit-logs?action==auth.password.reset" label="Password resets finished (24h)" value={data.resetsCompleted24h || 0} />
            <Stat to="/admin/audit-logs?action=verification.viewed,user.activity.viewed" label="Private records opened (24h)" value={data.recordsViewed24h || 0} hint="Verification records and account histories, by administrators" />
            <Stat to="/admin/audit-logs?action=audit.exported,admin.revenue.export" label="Audit and revenue downloads (24h)" value={data.adminExports24h || 0} />
            <Stat to="/admin/audit-logs?action=user.suspend" label="Accounts suspended (24h)" value={data.suspensions24h || 0} />
            <Stat to="/admin/audit-logs?action=vehicle.remove" label="Listings removed (24h)" value={data.removals24h || 0} hint="By administrators" />
          </section>

          <section className="mt-8" aria-label="Waiting for a decision">
            <h2 className="text-lg font-bold text-graphite-900">Waiting for an administrator</h2>
            <p className="mt-1 text-sm text-slate">Only items that have waited longer than the time shown. Select a card to open the page where you can deal with them.</p>
            <div className="mt-3 grid grid-cols-2 gap-4 lg:grid-cols-3">
              <Stat to="/admin/reports" label="Reports open" value={data.reportsWaiting ?? 0} hint="Over 48 hours" />
              <Stat to="/admin/listings?status=pending" label="Listings to approve" value={data.listingsWaiting ?? 0} hint="Over 24 hours" />
              <Stat to="/admin/viewings?receiptStatus=pending" label="Viewing receipts to review" value={data.receiptsWaiting ?? 0} hint="Over 24 hours" />
              <Stat to="/admin/verifications" label="Seller verifications" value={data.verificationsWaiting ?? 0} hint="Over 48 hours" />
              <Stat to="/admin/auctions?status=pending" label="Auctions to approve" value={data.auctionsWaiting ?? 0} hint="Over 24 hours" />
              <Stat to="/admin/payments" label="Payments in review" value={data.paymentsReview ?? 0} hint="Over 24 hours" />
              <Stat to="/admin/auctions?status=ended" label="Auctions not settled" value={data.auctionsUnsettled ?? 0} hint="Ended over 7 days ago" />
              <Stat to="/admin/payments" label="Promotions to refund" value={data.refundsWaiting ?? 0} hint="Over 24 hours" />
            </div>
          </section>

          <section className="mt-8" aria-label="Possibly stuck">
            <h2 className="text-lg font-bold text-graphite-900">Possibly stuck</h2>
            <p className="mt-1 text-sm text-slate">Anything above zero in the first four cards means an automatic background job may have stopped. The last-hour cards show sudden bursts of new accounts or listings.</p>
            <div className="mt-3 grid grid-cols-2 gap-4 lg:grid-cols-3">
              <Stat to="/admin/auctions?status=live" label="Auctions not closed" value={data.auctionsOverdue ?? 0} hint="Over 10 minutes past the end" />
              <Stat to="/admin/offers?filter=pending" label="Offers not closed" value={data.offersOverdue ?? 0} hint="Over 45 minutes past expiry" />
              <Stat to="/admin/listings?status=published" label="Listings not expired" value={data.listingsOverdue ?? 0} hint="Over 3 hours past expiry" />
              <Stat to="/admin/promotions" label="Promotions not cleared" value={data.promotionsOverdue ?? 0} hint="Over 45 minutes past the end" />
              <Stat label="Emails failed since start" value={data.emailFailed ?? 0} hint={`${(data.emailSent ?? 0).toLocaleString('en-KE')} sent. Counted by this server since it last started`} />
              <Stat label="New accounts (last hour)" value={data.signups1h ?? 0} hint="A sudden jump can mean automatic sign-ups" />
              <Stat to="/admin/listings" label="New listings (last hour)" value={data.listings1h ?? 0} hint="A sudden jump can mean spam" />
              <Stat label="Quiet jobs" value={(data.silentJobs || []).length} hint={(data.silentJobs || []).join(', ') || 'None'} />
            </div>
          </section>

          <section className="mt-8">
            <h2 className="text-lg font-bold text-graphite-900">Most failed sign-ins today, by address</h2>
            {data.topIps.length === 0 ? (
              <p className="mt-2 text-sm text-slate">No failed sign-ins in the last 24 hours.</p>
            ) : (
              <ul className="card mt-3 divide-y divide-ivory-200">
                {data.topIps.map((r) => (
                  <li key={r.ip} className="flex items-center justify-between px-5 py-3 text-sm">
                    <span className="font-mono text-graphite-800">{r.ip}</span>
                    <span className="font-semibold text-graphite-900">{r.count} failed</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {(data.topResetIps || []).length > 0 && (
            <section className="mt-8">
              <h2 className="text-lg font-bold text-graphite-900">Most password-reset requests in the last hour, by address</h2>
              <ul className="card mt-3 divide-y divide-ivory-200">
                {data.topResetIps.map((r) => (
                  <li key={r.ip} className="flex items-center justify-between px-5 py-3 text-sm">
                    <span className="font-mono text-graphite-800">{r.ip}</span>
                    <span className="font-semibold text-graphite-900">{r.count} requests</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <p className="mt-8 text-xs text-slate">
            Updated {new Date(data.generatedAt).toLocaleString()}. Every sign-in event is also in the{' '}
            <Link to="/admin/audit-logs?action=auth" className="underline">audit log</Link>.
          </p>
        </>
      )}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/AdminSecurity.jsx
// PROJECT: Rotavo Motors
// =============================================================