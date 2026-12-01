// =============================================================
// FILE: frontend/src/pages/VerifyEmail.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Confirms an email address using the link in the verification
//   email (/verify-email?token=...). The one-time token is sent to
//   the server once and removed from the address bar. If the link
//   has expired the user can request a fresh one after signing in.
// =============================================================

import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { authApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import AuthShell from '../components/AuthShell';

export default function VerifyEmail() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { refresh, isAuthenticated } = useAuth();

  const token = searchParams.get('token') || '';
  const started = useRef(false);

  const [status, setStatus] = useState(token ? 'working' : 'missing'); // working | ok | failed | missing
  const [message, setMessage] = useState('');

  useEffect(() => {
    // The token is single use, so make sure it is only submitted once
    // (React StrictMode runs effects twice in development).
    if (!token || started.current) return;
    started.current = true;

    navigate('/verify-email', { replace: true });

    authApi
      .verifyEmail(token)
      .then(() => {
        setStatus('ok');
        return refresh();
      })
      .catch((err) => {
        setStatus('failed');
        setMessage(
          err.code === 'TOKEN_INVALID'
            ? 'This verification link is invalid or has expired.'
            : err.message || 'We could not verify your email.'
        );
      });
  }, [token, navigate, refresh]);

  return (
    <AuthShell
      title={
        status === 'ok' ? 'Email verified' : status === 'working' ? 'Verifying your email…' : 'Verification problem'
      }
    >
      {status === 'working' && (
        <div className="notice notice-info" role="status">Please wait a moment.</div>
      )}

      {status === 'ok' && (
        <div className="space-y-5">
          <div className="notice notice-success" role="status">
            Thank you. Your email address is confirmed.
          </div>
          <Link to="/" className="btn btn-primary w-full">Continue to Rotavo Motors</Link>
        </div>
      )}

      {(status === 'failed' || status === 'missing') && (
        <div className="space-y-5">
          <div className="notice notice-error" role="alert">
            {status === 'missing' ? 'This page needs the link from your verification email.' : message}
          </div>
          <p className="text-sm text-slate">
            {isAuthenticated
              ? 'You can request a new verification email from the banner at the top of any page.'
              : 'Sign in, then request a new verification email from the banner at the top of the page.'}
          </p>
          <Link to={isAuthenticated ? '/' : '/signin'} className="btn btn-dark w-full">
            {isAuthenticated ? 'Go to home' : 'Sign in'}
          </Link>
        </div>
      )}
    </AuthShell>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/VerifyEmail.jsx
// =============================================================
