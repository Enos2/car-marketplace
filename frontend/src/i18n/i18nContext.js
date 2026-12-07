// =============================================================
// FILE: frontend/src/i18n/i18nContext.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The React context that carries the chosen language and the t() function.
//   Kept in its own file so the provider component file only exports a
//   component (required for fast refresh). Use the useI18n() hook, not this
//   directly.
// =============================================================

import { createContext } from 'react';

export const I18nContext = createContext(null);

// =============================================================
// END OF FILE: frontend/src/i18n/i18nContext.js
// PROJECT: Rotavo Motors
// =============================================================
