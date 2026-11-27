// =============================================================
// FILE: frontend/src/pages/ResetPassword.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Choose a new password using the link from the reset email
//   (/reset-password?token=...).
//
//   Security details:
//     - The token is read once into memory and immediately removed
//       from the address bar, so it is not left in browser history
//       or sent to other sites in a Referer header.
//     - On success the server signs out every device; the user
//       signs in again with the new password.
// =============================================================

import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { authApi } from '../services/api';
import AuthShell from '../components/AuthShell';
import PasswordField, { isStrongPassword } from '../components/PasswordField';

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [token] = useState(() => searchParams.get('token') || '');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(null);

  // Remove the token from the URL as soon as it has been captured.
  useEffect(() => {
    if (searchParams.get('token')) navigate('/reset-password', { replace: true });
  }, [searchParams, navigate]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    if (!isStrongPassword(password)) {
      setError('Please choose a password that meets every rule below.');
      return;
    }

    setSubmitting(true);
    try {
      await authApi.resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(
        err.code === 'TOKEN_INVALID'
          ? 'This reset link is invalid or has expired. Please request a new one.'
          : err.message || 'Could not reset your password.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (!token && !done) {
    return (
      <AuthShell title="Reset link needed" subtitle="Open the link from your reset email, or request a new one.">
        <Link to="/forgot-password" className="btn btn-primary w-full">Request a reset link</Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={done ? 'Password updated' : 'Choose a new password'}
      subtitle={done ? 'You have been signed out of all devices.' : 'Pick something you do not use anywhere else.'}
    >
      {done ? (
        <div className="space-y-5">
          <div className="notice notice-success" role="status">Your password has been changed.</div>
          <Link to="/signin" className="btn btn-primary w-full">Sign in</Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          <PasswordField
            id="new-password"
            label="New password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            showRules
          />

          {error && (
            <div className="notice notice-error" role="alert">
              {error}{' '}
              {error.includes('request a new one') && (
                <Link to="/forgot-password" className="font-semibold underline">Request a new link</Link>
              )}
            </div>
          )}

          <button type="submit" disabled={submitting} className="btn btn-primary w-full">
            {submitting ? 'Saving…' : 'Save new password'}
          </button>
        </form>
      )}
    </AuthShell>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/ResetPassword.jsx
// =============================================================
