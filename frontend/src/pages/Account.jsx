// =============================================================
// FILE: frontend/src/pages/Account.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   "My data" page at /account.
//     - Download everything the site holds about you as a JSON file
//       (GET /api/account/export).
//     - Close your account (POST /api/account/delete). Needs your
//       current password AND the word DELETE typed in. Closing erases
//       personal details and photos; security audit lines are kept.
//       The server refuses while you have a live auction or a booked
//       viewing, and shows why.
// =============================================================

import { useState } from 'react';
import { Link } from 'react-router-dom';
import api, { clearCsrfToken } from '../services/api';

export default function Account() {
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  async function onExport() {
    setExporting(true);
    setExportError('');
    try {
      const r = await api.get('/account/export', { responseType: 'blob' });
      const url = URL.createObjectURL(r.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rotavo-motors-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setExportError(e.message);
    } finally {
      setExporting(false);
    }
  }

  async function onDelete(e) {
    e.preventDefault();
    setDeleting(true);
    setDeleteError('');
    try {
      await api.post('/account/delete', { password, confirm });
      clearCsrfToken();
      window.location.assign('/'); // full reload: every trace of the session is dropped
    } catch (err) {
      setDeleteError(err.message);
      setDeleting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-6 py-10">
      <h1 className="text-3xl font-extrabold text-graphite-900">My data and account</h1>

      <section className="card mt-8 p-6" aria-labelledby="export-h">
        <h2 id="export-h" className="text-lg font-bold text-graphite-900">Download my data</h2>
        <p className="mt-2 text-sm text-slate">
          Get a file with your profile, listings, enquiries, saved cars and activity. Passwords and
          security secrets are never included.
        </p>
        {exportError && <p className="notice notice-error mt-4" role="alert">{exportError}</p>}
        <button type="button" className="btn btn-outline mt-4" onClick={onExport} disabled={exporting}>
          {exporting ? 'Preparing…' : 'Download my data'}
        </button>
      </section>

      <section className="card mt-6 border-red-200 p-6" aria-labelledby="delete-h">
        <h2 id="delete-h" className="text-lg font-bold text-danger">Close my account</h2>
        <p className="mt-2 text-sm text-slate">
          This erases your personal details and photos and cannot be undone. You cannot close the account while you
          have a live auction or a booked viewing. Security records (which include IP addresses) are kept on purpose.
          Want a copy first? Download your data above.
        </p>
        <form onSubmit={onDelete} className="mt-4 space-y-4" noValidate>
          <div>
            <label className="label" htmlFor="del-pw">Current password</label>
            <input id="del-pw" type="password" className="field" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </div>
          <div>
            <label className="label" htmlFor="del-confirm">Type DELETE to confirm</label>
            <input id="del-confirm" className="field" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" required />
          </div>
          {deleteError && <p className="notice notice-error" role="alert">{deleteError}</p>}
          <button type="submit" className="btn btn-dark" disabled={deleting || !password || confirm !== 'DELETE'}>
            {deleting ? 'Closing…' : 'Close my account'}
          </button>
        </form>
      </section>

      <p className="mt-8 text-sm"><Link to="/account/security" className="font-semibold text-brand-500">Security settings →</Link></p>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/Account.jsx
// PROJECT: Rotavo Motors
// =============================================================
