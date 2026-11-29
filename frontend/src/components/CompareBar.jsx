// =============================================================
// FILE: frontend/src/components/CompareBar.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Slim bar fixed to the bottom of the screen that appears once a
//   visitor has chosen at least one vehicle to compare. Shows how
//   many are chosen, a Compare button (needs 2 or more) and Clear.
// =============================================================

import { Link, useLocation } from 'react-router-dom';
import useCompare from '../hooks/useCompare';

export default function CompareBar() {
  const { ids, max, clear } = useCompare();
  const { pathname } = useLocation();
  if (ids.length === 0 || pathname === '/compare') return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-graphite-700 bg-graphite-900 text-white" role="region" aria-label="Vehicle comparison">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <p className="text-sm">
          <span className="font-semibold">{ids.length}</span> of {max} selected to compare
          {ids.length < 2 && <span className="text-zinc-400"> · choose at least 2</span>}
        </p>
        <div className="flex items-center gap-3">
          <button type="button" onClick={clear} className="text-sm text-zinc-300 hover:text-white">Clear</button>
          {ids.length >= 2 ? (
            <Link to={`/compare?ids=${ids.join(',')}`} className="btn btn-primary !py-2">Compare</Link>
          ) : (
            <span className="btn btn-primary !py-2 opacity-50" aria-disabled="true">Compare</span>
          )}
        </div>
      </div>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/CompareBar.jsx
// PROJECT: Rotavo Motors
// =============================================================
