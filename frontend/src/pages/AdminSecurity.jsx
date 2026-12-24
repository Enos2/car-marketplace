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
//   accounts locked now, email-address changes, and the addresses with the most failed
//   sign-ins today. Read-only; emails are never shown.
//   Uses GET /api/admin/security.
// =============================================================

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi } from '../services/api';

function Stat({ label, value, hint }) {
  return (
    <div className="card p-5">
      <p className="text-xs font-semibold uppercase tracking-wider text-slate">{label}</p>
      <p className="mt-2 font-display text-2xl font-bold text-graphite-900">{Number(value).toLocaleString('en-KE')}</p>
      {hint && <p className="mt-1 text-xs text-slate">{hint}</p>}
    </div>
  );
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
        <button type="button" onClick={load} disabled={loading} className="btn btn-outline !py-2 !px-4">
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
            <Stat label="Failed sign-ins (24h)" value={data.failed24h} hint={`${data.failed7d.toLocaleString('en-KE')} in 7 days`} />
            <Stat label="Blocked while locked (24h)" value={data.locked24h} hint="Attempts on locked accounts" />
            <Stat label="Failed two-factor codes (24h)" value={data.mfaFailed24h} />
            <Stat label="Accounts locked now" value={data.lockedNow} />
            <Stat label="Sessions ended for token reuse (7d)" value={data.reuseFamilies7d} hint="An old token was used again" />
            <Stat label="Admins without two-factor" value={data.adminsWithoutMfa.length} />
            <Stat label="Email changes refused (24h)" value={data.emailChangeFailed24h || 0} hint="Wrong password" />
            <Stat label="Email addresses changed (24h)" value={data.emailChanged24h || 0} />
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