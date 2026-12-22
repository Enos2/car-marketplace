// =============================================================
// FILE: frontend/src/services/api.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The single axios client for every Rotavo Motors API call.
//   Components never call fetch/axios directly.
//
//   Security behaviour handled here, so pages do not have to:
//     1. CSRF: before any POST/PUT/PATCH/DELETE the client makes
//        sure it holds a CSRF token (GET /auth/csrf) and sends it
//        in the X-CSRF-Token header. If the server says the token
//        is stale (CSRF_INVALID) it fetches a new one and retries
//        the request once.
//     2. Silent session refresh: the access cookie lives for about
//        15 minutes. When a request fails with 401, the client calls
//        POST /auth/refresh once (shared by all requests that fail
//        at the same moment) and retries the original request.
//     3. If the session cannot be renewed, a "rm:session-expired"
//        browser event is fired so AuthContext can sign the user out.
//     4. Errors are normalised to { status, code, message, details }.
//        Known English messages are swapped for Kiswahili when the site
//        is in Kiswahili (i18n/serverMessages.js).
//
//   Tokens are kept in memory only (never localStorage), so they
//   cannot be read by injected scripts after a page reload.
// =============================================================

import axios from 'axios';
import { localizeMessage, localizeDetails } from '../i18n/serverMessages';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const SAFE_METHODS = new Set(['get', 'head', 'options']);

// Endpoints that must never trigger an automatic session refresh.
const NO_REFRESH_PATHS = [
  '/auth/login',
  '/auth/login/mfa',
  '/auth/register',
  '/auth/refresh',
  '/auth/csrf',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/verify-email',
  '/auth/confirm-email-change',
];

const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

// A bare client for the CSRF fetch, so it can never loop through the interceptors.
const bare = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  timeout: 15000,
});

// ---------- CSRF token (memory only) ---------------------------
let csrfToken = null;
let csrfPromise = null;

export function setCsrfToken(token) {
  csrfToken = typeof token === 'string' && token ? token : null;
}

export function clearCsrfToken() {
  csrfToken = null;
  csrfPromise = null;
}

async function ensureCsrfToken() {
  if (csrfToken) return csrfToken;
  if (!csrfPromise) {
    csrfPromise = bare
      .get('/auth/csrf')
      .then((res) => {
        setCsrfToken(res.data && res.data.csrfToken);
        return csrfToken;
      })
      .finally(() => {
        csrfPromise = null;
      });
  }
  return csrfPromise;
}

// ---------- session refresh (single flight) --------------------
let refreshPromise = null;

