// =============================================================
// FILE: frontend/src/pages/Unsubscribe.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The page behind the "Stop these emails with one click" link in the
//   weekly digest emails (/unsubscribe?t=...). Works without signing in.
//   The link only shows a button: nothing is changed until the person
//   presses it, so an email scanner that opens the link cannot switch
//   anyone's emails off. The token is moved out of the address bar as soon
//   as the page opens. Pressing the button sends it to POST /api/unsubscribe,
//   which turns email alerts off for that account.
// =============================================================

import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import AuthShell from '../components/AuthShell';
import useI18n from '../i18n/useI18n';

export default function Unsubscribe() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [token] = useState(() => params.get('t') || '');
  const [status, setStatus] = useState(token ? 'ready' : 'missing'); // ready | working | done | invalid | failed | missing

  useEffect(() => {
    if (token) navigate('/unsubscribe', { replace: true });
  }, [token, navigate]);

  async function stop() {
    setStatus('working');
    try {
      await api.post('/unsubscribe', { token });
      setStatus('done');
    } catch (err) {
      setStatus(err && err.status === 400 ? 'invalid' : 'failed');
    }
  }

  return (
    <AuthShell title={status === 'done' ? t('un.doneTitle') : t('un.title')}>
      {(status === 'ready' || status === 'working') && (
        <div className="space-y-5">
          <p className="text-sm text-slate">{t('un.ask')}</p>
          <button type="button" className="btn btn-primary w-full" onClick={stop} disabled={status === 'working'}>
            {status === 'working' ? t('un.working') : t('un.button')}
          </button>
          <p className="text-xs text-slate">{t('un.note')}</p>
        </div>
      )}

      {status === 'done' && (
        <div className="space-y-5">
          <div className="notice notice-success" role="status">{t('un.done')}</div>
          <Link to="/" className="btn btn-dark w-full">{t('ve.continue')}</Link>
        </div>
      )}

      {(status === 'invalid' || status === 'missing' || status === 'failed') && (
        <div className="space-y-5">
          <div className="notice notice-error" role="alert">
            {status === 'failed' ? t('un.failed') : t('un.invalid')}
          </div>
          <Link to="/notifications/preferences" className="btn btn-dark w-full">{t('un.settings')}</Link>
        </div>
      )}
    </AuthShell>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/Unsubscribe.jsx
// PROJECT: Rotavo Motors
// =============================================================