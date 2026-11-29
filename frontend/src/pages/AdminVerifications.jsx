/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/pages/AdminVerifications.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Admin queue for the "Verified seller" badge at /admin/verifications.
//   Tabs: pending, verified, rejected. Opening a case shows the seller's
//   full ID number (decrypted by the server). Opening a case is written
//   to the audit log, so only open cases you are about to decide.
//   Approve, reject and revoke use PATCH /api/admin/verifications/:id;
//   reject and revoke need a written reason (5+ characters) that the
//   seller sees. "Verified" must mean the details were checked against
//   something real (registry, phone call, in person).
// =============================================================

import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { adminApi } from '../services/api';
import Pagination from '../components/Pagination';

const TABS = ['pending', 'verified', 'rejected'];

function when(iso) {
  return iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
}

function CaseDialog({ userId, onClose, onDone }) {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    adminApi
      .verification(userId)
      .then((r) => { if (!cancelled) setInfo(r.data); })
      .catch((e) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [userId]);

  async function decide(action) {
    if ((action === 'reject' || action === 'revoke') && reason.trim().length < 5) {
      setError('Write a reason of at least 5 characters. The seller will see it.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await adminApi.reviewVerification(userId, { action, reason: reason.trim(), notes: notes.trim() });
      onDone(`Seller ${action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'revoked'}.`);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Verification case">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-xl font-extrabold text-graphite-900">Verification case</h2>
          <button type="button" onClick={onClose} className="text-sm text-slate hover:text-graphite-900" aria-label="Close">✕</button>
        </div>

        {!info && !error && <div className="skeleton mt-6 h-32 w-full" role="status" aria-label="Loading" />}
        {error && <p className="notice notice-error mt-4" role="alert">{error}</p>}

        {info && (
          <>
            <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
              <dt className="text-slate">Account</dt><dd>{info.name} · {info.email}{info.emailVerified ? ' ✓' : ' (email not verified)'}</dd>
              <dt className="text-slate">Type</dt><dd>{info.sellerType === 'dealer' ? 'Dealer' : 'Private seller'}</dd>
              <dt className="text-slate">Legal name</dt><dd>{info.legalName}</dd>
              <dt className="text-slate">ID / passport</dt><dd className="font-mono">{info.nationalId}</dd>
              {info.businessRegNumber && (<><dt className="text-slate">Business reg.</dt><dd className="font-mono">{info.businessRegNumber}</dd></>)}
              <dt className="text-slate">Submitted</dt><dd>{when(info.submittedAt)}</dd>
              <dt className="text-slate">Status</dt><dd className="font-semibold capitalize">{info.status}</dd>
              {info.decisionReason && (<><dt className="text-slate">Last reason</dt><dd>{info.decisionReason}</dd></>)}
            </dl>

            {info.otherAccountsWithSameId && info.otherAccountsWithSameId.length > 0 && (
              <p className="notice notice-warn mt-4" role="alert">
                The same ID number is used by {info.otherAccountsWithSameId.length} other account{info.otherAccountsWithSameId.length === 1 ? '' : 's'}. Check before approving.
              </p>
            )}

            <div className="mt-5 space-y-4">
              <div>
                <label className="label" htmlFor="v-reason">Reason (required to reject or revoke; the seller sees it)</label>
                <textarea id="v-reason" className="field" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
              </div>
              <div>
                <label className="label" htmlFor="v-notes">Private notes (only admins see these)</label>
                <textarea id="v-notes" className="field" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              {info.status === 'pending' && (
                <>
                  <button type="button" className="btn btn-primary" disabled={busy} onClick={() => decide('approve')}>Approve</button>
                  <button type="button" className="btn btn-outline" disabled={busy} onClick={() => decide('reject')}>Reject</button>
                </>
              )}
              {info.status === 'verified' && (
                <button type="button" className="btn btn-outline" disabled={busy} onClick={() => decide('revoke')}>Revoke verified status</button>
              )}
              <button type="button" className="btn btn-outline" onClick={onClose}>Close</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function AdminVerifications() {
  const [params, setParams] = useSearchParams();
  const status = TABS.includes(params.get('status')) ? params.get('status') : 'pending';
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [openId, setOpenId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const r = await adminApi.verifications({ status, page, limit: 20 });
      setItems(r.data || []);
      setPages((r.pagination && r.pagination.pages) || 1);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [status, page]);

  useEffect(() => { load(); }, [load]);

  function pick(t) {
    setPage(1);
    setParams({ status: t });
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <Link to="/admin" className="text-xs font-semibold uppercase tracking-wider text-zinc-500 hover:text-zinc-900">← Admin</Link>
      <h1 className="mt-2 text-3xl font-extrabold text-graphite-900">Seller verification</h1>
      <p className="mt-1 text-sm text-slate">Oldest requests first. Opening a case shows the full ID number and is logged.</p>

      <div className="mt-6 flex gap-2" role="group" aria-label="Filter by status">
        {TABS.map((t) => (
          <button key={t} type="button" onClick={() => pick(t)} aria-pressed={status === t}
            className={`rounded-full border px-3 py-1 text-xs font-semibold capitalize ${status === t ? 'border-graphite-900 bg-graphite-900 text-white' : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500'}`}>
            {t}
          </button>
        ))}
      </div>

      {notice && <p className="notice notice-success mt-6" role="status">{notice}</p>}
      {error && <p className="notice notice-error mt-6" role="alert">{error}</p>}
      {loading && <p className="mt-8 text-sm text-slate">Loading…</p>}
      {!loading && items.length === 0 && <p className="mt-8 text-sm text-slate">Nothing {status} right now.</p>}

      {items.length > 0 && (
        <div className="card mt-6 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-zinc-50 text-xs uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-5 py-3 text-left font-semibold">Seller</th>
                <th className="px-5 py-3 text-left font-semibold">Legal name</th>
                <th className="px-5 py-3 text-left font-semibold">ID</th>
                <th className="px-5 py-3 text-left font-semibold">Submitted</th>
                <th className="px-5 py-3 text-right font-semibold" />
              </tr>
            </thead>
            <tbody>
              {items.map((u) => (
                <tr key={u.userId} className="border-t border-zinc-100">
                  <td className="px-5 py-3">
                    <p className="font-medium text-graphite-900">{u.name}</p>
                    <p className="text-xs text-slate">{u.email} · {u.listingCount} listing{u.listingCount === 1 ? '' : 's'}</p>
                    {u.duplicateIdentity && <p className="mt-1 text-xs font-semibold text-amber-700">Same ID used by another account</p>}
                  </td>
                  <td className="px-5 py-3">{u.legalName || '—'}{u.sellerType === 'dealer' && u.businessRegNumber ? <span className="block text-xs text-slate">Reg. {u.businessRegNumber}</span> : null}</td>
                  <td className="px-5 py-3 font-mono text-xs">{u.idMasked || '—'}</td>
                  <td className="px-5 py-3">{when(u.submittedAt)}</td>
                  <td className="px-5 py-3 text-right">
                    <button type="button" className="text-xs font-semibold uppercase tracking-wider text-brand-500 hover:text-brand-700" onClick={() => setOpenId(u.userId)}>Open case</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && <div className="mt-6"><Pagination page={page} pages={pages} onChange={setPage} /></div>}

      {openId && (
        <CaseDialog
          userId={openId}
          onClose={() => setOpenId(null)}
          onDone={(msg) => { setOpenId(null); setNotice(msg); load(); }}
        />
      )}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/AdminVerifications.jsx
// PROJECT: Rotavo Motors
// =============================================================
