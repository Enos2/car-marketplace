// =============================================================
// FILE: frontend/src/context/AuthContext.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Global sign-in state for Rotavo Motors.
//
//   - Loads GET /auth/me once on start-up. If the short-lived access
//     cookie has expired but the browser still has a refresh cookie,
//     it quietly renews the session once (POST /auth/refresh).
//   - login() returns either { user } or, for accounts with two-factor
//     authentication, { mfaRequired: true, challengeToken }. The page
//     then calls completeMfa(challengeToken, code).
//   - Exposes `security` flags from the server: email verified, and
//     whether an administrator must set up or pass two-factor.
//   - Listens for the "rm:session-expired" event fired by the API
//     client and signs the user out in the interface.
//
//   Only a harmless "had a session" hint is kept in localStorage so
//   anonymous visitors do not trigger a pointless refresh call. No
//   token or personal data is ever stored in the browser.
// =============================================================

/* eslint-disable react-refresh/only-export-components */

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authApi } from '../services/api';

const AuthContext = createContext(null);

const HINT_KEY = 'rm_had_session';

function readHint() {
  try {
    return window.localStorage.getItem(HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function writeHint(on) {
  try {
    if (on) window.localStorage.setItem(HINT_KEY, '1');
    else window.localStorage.removeItem(HINT_KEY);
  } catch {
    /* storage can be blocked; the hint is optional */
  }
}

const EMPTY_SECURITY = {
  mfaVerified: false,
  mfaSetupRequired: false,
  mfaVerificationRequired: false,
  emailVerified: false,
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [security, setSecurity] = useState(EMPTY_SECURITY);
  const [loading, setLoading] = useState(true);

  const applyMe = useCallback((res) => {
    setUser(res?.user ?? null);
    setSecurity(res?.security ? { ...EMPTY_SECURITY, ...res.security } : EMPTY_SECURITY);
  }, []);

  const clearLocal = useCallback(() => {
    setUser(null);
    setSecurity(EMPTY_SECURITY);
    writeHint(false);
  }, []);

  /** Re-read the current user and security flags from the server. */
  const refresh = useCallback(async () => {
    try {
      const res = await authApi.me();
      applyMe(res);
      return res?.user ?? null;
    } catch (err) {
      // 401 or no connection = treat as signed out. Anything else is logged only.
      if (err?.status === 401 || err?.status === 0) {
        clearLocal();
      } else {
        console.warn('[auth] refresh failed:', err?.message || err);
      }
      return null;
    }
  }, [applyMe, clearLocal]);

  // First load.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        let res = await authApi.me();

        // The access cookie may have expired while the refresh cookie is still good.
        if (!res?.user && readHint()) {
          try {
            await authApi.refresh();
            res = await authApi.me();
          } catch {
            writeHint(false);
          }
        }

        if (!cancelled) applyMe(res);
      } catch (err) {
        if (!cancelled && (err?.status === 401 || err?.status === 0)) clearLocal();
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [applyMe, clearLocal]);

  // The API client tells us when the session can no longer be renewed.
  useEffect(() => {
    function onExpired() {
      clearLocal();
    }
    window.addEventListener('rm:session-expired', onExpired);
    return () => window.removeEventListener('rm:session-expired', onExpired);
  }, [clearLocal]);

  const login = useCallback(
    async (email, password) => {
      const res = await authApi.login(email, password);
      if (res.mfaRequired) {
        return { mfaRequired: true, challengeToken: res.challengeToken };
      }
      writeHint(true);
      setUser(res.user);
      await refresh();
      return { user: res.user };
    },
    [refresh]
  );

  const completeMfa = useCallback(
    async (challengeToken, code) => {
      const res = await authApi.loginMfa(challengeToken, code);
      writeHint(true);
      setUser(res.user);
      await refresh();
      return { user: res.user };
    },
    [refresh]
  );

  const register = useCallback(
    async (payload) => {
      const res = await authApi.register(payload);
      writeHint(true);
      setUser(res.user);
      await refresh();
      return res.user;
    },
    [refresh]
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      /* the server may already have ended the session */
    } finally {
      clearLocal();
    }
  }, [clearLocal]);

  const logoutEverywhere = useCallback(async () => {
    try {
      await authApi.logoutAll();
    } finally {
      clearLocal();
    }
  }, [clearLocal]);

  const isAdmin = user?.role === 'admin';

  const value = useMemo(
    () => ({
      user,
      security,
      loading,
      isAuthenticated: !!user,
      isSeller: user?.role === 'seller' || isAdmin,
      isAdmin,
      // An administrator who has not set up or passed two-factor cannot use admin pages.
      adminNeedsMfa: isAdmin && (security.mfaSetupRequired || security.mfaVerificationRequired),
      login,
      completeMfa,
      register,
      logout,
      logoutEverywhere,
      refresh,
    }),
    [user, security, loading, isAdmin, login, completeMfa, register, logout, logoutEverywhere, refresh]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

// =============================================================
// END OF FILE: frontend/src/context/AuthContext.jsx
// =============================================================
