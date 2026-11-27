// =============================================================
// FILE: frontend/src/pages/SignIn.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Sign in to Rotavo Motors. Two steps:
//     1. Email and password.
//     2. If the account has two-factor authentication, a second
//        screen asks for the 6-digit code from the authenticator
//        app (or a one-time backup code).
//   After sign in the user is sent back to the page they were
//   trying to open, otherwise to their dashboard. An administrator
//   who has not yet set up two-factor goes straight to the account
//   security page.
//
//   The error for a wrong email, a wrong password and a locked
//   account is deliberately identical, so the form cannot be used
//   to discover which emails have accounts.
// =============================================================

import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AuthShell from '../components/AuthShell';
import PasswordField from '../components/PasswordField';

/** Only allow in-app paths as a "return to" target (prevents open redirects). */
function safeReturnPath(value) {
  if (typeof value !== 'string') return null;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return null;
  return value;
}

export default function SignIn() {
  const { login, completeMfa } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [challengeToken, setChallengeToken] = useState(null);
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  function goAfterSignIn(user) {
    const back = safeReturnPath(location.state?.from);
    if (user.role === 'admin' && !(user.mfa && user.mfa.enabled)) {
      navigate('/account/security', { replace: true });
    } else if (back) {
      navigate(back, { replace: true });
    } else if (user.role === 'admin') {
      navigate('/admin', { replace: true });
    } else if (user.role === 'seller') {
      navigate('/seller', { replace: true });
    } else {
      navigate('/', { replace: true });
    }
  }

  async function handlePassword(e) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const result = await login(email.trim(), password);
      if (result.mfaRequired) {
        setChallengeToken(result.challengeToken);
        setPassword('');
      } else {
        goAfterSignIn(result.user);
      }
    } catch (err) {
      setError(err.message || 'Sign in failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCode(e) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const result = await completeMfa(challengeToken, code.trim());
      goAfterSignIn(result.user);
    } catch (err) {
      if (err.code === 'MFA_CHALLENGE_EXPIRED') {
        setChallengeToken(null);
        setCode('');
        setError('That verification expired. Please sign in again.');
      } else {
        setError(err.message || 'Verification failed');
        setCode('');
      }
    } finally {
      setSubmitting(false);
    }
  }

  // ---------- Step 2: authenticator code ----------
  if (challengeToken) {
    return (
      <AuthShell
        title="Two-factor verification"
        subtitle="Open your authenticator app and enter the 6-digit code for Rotavo Motors. You can also use one of your backup codes."
        footer={
          <button
            type="button"
            className="font-semibold text-brand-500 hover:text-brand-700"
            onClick={() => { setChallengeToken(null); setCode(''); setError(null); }}
          >
            ← Use a different account
          </button>
        }
      >
        <form onSubmit={handleCode} className="space-y-5" noValidate>
          <div>
            <label htmlFor="mfa-code" className="label">Verification code</label>
            <input
              id="mfa-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              required
              maxLength={20}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="field tracking-[0.3em] text-center text-lg"
              placeholder="123456"
            />
          </div>

          {error && <div className="notice notice-error" role="alert">{error}</div>}

          <button type="submit" disabled={submitting || code.trim().length < 6} className="btn btn-primary w-full">
            {submitting ? 'Verifying…' : 'Verify and sign in'}
          </button>
        </form>
      </AuthShell>
    );
  }

  // ---------- Step 1: email and password ----------
  return (
    <AuthShell
      title="Sign in"
      subtitle="Welcome back. Enter your details to continue."
      footer={
        <>
          New to Rotavo Motors?{' '}
          <Link to="/signup" className="font-semibold text-brand-500 hover:text-brand-700">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={handlePassword} className="space-y-5">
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

        <PasswordField id="password" label="Password" value={password} onChange={setPassword} />

        <div className="text-right -mt-2">
          <Link to="/forgot-password" className="text-sm font-semibold text-brand-500 hover:text-brand-700">
            Forgot your password?
          </Link>
        </div>

        {error && <div className="notice notice-error" role="alert">{error}</div>}

        <button type="submit" disabled={submitting} className="btn btn-primary w-full">
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </AuthShell>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/SignIn.jsx
// =============================================================
