// =============================================================
// FILE: frontend/src/components/RouteTitle.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Gives every page a proper browser-tab title in the visitor's language
//   ("Cars for sale in Kenya | Rotavo Motors", "Magari yanayouzwa Kenya |
//   Rotavo Motors"), so tabs, history and bookmarks are readable and
//   screen readers announce the new page. It renders nothing. Addresses
//   with a more specific title of their own (a car, a make) are skipped,
//   see i18n/routeTitles.js.
// =============================================================

import { useLocation } from 'react-router-dom';
import usePageTitle from '../hooks/usePageTitle';
import useI18n from '../i18n/useI18n';
import { titleKeyFor } from '../i18n/routeTitles';

export default function RouteTitle() {
  const { pathname } = useLocation();
  const { t } = useI18n();
  const key = titleKeyFor(pathname);
  usePageTitle(key ? t(key) : '');
  return null;
}

// =============================================================
// END OF FILE: frontend/src/components/RouteTitle.jsx
// PROJECT: Rotavo Motors
// =============================================================