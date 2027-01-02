// =============================================================
// FILE: frontend/src/pages/AdminAuditLogs.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Admin page at /admin/audit-logs. Privileged actions, newest first, 100 a
//   page, with a filter on the action name (for example "vehicle" or
//   "user.login") and an optional day range, and a "Download CSV" button that
//   saves the same selection (up to 5000 lines). Downloading is itself
//   recorded in the audit log.
//   The action box takes one name or several separated by commas; a name that
//   begins with = must match exactly (for example =auth.password.reset).
//   The boxes can be filled from the address (?action=, ?from=, ?to=), which is
//   how the security page links its numbers to the matching entries.
//   Uses GET /api/admin/audit-logs and GET /api/admin/audit-logs.csv.
// =============================================================

import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../services/api';

export default function AdminAuditLogs() {
  // Boxes start from the address, so a link such as /admin/audit-logs?action=user.suspend opens already filtered.
  const [params] = useSearchParams();
  const first = {
    action: (params.get('action') || '').slice(0, 400),
    from: /^\d{4}-\d{2}-\d{2}$/.test(params.get('from') || '') ? params.get('from') : '',
    to: /^\d{4}-\d{2}-\d{2}$/.test(params.get('to') || '') ? params.get('to') : '',
  };
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [action, setAction] = useState(first.action);
  const [applied, setApplied] = useState(first);
  const [page, setPage] = useState(1);
  const [pager, setPager] = useState({ page: 1, pages: 1, total: 0 });
  const [from, setFrom] = useState(first.from);
  const [to, setTo] = useState(first.to);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const query = { limit: 100, page };
    if (applied.action) query.action = applied.action;
    if (applied.from) query.from = applied.from;
    if (applied.to) query.to = applied.to;
    api.get('/admin/audit-logs', { params: query })
      .then((r) => {
        if (cancelled) return;
        setItems(r.data.data || []);
        setPager(r.data.pagination || { page, pages: 1, total: (r.data.data || []).length });
        setError(null);
      })
      .catch((e) => {
        if (cancelled) return;
        setItems([]);
        setError(e.status === 400 ? 'Check the dates: use a real day, and make "to" the same as or after "from".' : e.message);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [applied, page]);

  function search(e) {
    e.preventDefault();
    setLoading(true);
    setPage(1);
    setApplied({ action: action.trim(), from, to });
  }

  async function download() {
    setDownloading(true);
    setError(null);
    try {
      const query = {};
      if (action.trim()) query.action = action.trim();
      if (from) query.from = from;
      if (to) query.to = to;
      const r = await api.get('/admin/audit-logs.csv', { params: query, responseType: 'blob' });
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
          <input id="auditaction" className="field w-72" placeholder="e.g. vehicle, or user.suspend, user.reactivate" value={action} onChange={(e) => setAction(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-outline">Filter</button>
        <div>
          <label className="label" htmlFor="auditfrom">From</label>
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
      <p className="field-hint mt-2">Separate several actions with commas; start one with = to match it exactly. Filter applies the action and the days shown above. The download holds up to 5000 lines and uses the same boxes. Taking a copy is recorded in this log.</p>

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

      {pager.pages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm text-zinc-600">
          <button
            type="button"
            disabled={loading || page <= 1}
            onClick={() => { setLoading(true); setPage(page - 1); }}
            className="text-xs font-semibold uppercase tracking-wider disabled:opacity-40"
          >
            ← Newer
          </button>
          <span>Page {pager.page} of {pager.pages} · {pager.total.toLocaleString('en-KE')} entries</span>
          <button
            type="button"
            disabled={loading || page >= pager.pages}
            onClick={() => { setLoading(true); setPage(page + 1); }}
            className="text-xs font-semibold uppercase tracking-wider disabled:opacity-40"
          >
            Older →
          </button>
        </div>
      )}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/AdminAuditLogs.jsx
// PROJECT: Rotavo Motors
// =============================================================