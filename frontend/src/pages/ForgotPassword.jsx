// =============================================================
// FILE: frontend/src/pages/ForgotPassword.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Ask for a password-reset email. The page shows the same
//   confirmation whether or not an account exists for the address,
//   so it cannot be used to find out who is registered. The reset
//   link in the email works once and expires after 30 minutes. The
//   language being read is sent along, so the email is in it.
// =============================================================

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { authApi } from '../services/api';
import AuthShell from '../components/AuthShell';
import useI18n from '../i18n/useI18n';

export default function ForgotPassword() {
  const { t, lang } = useI18n();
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
      await authApi.forgotPassword(email.trim(), lang);
      setSent(true);
    } catch (err) {
      setError(err.message || t('fp.error'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title={t('fp.title')}
      subtitle={t('fp.subtitle')}
      footer={
        <Link to="/signin" className="font-semibold text-brand-500 hover:text-brand-700">
          {t('fp.back')}
        </Link>
      }
    >
      {sent ? (
        <div className="notice notice-success" role="status">
          {t('fp.sent')}
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="email" className="label">{t('signin.email')}</label>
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
            {submitting ? t('fp.sending') : t('fp.send')}
          </button>
        </form>
      )}
    </AuthShell>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/ForgotPassword.jsx
// PROJECT: Rotavo Motors
// =============================================================