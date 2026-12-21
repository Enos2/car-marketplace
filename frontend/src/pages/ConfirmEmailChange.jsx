// =============================================================
// FILE: frontend/src/pages/ConfirmEmailChange.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Opens the link sent to the NEW address (/confirm-email-change?token=...).
//   The one-time token is sent to the server once and removed from the
//   address bar. When it works, the account is signed out everywhere
//   (the server ends every session), so the page sends the person to
//   sign in again with the new address.
// =============================================================

import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { authApi } from '../services/api';
import AuthShell from '../components/AuthShell';
import useI18n from '../i18n/useI18n';

export default function ConfirmEmailChange() {
  const { t } = useI18n();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const token = searchParams.get('token') || '';
  const started = useRef(false);

  const [status, setStatus] = useState(token ? 'working' : 'missing'); // working | ok | failed | missing
  const [message, setMessage] = useState('');

  useEffect(() => {
    // Single use token: submit once (StrictMode runs effects twice in development).
    if (!token || started.current) return;
    started.current = true;

    navigate('/confirm-email-change', { replace: true });

    authApi
      .confirmEmailChange(token)
      .then(() => setStatus('ok'))
      .catch((err) => {
        setStatus('failed');
        setMessage(err.code === 'TOKEN_INVALID' ? t('cec.invalid') : err.message || t('cec.failed'));
      });
  }, [token, navigate, t]);

  return (
    <AuthShell
      title={status === 'ok' ? t('cec.okTitle') : status === 'working' ? t('cec.working') : t('cec.problem')}
    >
      {status === 'working' && <div className="notice notice-info" role="status">{t('cec.wait')}</div>}

      {status === 'ok' && (
        <div className="space-y-5">
          <div className="notice notice-success" role="status">{t('cec.done')}</div>
          <Link to="/signin" className="btn btn-primary w-full">{t('signin.title')}</Link>
        </div>
      )}

      {(status === 'failed' || status === 'missing') && (
        <div className="space-y-5">
          <div className="notice notice-error" role="alert">
            {status === 'missing' ? t('cec.missing') : message}
          </div>
          <p className="text-sm text-slate">{t('cec.hint')}</p>
          <Link to="/signin" className="btn btn-dark w-full">{t('signin.title')}</Link>
        </div>
      )}
    </AuthShell>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/ConfirmEmailChange.jsx
// PROJECT: Rotavo Motors
// =============================================================