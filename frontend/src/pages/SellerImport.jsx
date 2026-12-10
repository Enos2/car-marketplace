// =============================================================
// FILE: frontend/src/pages/SellerImport.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Dealer page at /seller/import. Add many listings from a CSV
//   file. The file is read in the browser and its text is sent to
//   POST /api/vehicles/import. The dealer first runs a CHECK (dry
//   run, nothing saved), sees every problem by line number, then
//   imports. Every row becomes a DRAFT; the dealer still adds photos
//   and submits each one for review.
//   Limits shown to the user: 100 rows, 100 KB. Non-dealer accounts
//   get a link to the profile page to change their seller type.
//   "Download my listings (CSV)" saves the seller's own listings in the
//   same column layout, so the file can be edited and imported again.
//   Below the import, <BulkPrice /> changes many prices by a percent.
// =============================================================

import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { vehicleApi } from '../services/api';
import BulkPrice from '../components/BulkPrice';

const MAX_BYTES = 100000;
const SAMPLE = 'make,model,year,price,mileage,currency,vin,condition,fuel,transmission,county,city,features,negotiable\n'
  + 'Toyota,Land Cruiser Prado,2018,6500000,64000,KES,JTEBU25J605012345,used,diesel,automatic,Nairobi,Westlands,Sunroof;Leather seats,yes\n';

export default function SellerImport() {
  const fileRef = useRef(null);
  const [fileName, setFileName] = useState('');
  const [csv, setCsv] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dealerOnly, setDealerOnly] = useState(false);

  function onFile(e) {
    const file = e.target.files && e.target.files[0];
    setResult(null);
    setError('');
    setDealerOnly(false);
    if (!file) { setCsv(''); setFileName(''); return; }
    if (file.size > MAX_BYTES) {
      setCsv(''); setFileName('');
      setError('That file is larger than 100 KB. Split it into smaller files of up to 100 rows.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => { setCsv(String(reader.result || '')); setFileName(file.name); };
    reader.onerror = () => setError('The file could not be read.');
    reader.readAsText(file);
  }

  async function run(dryRun) {
    setBusy(true);
    setError('');
    setDealerOnly(false);
    try {
      const r = await vehicleApi.importCsv(csv, dryRun);
      setResult(r.data);
    } catch (e) {
      if (e.code === 'DEALER_ONLY') setDealerOnly(true);
      setError(e.message);
      setResult(null);
    } finally {
      setBusy(false);
    }
  }

  function downloadSample() {
    const url = URL.createObjectURL(new Blob([SAMPLE], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'rotavo-import-sample.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function downloadMine() {
    setError('');
    try {
      const blob = await vehicleApi.exportMine();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rotavo-listings-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('Could not download your listings. Please try again.');
    }
  }

  function reset() {
    setCsv(''); setFileName(''); setResult(null); setError('');
    if (fileRef.current) fileRef.current.value = '';
  }

  const problems = result ? result.rows.filter((r) => !r.ok || (r.warnings && r.warnings.length)) : [];
  const imported = result && !result.dryRun;

  return (
    <div className="mx-auto max-w-3xl px-6 py-10">
      <p className="eyebrow eyebrow-dark">Dealer tools</p>
      <h1 className="mt-1 text-3xl font-extrabold text-graphite-900">Import listings from CSV</h1>
      <p className="mt-2 text-sm text-slate">
        Up to 100 rows per file. Every row is saved as a draft. You add photos and send each one for review, as with any listing.
      </p>

      <section className="card mt-6 p-6">
        <h2 className="text-lg font-bold text-graphite-900">Columns</h2>
        <p className="mt-2 text-sm text-graphite-700">
          Required: <code>make</code>, <code>model</code>, <code>year</code>, <code>price</code>, <code>mileage</code>.
          Optional: <code>currency</code> (KES or USD), <code>trim</code>, <code>vin</code> (VIN or chassis number), <code>condition</code>, <code>body_type</code>, <code>fuel</code>,
          <code> transmission</code>, <code>county</code>, <code>city</code>, <code>description</code>, <code>features</code> (separate with ; ),
          <code> negotiable</code> (yes or no), <code>mileage_unit</code> (km or mi).
        </p>
        <button type="button" className="mt-3 text-sm font-semibold text-brand-500" onClick={downloadSample}>Download a sample file</button>
        <button type="button" className="mt-3 ml-4 text-sm font-semibold text-brand-500" onClick={downloadMine}>Download my listings (CSV)</button>
      </section>

      <section className="card mt-6 space-y-4 p-6">
        <div>
          <label className="label" htmlFor="csvfile">CSV file</label>
          <input id="csvfile" ref={fileRef} type="file" accept=".csv,text/csv" className="field" onChange={onFile} />
          {fileName && <p className="field-hint">Selected: {fileName}</p>}
        </div>

        {error && (
          <p className="notice notice-error" role="alert">
            {error}
            {dealerOnly && <> <Link to="/seller/profile" className="font-semibold underline">Change your seller type</Link>.</>}
          </p>
        )}

        <div className="flex flex-wrap gap-3">
          <button type="button" className="btn btn-outline" disabled={!csv || busy} onClick={() => run(true)}>
            {busy ? 'Working…' : 'Check file'}
          </button>
          <button type="button" className="btn btn-primary" disabled={!csv || busy || !result || !result.dryRun || result.valid === 0} onClick={() => run(false)}>
            Import {result && result.dryRun ? `${result.valid} valid row${result.valid === 1 ? '' : 's'}` : ''}
          </button>
          {(csv || result) && <button type="button" className="btn btn-outline" onClick={reset}>Start over</button>}
        </div>
        <p className="field-hint">Run “Check file” first. Nothing is saved until you press Import.</p>
      </section>

      {result && (
        <section className="mt-6" aria-live="polite">
          <p className={`notice ${result.failed ? 'notice-warn' : 'notice-success'}`}>
            {imported
              ? `${result.created} draft${result.created === 1 ? '' : 's'} created.`
              : `Checked ${result.total} row${result.total === 1 ? '' : 's'}: ${result.valid} ready.`}
            {result.failed > 0 && ` ${result.failed} row${result.failed === 1 ? ' has' : 's have'} problems and ${imported ? 'were not imported' : 'will be skipped'}.`}
          </p>

          {problems.length > 0 && (
            <ul className="mt-4 space-y-2">
              {problems.map((r) => (
                <li key={r.line} className="card p-4 text-sm">
                  <p className="font-semibold text-graphite-900">Line {r.line}</p>
                  {r.errors.map((m, i) => <p key={`e${i}`} className="text-danger">{m}</p>)}
                  {(r.warnings || []).map((m, i) => <p key={`w${i}`} className="text-slate">{m}</p>)}
                </li>
              ))}
            </ul>
          )}

          {imported && result.created > 0 && (
            <Link to="/seller/listings?status=draft" className="btn btn-primary mt-6 inline-block">Go to my drafts</Link>
          )}
        </section>
      )}

      <BulkPrice />
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/SellerImport.jsx
// PROJECT: Rotavo Motors
// =============================================================