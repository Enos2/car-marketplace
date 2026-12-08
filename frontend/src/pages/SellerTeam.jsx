/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/pages/SellerTeam.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Dealer team page. The owner invites staff by email, sees who is
//   active or pending, and removes people. A staff member also sees
//   the dealers they work for, with a link to manage those listings.
//   Staff can create and edit listings, add photos, submit for review
//   and change the sale status. Promotions, deleting, payments, offers
//   and the profile stay with the owner.
// =============================================================

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { teamApi } from '../services/api';
import Reveal from '../components/Reveal';

const STATUS_STYLE = {
  active: 'bg-emerald-100 text-emerald-800',
  invited: 'bg-amber-100 text-amber-800',
};

export default function SellerTeam() {
  const [members, setMembers] = useState([]);
  const [limit, setLimit] = useState(10);
  const [dealers, setDealers] = useState([]);
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [t, m] = await Promise.all([teamApi.list(), teamApi.memberships()]);
      setMembers(t.data || []);
      setLimit(t.limit || 10);
      setDealers(m.data || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function invite(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      await teamApi.invite(email.trim());
      setNotice(`Invitation sent to ${email.trim()}. It expires in 7 days.`);
      setEmail('');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(m) {
    const text = m.status === 'active' ? `Remove ${m.email} from your team?` : `Cancel the invitation to ${m.email}?`;
    if (!confirm(text)) return;
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      await teamApi.remove(m.id);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function leave(d) {
    const row = d.membershipId;
    if (!row || !confirm(`Leave ${d.name || 'this dealer'}'s team?`)) return;
    setBusy(true);
    try {
      await teamApi.remove(row);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-6 py-10">
      <Reveal>
        <Link to="/seller" className="text-xs font-semibold text-zinc-500 hover:text-zinc-900 uppercase tracking-wider">
          ← Dashboard
        </Link>
        <h1 className="mt-2 text-3xl font-extrabold text-zinc-900">Team</h1>
        <p className="mt-2 text-sm text-zinc-600">
          Invite staff to create and edit your listings, add photos, submit for review and mark cars reserved or sold.
          They cannot promote or delete listings, see payments or offers, or change your profile.
        </p>
      </Reveal>

      {notice && <p className="notice notice-success mt-6" role="status">{notice}</p>}
      {error && <p className="notice notice-error mt-6" role="alert">{error}</p>}

      <form onSubmit={invite} className="mt-8 flex flex-wrap gap-3">
        <label className="sr-only" htmlFor="team-email">Staff email address</label>
        <input
          id="team-email"
          type="email"
          required
          maxLength={254}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="staff@example.com"
          className="flex-1 min-w-[14rem] rounded-lg border border-zinc-300 px-4 py-3 text-sm"
        />
        <button
          type="submit"
          disabled={busy || !email.trim()}
          className="rounded-full bg-brand-500 text-white px-6 py-3 text-sm font-semibold hover:bg-brand-hover disabled:opacity-50"
        >
          Send invitation
        </button>
      </form>
      <p className="mt-2 text-xs text-zinc-500">
        They need a seller account with this email address. Up to {limit} people per team.
      </p>

      {loading && <p className="mt-8 text-sm text-zinc-500">Loading…</p>}

      {!loading && members.length === 0 && (
        <p className="mt-8 rounded-lg border border-zinc-200 bg-white p-6 text-sm text-zinc-500">No one on your team yet.</p>
      )}

      {members.length > 0 && (
        <ul className="mt-8 divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-white">
          {members.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-4 px-5 py-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-zinc-900">{m.email}</p>
                <span className={`mt-1 inline-block rounded px-2 py-0.5 text-xs font-semibold uppercase tracking-wider ${STATUS_STYLE[m.status] || ''}`}>
                  {m.status === 'invited' ? 'Invitation pending' : m.status}
                </span>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => remove(m)}
                className="text-xs font-semibold uppercase tracking-wider text-red-600 hover:text-red-700 disabled:opacity-50"
              >
                {m.status === 'active' ? 'Remove' : 'Cancel'}
              </button>
            </li>
          ))}
        </ul>
      )}

      {dealers.length > 0 && (
        <section className="mt-12">
          <h2 className="text-lg font-bold text-zinc-900">Dealers you work for</h2>
          <ul className="mt-4 divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-white">
            {dealers.map((d) => (
              <li key={d.dealerId} className="flex items-center justify-between gap-4 px-5 py-4">
                <p className="text-sm font-medium text-zinc-900">{d.name || 'Dealer'}</p>
                <div className="flex items-center gap-4">
                  <Link
                    to={`/seller/listings?dealer=${encodeURIComponent(d.dealerId)}`}
                    className="text-xs font-semibold uppercase tracking-wider text-brand-500 hover:text-brand-hover"
                  >
                    Manage listings
                  </Link>
                  {d.membershipId && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => leave(d)}
                      className="text-xs font-semibold uppercase tracking-wider text-zinc-600 hover:text-zinc-900 disabled:opacity-50"
                    >
                      Leave
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/SellerTeam.jsx
// PROJECT: Rotavo Motors
// =============================================================
