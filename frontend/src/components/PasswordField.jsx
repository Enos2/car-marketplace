// =============================================================
// FILE: frontend/src/components/PasswordField.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Password input with a show/hide button and, optionally, a live
//   checklist of the server's password rules:
//     at least 10 characters, an uppercase letter, a lowercase
//     letter and a number (the same rules the API enforces in
//     backend/src/validators/authValidators.js).
//   Used by sign in, sign up, reset password and account security.
//
//   PASSWORD_RULES and isStrongPassword are exported next to the
//   component on purpose so the forms share one rule list; the
//   fast-refresh lint rule is switched off for that reason.
// =============================================================

/* eslint-disable react-refresh/only-export-components */

import { useState } from 'react';
import useI18n from '../i18n/useI18n';

export const PASSWORD_RULES = [
  { id: 'len', labelKey: 'pw.len', test: (v) => v.length >= 10 },
  { id: 'upper', labelKey: 'pw.upper', test: (v) => /[A-Z]/.test(v) },
  { id: 'lower', labelKey: 'pw.lower', test: (v) => /[a-z]/.test(v) },
  { id: 'num', labelKey: 'pw.num', test: (v) => /[0-9]/.test(v) },
];

/** True when the password satisfies every rule (and is not absurdly long). */
export function isStrongPassword(value) {
  return value.length <= 128 && PASSWORD_RULES.every((r) => r.test(value));
}

export default function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete = 'current-password',
  showRules = false,
  required = true,
  disabled = false,
}) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);

  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          required={required}
          disabled={disabled}
          autoComplete={autoComplete}
          maxLength={128}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="field pr-12"
          aria-describedby={showRules ? `${id}-rules` : undefined}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? t('pw.hide') : t('pw.show')}
          aria-pressed={visible}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-graphite-900"
        >
          {visible ? <EyeOffIcon /> : <EyeIcon />}
        </button>
      </div>

      {showRules && (
        <ul id={`${id}-rules`} className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
          {PASSWORD_RULES.map((rule) => {
            const ok = rule.test(value);
            return (
              <li key={rule.id} className={`flex items-center gap-1.5 ${ok ? 'text-success' : 'text-slate'}`}>
                <span aria-hidden="true" className="font-bold w-3 text-center">{ok ? '✓' : '•'}</span>
                <span>
                  {t(rule.labelKey)}
                  <span className="sr-only">{` (${ok ? t('pw.done') : t('pw.required')})`}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function EyeIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-6.5 0-10-8-10-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c6.5 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19M1 1l22 22" />
      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
    </svg>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/PasswordField.jsx
// =============================================================
