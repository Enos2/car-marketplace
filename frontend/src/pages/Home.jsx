// =============================================================
// FILE: frontend/src/pages/Home.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Rotavo Motors home page, "Modern Motorhouse" art direction.
//
//     1. Cinematic graphite hero with the headline "Find your next
//        car." and one search module (keyword, body type, budget).
//        Submitting opens Browse with those filters applied.
//     2. Trust strip: only things the platform really does.
//     3. Featured vehicles: only listings an administrator has
//        featured (shown only when there are some).
//     4. Top picks: the best-ranked listings (Best match, see
//        services/rankingRules.js), shown only when there are some.
//     5. Browse by body type shortcuts.
//     6. Latest listings with loading skeletons, plus a "Price drops"
//        link to Browse (/vehicles?priceDrop=true).
//     7. Seller call to action and safe-buying guidance.
//
//   Wording rule: we do not claim every seller or car is verified.
//   Badges and claims appear only where the system really holds
//   that information.
// =============================================================

import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { vehicleApi } from '../services/api';
import VehicleCard, { VehicleCardSkeleton } from '../components/VehicleCard';
import Reveal from '../components/Reveal';

const BODY_TYPES = [
  { value: 'suv', label: 'SUV' },
  { value: 'sedan', label: 'Sedan' },
  { value: 'pickup', label: 'Pickup' },
  { value: 'hatchback', label: 'Hatchback' },
  { value: 'van', label: 'Van' },
  { value: 'coupe', label: 'Coupe' },
];

const BUDGETS = [
  { value: '1000000', label: 'Up to KES 1M' },
  { value: '2000000', label: 'Up to KES 2M' },
  { value: '3000000', label: 'Up to KES 3M' },
  { value: '5000000', label: 'Up to KES 5M' },
  { value: '10000000', label: 'Up to KES 10M' },
];

const TRUST = [
  {
    title: 'Reviewed listings',
    text: 'Every listing is checked by our team before it goes live.',
    icon: <path d="M9 12.5 11 14.5 15.5 10M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3Z" />,
  },
  {
    title: 'Book a viewing',
    text: 'Pick a time that suits you and the seller. No endless phone tag.',
    icon: <path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" />,
  },
  {
    title: 'Live auctions',
    text: 'Bid in real time with a clear minimum bid and countdown.',
    icon: <path d="M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />,
  },
  {
    title: 'Report anything odd',
    text: 'Flag a suspicious listing in one click. We investigate every report.',
    icon: <path d="M5 21V4m0 0h11l-2 4 2 4H5" />,
  },
];

