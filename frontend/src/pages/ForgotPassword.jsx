// =============================================================
// FILE: frontend/src/pages/ForgotPassword.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Ask for a password-reset email. The page shows the same
//   confirmation whether or not an account exists for the address,
//   so it cannot be used to find out who is registered. The reset
//   link in the email works once and expires after 30 minutes.
// =============================================================

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { authApi } from '../services/api';
import AuthShell from '../components/AuthShell';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await authApi.forgotPassword(email.trim());
      setSent(true);
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter the email you signed up with and we will send you a reset link."
      footer={
        <Link to="/signin" className="font-semibold text-brand-500 hover:text-brand-700">
          ← Back to sign in
        </Link>
      }
    >
      {sent ? (
        <div className="notice notice-success" role="status">
          If an account exists for that email, a reset link is on its way. It works once and
          expires in 30 minutes. Check your spam folder if you do not see it.
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="email" className="label">Email</label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="field"
            />
          </div>

          {error && <div className="notice notice-error" role="alert">{error}</div>}

          <button type="submit" disabled={submitting} className="btn btn-primary w-full">
            {submitting ? 'Sending…' : 'Send reset link'}
          </button>
        </form>
      )}
    </AuthShell>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/ForgotPassword.jsx
// =============================================================
