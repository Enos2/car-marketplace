// =============================================================
// FILE: frontend/src/pages/ReportListing.jsx
// PURPOSE: Report a listing form (/vehicles/:id/report). Texts are
//          translated (English / Kiswahili) through useI18n().
// PROJECT: Rotavo Motors
// =============================================================

import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../services/api';
import useI18n from '../i18n/useI18n';

const REASONS = ['fraud', 'inaccurate', 'inappropriate', 'duplicate', 'other'];

export default function ReportListing() {
  const { t } = useI18n();
  const { id } = useParams();
  const [reason, setReason] = useState('fraud');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await api.post('/reports', {
        targetType: 'vehicle',
        targetId: id,
        reason,
        details,
      });
      setSubmitted(true);
    } catch (err) {
      setError(err.message || t('rl.error'));
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <div className="mx-auto max-w-md px-6 py-16">
        <div className="rounded-2xl border border-zinc-200 bg-white p-8">
          <h1 className="text-2xl font-extrabold text-zinc-900">{t('rl.sentTitle')}</h1>
          <p className="mt-3 text-sm text-zinc-600">
            {t('rl.sentText')}
          </p>
          <Link to={`/vehicles/${id}`} className="mt-6 inline-block text-sm font-semibold text-brand-500 hover:text-brand-hover">
            {t('rl.back')}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md px-6 py-16">
      <Link to={`/vehicles/${id}`} className="text-xs font-semibold text-zinc-500 hover:text-zinc-900 uppercase tracking-wider">
        {t('rl.back')}
      </Link>
      <h1 className="mt-4 text-3xl font-extrabold text-zinc-900">{t('rl.title')}</h1>
      <p className="mt-2 text-sm text-zinc-500">
        {t('rl.sub')}
      </p>

      <form onSubmit={handleSubmit} className="mt-8 space-y-5">
        <div>
          <label className="block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-2">
            {t('rl.reason')}
          </label>
          <select
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm focus:outline-none focus:border-brand-500"
          >
            {REASONS.map((r) => (
              <option key={r} value={r}>{t(`rl.r.${r}`)}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-2">
            {t('rl.details')}
          </label>
          <textarea
            rows={5}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            maxLength={2000}
            className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm focus:outline-none focus:border-brand-500 resize-y"
          />
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-full bg-brand-500 text-white py-3 text-sm font-semibold hover:bg-brand-hover disabled:opacity-50"
        >
          {submitting ? t('rl.sending') : t('rl.send')}
        </button>
      </form>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/ReportListing.jsx
// PROJECT: Rotavo Motors
// =============================================================