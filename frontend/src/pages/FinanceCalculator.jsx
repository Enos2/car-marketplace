// =============================================================
// FILE: frontend/src/pages/FinanceCalculator.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Vehicle finance calculator at /finance (public). A buyer enters a
//   price (or arrives from a listing with ?vehicleId=...), a deposit, a
//   term, an interest rate and optionally a monthly income, and sees the
//   monthly instalment, total interest, total cost and a comparison of
//   24/36/48/60 month terms. All maths is done by GET /api/finance/estimate
//   so the website and any other client agree. It is an ESTIMATE only.
// =============================================================

import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { financeApi } from '../services/api';

const kes = (n) => `KES ${Number(n || 0).toLocaleString('en-KE', { maximumFractionDigits: 0 })}`;

export default function FinanceCalculator() {
  const [params] = useSearchParams();
  const vehicleId = params.get('vehicleId') || '';
  const [form, setForm] = useState({ price: params.get('price') || '', deposit: '', months: '48', rate: '14', income: '' });
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  function calculate(values) {
    setLoading(true);
    setError('');
    return financeApi
      .estimate({ ...values, vehicleId: values.price ? undefined : vehicleId || undefined })
      .then((r) => {
        setResult(r);
        if (r.data && !values.price) setForm((f) => ({ ...f, price: String(r.data.price) }));
      })
      .catch((err) => { setResult(null); setError(err.message); })
      .finally(() => setLoading(false));
  }

  function run(e) {
    e.preventDefault();
    calculate(form);
  }

  // Arriving from a listing: fill the price and calculate straight away.
  useEffect(() => {
    if (vehicleId || params.get('price')) {
      financeApi
        .estimate({ price: params.get('price') || undefined, vehicleId: params.get('price') ? undefined : vehicleId })
        .then((r) => {
          setResult(r);
          if (r.data) setForm((f) => ({ ...f, price: String(r.data.price) }));
        })
        .catch((err) => setError(err.message));
    }
    // runs once on arrival
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const d = result && result.data;

  return (
    <div className="mx-auto max-w-4xl px-6 py-10">
      <h1 className="text-3xl font-extrabold text-graphite-900">Finance calculator</h1>
      <p className="mt-1 text-sm text-slate">Work out a monthly instalment before you talk to a lender.</p>
      {result && result.vehicle && (
        <p className="mt-2 text-sm text-graphite-800">
          For <Link className="underline font-semibold" to={`/vehicles/${result.vehicle._id}`}>{result.vehicle.label}</Link>
        </p>
      )}

      <form onSubmit={run} className="card mt-6 p-6 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="price" className="label">Vehicle price (KES)</label>
          <input id="price" className="field" type="number" inputMode="numeric" min="1" value={form.price} onChange={set('price')} required={!vehicleId} />
        </div>
        <div>
          <label htmlFor="deposit" className="label">Deposit (KES)</label>
          <input id="deposit" className="field" type="number" inputMode="numeric" min="0" value={form.deposit} onChange={set('deposit')} placeholder="0" />
        </div>
        <div>
          <label htmlFor="months" className="label">Loan length (months)</label>
          <input id="months" className="field" type="number" inputMode="numeric" min="6" max="96" value={form.months} onChange={set('months')} />
        </div>
        <div>
          <label htmlFor="rate" className="label">Interest rate (% a year)</label>
          <input id="rate" className="field" type="number" inputMode="decimal" min="0" max="60" step="0.1" value={form.rate} onChange={set('rate')} />
          <p className="field-hint">Ask your lender for their real rate.</p>
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="income" className="label">Monthly income (optional)</label>
          <input id="income" className="field" type="number" inputMode="numeric" min="0" value={form.income} onChange={set('income')} />
          <p className="field-hint">Used only to show what share of it the instalment takes. Nothing is saved.</p>
        </div>
        <div className="sm:col-span-2">
          <button type="submit" className="btn btn-primary" disabled={loading}>{loading ? 'Calculating…' : 'Calculate'}</button>
        </div>
      </form>

      {error && <p className="notice notice-error mt-6" role="alert">{error}</p>}

      {d && (
        <div className="mt-8" aria-live="polite">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="card p-5"><p className="text-xs font-semibold uppercase tracking-wider text-slate">Monthly instalment</p><p className="mt-2 text-2xl font-extrabold text-graphite-900">{kes(d.monthlyPayment)}</p></div>
            <div className="card p-5"><p className="text-xs font-semibold uppercase tracking-wider text-slate">Total interest</p><p className="mt-2 text-2xl font-extrabold text-graphite-900">{kes(d.totalInterest)}</p></div>
            <div className="card p-5"><p className="text-xs font-semibold uppercase tracking-wider text-slate">Total cost</p><p className="mt-2 text-2xl font-extrabold text-graphite-900">{kes(d.totalCost)}</p></div>
          </div>
          <p className="mt-3 text-sm text-slate">Loan of {kes(d.loanAmount)} after a {kes(d.deposit)} deposit ({d.depositPct}% of the price).</p>
          {typeof d.incomeSharePct === 'number' && <p className="mt-1 text-sm text-slate">The instalment is {d.incomeSharePct}% of your monthly income.</p>}
          {(d.notes || []).map((n) => <p key={n} className="notice notice-info mt-3" role="status">{n}</p>)}

          {result.compare && (
            <div className="card mt-6 overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="p-4 text-left font-bold text-graphite-900">Compare loan lengths</caption>
                <thead><tr className="text-left text-xs uppercase tracking-wider text-slate"><th className="px-4 py-2">Months</th><th className="px-4 py-2">Monthly</th><th className="px-4 py-2">Interest</th><th className="px-4 py-2">Total</th></tr></thead>
                <tbody>
                  {result.compare.map((c) => (
                    <tr key={c.months} className="border-t border-zinc-200">
                      <td className="px-4 py-2 font-semibold">{c.months}</td>
                      <td className="px-4 py-2">{kes(c.monthlyPayment)}</td>
                      <td className="px-4 py-2">{kes(c.totalInterest)}</td>
                      <td className="px-4 py-2">{kes(c.totalCost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {result.disclaimer && <p className="mt-4 text-xs text-slate">{result.disclaimer}</p>}
        </div>
      )}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/FinanceCalculator.jsx
// PROJECT: Rotavo Motors
// =============================================================
