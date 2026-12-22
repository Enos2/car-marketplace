/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/pages/AccountSecurity.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The account security centre for every signed-in user
//   (route: /account/security).
//
//     1. Email verification status, with a resend button.
//     2. Two-factor authentication (authenticator app):
//          - set up: confirm password, add the key to an app,
//            enter the first code, then receive 8 backup codes
//            (shown ONCE; the user must confirm they saved them)
//          - turn off (password + code); not offered to administrators
//          - generate new backup codes (password + code)
//     3. Change password (signs out all other devices).
//     4. Active sessions: every device that is signed in, with a
//        button to end any of them, and "Sign out everywhere".
//     5. Recent activity: the last security events of this account
//        (sign-ins, wrong passwords, password and two-factor changes),
//        with the ones the person did not cause highlighted, and a button
//        to download them as a CSV file.
//
//   Administrators are required to use two-factor authentication
//   before they can open any admin page.
// =============================================================

import { useCallback, useEffect, useState } from 'react';
import { authApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import PasswordField, { isStrongPassword } from '../components/PasswordField';
import SecurityCheckup from '../components/SecurityCheckup';
import ChangeEmailCard from '../components/ChangeEmailCard';
import ActivityExportButton from '../components/ActivityExportButton';

function formatWhen(value) {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' });
}

function groupKey(secret) {
  return String(secret || '').replace(/(.{4})/g, '$1 ').trim();
}

export default function AccountSecurity() {
  const { user, security, isAdmin, refresh, logoutEverywhere } = useAuth();

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-10">
      <p className="eyebrow eyebrow-dark">Account</p>
      <h1 className="mt-1 text-3xl sm:text-4xl font-extrabold text-graphite-900">Security</h1>
      <p className="mt-2 text-sm text-slate">
        Keep your Rotavo Motors account safe. Signed in as <strong>{user?.email}</strong>.
      </p>

      {isAdmin && !security.mfaVerified && (
        <div className="notice notice-warn mt-6" role="alert">
          Administrators must use two-factor authentication. Set it up below to unlock the admin area.
        </div>
      )}

      <div className="mt-8 space-y-6">
        <SecurityCheckup />
        <EmailCard emailVerified={security.emailVerified} />
        <ChangeEmailCard />
        <TwoFactorCard user={user} isAdmin={isAdmin} refresh={refresh} />
        <PasswordCard />
        <SessionsCard logoutEverywhere={logoutEverywhere} refresh={refresh} />
        <ActivityCard />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------
function Card({ title, description, status, children }) {
  return (
    <section className="card p-6 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-graphite-900">{title}</h2>
          {description && <p className="mt-1 text-sm text-slate max-w-xl">{description}</p>}
        </div>
        {status}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

// ---------- 1. Email ------------------------------------------
function EmailCard({ emailVerified }) {
  const [state, setState] = useState('idle'); // idle | sending | sent | error

  async function resend() {
    setState('sending');
    try {
      await authApi.resendVerification();
      setState('sent');
    } catch {
      setState('error');
    }
  }

  return (
    <Card
      title="Email address"
      description="A verified email lets us send you security alerts and password resets."
      status={
        <span className={`badge ${emailVerified ? 'badge-verified' : 'badge-pending'}`}>
          {emailVerified ? 'Verified' : 'Not verified'}
        </span>
      }
    >
      {emailVerified ? (
        <p className="text-sm text-graphite-700">Your email address is confirmed.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-dark" onClick={resend} disabled={state === 'sending' || state === 'sent'}>
            {state === 'sending' ? 'Sending…' : 'Send verification email'}
          </button>
          {state === 'sent' && <span className="text-sm text-success font-semibold">Sent. Check your inbox.</span>}
          {state === 'error' && <span className="text-sm text-danger">Could not send. Try again later.</span>}
        </div>
      )}
    </Card>
  );
}

// ---------- 2. Two-factor -------------------------------------
function TwoFactorCard({ user, isAdmin, refresh }) {
  const enabled = !!(user && user.mfa && user.mfa.enabled);

  const [mode, setMode] = useState('idle'); // idle | password | scan | backup | disable | regen
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState(null); // { secret, otpauthUri }
  const [backupCodes, setBackupCodes] = useState([]);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  function reset() {
    setMode('idle');
    setPassword('');
    setCode('');
    setSetup(null);
    setError(null);
  }

  async function run(fn) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err.message || 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  const startSetup = (e) => {
    e.preventDefault();
    run(async () => {
      const res = await authApi.mfaSetup(password);
      setSetup(res);
      setPassword('');
      setMode('scan');
    });
  };

  const confirmSetup = (e) => {
    e.preventDefault();
    run(async () => {
      const res = await authApi.mfaEnable(code.trim());
      setBackupCodes(res.backupCodes || []);
      setSaved(false);
      setCode('');
      setSetup(null);
      setMode('backup');
      await refresh();
    });
  };

  const disable = (e) => {
    e.preventDefault();
    run(async () => {
      await authApi.mfaDisable(password, code.trim());
      reset();
      setNotice('Two-factor authentication is now off.');
      await refresh();
    });
  };

  const regenerate = (e) => {
    e.preventDefault();
    run(async () => {
      const res = await authApi.mfaBackupCodes(password, code.trim());
      setBackupCodes(res.backupCodes || []);
      setSaved(false);
      setPassword('');
      setCode('');
      setMode('backup');
    });
  };

  function copyCodes() {
    const text = backupCodes.join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => setNotice('Backup codes copied.'),
        () => setNotice('Could not copy. Select the codes and copy them by hand.')
      );
    }
  }

  function downloadCodes() {
    const body =
      'Rotavo Motors backup codes\n' +
      'Each code works once. Keep this file somewhere safe and private.\n\n' +
      backupCodes.join('\n') +
      '\n';
    const url = URL.createObjectURL(new Blob([body], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'rotavo-motors-backup-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Card
      title="Two-factor authentication"
      description="Adds a 6-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator, Authy and others) to your sign-in, so a stolen password alone is not enough."
      status={
        <span className={`badge ${enabled ? 'badge-verified' : 'badge-pending'}`}>
          {enabled ? 'On' : 'Off'}
        </span>
      }
    >
      {notice && mode === 'idle' && <div className="notice notice-success mb-4" role="status">{notice}</div>}
      {error && <div className="notice notice-error mb-4" role="alert">{error}</div>}

      {/* ---- idle ---- */}
      {mode === 'idle' && !enabled && (
        <button type="button" className="btn btn-primary" onClick={() => { setNotice(null); setMode('password'); }}>
          Set up two-factor authentication
        </button>
      )}

      {mode === 'idle' && enabled && (
        <div className="flex flex-wrap gap-3">
          <button type="button" className="btn btn-outline" onClick={() => { setNotice(null); setMode('regen'); }}>
            New backup codes
          </button>
          {isAdmin ? (
            <p className="text-sm text-slate self-center">Administrators cannot turn two-factor authentication off.</p>
          ) : (
            <button type="button" className="btn btn-outline" onClick={() => { setNotice(null); setMode('disable'); }}>
              Turn off
            </button>
          )}
        </div>
      )}

      {/* ---- step 1: confirm password ---- */}
      {mode === 'password' && (
        <form onSubmit={startSetup} className="space-y-4 max-w-sm">
          <p className="text-sm text-graphite-700">Confirm your password to begin. This stops someone on a shared computer from adding their own device.</p>
          <PasswordField id="mfa-setup-password" label="Your password" value={password} onChange={setPassword} />
          <div className="flex gap-3">
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Please wait…' : 'Continue'}</button>
            <button type="button" className="btn btn-outline" onClick={reset}>Cancel</button>
          </div>
        </form>
      )}

      {/* ---- step 2: add key + confirm code ---- */}
      {mode === 'scan' && setup && (
        <form onSubmit={confirmSetup} className="space-y-5 max-w-lg">
          <ol className="list-decimal pl-5 space-y-3 text-sm text-graphite-700">
            <li>
              Open your authenticator app and add a new account. On a phone you can{' '}
              <a className="font-semibold text-brand-500 underline" href={setup.otpauthUri}>open it directly in your app</a>.
            </li>
            <li>
              Or type this key in by hand (account type: time-based):
              <div className="mt-2 rounded-lg bg-graphite-900 text-champagne font-mono text-base tracking-wider px-4 py-3 break-all select-all" aria-label="Setup key">
                {groupKey(setup.secret)}
              </div>
            </li>
            <li>Enter the 6-digit code your app shows now.</li>
          </ol>
          <div>
            <label htmlFor="mfa-confirm" className="label">6-digit code</label>
            <input
              id="mfa-confirm" type="text" inputMode="numeric" autoComplete="one-time-code" required
              maxLength={7} value={code} onChange={(e) => setCode(e.target.value)}
              className="field max-w-[12rem] tracking-[0.3em] text-center text-lg" placeholder="123456"
            />
          </div>
          <div className="flex gap-3">
            <button type="submit" className="btn btn-primary" disabled={busy || code.trim().length < 6}>
              {busy ? 'Checking…' : 'Turn on'}
            </button>
            <button type="button" className="btn btn-outline" onClick={reset}>Cancel</button>
          </div>
        </form>
      )}

      {/* ---- backup codes (shown once) ---- */}
      {mode === 'backup' && (
        <div className="space-y-4">
          <div className="notice notice-warn" role="alert">
            <strong>Save these backup codes now.</strong> Each one works once if you lose your phone.
            For your safety we cannot show them again.
          </div>
          <ul className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-sm" aria-label="Backup codes">
            {backupCodes.map((c) => (
              <li key={c} className="rounded-lg bg-graphite-900 text-white px-3 py-2 text-center tracking-wider select-all">{c}</li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn btn-outline" onClick={copyCodes}>Copy</button>
            <button type="button" className="btn btn-outline" onClick={downloadCodes}>Download .txt</button>
          </div>
          {notice && <p className="text-sm text-success font-semibold" role="status">{notice}</p>}
          <label className="flex items-start gap-3 text-sm text-graphite-700">
            <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="mt-1 h-4 w-4 accent-[#c93826]" />
            <span>I have saved my backup codes somewhere safe.</span>
          </label>
          <button
            type="button" className="btn btn-primary" disabled={!saved}
            onClick={() => { setBackupCodes([]); setNotice('Two-factor authentication is on.'); reset(); }}
          >
            Done
          </button>
        </div>
      )}

      {/* ---- turn off / new backup codes ---- */}
      {(mode === 'disable' || mode === 'regen') && (
        <form onSubmit={mode === 'disable' ? disable : regenerate} className="space-y-4 max-w-sm">
          <p className="text-sm text-graphite-700">
            {mode === 'disable'
              ? 'Confirm with your password and a current code to turn two-factor authentication off.'
              : 'Confirm with your password and a current code to replace your backup codes. Old codes stop working.'}
          </p>
          <PasswordField id="mfa-pw" label="Your password" value={password} onChange={setPassword} />
          <div>
            <label htmlFor="mfa-code2" className="label">6-digit code or backup code</label>
            <input
              id="mfa-code2" type="text" inputMode="numeric" autoComplete="one-time-code" required
              maxLength={20} value={code} onChange={(e) => setCode(e.target.value)} className="field"
            />
          </div>
          <div className="flex gap-3">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Please wait…' : mode === 'disable' ? 'Turn off' : 'Generate new codes'}
            </button>
            <button type="button" className="btn btn-outline" onClick={reset}>Cancel</button>
          </div>
        </form>
      )}
    </Card>
  );
}

// ---------- 3. Password ---------------------------------------
function PasswordCard() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setDone(false);
    if (!isStrongPassword(next)) {
      setError('Your new password must meet every rule below.');
      return;
    }
    setBusy(true);
    try {
      await authApi.changePassword(current, next);
      setCurrent('');
      setNext('');
      setDone(true);
    } catch (err) {
      setError(err.message || 'Could not change your password.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card
      title="Change password"
      description="After you change it, every other device is signed out."
    >
      <form onSubmit={submit} className="space-y-4 max-w-sm">
        <PasswordField id="current-password" label="Current password" value={current} onChange={setCurrent} />
        <PasswordField id="new-password" label="New password" value={next} onChange={setNext} autoComplete="new-password" showRules />
        {error && <div className="notice notice-error" role="alert">{error}</div>}
        {done && <div className="notice notice-success" role="status">Password changed. Other devices were signed out.</div>}
        <button type="submit" className="btn btn-dark" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
      </form>
    </Card>
  );
}

// ---------- 4. Sessions ---------------------------------------
function SessionsCard({ logoutEverywhere, refresh }) {
  const [sessions, setSessions] = useState(null);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await authApi.sessions();
      setSessions(res.data || []);
      setError(null);
    } catch (err) {
      setError(err.message || 'Could not load your sessions.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function revoke(session) {
    setBusyId(session.id);
    try {
      await authApi.revokeSession(session.id);
      if (session.current) {
        await refresh(); // this browser was signed out
      } else {
        await load();
      }
    } catch (err) {
      setError(err.message || 'Could not end that session.');
    } finally {
      setBusyId(null);
    }
  }

  async function everywhere() {
    if (!window.confirm('Sign out of every device, including this one?')) return;
    try {
      await logoutEverywhere();
    } catch (err) {
      setError(err.message || 'Could not sign out everywhere.');
    }
  }

  return (
    <Card
      title="Where you are signed in"
      description="If you see a device you do not recognise, end its session and change your password."
      status={
        <button type="button" className="btn btn-outline !py-2" onClick={everywhere}>
          Sign out everywhere
        </button>
      }
    >
      {error && <div className="notice notice-error mb-4" role="alert">{error}</div>}

      {!sessions && !error && <div className="skeleton h-16 w-full" aria-hidden="true" />}

      {sessions && sessions.length === 0 && <p className="text-sm text-slate">No active sessions found.</p>}

      {sessions && sessions.length > 0 && (
        <ul className="divide-y divide-ivory-200">
          {sessions.map((s) => (
            <li key={s.id} className="py-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-graphite-900 flex items-center gap-2">
                  {s.device}
                  {s.current && <span className="badge badge-verified">This device</span>}
                  {s.mfa && <span className="badge badge-featured">2FA</span>}
                </p>
                <p className="mt-1 text-xs text-slate">
                  IP {s.ip || 'unknown'} · Signed in {formatWhen(s.startedAt)} · Last active {formatWhen(s.lastUsedAt)}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-outline !py-2 !px-4"
                onClick={() => revoke(s)}
                disabled={busyId === s.id}
              >
                {busyId === s.id ? 'Ending…' : s.current ? 'Sign out' : 'End session'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------
function ActivityCard() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    authApi
      .activity()
      .then((res) => alive && setItems(res.data || []))
      .catch((err) => alive && setError(err.message || 'Could not load your recent activity.'));
    return () => {
      alive = false;
    };
  }, []);

  const attention = items ? items.filter((i) => i.attention).length : 0;

  return (
    <Card
      title="Recent activity"
      description="The latest security events on your account. If something here was not you, change your password and sign out everywhere."
      status={<ActivityExportButton />}
    >
      {error && <div className="notice notice-error mb-4" role="alert">{error}</div>}
      {!items && !error && <div className="skeleton h-16 w-full" aria-hidden="true" />}
      {items && items.length === 0 && <p className="text-sm text-slate">No activity recorded yet.</p>}
      {items && attention > 0 && (
        <p className="notice notice-warn mb-4" role="status">
          {attention} {attention === 1 ? 'event needs' : 'events need'} your attention (marked below).
        </p>
      )}
      {items && items.length > 0 && (
        <ul className="divide-y divide-ivory-200">
          {items.map((i, n) => (
            <li key={`${i.at}-${n}`} className="py-3 flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-graphite-900 flex flex-wrap items-center gap-2">
                  {i.label}
                  {i.attention && <span className="badge badge-pending">Check this</span>}
                </p>
                <p className="mt-0.5 text-xs text-slate">
                  {[i.device, i.address && `address ${i.address}`].filter(Boolean).join(' · ') || 'No device details'}
                </p>
              </div>
              <p className="text-xs text-slate whitespace-nowrap">{formatWhen(i.at)}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/AccountSecurity.jsx
// PROJECT: Rotavo Motors
// =============================================================