export default function Home() {
  const navigate = useNavigate();

  const [featured, setFeatured] = useState([]);
  const [top, setTop] = useState([]);
  const [latest, setLatest] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [q, setQ] = useState('');
  const [bodyType, setBodyType] = useState('');
  const [budget, setBudget] = useState('');

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      vehicleApi.list({ limit: 3, featured: 'true', sort: 'newest' }),
      vehicleApi.list({ limit: 6, sort: 'newest' }),
      vehicleApi.list({ limit: 6, sort: 'best' }),
    ])
      .then(([f, l, t]) => {
        if (cancelled) return;
        setFeatured(f.data || []);
        setTop(t.data || []);
        setLatest(l.data || []);
      })
      .catch((e) => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  function handleSearch(e) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim().slice(0, 100));
    if (bodyType) params.set('bodyType', bodyType);
    if (budget) params.set('maxPriceMajor', budget);
    const qs = params.toString();
    navigate(qs ? `/vehicles?${qs}` : '/vehicles');
  }

  return (
    <>
      {/* ---------- Hero ---------- */}
      <section className="hero-bg on-dark text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 pt-16 pb-20 lg:pt-24 lg:pb-28">
          <Reveal>
            <p className="eyebrow">Rotavo Motors</p>
            <h1 className="mt-4 text-5xl sm:text-6xl lg:text-7xl font-extrabold leading-[1.02] max-w-3xl">
              Find your next car.
            </h1>
          </Reveal>
          <Reveal delay={60}>
            <p className="mt-6 text-lg text-zinc-300 max-w-xl leading-relaxed">
              Buy with confidence. Compare cars from dealers and private sellers across Kenya,
              speak to the seller, and book a viewing before you commit.
            </p>
          </Reveal>

          <Reveal delay={120}>
            <form
              onSubmit={handleSearch}
              className="mt-10 max-w-4xl rounded-2xl bg-white p-3 sm:p-4 shadow-2xl grid gap-3 sm:grid-cols-[1.4fr_1fr_1fr_auto] text-graphite-900"
              role="search"
              aria-label="Search vehicles"
            >
              <div>
                <label htmlFor="home-q" className="sr-only">Make, model or keyword</label>
                <input
                  id="home-q"
                  type="search"
                  value={q}
                  maxLength={100}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Make, model or keyword"
                  className="field"
                />
              </div>
              <div>
                <label htmlFor="home-body" className="sr-only">Body type</label>
                <select id="home-body" value={bodyType} onChange={(e) => setBodyType(e.target.value)} className="field">
                  <option value="">Any body type</option>
                  {BODY_TYPES.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="home-budget" className="sr-only">Budget</label>
                <select id="home-budget" value={budget} onChange={(e) => setBudget(e.target.value)} className="field">
                  <option value="">Any budget</option>
                  {BUDGETS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
                </select>
              </div>
              <button type="submit" className="btn btn-primary sm:px-8">Search vehicles</button>
            </form>
          </Reveal>

          <Reveal delay={180}>
            <p className="mt-6 text-sm text-zinc-400">
              Selling a car?{' '}
              <Link to="/signup" className="font-semibold text-white underline underline-offset-4 decoration-champagne">
                List it with Rotavo Motors
              </Link>
            </p>
          </Reveal>
        </div>
      </section>

      {/* ---------- Trust strip ---------- */}
      <section className="bg-white border-b border-ivory-200" aria-label="Why Rotavo Motors">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {TRUST.map((t) => (
            <div key={t.title} className="flex gap-4">
              <span className="shrink-0 w-11 h-11 rounded-lg bg-graphite-900 text-champagne flex items-center justify-center">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {t.icon}
                </svg>
              </span>
              <div>
                <h2 className="text-sm font-bold text-graphite-900 !font-sans !tracking-normal">{t.title}</h2>
                <p className="mt-1 text-sm text-slate leading-relaxed">{t.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- Featured (admin curated) ---------- */}
      {!error && featured.length > 0 && (
        <section>
          <div className="mx-auto max-w-7xl px-4 sm:px-6 pt-16 pb-6">
            <Reveal>
              <p className="eyebrow eyebrow-dark">Hand-picked</p>
              <h2 className="mt-1 text-3xl font-extrabold text-graphite-900 section-title">Featured vehicles</h2>
            </Reveal>
            <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {featured.map((v, i) => (
                <Reveal key={v._id} delay={i * 60}>
                  <VehicleCard vehicle={v} />
                </Reveal>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ---------- Top picks (Best match) ---------- */}
      {!error && top.length > 0 && (
        <section>
          <div className="mx-auto max-w-7xl px-4 sm:px-6 pt-14 pb-6">
            <Reveal>
              <p className="eyebrow eyebrow-dark">Best match</p>
              <h2 className="mt-1 text-3xl font-extrabold text-graphite-900 section-title">Top picks</h2>
              <p className="mt-2 text-sm text-slate max-w-xl">
                Complete, fresh listings from trusted sellers that buyers are looking at.
              </p>
            </Reveal>
            <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {top.map((v, i) => (
                <Reveal key={v._id} delay={i * 60}>
                  <VehicleCard vehicle={v} />
                </Reveal>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ---------- Browse by body type ---------- */}
      <section>
        <div className="mx-auto max-w-7xl px-4 sm:px-6 pt-14 pb-6">
          <Reveal>
            <h2 className="text-3xl font-extrabold text-graphite-900 section-title">Browse by body type</h2>
          </Reveal>
          <div className="mt-8 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {BODY_TYPES.map((b) => (
              <Link
                key={b.value}
                to={`/vehicles?bodyType=${b.value}`}
                className="group rounded-xl bg-graphite-900 text-white px-4 py-6 flex flex-col justify-between min-h-[110px] border border-graphite-900 hover:border-champagne transition-colors on-dark"
              >
                <span className="font-display text-lg font-bold">{b.label}</span>
                <span className="text-xs text-zinc-400 group-hover:text-champagne transition-colors">View all →</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- Latest ---------- */}
      <section>
        <div className="mx-auto max-w-7xl px-4 sm:px-6 pt-14 pb-16">
          <Reveal>
            <div className="flex items-end justify-between gap-4 mb-8">
              <div>
                <p className="eyebrow eyebrow-dark">Just listed</p>
                <h2 className="mt-1 text-3xl font-extrabold text-graphite-900 section-title">Latest listings</h2>
              </div>
              <div className="flex items-center gap-5 whitespace-nowrap">
                <Link to="/vehicles?priceDrop=true" className="text-sm font-semibold text-emerald-700 hover:text-emerald-800">
                  Price drops
                </Link>
                <Link to="/vehicles" className="text-sm font-semibold text-brand-500 hover:text-brand-700">
                  View all →
                </Link>
              </div>
            </div>
          </Reveal>

          {error && (
            <div className="notice notice-error" role="alert">We could not load vehicles: {error}</div>
          )}

          {loading && !error && (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => <VehicleCardSkeleton key={i} />)}
            </div>
          )}

          {!loading && !error && latest.length === 0 && (
            <div className="card p-10 text-center text-sm text-slate">
              No vehicles are published yet. Check back soon.
            </div>
          )}

          {latest.length > 0 && (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {latest.map((v, i) => (
                <Reveal key={v._id} delay={(i % 3) * 60}>
                  <VehicleCard vehicle={v} />
                </Reveal>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ---------- Sell + safety ---------- */}
      <section className="pb-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 grid gap-6 lg:grid-cols-2">
          <Reveal>
            <div className="panel-dark on-dark p-8 sm:p-10 h-full">
              <p className="eyebrow">For sellers and dealers</p>
              <h2 className="mt-3 text-3xl font-extrabold">Sell with Rotavo Motors</h2>
              <p className="mt-4 text-zinc-300 leading-relaxed">
                List your vehicle, receive buyer enquiries in one inbox, set your own viewing
                times and, if you wish, run an auction.
              </p>
              <Link to="/signup" className="btn btn-primary mt-8">Create a seller account</Link>
            </div>
          </Reveal>
          <Reveal delay={80}>
            <div className="card p-8 sm:p-10 h-full">
              <p className="eyebrow eyebrow-dark">Buy safely</p>
              <h2 className="mt-3 text-3xl font-extrabold text-graphite-900">Before you pay anyone</h2>
              <ul className="mt-5 space-y-3 text-sm text-graphite-700 leading-relaxed list-disc pl-5">
                <li>See the car in person and check the logbook against the seller&apos;s ID.</li>
                <li>Never send a deposit to someone you have not met.</li>
                <li>Keep the conversation on Rotavo Motors so there is a record.</li>
                <li>Report listings that look too good to be true.</li>
              </ul>
              <Link to="/help" className="btn btn-outline mt-8">Read the safety guide</Link>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/Home.jsx
// PROJECT: Rotavo Motors
// =============================================================