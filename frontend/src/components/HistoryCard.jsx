// =============================================================
// FILE: frontend/src/components/HistoryCard.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   "History and condition" box on a vehicle page: a checklist of what the
//   seller states (owners, service history, accident-free, logbook, origin,
//   inspection). Questions the seller left unanswered are not shown, and
//   the whole box is hidden when nothing was answered. A note says these are
//   the seller's statements and that the buyer should check the car and its
//   papers in person. A statement is never shown as "verified".
// =============================================================

import useI18n from '../i18n/useI18n';
import { answeredCount } from '../utils/historyForm';

export default function HistoryCard({ history }) {
  const { t, lang } = useI18n();
  if (answeredCount(history) === 0) return null;

  const rows = [];
  if (history.owners) rows.push([t('hist.owners'), t(history.owners === 1 ? 'hist.ownersOne' : 'hist.ownersMany', { count: history.owners })]);
  if (history.serviceHistory && history.serviceHistory !== 'unknown') {
    rows.push([t('hist.service'), t(`hist.service_${history.serviceHistory}`)]);
  }
  if (history.accidentFree && history.accidentFree !== 'unknown') rows.push([t('hist.accident'), t(`hist.${history.accidentFree}`)]);
  if (history.logbookInHand && history.logbookInHand !== 'unknown') rows.push([t('hist.logbook'), t(`hist.${history.logbookInHand}`)]);
  if (history.origin && history.origin !== 'unknown') rows.push([t('hist.origin'), t(`hist.origin_${history.origin}`)]);
  if (history.inspected) {
    const when = history.inspectionDate
      ? new Date(history.inspectionDate).toLocaleDateString(lang === 'sw' ? 'sw-KE' : 'en-KE', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })
      : '';
    const parts = [t('hist.yes'), history.inspectedBy, when].filter(Boolean);
    rows.push([t('hist.inspectedShort'), parts.join(' · ')]);
  }

  return (
    <section className="mt-10" aria-label={t('hist.title')}>
      <h2 className="text-2xl font-extrabold text-zinc-900">{t('hist.title')}</h2>
      <dl className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 border-b border-zinc-100 py-2">
            <dt className="text-zinc-500">{label}</dt>
            <dd className="font-semibold text-zinc-900 text-right">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-zinc-500">{t('hist.note')}</p>
    </section>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/HistoryCard.jsx
// PROJECT: Rotavo Motors
// =============================================================
