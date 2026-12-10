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
import useI18n from '../i18n/useI18n';

export default function ResetPassword() {
  const { t } = useI18n();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [token] = useState(() => searchParams.get('token') || '');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(null);
  const [expired, setExpired] = useState(false);

  // Remove the token from the URL as soon as it has been captured.
  useEffect(() => {
    if (searchParams.get('token')) navigate('/reset-password', { replace: true });
  }, [searchParams, navigate]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setExpired(false);

    if (!isStrongPassword(password)) {
      setError(t('rp.rules'));
      return;
    }

    setSubmitting(true);
    try {
      await authApi.resetPassword(token, password);
      setDone(true);
    } catch (err) {
      const bad = err.code === 'TOKEN_INVALID';
      setExpired(bad);
      setError(bad ? t('rp.invalid') : err.message || t('rp.failed'));
    } finally {
      setSubmitting(false);
    }
  }

  if (!token && !done) {
    return (
      <AuthShell title={t('rp.needTitle')} subtitle={t('rp.needSub')}>
        <Link to="/forgot-password" className="btn btn-primary w-full">{t('rp.request')}</Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={done ? t('rp.doneTitle') : t('rp.newTitle')}
      subtitle={done ? t('rp.doneSub') : t('rp.newSub')}
    >
      {done ? (
        <div className="space-y-5">
          <div className="notice notice-success" role="status">{t('rp.changed')}</div>
          <Link to="/signin" className="btn btn-primary w-full">{t('signin.title')}</Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          <PasswordField
            id="new-password"
            label={t('rp.label')}
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            showRules
          />

          {error && (
            <div className="notice notice-error" role="alert">
              {error}{' '}
              {expired && (
                <Link to="/forgot-password" className="font-semibold underline">{t('rp.newLink')}</Link>
              )}
            </div>
          )}

          <button type="submit" disabled={submitting} className="btn btn-primary w-full">
            {submitting ? t('rp.saving') : t('rp.save')}
          </button>
        </form>
      )}
    </AuthShell>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/ResetPassword.jsx
// PROJECT: Rotavo Motors
// =============================================================