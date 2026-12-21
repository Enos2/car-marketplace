// =============================================================
// FILE: frontend/src/components/ChangeEmailCard.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   "Change email address" card on the account security page.
//   The person gives the new address and their current password.
//   We always answer the same way ("if that address can be used, we
//   sent a link to it"), so the form never reveals whether an address
//   already has an account. The address only changes when the link
//   sent to the NEW inbox is opened; the old inbox is warned.
//   Account security text is English-only (like the rest of the page).
// =============================================================

import { useState } from 'react';
import { authApi } from '../services/api';
import PasswordField from './PasswordField';

export default function ChangeEmailCard() {
  const [open, setOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [sentTo, setSentTo] = useState('');

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      await authApi.changeEmail(password, newEmail.trim());
      setSentTo(newEmail.trim());
      setPassword('');
      setNewEmail('');
      setOpen(false);
    } catch (err) {
      if (err.code === 'MFA_REQUIRED') {
        setError('Please confirm your two-factor code first: sign out, sign in again with your code, then try again.');
      } else if (err.code === 'BAD_PASSWORD') {
        setError('That password is not right.');
      } else {
        setError(err.message || 'Could not start the change. Try again later.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card p-6 sm:p-7">
      <h2 className="text-lg font-bold text-graphite-900">Change email address</h2>
      <p className="mt-1 text-sm text-slate max-w-xl">
        We send a link to the new address and a warning to the old one. Nothing changes until you open the link.
        When it changes, every device is signed out.
      </p>

      <div className="mt-5">
        {sentTo && (
          <div className="notice notice-success mb-4" role="status">
            If that address can be used, we sent a confirmation link to it. The link works for 60 minutes.
          </div>
        )}

        {!open ? (
          <button type="button" className="btn btn-dark" onClick={() => { setOpen(true); setSentTo(''); }}>
            Change email address
          </button>
        ) : (
          <form onSubmit={submit} className="space-y-4 max-w-sm">
            <div>
              <label htmlFor="new-email" className="label">New email address</label>
              <input
                id="new-email"
                type="email"
                className="field"
                autoComplete="email"
                maxLength={254}
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
              />
            </div>
            <PasswordField id="change-email-password" label="Current password" value={password} onChange={setPassword} />
            {error && <div className="notice notice-error" role="alert">{error}</div>}
            <div className="flex gap-3">
              <button type="submit" className="btn btn-dark" disabled={busy || !newEmail || !password}>
                {busy ? 'Sending…' : 'Send confirmation link'}
              </button>
              <button type="button" className="btn btn-outline" onClick={() => { setOpen(false); setError(null); }}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/ChangeEmailCard.jsx
// PROJECT: Rotavo Motors
// =============================================================