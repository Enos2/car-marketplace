// =============================================================
// FILE: frontend/src/components/AuthShell.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Branded split-screen layout shared by every sign-in related
//   page (sign in, sign up, forgot password, reset password, verify
//   email). The left panel (large screens only) carries the brand
//   and the reasons to trust the platform; the right panel holds
//   the form passed in as children.
// =============================================================

import { Link } from 'react-router-dom';
import Logo from './Logo';

const POINTS = [
  'Passwords are stored as one-way hashes. We can never read yours.',
  'Optional two-factor sign-in protects your account even if a password leaks.',
  'You can see and end every signed-in device from your account.',
];

export default function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] min-h-[calc(100vh-68px)]">
      <aside className="hidden lg:flex hero-bg on-dark text-white flex-col justify-between p-12">
        <Link to="/" aria-label="Rotavo Motors home">
          <Logo tone="light" />
        </Link>
        <div>
          <p className="eyebrow">Buy with confidence</p>
          <h2 className="mt-3 text-4xl font-extrabold leading-tight">
            Your account is protected from day one.
          </h2>
          <ul className="mt-8 space-y-4 text-sm text-zinc-300">
            {POINTS.map((p) => (
              <li key={p} className="flex gap-3">
                <svg className="w-5 h-5 shrink-0 text-champagne mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m5 12.5 4.5 4.5L19 7.5" />
                </svg>
                <span>{p}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-zinc-500">© {new Date().getFullYear()} Rotavo Motors</p>
      </aside>

      <section className="flex items-center justify-center px-4 sm:px-8 py-12">
        <div className="w-full max-w-md">
          <h1 className="text-3xl font-extrabold text-graphite-900">{title}</h1>
          {subtitle && <p className="mt-2 text-sm text-slate">{subtitle}</p>}
          <div className="mt-8">{children}</div>
          {footer && <div className="mt-6 text-sm text-slate">{footer}</div>}
        </div>
      </section>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/AuthShell.jsx
// =============================================================