function refreshSession() {
  if (!refreshPromise) {
    refreshPromise = api
      .post('/auth/refresh', null, { skipAuthRefresh: true })
      .then((res) => {
        if (res.data && res.data.csrfToken) setCsrfToken(res.data.csrfToken);
        return res.data;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

function announceSessionExpired(code) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('rm:session-expired', { detail: { code } }));
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pathOf(config) {
  const url = String((config && config.url) || '');
  return url.split('?')[0];
}

/** True when the value already went through normalise() (a retried request fails this way). */
function isNormalised(value) {
  return !!value && typeof value === 'object' && !value.response && !value.config && typeof value.status === 'number' && 'message' in value;
}

function normalise(error) {
  if (isNormalised(error)) return error;
  const status = error && error.response ? error.response.status : 0;
  const data = error && error.response ? error.response.data : null;
  const message =
    (data && data.error) ||
    (error && error.code === 'ECONNABORTED' ? 'The request timed out. Please try again.' : null) ||
    (status === 0 ? 'Could not reach the server. Check your connection.' : null) ||
    (error && error.message) ||
    'Something went wrong. Please try again.';
  return {
    status: status || 0,
    code: (data && data.code) || null,
    // Known messages are shown in Kiswahili when the site is in Kiswahili.
    message: localizeMessage(message),
    details: localizeDetails((data && data.details) || null),
  };
}

// ---------- request: attach CSRF token -------------------------
api.interceptors.request.use(async (config) => {
  const method = String(config.method || 'get').toLowerCase();
  if (!SAFE_METHODS.has(method)) {
    const token = await ensureCsrfToken();
    if (token) config.headers['X-CSRF-Token'] = token;
  }
  return config;
});

// ---------- response: CSRF retry, session refresh, errors ------
api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const config = error && error.config;
    const status = error && error.response ? error.response.status : 0;
    const code = error && error.response && error.response.data ? error.response.data.code : null;

    if (config) {
      // 1. Stale CSRF token: fetch a fresh one and try once more.
      if (status === 403 && code === 'CSRF_INVALID' && !config._csrfRetried) {
        config._csrfRetried = true;
        clearCsrfToken();
        try {
          return await api.request(config);
        } catch (retryError) {
          return Promise.reject(normalise(retryError));
        }
      }

      // 2. Expired access cookie: refresh the session and retry once.
      const canRefresh =
        status === 401 &&
        !config._authRetried &&
        !config.skipAuthRefresh &&
        !NO_REFRESH_PATHS.some((p) => pathOf(config).endsWith(p));

      if (canRefresh) {
        config._authRetried = true;

        let renewed = true;
        try {
          await refreshSession();
        } catch (refreshError) {
          renewed = false;
          const failure = normalise(refreshError);

          // Another tab refreshed at the same moment: wait briefly and retry.
          if (failure.code === 'REFRESH_RACE') {
            await sleep(600);
            try {
              return await api.request(config);
            } catch (retryError) {
              return Promise.reject(normalise(retryError));
            }
          }

          // Only a refused refresh means the session is really over.
          if (failure.status === 401) announceSessionExpired(failure.code);
          return Promise.reject(failure);
        }

        if (renewed) {
          try {
            return await api.request(config);
          } catch (retryError) {
            return Promise.reject(normalise(retryError));
          }
        }
      }
    }

    return Promise.reject(normalise(error));
  }
);

export default api;

// ---------- API groups -----------------------------------------
export const authApi = {
  me: () => api.get('/auth/me').then((r) => r.data),
    login: (email, password) =>
    api.post('/auth/login', { email, password }).then((r) => {
      if (r.data && r.data.csrfToken) setCsrfToken(r.data.csrfToken);
      return r.data;
    }),

  loginMfa: (challengeToken, code) =>
    api.post('/auth/login/mfa', { challengeToken, code }).then((r) => {
      if (r.data && r.data.csrfToken) setCsrfToken(r.data.csrfToken);
      return r.data;
    }),

  register: (payload) =>
    api.post('/auth/register', payload).then((r) => {
      if (r.data && r.data.csrfToken) setCsrfToken(r.data.csrfToken);
      return r.data;
    }),

  refresh: () => refreshSession(),

  logout: () =>
    api
      .post('/auth/logout', null, { skipAuthRefresh: true })
      .then((r) => r.data)
      .finally(() => clearCsrfToken()),

  logoutAll: () =>
    api.post('/auth/logout-all').then((r) => {
      clearCsrfToken();
      return r.data;
    }),

  forgotPassword: (email, language) =>
    api.post('/auth/forgot-password', language ? { email, language } : { email }).then((r) => r.data),

  resetPassword: (token, password) =>
    api.post('/auth/reset-password', { token, password }).then((r) => {
      clearCsrfToken();
      return r.data;
    }),

  verifyEmail: (token) => api.post('/auth/verify-email', { token }).then((r) => r.data),
  changeEmail: (password, newEmail) =>
    api.post('/auth/change-email', { password, newEmail }).then((r) => r.data),
  confirmEmailChange: (token) =>
    api.post('/auth/confirm-email-change', { token }).then((r) => {
      clearCsrfToken();
      return r.data;
    }),
  resendVerification: () => api.post('/auth/resend-verification').then((r) => r.data),

  changePassword: (currentPassword, newPassword) =>
    api.post('/auth/change-password', { currentPassword, newPassword }).then((r) => {
      if (r.data && r.data.csrfToken) setCsrfToken(r.data.csrfToken);
      return r.data;
    }),

  sessions: () => api.get('/auth/sessions').then((r) => r.data),
  activity: () => api.get('/auth/activity').then((r) => r.data),
  checkup: () => api.get('/auth/checkup').then((r) => r.data),
  revokeSession: (id) => api.delete(`/auth/sessions/${encodeURIComponent(id)}`).then((r) => r.data),

  mfaSetup: (password) => api.post('/auth/mfa/setup', { password }).then((r) => r.data),
  mfaEnable: (code) => api.post('/auth/mfa/enable', { code }).then((r) => r.data),
  mfaDisable: (password, code) => api.post('/auth/mfa/disable', { password, code }).then((r) => r.data),
  mfaBackupCodes: (password, code) =>
    api.post('/auth/mfa/backup-codes', { password, code }).then((r) => r.data),
};

export const favoriteApi = {
  setTarget: (vehicleId, amountMinor) =>
    api.put(`/favorites/${encodeURIComponent(vehicleId)}/target`, { amount: amountMinor }).then((r) => r.data),
  clearTarget: (vehicleId) =>
    api.delete(`/favorites/${encodeURIComponent(vehicleId)}/target`).then((r) => r.data),
};

export const notificationApi = {
  list: (params = {}) => api.get('/notifications', { params }).then((r) => r.data),
  unreadCount: () => api.get('/notifications/unread-count').then((r) => r.data),
  markRead: (id) => api.patch(`/notifications/${encodeURIComponent(id)}/read`).then((r) => r.data),
  markAllRead: () => api.post('/notifications/read-all').then((r) => r.data),
  prefs: () => api.get('/notifications/preferences').then((r) => r.data),
  setPrefs: (muted, emailAlerts) => api.put('/notifications/preferences', { muted, emailAlerts }).then((r) => r.data),
};

export const vehicleApi = {
  list: (params = {}) => api.get('/vehicles', { params }).then((r) => r.data),
  get: (id) => api.get(`/vehicles/${id}`).then((r) => r.data),
  create: (payload) => api.post('/vehicles', payload).then((r) => r.data),
  update: (id, payload) => api.patch(`/vehicles/${id}`, payload).then((r) => r.data),
  remove: (id) => api.delete(`/vehicles/${id}`).then((r) => r.data),
  exportMine: () => api.get('/vehicles/mine/export.csv', { responseType: 'blob' }).then((r) => r.data),
  submit: (id) => api.post(`/vehicles/${id}/submit`).then((r) => r.data),
  toggleFavorite: (id) => api.post(`/vehicles/${id}/favorite`).then((r) => r.data),
  createInquiry: (vehicleId, payload) =>
    api.post(`/vehicles/${vehicleId}/inquiries`, payload).then((r) => r.data),
  mine: (params = {}) => api.get('/vehicles/mine', { params }).then((r) => r.data),
  getMine: (id) => api.get(`/vehicles/mine/${id}`).then((r) => r.data),
  performance: (id) => api.get(`/vehicles/mine/${id}/performance`).then((r) => r.data),
  priceGuide: (params) => api.get('/vehicles/price-guide', { params }).then((r) => r.data),
  recent: (ids) => api.get('/vehicles/recent', { params: { ids: ids.join(',') } }).then((r) => r.data),
  compare: (idsCsv) => api.get('/vehicles/compare', { params: { ids: idsCsv } }).then((r) => r.data),
  importCsv: (csv, dryRun) => api.post('/vehicles/import', { csv, dryRun: !!dryRun }).then((r) => r.data),
  similar: (id) => api.get(`/vehicles/${id}/similar`).then((r) => r.data),
  market: (id) => api.get(`/vehicles/${id}/market`).then((r) => r.data),
  sellerContact: (id) => api.get(`/vehicles/${id}/seller-contact`).then((r) => r.data),
  priceHistory: (id) => api.get(`/vehicles/${id}/price-history`).then((r) => r.data),
};

export const teamApi = {
  list: () => api.get('/team').then((r) => r.data),
  memberships: () => api.get('/team/memberships').then((r) => r.data),
  invite: (email) => api.post('/team/invite', { email }).then((r) => r.data),
  accept: (token) => api.post('/team/accept', { token }).then((r) => r.data),
  remove: (id) => api.delete(`/team/${id}`).then((r) => r.data),
};

export const sellerApi = {
  get: (id) => api.get(`/sellers/${encodeURIComponent(id)}`).then((r) => r.data),
  me: () => api.get('/sellers/me').then((r) => r.data),
  updateMe: (payload) => api.patch('/sellers/me', payload).then((r) => r.data),
  mySlug: () => api.get('/sellers/me/slug').then((r) => r.data),
  setSlug: (slug) => api.put('/sellers/me/slug', { slug }).then((r) => r.data),
  bySlug: (slug) => api.get(`/sellers/by-slug/${encodeURIComponent(slug)}`).then((r) => r.data),
  vehicles: (id, params = {}) => api.get(`/sellers/${encodeURIComponent(id)}/vehicles`, { params }).then((r) => r.data),
  summary: () => api.get('/sellers/me/summary').then((r) => r.data),
};

export const reviewApi = {
  list: (sellerId, params = {}) => api.get(`/reviews/seller/${encodeURIComponent(sellerId)}`, { params }).then((r) => r.data),
  create: (sellerId, payload) => api.post(`/reviews/seller/${encodeURIComponent(sellerId)}`, payload).then((r) => r.data),
  mine: (sellerId) => api.get(`/reviews/seller/${encodeURIComponent(sellerId)}/mine`).then((r) => r.data),
  update: (id, payload) => api.patch(`/reviews/${encodeURIComponent(id)}`, payload).then((r) => r.data),
  remove: (id) => api.delete(`/reviews/${encodeURIComponent(id)}`).then((r) => r.data),
  reply: (id, reply) => api.post(`/reviews/${encodeURIComponent(id)}/reply`, { reply }).then((r) => r.data),
};

export const offerApi = {
  create: (vehicleId, payload) => api.post(`/vehicles/${encodeURIComponent(vehicleId)}/offers`, payload).then((r) => r.data),
  mine: (params = {}) => api.get('/offers/mine', { params }).then((r) => r.data),
  received: (params = {}) => api.get('/offers/received', { params }).then((r) => r.data),
  forVehicle: (vehicleId) => api.get(`/offers/for-vehicle/${encodeURIComponent(vehicleId)}`).then((r) => r.data),
  respond: (id, payload) => api.post(`/offers/${encodeURIComponent(id)}/respond`, payload).then((r) => r.data),
};

export const messageApi = {
  threads: (params = {}) => api.get('/messages/threads', { params }).then((r) => r.data),
  unreadCount: () => api.get('/messages/unread-count').then((r) => r.data),
  thread: (id) => api.get(`/messages/threads/${encodeURIComponent(id)}`).then((r) => r.data),
  send: (id, body) => api.post(`/messages/threads/${encodeURIComponent(id)}`, { body }).then((r) => r.data),
  blocks: () => api.get('/messages/blocks').then((r) => r.data),
  block: (userId) => api.post(`/messages/blocks/${encodeURIComponent(userId)}`).then((r) => r.data),
  unblock: (userId) => api.delete(`/messages/blocks/${encodeURIComponent(userId)}`).then((r) => r.data),
};

export const verificationApi = {
  mine: () => api.get('/sellers/me/verification').then((r) => r.data),
  submit: (payload) => api.post('/sellers/me/verification', payload).then((r) => r.data),
};

export const saleApi = {
  // action: 'reserve' | 'unreserve' | 'sold'
  set: (vehicleId, action) => api.post(`/vehicles/${vehicleId}/sale`, { action }).then((r) => r.data),
  renew: (vehicleId) => api.post(`/vehicles/${vehicleId}/renew`).then((r) => r.data),
  promote: (vehicleId) => api.post(`/vehicles/${vehicleId}/promote`).then((r) => r.data),
  stopPromotion: (vehicleId) => api.delete(`/vehicles/${vehicleId}/promote`).then((r) => r.data),
};

export const adminApi = {
  analytics: (days = 30) => api.get('/admin/analytics', { params: { days } }).then((r) => r.data),
  verifications: (params = {}) => api.get('/admin/verifications', { params }).then((r) => r.data),
  verification: (userId) => api.get(`/admin/verifications/${encodeURIComponent(userId)}`).then((r) => r.data),
  reviewVerification: (userId, payload) =>
    api.patch(`/admin/verifications/${encodeURIComponent(userId)}`, payload).then((r) => r.data),
  reviews: (params = {}) => api.get('/admin/reviews', { params }).then((r) => r.data),
  moderateReview: (id, action, reason) =>
    api.patch(`/admin/reviews/${encodeURIComponent(id)}`, { action, reason }).then((r) => r.data),
  offers: (params = {}) => api.get('/admin/offers', { params }).then((r) => r.data),
  promotions: (params = {}) => api.get('/admin/promotions', { params }).then((r) => r.data),
  security: () => api.get('/admin/security').then((r) => r.data),
  payments: (params = {}) => api.get('/admin/payments', { params }).then((r) => r.data),
  revenue: (days = 30) => api.get('/admin/revenue', { params: { days } }).then((r) => r.data),
  revenueCsv: (days = 30) => api.get('/admin/revenue.csv', { params: { days }, responseType: 'blob' }).then((r) => r.data),
  ranking: () => api.get('/admin/ranking').then((r) => r.data),
  listingRanking: (id) => api.get(`/admin/ranking/${encodeURIComponent(id)}`).then((r) => r.data),
  markRefunded: (id, note) => api.patch(`/admin/payments/${encodeURIComponent(id)}/refunded`, { note }).then((r) => r.data),
  cancelOffer: (id, reason) =>
    api.post(`/admin/offers/${encodeURIComponent(id)}/cancel`, { reason }).then((r) => r.data),
};

export const paymentApi = {
  config: () => api.get('/payments/config').then((r) => r.data),
  startPromotion: (vehicleId, phone) =>
    api.post(`/payments/promotions/${encodeURIComponent(vehicleId)}`, { phone }).then((r) => r.data),
  get: (id) => api.get(`/payments/${encodeURIComponent(id)}`).then((r) => r.data),
  mine: () => api.get('/payments/mine').then((r) => r.data),
};

export const financeApi = {
  estimate: (p) => api.get('/finance/estimate', { params: Object.fromEntries(
    Object.entries({ price: p.price, deposit: p.deposit, months: p.months, rate: p.rate, income: p.income, vehicleId: p.vehicleId })
      .filter(([, v]) => v !== undefined && v !== '')) }).then((r) => r.data),
};

export const exchangeApi = {
  rate: () => api.get('/exchange/rate').then((r) => r.data),
};

// =============================================================
// END OF FILE: frontend/src/services/api.js
// PROJECT: Rotavo Motors
// =============================================================