// =============================================================
// FILE: frontend/src/components/HistoryFields.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The "History and condition" questions of the listing form (used when
//   creating and editing a listing): owners, service history, accident-free,
//   logbook in hand, where the car came from, and inspection details.
//   Every question can stay on "Not stated". A line explains that buyers see
//   these as the seller's own statements.
//   Props: value (form values, see utils/historyForm.js) and onChange(next).
// =============================================================

import useI18n from '../i18n/useI18n';

const SELECT = 'w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm focus:outline-none focus:border-brand-500';
const LABEL = 'block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-2';

export default function HistoryFields({ value, onChange }) {
  const { t } = useI18n();
  const set = (key) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    onChange({ ...value, [key]: v });
  };
  const yesNo = [
    ['unknown', t('hist.notStated')],
    ['yes', t('hist.yes')],
    ['no', t('hist.no')],
  ];

  return (
    <fieldset className="rounded-xl border border-zinc-200 bg-white p-5">
      <legend className="px-1 text-lg font-bold text-zinc-900">{t('hist.title')}</legend>
      <p className="text-sm text-zinc-500">{t('hist.lead')}</p>

      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={LABEL} htmlFor="h-owners">{t('hist.owners')}</label>
          <input id="h-owners" type="number" min="1" max="20" inputMode="numeric" className={SELECT} value={value.owners} onChange={set('owners')} placeholder={t('hist.notStated')} />
        </div>
        <div>
          <label className={LABEL} htmlFor="h-service">{t('hist.service')}</label>
          <select id="h-service" className={SELECT} value={value.serviceHistory} onChange={set('serviceHistory')}>
            <option value="unknown">{t('hist.notStated')}</option>
            <option value="full">{t('hist.serviceFull')}</option>
            <option value="partial">{t('hist.servicePartial')}</option>
            <option value="none">{t('hist.serviceNone')}</option>
          </select>
        </div>
        <div>
          <label className={LABEL} htmlFor="h-accident">{t('hist.accident')}</label>
          <select id="h-accident" className={SELECT} value={value.accidentFree} onChange={set('accidentFree')}>
            {yesNo.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div>
          <label className={LABEL} htmlFor="h-logbook">{t('hist.logbook')}</label>
          <select id="h-logbook" className={SELECT} value={value.logbookInHand} onChange={set('logbookInHand')}>
            {yesNo.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div>
          <label className={LABEL} htmlFor="h-origin">{t('hist.origin')}</label>
          <select id="h-origin" className={SELECT} value={value.origin} onChange={set('origin')}>
            <option value="unknown">{t('hist.notStated')}</option>
            <option value="local">{t('hist.originLocal')}</option>
            <option value="imported">{t('hist.originImported')}</option>
          </select>
        </div>
      </div>

      <label className="mt-4 flex items-center gap-2 text-sm text-zinc-700">
        <input type="checkbox" checked={value.inspected} onChange={set('inspected')} />
        {t('hist.inspected')}
      </label>
      {value.inspected && (
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={LABEL} htmlFor="h-by">{t('hist.inspectedBy')}</label>
            <input id="h-by" type="text" maxLength={80} className={SELECT} value={value.inspectedBy} onChange={set('inspectedBy')} />
          </div>
          <div>
            <label className={LABEL} htmlFor="h-date">{t('hist.inspectionDate')}</label>
            <input id="h-date" type="date" className={SELECT} value={value.inspectionDate} onChange={set('inspectionDate')} />
          </div>
        </div>
      )}
    </fieldset>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/HistoryFields.jsx
// PROJECT: Rotavo Motors
// =============================================================
