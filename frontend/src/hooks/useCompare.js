// =============================================================
// FILE: frontend/src/hooks/useCompare.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   React hook over utils/compareList.js. Returns the chosen ids and
//   helpers; every component using it re-renders when the list changes.
// =============================================================

import { useSyncExternalStore } from 'react';
import { COMPARE_MAX, clearCompare, getCompareList, subscribeCompare, toggleCompare } from '../utils/compareList';

export default function useCompare() {
  const ids = useSyncExternalStore(subscribeCompare, getCompareList, getCompareList);
  return {
    ids,
    max: COMPARE_MAX,
    has: (id) => ids.includes(id),
    toggle: toggleCompare,
    clear: clearCompare,
  };
}

// =============================================================
// END OF FILE: frontend/src/hooks/useCompare.js
// PROJECT: Rotavo Motors
// =============================================================
