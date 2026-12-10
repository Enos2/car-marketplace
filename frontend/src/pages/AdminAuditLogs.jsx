// =============================================================
// FILE: frontend/src/pages/AdminAuditLogs.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Admin page at /admin/audit-logs. The latest 100 privileged actions, with a
//   filter on the action name (for example "vehicle" or "user.login"), and a
//   "Download CSV" button that saves the trail (up to 5000 lines) for an
//   optional day range. Downloading is itself recorded in the audit log.
//   Uses GET /api/admin/audit-logs and GET /api/admin/audit-logs.csv.
// =============================================================

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';

export default function AdminAuditLogs() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [action, setAction] = useState('');
  const [applied, setApplied] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.get('/admin/audit-logs', { params: { limit: 100, ...(applied ? { action: applied } : {}) } })
      .then((r) => { if (!cancelled) { setItems(r.data.data || []); setError(null); } })
      .catch((e) => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [applied]);

  function search(e) {
    e.preventDefault();
    setLoading(true);
    setApplied(action.trim());
  }

  async function download() {
    setDownloading(true);
    setError(null);
    try {
      const params = {};
      if (action.trim()) params.action = action.trim();
      if (from) params.from = from;
      if (to) params.to = to;
      const r = await api.get('/admin/audit-logs.csv', { params, responseType: 'blob' });
      const url = URL.createObjectURL(r.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rotavo-audit-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e.status === 400 ? 'Check the dates: use a real day, and make "to" the same as or after "from".' : (e.message || 'Could not download the audit log.'));
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-6 py-10">
      <Link to="/admin" className="text-xs font-semibold text-zinc-500 hover:text-zinc-900 uppercase tracking-wider">
        ← Admin
      </Link>
      <h1 className="mt-2 text-3xl font-extrabold text-zinc-900">Audit log</h1>
      <p className="mt-1 text-sm text-zinc-500">
        Every privileged action, in order.
      </p>

      <form onSubmit={search} className="mt-6 flex flex-wrap items-end gap-3">
        <div>
          <label className="label" htmlFor="auditaction">Action starts with</label>
          <input id="auditaction" className="field w-56" placeholder="e.g. vehicle or user.login" value={action} onChange={(e) => setAction(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-outline">Filter</button>
        <div>
          <label className="label" htmlFor="auditfrom">From (for download)</label>
          <input id="auditfrom" type="date" className="field" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="auditto">To</label>
          <input id="auditto" type="date" className="field" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <button type="button" className="btn btn-primary" disabled={downloading} onClick={download}>
          {downloading ? 'Preparing…' : 'Download CSV'}
        </button>
      </form>
      <p className="field-hint mt-2">The download holds up to 5000 lines and uses the action filter above. Taking a copy is recorded in this log.</p>

      {loading && <p className="mt-8 text-sm text-zinc-500">Loading…</p>}
      {error && (
        <div className="mt-8 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>
      )}
      {!loading && !error && items.length === 0 && (
        <p className="mt-8 text-sm text-zinc-500">No entries match.</p>
      )}

      {items.length > 0 && (
        <div className="mt-8 overflow-hidden rounded-xl border border-zinc-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 text-zinc-500 text-xs uppercase tracking-wider">
              <tr>
                <th className="text-left font-semibold px-5 py-3">When</th>
                <th className="text-left font-semibold px-5 py-3">Actor</th>
                <th className="text-left font-semibold px-5 py-3">Action</th>
                <th className="text-left font-semibold px-5 py-3">Target</th>
              </tr>
            </thead>
            <tbody>
              {items.map((l) => (
                <tr key={l._id} className="border-t border-zinc-100">
                  <td className="px-5 py-3 text-xs text-zinc-500 whitespace-nowrap">
                    {new Date(l.createdAt).toLocaleString()}
                  </td>
                  <td className="px-5 py-3 text-zinc-700">
                    {l.actor?.name || '—'}
                    <span className="text-xs text-zinc-400 block">{l.actor?.email}</span>
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-zinc-900">{l.action}</td>
                  <td className="px-5 py-3 text-zinc-500 text-xs">
                    {l.targetType}
                    {l.targetId ? ` · ${String(l.targetId).slice(-6)}` : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/AdminAuditLogs.jsx
// PROJECT: Rotavo Motors
// =============================================================