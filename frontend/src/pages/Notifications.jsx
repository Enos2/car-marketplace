/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/pages/Notifications.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   In-app notification inbox for signed-in users (route:
//   /notifications): outbid alerts, enquiry and viewing updates,
//   listing moderation results and security alerts.
//
//     - Unread items are highlighted; clicking one marks it read and
//       opens the page it points to.
//     - "Mark all as read" clears the bell in the header.
//     - "Choose what you get" opens /notifications/preferences.
//     - Links are only followed when they are in-app paths, so a
//       tampered notification can never send a user to another site.
//     - Titles follow the site language (i18n/serverMessages.js); the text
//       under each title is written by the server and stays English.
// =============================================================

import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { notificationApi } from '../services/api';
import useI18n from '../i18n/useI18n';
import { localizeNotificationTitle } from '../i18n/serverMessages';

function safePath(link) {
  if (typeof link !== 'string') return null;
  if (!link.startsWith('/') || link.startsWith('//') || link.includes('\\')) return null;
  return link;
}

function timeAgo(value, t, lang) {
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return '';
  const seconds = Math.max(0, Math.round((Date.now() - then) / 1000));
  if (seconds < 60) return t('time.now');
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return t('time.min', { n: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t('time.hour', { n: hours });
  const days = Math.round(hours / 24);
  if (days < 30) return t('time.day', { n: days });
  return new Date(value).toLocaleDateString(lang === 'sw' ? 'sw-KE' : 'en-KE', { dateStyle: 'medium' });
}

export default function Notifications() {
  const navigate = useNavigate();
  const { t, lang } = useI18n();

  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async (nextPage, append) => {
    setLoading(true);
    try {
      const res = await notificationApi.list({ page: nextPage, limit: 20 });
      setItems((prev) => (append ? [...prev, ...(res.data || [])] : res.data || []));
      setPages(res.pagination?.pages || 1);
      setUnread(res.unreadCount || 0);
      setPage(nextPage);
      setError(null);
    } catch (err) {
      setError(err.message || t('notif.errLoad'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    load(1, false);
  }, [load]);

  async function open(item) {
    if (!item.readAt) {
      try {
        await notificationApi.markRead(item._id);
        setItems((prev) => prev.map((n) => (n._id === item._id ? { ...n, readAt: new Date().toISOString() } : n)));
        setUnread((u) => Math.max(0, u - 1));
      } catch {
        /* still follow the link */
      }
    }
    const path = safePath(item.link);
    if (path) navigate(path);
  }

  async function markAll() {
    try {
      await notificationApi.markAllRead();
      const now = new Date().toISOString();
      setItems((prev) => prev.map((n) => (n.readAt ? n : { ...n, readAt: now })));
      setUnread(0);
    } catch (err) {
      setError(err.message || t('notif.errMark'));
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow eyebrow-dark">{t('notif.eyebrow')}</p>
          <h1 className="mt-1 text-3xl sm:text-4xl font-extrabold text-graphite-900">{t('notif.title')}</h1>
          <p className="mt-1 text-sm text-slate" aria-live="polite">
            {unread > 0 ? t('notif.unread', { n: unread }) : t('notif.caughtUp')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link to="/notifications/preferences" className="text-sm font-semibold text-brand-500">
            {t('notif.choose')}
          </Link>
          {unread > 0 && (
            <button type="button" className="btn btn-outline !py-2" onClick={markAll}>
              {t('notif.markAll')}
            </button>
          )}
        </div>
      </div>

      {error && <div className="notice notice-error mt-6" role="alert">{error}</div>}

      {loading && items.length === 0 && (
        <div className="mt-8 space-y-3" aria-hidden="true">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-20 w-full" />)}
        </div>
      )}

      {!loading && !error && items.length === 0 && (
        <div className="card p-10 mt-8 text-center">
          <h2 className="text-lg font-bold text-graphite-900">{t('notif.emptyTitle')}</h2>
          <p className="mt-2 text-sm text-slate">
            {t('notif.emptyBody')}
          </p>
        </div>
      )}

      {items.length > 0 && (
        <ul className="mt-8 space-y-3">
          {items.map((n) => {
            const isUnread = !n.readAt;
            return (
              <li key={n._id}>
                <button
                  type="button"
                  onClick={() => open(n)}
                  className={`w-full text-left card p-4 sm:p-5 flex gap-4 transition-colors hover:border-graphite-600 ${
                    isUnread ? 'border-l-4 !border-l-brand-500 bg-white' : 'bg-ivory'
                  }`}
                >
                  <span
                    className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${isUnread ? 'bg-brand-500' : 'bg-transparent'}`}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-4">
                      <span className={`text-sm ${isUnread ? 'font-bold' : 'font-semibold'} text-graphite-900`}>
                        {localizeNotificationTitle(n.title, lang)}
                        {isUnread && <span className="sr-only"> {t('notif.unreadSr')}</span>}
                      </span>
                      <span className="text-xs text-slate">{timeAgo(n.createdAt, t, lang)}</span>
                    </span>
                    {n.body && <span className="block mt-1 text-sm text-graphite-700 leading-relaxed">{n.body}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {page < pages && (
        <div className="mt-6 text-center">
          <button type="button" className="btn btn-dark" disabled={loading} onClick={() => load(page + 1, true)}>
            {loading ? t('common.loading') : t('notif.loadOlder')}
          </button>
        </div>
      )}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/Notifications.jsx
// PROJECT: Rotavo Motors
// =============================================================