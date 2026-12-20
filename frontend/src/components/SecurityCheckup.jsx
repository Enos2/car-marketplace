// =============================================================
// FILE: frontend/src/components/SecurityCheckup.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The "Security checkup" card at the top of the account security page:
//   a short list of things that make the signed-in person's own account
//   safer, each marked done or worth doing, with a one-line summary
//   ("4 of 6 done"). The list comes from GET /api/auth/checkup; the page
//   below has the buttons to act on each item. If it cannot be loaded the
//   card says so and the rest of the page keeps working.
// =============================================================

import { useEffect, useState } from 'react';
import { authApi } from '../services/api';

const LEVELS = {
  good: { text: 'Looking good', cls: 'badge badge-verified' },
  fair: { text: 'Could be stronger', cls: 'badge badge-pending' },
  weak: { text: 'Needs attention', cls: 'badge badge-pending' },
};

export default function SecurityCheckup() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    authApi
      .checkup()
      .then((res) => alive && setData(res.data))
      .catch((err) => alive && setError(err.message || 'Could not load your security checkup.'));
    return () => {
      alive = false;
    };
  }, []);

  const level = data && (LEVELS[data.level] || LEVELS.fair);

  return (
    <section className="card p-6 sm:p-7" aria-labelledby="checkup-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="checkup-title" className="text-lg font-bold text-graphite-900">Security checkup</h2>
          <p className="mt-1 text-sm text-slate max-w-xl">
            A quick look at how well your account is protected. Items marked &ldquo;To do&rdquo; can be fixed with the cards below.
          </p>
        </div>
        {level && <span className={level.cls}>{level.text}</span>}
      </div>

      {error && <div className="notice notice-error mt-4" role="alert">{error}</div>}
      {!data && !error && <div className="skeleton mt-4 h-24 w-full" aria-hidden="true" />}

      {data && (
        <>
          <p className="mt-4 text-sm font-semibold text-graphite-900" role="status">
            {data.done} of {data.total} done
          </p>
          <div
            className="mt-2 h-2 w-full overflow-hidden rounded-full bg-ivory-200"
            role="progressbar"
            aria-label="Security checkup progress"
            aria-valuemin={0}
            aria-valuemax={data.total}
            aria-valuenow={data.done}
          >
            <div className="h-full bg-brand-500" style={{ width: `${data.total ? Math.round((data.done / data.total) * 100) : 0}%` }} />
          </div>
          <ul className="mt-4 divide-y divide-ivory-200">
            {data.items.map((i) => (
              <li key={i.id} className="py-3 flex items-start gap-3">
                <span
                  className={`mt-0.5 inline-flex h-5 w-5 flex-none items-center justify-center rounded-full text-xs font-bold ${
                    i.status === 'ok' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'
                  }`}
                  aria-hidden="true"
                >
                  {i.status === 'ok' ? '✓' : '!'}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-graphite-900">
                    {i.title}
                    <span className="sr-only">{i.status === 'ok' ? ' (done)' : ' (to do)'}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate">{i.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/SecurityCheckup.jsx
// PROJECT: Rotavo Motors
// =============================================================