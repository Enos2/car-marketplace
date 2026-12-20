// =============================================================
// FILE: frontend/src/pages/SignUp.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Create a Rotavo Motors account as a buyer or a seller.
//     - Clear role choice (buyer or seller). The administrator role
//       can never be chosen here; the server ignores it.
//     - Live password rules (10+ characters, upper, lower, number),
//       matching the server validation.
//     - A verification email is sent after sign-up, in the language
//       being read; the site shows a banner until the address is
//       confirmed.
// =============================================================

import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AuthShell from '../components/AuthShell';
import PasswordField, { isStrongPassword } from '../components/PasswordField';
import useI18n from '../i18n/useI18n';

const ROLES = [
  { value: 'buyer', title: 'signup.buyTitle', text: 'signup.buyText' },
  { value: 'seller', title: 'signup.sellTitle', text: 'signup.sellText' },
];

export default function SignUp() {
  const { register } = useAuth();
  const { t, lang } = useI18n();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('buyer');
  const [phone, setPhone] = useState('');
  const [agree, setAgree] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    if (!isStrongPassword(password)) {
      setError(t('signup.weak'));
      return;
    }

    setSubmitting(true);
    try {
      const user = await register({
        name: name.trim(),
        email: email.trim(),
        password,
        role,
        phone: phone.trim(),
        language: lang, // so the emails we send are in the language being read
      });
      navigate(user.role === 'seller' ? '/seller' : '/', { replace: true });
    } catch (err) {
      const details = Array.isArray(err.details)
        ? ` (${err.details.map((d) => d.message || d.msg).filter(Boolean).join(', ')})`
        : '';
      setError((err.message || t('signup.failed')) + details);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title={t('signup.title')}
      subtitle={t('signup.subtitle')}
      footer={
        <>
          {t('signup.have')}{' '}
          <Link to="/signin" className="font-semibold text-brand-500 hover:text-brand-700">{t('signin.title')}</Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <fieldset>
          <legend className="label">{t('signup.roleLegend')}</legend>
          <div className="grid grid-cols-2 gap-3">
            {ROLES.map((r) => (
              <label
                key={r.value}
                className={`cursor-pointer rounded-xl border-2 p-3 transition-colors ${
                  role === r.value ? 'border-brand-500 bg-brand-50' : 'border-zinc-200 bg-white hover:border-zinc-400'
                }`}
              >
                <input
                  type="radio"
                  name="role"
                  value={r.value}
                  checked={role === r.value}
                  onChange={() => setRole(r.value)}
                  className="sr-only"
                />
                <span className="block text-sm font-bold text-graphite-900">{t(r.title)}</span>
                <span className="block mt-1 text-xs text-slate">{t(r.text)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor="name" className="label">{t('signup.name')}</label>
          <input
            id="name" type="text" required minLength={2} maxLength={120} autoComplete="name"
            value={name} onChange={(e) => setName(e.target.value)} className="field"
          />
        </div>

        <div>
          <label htmlFor="email" className="label">{t('signin.email')}</label>
          <input
            id="email" type="email" required autoComplete="email"
            value={email} onChange={(e) => setEmail(e.target.value)} className="field"
          />
        </div>

        <div>
          <label htmlFor="phone" className="label">{t('signup.phone')}</label>
          <input
            id="phone" type="tel" autoComplete="tel" maxLength={32}
            value={phone} onChange={(e) => setPhone(e.target.value)} className="field"
          />
          <p className="field-hint">{t('signup.phoneHint')}</p>
        </div>

        <PasswordField
          id="password"
          label={t('signin.password')}
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          showRules
        />

        <label className="flex items-start gap-3 text-sm text-graphite-700">
          <input
            type="checkbox"
            required
            checked={agree}
            onChange={(e) => setAgree(e.target.checked)}
            className="mt-1 h-4 w-4 accent-[#c93826]"
          />
          <span>
            {t('signup.agree')}{' '}
            <Link to="/terms" className="font-semibold text-brand-500 underline">{t('signup.terms')}</Link> {t('signup.andRead')}{' '}
            <Link to="/privacy" className="font-semibold text-brand-500 underline">{t('signup.privacy')}</Link>.
          </span>
        </label>

        {error && <div className="notice notice-error" role="alert">{error}</div>}

        <button type="submit" disabled={submitting || !agree} className="btn btn-primary w-full">
          {submitting ? t('signup.creating') : t('signup.submit')}
        </button>
      </form>
    </AuthShell>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/SignUp.jsx
// PROJECT: Rotavo Motors
// =============================================================