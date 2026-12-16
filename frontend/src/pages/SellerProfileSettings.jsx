// =============================================================
// FILE: frontend/src/pages/SellerProfileSettings.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Seller page at /seller/profile. Two forms:
//     1. Public profile: seller type (private or dealer), business
//        name, county, city, about text, public email and phone.
//        Uses GET and PATCH /api/sellers/me.
//     2. Dealer page address: the short name in /dealers/<name>.
//        Uses GET and PUT /api/sellers/me/slug. Shows a suggestion
//        made from the business name and a clear message when the
//        address is taken or reserved.
//   Dealers need the "dealer" type to use bulk CSV import.
// =============================================================

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { sellerApi } from '../services/api';

const EMPTY = { sellerType: 'private', businessName: '', county: '', city: '', about: '', publicEmail: '', publicPhone: '', awayUntil: '', awayNote: '' };
const EMPTY_SHARING = { showPhone: false, showEmail: false, whatsappEnabled: false };

export default function SellerProfileSettings() {
  const [form, setForm] = useState(EMPTY);
  const [sharing, setSharing] = useState(EMPTY_SHARING);
  const [slug, setSlug] = useState('');
  const [suggestion, setSuggestion] = useState('');
  const [savedSlug, setSavedSlug] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [profileMsg, setProfileMsg] = useState(null);
  const [slugMsg, setSlugMsg] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingSlug, setSavingSlug] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([sellerApi.me(), sellerApi.mySlug()])
      .then(([p, s]) => {
        if (cancelled) return;
        const d = p.data || {};
        setForm({
          sellerType: d.sellerType || 'private',
          businessName: d.businessName || '',
          county: (d.location && d.location.county) || '',
          city: (d.location && d.location.city) || '',
          about: d.about || '',
          publicEmail: d.publicEmail || '',
          publicPhone: d.publicPhone || '',
          // Stored as the end of a Kenya-time day; show that calendar day.
          awayUntil: d.awayUntil && new Date(d.awayUntil).getTime() > Date.now()
            ? new Date(new Date(d.awayUntil).getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
            : '',
          awayNote: d.awayUntil && new Date(d.awayUntil).getTime() > Date.now() ? d.awayNote || '' : '',
        });
        const cp = d.contactPreferences || {};
        setSharing({ showPhone: !!cp.showPhone, showEmail: !!cp.showEmail, whatsappEnabled: !!cp.whatsappEnabled });
        const sd = s.data || {};
        setSlug(sd.slug || '');
        setSavedSlug(sd.slug || '');
        setSuggestion(sd.suggestion || '');
      })
      .catch((e) => { if (!cancelled) setLoadError(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  function toggle(k) {
    return (e) => setSharing((s) => {
      const next = { ...s, [k]: e.target.checked };
      if (k === 'showPhone' && !e.target.checked) next.whatsappEnabled = false;
      return next;
    });
  }

  function set(k) {
    return (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  }

  async function saveProfile(e) {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg(null);
    try {
      await sellerApi.updateMe({
        sellerType: form.sellerType,
        businessName: form.businessName.trim(),
        location: { country: 'Kenya', county: form.county.trim(), city: form.city.trim() },
        about: form.about.trim(),
        publicEmail: form.publicEmail.trim(),
        publicPhone: form.publicPhone.trim(),
        contactPreferences: sharing,
        awayUntil: form.awayUntil || '',
        awayNote: form.awayUntil ? form.awayNote.trim() : '',
      });
      setProfileMsg({ kind: 'success', text: 'Profile saved.' });
    } catch (err) {
      setProfileMsg({ kind: 'error', text: err.message });
    } finally {
      setSavingProfile(false);
    }
  }

  async function saveSlug(e) {
    e.preventDefault();
    setSavingSlug(true);
    setSlugMsg(null);
    try {
      const r = await sellerApi.setSlug(slug.trim().toLowerCase());
      setSavedSlug(r.data.slug);
      setSlug(r.data.slug);
      setSlugMsg({ kind: 'success', text: 'Your dealer page address is saved.' });
    } catch (err) {
      const text = err.code === 'SLUG_TAKEN' ? 'That address is already taken. Try another.' : err.message;
      setSlugMsg({ kind: 'error', text });
    } finally {
      setSavingSlug(false);
    }
  }

  if (loading) {
    return <div className="mx-auto max-w-2xl px-6 py-12"><div className="skeleton h-40 w-full" role="status" aria-label="Loading" /></div>;
  }

  return (
    <div className="mx-auto max-w-2xl px-6 py-10">
      <p className="eyebrow eyebrow-dark">Seller</p>
      <h1 className="mt-1 text-3xl font-extrabold text-graphite-900">Profile and dealer page</h1>
      <p className="mt-2 text-sm text-slate">This is what buyers see on your listings and your public page.</p>

      {loadError && <p className="notice notice-error mt-6" role="alert">{loadError}</p>}

      <form onSubmit={saveProfile} className="card mt-6 space-y-4 p-6" noValidate>
        <h2 className="text-lg font-bold text-graphite-900">Public profile</h2>
        <div>
          <label className="label" htmlFor="sellerType">I am a</label>
          <select id="sellerType" className="field" value={form.sellerType} onChange={set('sellerType')}>
            <option value="private">Private seller</option>
            <option value="dealer">Dealer</option>
          </select>
          <p className="field-hint">Only dealers can import many listings from a CSV file.</p>
        </div>
        <div>
          <label className="label" htmlFor="businessName">Business name</label>
          <input id="businessName" className="field" value={form.businessName} onChange={set('businessName')} maxLength={120} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="county">County</label>
            <input id="county" className="field" value={form.county} onChange={set('county')} maxLength={80} />
          </div>
          <div>
            <label className="label" htmlFor="city">City or town</label>
            <input id="city" className="field" value={form.city} onChange={set('city')} maxLength={80} />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="about">About you</label>
          <textarea id="about" className="field" rows={5} value={form.about} onChange={set('about')} maxLength={2000} />
          <p className="field-hint">{form.about.length} / 2000</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="publicEmail">Public email</label>
            <input id="publicEmail" type="email" className="field" value={form.publicEmail} onChange={set('publicEmail')} autoComplete="off" />
          </div>
          <div>
            <label className="label" htmlFor="publicPhone">Phone number for buyers</label>
            <input id="publicPhone" type="tel" className="field" value={form.publicPhone} onChange={set('publicPhone')} autoComplete="off" aria-describedby="publicPhoneHint" />
            <p id="publicPhoneHint" className="field-hint">Never shown on public pages. Only signed-in buyers see it, and only if you tick the box below.</p>
          </div>
        </div>
        <fieldset className="rounded-lg border border-ivory-200 p-4">
          <legend className="label px-1">What buyers can see</legend>
          <div className="space-y-3 text-sm text-graphite-800">
            <label className="flex items-start gap-3">
              <input type="checkbox" className="mt-1 h-4 w-4" checked={sharing.showPhone} onChange={toggle('showPhone')} />
              <span>Show my phone number to signed-in buyers (a Call button on my car pages, never on public pages).</span>
            </label>
            <label className="flex items-start gap-3">
              <input type="checkbox" className="mt-1 h-4 w-4" checked={sharing.whatsappEnabled} onChange={toggle('whatsappEnabled')} disabled={!sharing.showPhone} />
              <span>Let buyers message me on WhatsApp using that number.</span>
            </label>
            <label className="flex items-start gap-3">
              <input type="checkbox" className="mt-1 h-4 w-4" checked={sharing.showEmail} onChange={toggle('showEmail')} />
              <span>Show my public email on my dealer page.</span>
            </label>
          </div>
          <p className="field-hint mt-3">Use a Kenyan mobile number such as 0712 345 678. Your number is never shown to people who are not signed in. Nothing is shared unless you tick it.</p>
        </fieldset>
        <fieldset className="rounded-lg border border-ivory-200 p-4">
          <legend className="label px-1">Away mode</legend>
          <p className="field-hint">Travelling or busy? Pick the day you will be back and buyers will see a notice on your page. Your cars stay listed and enquiries still reach you. Leave the date empty if you are not away.</p>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="awayUntil">Away until (up to 90 days ahead)</label>
              <input id="awayUntil" type="date" className="field" value={form.awayUntil} onChange={set('awayUntil')} />
            </div>
            <div>
              <label className="label" htmlFor="awayNote">Short note (optional)</label>
              <input id="awayNote" className="field" value={form.awayNote} onChange={set('awayNote')} maxLength={140} disabled={!form.awayUntil} />
            </div>
          </div>
        </fieldset>
        {profileMsg && <p className={`notice notice-${profileMsg.kind}`} role={profileMsg.kind === 'error' ? 'alert' : 'status'}>{profileMsg.text}</p>}
        <button type="submit" className="btn btn-primary" disabled={savingProfile}>{savingProfile ? 'Saving…' : 'Save profile'}</button>
      </form>

      <form onSubmit={saveSlug} className="card mt-8 space-y-4 p-6" noValidate>
        <h2 className="text-lg font-bold text-graphite-900">Dealer page address</h2>
        <div>
          <label className="label" htmlFor="slug">Address</label>
          <div className="flex items-center gap-2">
            <span className="text-sm text-slate">/dealers/</span>
            <input id="slug" className="field" value={slug} onChange={(e) => setSlug(e.target.value)} maxLength={40} autoComplete="off" spellCheck={false} />
          </div>
          <p className="field-hint">3 to 40 characters: lowercase letters, numbers and single hyphens.</p>
          {!savedSlug && suggestion && !slug && (
            <button type="button" className="mt-2 text-sm font-semibold text-brand-500" onClick={() => setSlug(suggestion)}>
              Use “{suggestion}”
            </button>
          )}
        </div>
        {slugMsg && <p className={`notice notice-${slugMsg.kind}`} role={slugMsg.kind === 'error' ? 'alert' : 'status'}>{slugMsg.text}</p>}
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" className="btn btn-primary" disabled={savingSlug || !slug.trim()}>{savingSlug ? 'Saving…' : 'Save address'}</button>
          {savedSlug && <Link to={`/dealers/${savedSlug}`} className="text-sm font-semibold text-brand-500">View your page →</Link>}
        </div>
      </form>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/SellerProfileSettings.jsx
// PROJECT: Rotavo Motors
// =============================================================