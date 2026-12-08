// =============================================================
// FILE: frontend/src/pages/TeamAccept.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Landing page for the emailed team invitation (/team/accept?token=...).
//   The person must be signed in with a seller account that uses the
//   invited email address. Nothing happens until they press Accept.
// =============================================================

import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { teamApi } from '../services/api';

export default function TeamAccept() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [state, setState] = useState('idle'); // idle | working | done | failed
  const [error, setError] = useState('');

  async function accept() {
    setState('working');
    setError('');
    try {
      await teamApi.accept(token);
      setState('done');
    } catch (e) {
      setError(e.message);
      setState('failed');
    }
  }

  return (
    <div className="mx-auto max-w-lg px-6 py-16">
      <h1 className="text-3xl font-extrabold text-zinc-900">Team invitation</h1>

      {!token && <p className="notice notice-error mt-6" role="alert">This invitation link is incomplete.</p>}

      {token && state !== 'done' && (
        <>
          <p className="mt-4 text-sm text-zinc-600">
            A dealer invited you to help manage their listings. You must be signed in with a seller account that uses the
            email address the invitation was sent to.
          </p>
          {state === 'failed' && <p className="notice notice-error mt-6" role="alert">{error}</p>}
          <button
            type="button"
            onClick={accept}
            disabled={state === 'working'}
            className="mt-6 rounded-full bg-brand-500 text-white px-6 py-3 text-sm font-semibold hover:bg-brand-hover disabled:opacity-50"
          >
            {state === 'working' ? 'Accepting…' : 'Accept invitation'}
          </button>
        </>
      )}

      {state === 'done' && (
        <>
          <p className="notice notice-success mt-6" role="status">You are on the team.</p>
          <Link to="/seller/team" className="mt-6 inline-block text-sm font-semibold text-brand-500 hover:text-brand-hover">
            Open your team page →
          </Link>
        </>
      )}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/TeamAccept.jsx
// PROJECT: Rotavo Motors
// =============================================================
