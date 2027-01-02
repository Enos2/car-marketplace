/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/pages/AdminUsers.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   User list. Suspend / reactivate, sign an account out everywhere, and
//   clear a sign-in lockout (each of the last two asks for a written reason
//   that goes into the audit log), and open an account's recent security
//   activity (its own sign-in and password events, and what administrators did
//   on it; every look is recorded in the audit log). Filter by role, status and
//   "locked out now" (locked accounts also carry a Locked badge), search by
//   name or email, and page through the list 50 at a time.
// =============================================================

import { Fragment, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../services/api';

const ROLES = ['buyer', 'seller', 'admin'];

export default function AdminUsers() {
  const [params, setParams] = useSearchParams();
  const role = params.get('role') || '';
  const status = params.get('status') || '';
  const locked = params.get('locked') === '1';
  const q = params.get('q') || '';
  const page = Math.max(parseInt(params.get('page'), 10) || 1, 1);

  const [items, setItems] = useState([]);
  const [pager, setPager] = useState({ page: 1, pages: 1, total: 0 });
  const [text, setText] = useState(q);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [activity, setActivity] = useState(null); // { id, loading, error, data }

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const query = { limit: 50, page };
      if (role) query.role = role;
      if (status) query.status = status;
      if (locked) query.locked = '1';
      if (q) query.q = q;
      const r = await api.get('/admin/users', { params: query });
      setItems(r.data.data || []);
      setPager(r.data.pagination || { page, pages: 1, total: (r.data.data || []).length });
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [role, status, locked, q, page]);

  function setFilter(next) {
    const p = new URLSearchParams(params);
    if (next.role !== undefined) {
      if (next.role) p.set('role', next.role); else p.delete('role');
    }
    if (next.status !== undefined) {
      if (next.status) p.set('status', next.status); else p.delete('status');
    }
    if (next.locked !== undefined) {
      if (next.locked) p.set('locked', '1'); else p.delete('locked');
    }
    if (next.q !== undefined) {
      if (next.q) p.set('q', next.q); else p.delete('q');
    }
    // Any change of filter or search starts again from the first page.
    if (next.page !== undefined) {
      if (next.page > 1) p.set('page', String(next.page)); else p.delete('page');
    } else {
      p.delete('page');
    }
    setParams(p);
  }

  function search(e) {
    e.preventDefault();
    setFilter({ q: text.trim() });
  }

  async function setStatus_(id, next) {
    const reason = next === 'suspended' ? (prompt('Reason for suspension?') || '') : '';
    setBusyId(id);
    try {
      await api.patch(`/admin/users/${id}/status`, { status: next, reason });
      await load();
    } catch (e) {
      alert(e.message);
    } finally {
      setBusyId(null);
    }
  }

  // Sign out everywhere, or unlock: both need a written reason (kept in the audit log, never shown to the owner).
  async function accountTool(id, tool) {
    const text = tool === 'sign-out'
      ? 'Sign this account out everywhere. Reason (kept in the audit log)?'
      : 'Clear this account\'s sign-in lockout. Reason (kept in the audit log)?';
    const reason = (prompt(text) || '').trim();
    if (!reason) return;
    setBusyId(id);
    try {
      const r = await api.post(`/admin/users/${id}/${tool}`, { reason });
      const d = r.data.data || {};
      if (tool === 'sign-out') alert('Done. Every session of this account was ended.');
      else alert(d.wasLocked ? 'Done. The account was unlocked.' : 'This account was not locked. Nothing needed changing.');
    } catch (e) {
      alert(e.message);
    } finally {
      setBusyId(null);
    }
  }

  // Open (or close) one account's recent security activity. Each opening is recorded in the audit log.
  async function toggleActivity(id) {
    if (activity && activity.id === id) { setActivity(null); return; }
    setActivity({ id, loading: true, error: '', data: null });
    try {
      const r = await api.get(`/admin/users/${id}/activity`);
      setActivity({ id, loading: false, error: '', data: r.data.data });
    } catch (e) {
      setActivity({ id, loading: false, error: e.message, data: null });
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-6 py-10">
      <Link to="/admin" className="text-xs font-semibold text-zinc-500 hover:text-zinc-900 uppercase tracking-wider">
        ← Admin
      </Link>
      <h1 className="mt-2 text-3xl font-extrabold text-zinc-900">Users</h1>

      <div className="mt-6 flex flex-wrap gap-2">
        <Chip active={!role && !status && !locked && !q} onClick={() => { setText(''); setFilter({ role: '', status: '', locked: false, q: '' }); }}>All</Chip>
        {ROLES.map((r) => (
          <Chip key={r} active={role === r} onClick={() => setFilter({ role: r })}>{r}</Chip>
        ))}
        <Chip active={status === 'suspended'} onClick={() => setFilter({ status: 'suspended' })}>Suspended</Chip>
        <Chip active={locked} onClick={() => setFilter({ locked: !locked })}>Locked out</Chip>
      </div>

      <form onSubmit={search} className="mt-4 flex max-w-md gap-2" role="search">
        <input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={60}
          placeholder="Search name or email (2+ letters)"
          aria-label="Search users by name or email"
          className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
        />
        <button type="submit" className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-white">Search</button>
      </form>

      {loading && <p className="mt-8 text-sm text-zinc-500">Loading…</p>}
      {error && (
        <div className="mt-8 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>
      )}

      {!loading && !error && items.length === 0 && (
        <p className="mt-8 text-sm text-zinc-500">No users match.</p>
      )}

      {items.length > 0 && (
        <div className="mt-8 overflow-hidden rounded-xl border border-zinc-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 text-zinc-500 text-xs uppercase tracking-wider">
              <tr>
                <th className="text-left font-semibold px-5 py-3">Name</th>
                <th className="text-left font-semibold px-5 py-3">Email</th>
                <th className="text-left font-semibold px-5 py-3">Role</th>
                <th className="text-left font-semibold px-5 py-3">Status</th>
                <th className="text-right font-semibold px-5 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((u) => (
                <Fragment key={u._id}>
                <tr className="border-t border-zinc-100">
                  <td className="px-5 py-4 font-medium text-zinc-900">{u.name}</td>
                  <td className="px-5 py-4 text-zinc-600">{u.email}</td>
                  <td className="px-5 py-4">
                    <span className="text-xs font-semibold uppercase tracking-wider rounded px-2 py-1 bg-zinc-100 text-zinc-700">
                      {u.role}
                    </span>
                  </td>
                  <td className="px-5 py-4">
                    <span className={`text-xs font-semibold uppercase tracking-wider rounded px-2 py-1 ${
                      u.status === 'active' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                    }`}>
                      {u.status}
                    </span>
                    {u.locked && (
                      <span className="ml-2 text-xs font-semibold uppercase tracking-wider rounded px-2 py-1 bg-amber-100 text-amber-800">
                        Locked
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-4 text-right space-x-4">
                    {u.status !== 'deleted' && (
                      <>
                        <button
                          onClick={() => toggleActivity(u._id)}
                          className="text-xs font-semibold text-zinc-600 hover:text-zinc-900 uppercase tracking-wider"
                        >
                          {activity && activity.id === u._id ? 'Hide activity' : 'Activity'}
                        </button>
                        <button
                          onClick={() => accountTool(u._id, 'sign-out')}
                          disabled={busyId === u._id}
                          className="text-xs font-semibold text-zinc-600 hover:text-zinc-900 uppercase tracking-wider disabled:opacity-50"
                        >
                          Sign out
                        </button>
                        <button
                          onClick={() => accountTool(u._id, 'unlock')}
                          disabled={busyId === u._id}
                          className="text-xs font-semibold text-zinc-600 hover:text-zinc-900 uppercase tracking-wider disabled:opacity-50"
                        >
                          Unlock
                        </button>
                      </>
                    )}
                    {u.status === 'active' ? (
                      <button
                        onClick={() => setStatus_(u._id, 'suspended')}
                        disabled={busyId === u._id}
                        className="text-xs font-semibold text-red-600 hover:text-red-700 uppercase tracking-wider disabled:opacity-50"
                      >
                        Suspend
                      </button>
                    ) : (
                      <button
                        onClick={() => setStatus_(u._id, 'active')}
                        disabled={busyId === u._id}
                        className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 uppercase tracking-wider disabled:opacity-50"
                      >
                        Reactivate
                      </button>
                    )}
                  </td>
                </tr>
                {activity && activity.id === u._id && (
                  <tr className="bg-zinc-50">
                    <td colSpan={5} className="px-5 py-4">
                      <ActivityPanel state={activity} />
                    </td>
                  </tr>
                )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pager.pages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm text-zinc-600">
          <button
            type="button"
            disabled={loading || pager.page <= 1}
            onClick={() => setFilter({ page: pager.page - 1 })}
            className="text-xs font-semibold uppercase tracking-wider disabled:opacity-40"
          >
            ← Previous
          </button>
          <span>Page {pager.page} of {pager.pages} · {pager.total} users</span>
          <button
            type="button"
            disabled={loading || pager.page >= pager.pages}
            onClick={() => setFilter({ page: pager.page + 1 })}
            className="text-xs font-semibold uppercase tracking-wider disabled:opacity-40"
          >
            Next →
          </button>
        </div>
      )}
    </div>
  );
}

function ActivityPanel({ state }) {
  if (state.loading) return <p className="text-sm text-zinc-500">Loading…</p>;
  if (state.error) return <p className="text-sm text-red-700">{state.error}</p>;
  const { state: facts, events } = state.data;
  const yn = (v) => (v ? 'yes' : 'no');
  return (
    <div className="text-left text-sm">
      <p className="text-zinc-700">
        Locked now: <strong>{yn(facts.locked)}</strong> · Two-factor on: <strong>{yn(facts.mfaEnabled)}</strong> · Email confirmed: <strong>{yn(facts.emailConfirmed)}</strong>
      </p>
      {events.length === 0 ? (
        <p className="mt-2 text-zinc-500">No recent security events.</p>
      ) : (
        <ul className="mt-2 divide-y divide-zinc-200">
          {events.map((e, i) => (
            <li key={`${e.at}-${i}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className={e.attention ? 'font-semibold text-red-700' : 'text-zinc-800'}>{e.label}</span>
              <span className="text-xs text-zinc-500">
                {new Date(e.at).toLocaleString()}
                {e.device ? ` · ${e.device}` : ''}
                {e.address ? ` · ${e.address}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-zinc-500">Opening this list is recorded in the audit log.</p>
    </div>
  );
}

function Chip({ children, active, onClick }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full px-4 py-1.5 text-xs font-semibold uppercase tracking-wider transition-colors ${
        active ? 'bg-brand-500 text-white' : 'border border-zinc-200 text-zinc-700 hover:border-zinc-400'
      }`}
    >
      {children}
    </button>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/AdminUsers.jsx
// =============================================================