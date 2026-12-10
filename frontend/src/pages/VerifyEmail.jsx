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
import useI18n from '../i18n/useI18n';

export default function VerifyEmail() {
  const { t } = useI18n();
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
            ? t('ve.invalid')
            : err.message || t('ve.failed')
        );
      });
  }, [token, navigate, refresh, t]);

  return (
    <AuthShell
      title={
        status === 'ok' ? t('ve.okTitle') : status === 'working' ? t('ve.working') : t('ve.problem')
      }
    >
      {status === 'working' && (
        <div className="notice notice-info" role="status">{t('ve.wait')}</div>
      )}

      {status === 'ok' && (
        <div className="space-y-5">
          <div className="notice notice-success" role="status">
            {t('ve.thanks')}
          </div>
          <Link to="/" className="btn btn-primary w-full">{t('ve.continue')}</Link>
        </div>
      )}

      {(status === 'failed' || status === 'missing') && (
        <div className="space-y-5">
          <div className="notice notice-error" role="alert">
            {status === 'missing' ? t('ve.missing') : message}
          </div>
          <p className="text-sm text-slate">
            {isAuthenticated
              ? t('ve.hintIn')
              : t('ve.hintOut')}
          </p>
          <Link to={isAuthenticated ? '/' : '/signin'} className="btn btn-dark w-full">
            {isAuthenticated ? t('ve.home') : t('signin.title')}
          </Link>
        </div>
      )}
    </AuthShell>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/VerifyEmail.jsx
// PROJECT: Rotavo Motors
// =============================================================