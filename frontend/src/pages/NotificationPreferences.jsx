// =============================================================
// FILE: frontend/src/pages/NotificationPreferences.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Notification settings at /notifications/preferences. Shows one
//   switch per type the server allows to be muted (enquiries, messages,
//   reviews, saved-search alerts, price drops, listing reminders, sold
//   notices, outbid alerts, price offers, viewing updates). Security and
//   account notices are not listed because they can never be switched off.
//   A separate switch turns on EMAIL copies of important alerts (saved
//   search matches, price drops, outbid, enquiries, messages, offers,
//   viewings) and the weekly email about saved cars (price drops and
//   sales, sent on Saturdays by backend/src/jobs/buyerDigestCron.js; the
//   page says so under the switch). It is off by default and only works
//   with a verified email address; message, enquiry and offer emails never
//   contain the text itself.
//   Uses GET and PUT /api/notifications/preferences. The list of types
//   comes from the server, so a new type appears without a code change
//   (unknown types fall back to their raw name).
// =============================================================

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { notificationApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import useI18n from '../i18n/useI18n';

export default function NotificationPreferences() {
  const { t } = useI18n();
  const [types, setTypes] = useState([]);
  const [muted, setMuted] = useState([]);
  const [saved, setSaved] = useState([]);
  const [emailAlerts, setEmailAlerts] = useState(false);
  const [savedEmail, setSavedEmail] = useState(false);
  const { security } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    let cancelled = false;
    notificationApi
      .prefs()
      .then((r) => {
        if (cancelled) return;
        setTypes((r.data && r.data.mutableTypes) || []);
        setMuted((r.data && r.data.muted) || []);
        setSaved((r.data && r.data.muted) || []);
        setEmailAlerts(!!(r.data && r.data.emailAlerts));
        setSavedEmail(!!(r.data && r.data.emailAlerts));
      })
      .catch((e) => { if (!cancelled) setMsg({ kind: 'error', text: e.message }); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  function toggle(type) {
    setMsg(null);
    setMuted((m) => (m.includes(type) ? m.filter((x) => x !== type) : [...m, type]));
  }

  async function save() {
    setSaving(true);
    setMsg(null);
    try {
      const r = await notificationApi.setPrefs(muted, emailAlerts);
      setMuted(r.data.muted);
      setSaved(r.data.muted);
      setEmailAlerts(!!r.data.emailAlerts);
      setSavedEmail(!!r.data.emailAlerts);
      setMsg({ kind: 'success', text: t('np.saved') });
    } catch (e) {
      setMsg({ kind: 'error', text: e.message });
    } finally {
      setSaving(false);
    }
  }

  const dirty = emailAlerts !== savedEmail || muted.length !== saved.length || muted.some((x) => !saved.includes(x));
  const emailVerified = !security || security.emailVerified !== false;

  return (
    <div className="mx-auto max-w-2xl px-6 py-10">
      <p className="eyebrow eyebrow-dark">{t('np.eyebrow')}</p>
      <h1 className="mt-1 text-3xl font-extrabold text-graphite-900">{t('np.title')}</h1>
      <p className="mt-2 text-sm text-slate">
        {t('np.sub')}
      </p>
      <p className="mt-2 text-sm"><Link to="/notifications" className="font-semibold text-brand-500">{t('np.back')}</Link></p>

      {loading && <div className="skeleton mt-8 h-48 w-full" role="status" aria-label={t('common.loading')} />}

      {!loading && (
        <div className="card mt-8 divide-y divide-ivory-200">
          {types.map((type) => {
            const titleKey = `np.t.${type}.title`;
            const descKey = `np.t.${type}.desc`;
            const known = t(titleKey) !== titleKey;
            const title = known ? t(titleKey) : type;
            const desc = known ? t(descKey) : '';
            const on = !muted.includes(type);
            return (
              <label key={type} className="flex cursor-pointer items-start justify-between gap-4 p-4">
                <span>
                  <span className="block text-sm font-semibold text-graphite-900">{title}</span>
                  {desc && <span className="block text-xs text-slate">{desc}</span>}
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  className="mt-1 h-5 w-5 shrink-0 accent-brand-500"
                  checked={on}
                  onChange={() => toggle(type)}
                  aria-label={`${title}: ${on ? t('np.on') : t('np.off')}`}
                />
              </label>
            );
          })}
        </div>
      )}

      {!loading && (
        <div className="card mt-6 p-4">
          <label className="flex cursor-pointer items-start justify-between gap-4">
            <span>
              <span className="block text-sm font-semibold text-graphite-900">{t('np.email')}</span>
              <span className="block text-xs text-slate">
                {t('np.emailDesc')}
              </span>
              <span className="mt-1 block text-xs text-slate">
                {t('np.emailWeekly')}
              </span>
            </span>
            <input
              type="checkbox"
              role="switch"
              className="mt-1 h-5 w-5 shrink-0 accent-brand-500"
              checked={emailAlerts}
              onChange={() => { setMsg(null); setEmailAlerts((v) => !v); }}
              aria-label={`${t('np.emailAria')}: ${emailAlerts ? t('np.on') : t('np.off')}`}
            />
          </label>
          {emailAlerts && !emailVerified && (
            <p className="notice notice-warn mt-3">{t('np.verify')}</p>
          )}
        </div>
      )}

      {msg && <p className={`notice notice-${msg.kind} mt-6`} role={msg.kind === 'error' ? 'alert' : 'status'}>{msg.text}</p>}

      {!loading && (
        <button type="button" className="btn btn-primary mt-6" onClick={save} disabled={saving || !dirty}>
          {saving ? t('np.saving') : t('np.save')}
        </button>
      )}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/NotificationPreferences.jsx
// PROJECT: Rotavo Motors
// =============================================================