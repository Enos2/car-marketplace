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
//   viewings). It is off by default and only works with a verified email
//   address; message, enquiry and offer emails never contain the text itself.
//   Uses GET and PUT /api/notifications/preferences. The list of types
//   comes from the server, so a new type appears without a code change
//   (unknown types fall back to their raw name).
// =============================================================

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { notificationApi } from '../services/api';
import { useAuth } from '../context/AuthContext';

const LABELS = {
  'enquiry.new': ['New enquiries', 'A buyer asks about one of your listings.'],
  'message.new': ['New messages', 'Someone replies in a conversation.'],
  'review.new': ['New reviews', 'A buyer reviews you as a seller.'],
  'alert.savedSearch': ['Saved search matches', 'A new car matches one of your saved searches.'],
  'alert.priceDrop': ['Price drops', 'A car you saved gets cheaper.'],
  'listing.expiring': ['Listing reminders', 'One of your listings is about to expire.'],
  'listing.sold': ['Sold notices', 'A car you saved has been sold.'],
  'auction.outbid': ['Outbid alerts', 'Someone bids higher than you in an auction.'],
  'offer.new': ['New offers', 'A buyer makes a price offer on your car.'],
  'offer.update': ['Offer updates', 'An offer you made or received is answered or expires.'],
  'viewing.booked': ['Viewing bookings', 'A viewing is booked or changed.'],
  'viewing.cancelled': ['Viewing cancellations', 'A viewing is cancelled.'],
};

export default function NotificationPreferences() {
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
    setMuted((m) => (m.includes(type) ? m.filter((t) => t !== type) : [...m, type]));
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
      setMsg({ kind: 'success', text: 'Your notification settings are saved.' });
    } catch (e) {
      setMsg({ kind: 'error', text: e.message });
    } finally {
      setSaving(false);
    }
  }

  const dirty = emailAlerts !== savedEmail || muted.length !== saved.length || muted.some((t) => !saved.includes(t));
  const emailVerified = !security || security.emailVerified !== false;

  return (
    <div className="mx-auto max-w-2xl px-6 py-10">
      <p className="eyebrow eyebrow-dark">Inbox</p>
      <h1 className="mt-1 text-3xl font-extrabold text-graphite-900">Notification settings</h1>
      <p className="mt-2 text-sm text-slate">
        Choose which updates appear in your inbox. Security alerts and decisions about your account are always sent.
      </p>
      <p className="mt-2 text-sm"><Link to="/notifications" className="font-semibold text-brand-500">← Back to notifications</Link></p>

      {loading && <div className="skeleton mt-8 h-48 w-full" role="status" aria-label="Loading" />}

      {!loading && (
        <div className="card mt-8 divide-y divide-ivory-200">
          {types.map((t) => {
            const [title, desc] = LABELS[t] || [t, ''];
            const on = !muted.includes(t);
            return (
              <label key={t} className="flex cursor-pointer items-start justify-between gap-4 p-4">
                <span>
                  <span className="block text-sm font-semibold text-graphite-900">{title}</span>
                  {desc && <span className="block text-xs text-slate">{desc}</span>}
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  className="mt-1 h-5 w-5 shrink-0 accent-brand-500"
                  checked={on}
                  onChange={() => toggle(t)}
                  aria-label={`${title}: ${on ? 'on' : 'off'}`}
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
              <span className="block text-sm font-semibold text-graphite-900">Also email me important alerts</span>
              <span className="block text-xs text-slate">
                Saved search matches, price drops, outbid alerts, enquiries, messages, offers and viewing updates. At most 8 emails an hour.
                Messages, enquiries and offers only tell you to open the site; the text is never put in the email.
              </span>
            </span>
            <input
              type="checkbox"
              role="switch"
              className="mt-1 h-5 w-5 shrink-0 accent-brand-500"
              checked={emailAlerts}
              onChange={() => { setMsg(null); setEmailAlerts((v) => !v); }}
              aria-label={`Email alerts: ${emailAlerts ? 'on' : 'off'}`}
            />
          </label>
          {emailAlerts && !emailVerified && (
            <p className="notice notice-warn mt-3">Verify your email address first. Emails are only sent to verified addresses.</p>
          )}
        </div>
      )}

      {msg && <p className={`notice notice-${msg.kind} mt-6`} role={msg.kind === 'error' ? 'alert' : 'status'}>{msg.text}</p>}

      {!loading && (
        <button type="button" className="btn btn-primary mt-6" onClick={save} disabled={saving || !dirty}>
          {saving ? 'Saving…' : 'Save settings'}
        </button>
      )}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/NotificationPreferences.jsx
// PROJECT: Rotavo Motors
// =============================================================
