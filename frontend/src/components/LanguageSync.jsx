// =============================================================
// FILE: frontend/src/components/LanguageSync.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Draws nothing. While someone is signed in, it saves their current
//   website language on their account (see services/accountLanguage.js),
//   on sign-in and whenever they switch language.
// =============================================================

import { useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import useI18n from '../i18n/useI18n';
import { syncAccountLanguage } from '../services/accountLanguage';

export default function LanguageSync() {
  const { user } = useAuth();
  const { lang } = useI18n();
  const userId = user?._id;

  useEffect(() => {
    if (userId) syncAccountLanguage(userId, lang);
  }, [userId, lang]);

  return null;
}

// =============================================================
// END OF FILE: frontend/src/components/LanguageSync.jsx
// PROJECT: Rotavo Motors
// =============================================================