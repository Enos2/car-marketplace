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
//     - A verification email is sent after sign-up; the site shows
//       a banner until the address is confirmed.
// =============================================================

import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AuthShell from '../components/AuthShell';
import PasswordField, { isStrongPassword } from '../components/PasswordField';

const ROLES = [
  { value: 'buyer', title: 'I want to buy', text: 'Browse, save cars and book viewings.' },
  { value: 'seller', title: 'I want to sell', text: 'List vehicles and manage enquiries.' },
];

export default function SignUp() {
  const { register } = useAuth();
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
      setError('Please choose a password that meets every rule below.');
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
      });
      navigate(user.role === 'seller' ? '/seller' : '/', { replace: true });
    } catch (err) {
      const details = Array.isArray(err.details)
        ? ` (${err.details.map((d) => d.message || d.msg).filter(Boolean).join(', ')})`
        : '';
      setError((err.message || 'Registration failed') + details);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="Buy, sell and manage vehicles on Rotavo Motors."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/signin" className="font-semibold text-brand-500 hover:text-brand-700">Sign in</Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <fieldset>
          <legend className="label">What would you like to do?</legend>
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
                <span className="block text-sm font-bold text-graphite-900">{r.title}</span>
                <span className="block mt-1 text-xs text-slate">{r.text}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor="name" className="label">Full name</label>
          <input
            id="name" type="text" required minLength={2} maxLength={120} autoComplete="name"
            value={name} onChange={(e) => setName(e.target.value)} className="field"
          />
        </div>

        <div>
          <label htmlFor="email" className="label">Email</label>
          <input
            id="email" type="email" required autoComplete="email"
            value={email} onChange={(e) => setEmail(e.target.value)} className="field"
          />
        </div>

        <div>
          <label htmlFor="phone" className="label">Phone (optional)</label>
          <input
            id="phone" type="tel" autoComplete="tel" maxLength={32}
            value={phone} onChange={(e) => setPhone(e.target.value)} className="field"
          />
          <p className="field-hint">Only shared with a seller or buyer when you choose to.</p>
        </div>

        <PasswordField
          id="password"
          label="Password"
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
            I agree to the{' '}
            <Link to="/terms" className="font-semibold text-brand-500 underline">Terms</Link> and have read the{' '}
            <Link to="/privacy" className="font-semibold text-brand-500 underline">Privacy notice</Link>.
          </span>
        </label>

        {error && <div className="notice notice-error" role="alert">{error}</div>}

        <button type="submit" disabled={submitting || !agree} className="btn btn-primary w-full">
          {submitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>
    </AuthShell>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/SignUp.jsx
// =============================================================
