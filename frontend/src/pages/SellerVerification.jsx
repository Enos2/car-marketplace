// =============================================================
// FILE: frontend/src/pages/SellerVerification.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Lets a seller apply for the "Verified seller" badge.
//   Shows the current status (unverified, pending, verified, rejected),
//   the reason if rejected, and a form for legal name, ID or passport
//   number and (for dealers) a business registration number.
//   The ID number is sent once over HTTPS and is only ever shown back
//   masked (last 3 characters). Uses /api/sellers/me/verification.
// =============================================================

import { useEffect, useState } from 'react';
import { verificationApi } from '../services/api';

const STATUS = {
  unverified: { label: 'Not verified', cls: 'notice-info', text: 'Send your details to earn the Verified seller badge.' },
  pending: { label: 'Under review', cls: 'notice-warn', text: 'An administrator is checking your details. You will be notified of the result.' },
  verified: { label: 'Verified', cls: 'notice-success', text: 'You are a verified seller. The badge shows on your listings and profile.' },
  rejected: { label: 'Not approved', cls: 'notice-error', text: 'Your request was not approved. Fix the problem below and send it again.' },
};

export default function SellerVerification() {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ legalName: '', nationalId: '', businessRegNumber: '' });

  useEffect(() => {
    let cancelled = false;
    verificationApi
      .mine()
      .then((r) => { if (!cancelled) setInfo(r.data); })
      .catch((e) => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  function set(k) {
    return (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  }

  async function onSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setFieldErrors({});
    try {
      const r = await verificationApi.submit(form);
      setInfo(r.data);
      setForm({ legalName: '', nationalId: '', businessRegNumber: '' }); // do not keep the ID in memory
    } catch (err) {
      setError(err.message);
      if (Array.isArray(err.details)) {
        const map = {};
        err.details.forEach((d) => { if (d.field) map[d.field] = d.message || d.msg; });
        setFieldErrors(map);
      }
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="mx-auto max-w-2xl px-6 py-12"><div className="skeleton h-40 w-full" role="status" aria-label="Loading" /></div>;

  const status = info ? info.status : 'unverified';
  const meta = STATUS[status] || STATUS.unverified;
  const canSubmit = status === 'unverified' || status === 'rejected';

  return (
    <div className="mx-auto max-w-2xl px-6 py-10">
      <h1 className="text-3xl font-extrabold text-graphite-900">Seller verification</h1>

      <div className={`notice ${meta.cls} mt-6`} role="status">
        <p className="font-semibold">{meta.label}</p>
        <p className="mt-1">{meta.text}</p>
        {status === 'rejected' && info.decisionReason && (
          <p className="mt-2"><span className="font-semibold">Reason:</span> {info.decisionReason}</p>
        )}
      </div>

      {info && info.legalName && status !== 'unverified' && (
        <dl className="card mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 p-5 text-sm">
          <dt className="text-slate">Legal name</dt><dd>{info.legalName}</dd>
          <dt className="text-slate">ID number</dt><dd>{info.idMasked}</dd>
          {info.businessRegNumber && (<><dt className="text-slate">Business reg.</dt><dd>{info.businessRegNumber}</dd></>)}
        </dl>
      )}

      {error && !Object.keys(fieldErrors).length && <p className="notice notice-error mt-6">{error}</p>}

      {canSubmit && (
        <form onSubmit={onSubmit} className="card mt-6 space-y-5 p-6" noValidate>
          <div>
            <label className="label" htmlFor="legalName">Full legal name</label>
            <input id="legalName" className="field" value={form.legalName} onChange={set('legalName')} autoComplete="name" required />
            {fieldErrors.legalName && <p className="mt-1 text-xs text-danger">{fieldErrors.legalName}</p>}
          </div>
          <div>
            <label className="label" htmlFor="nationalId">National ID or passport number</label>
            <input id="nationalId" className="field" value={form.nationalId} onChange={set('nationalId')} autoComplete="off" required />
            <p className="field-hint">Stored encrypted. Only an administrator reviewing your case can read it.</p>
            {fieldErrors.nationalId && <p className="mt-1 text-xs text-danger">{fieldErrors.nationalId}</p>}
          </div>
          <div>
            <label className="label" htmlFor="reg">Business registration number (dealers)</label>
            <input id="reg" className="field" value={form.businessRegNumber} onChange={set('businessRegNumber')} autoComplete="off" />
            {fieldErrors.businessRegNumber && <p className="mt-1 text-xs text-danger">{fieldErrors.businessRegNumber}</p>}
          </div>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Sending…' : 'Send for review'}
          </button>
          <p className="field-hint">“Verified” means an administrator checked these details against something real. Photos of ID are not accepted.</p>
        </form>
      )}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/SellerVerification.jsx
// PROJECT: Rotavo Motors
// =============================================================
