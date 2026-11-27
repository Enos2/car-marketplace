// =============================================================
// FILE: frontend/src/pages/About.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   About Rotavo Motors: what the platform is, what it is not, and
//   how it keeps buyers and sellers safe. Claims here must stay
//   true to what the system actually does.
// =============================================================

const PILLARS = [
  { title: 'Reviewed listings', text: 'New listings are checked by our team before they appear.' },
  { title: 'Viewings', text: 'Choose a time with the seller, online, in a few taps.' },
  { title: 'Auctions', text: 'Real-time bidding with a clear minimum bid and countdown.' },
];

export default function About() {
  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-16">
      <p className="eyebrow eyebrow-dark">About us</p>
      <h1 className="mt-2 text-4xl font-extrabold text-graphite-900">About Rotavo Motors</h1>

      <div className="mt-8 space-y-5 text-base text-graphite-700 leading-relaxed">
        <p>
          Rotavo Motors is a Kenyan vehicle marketplace that connects buyers with dealers and
          private sellers. Browse listings, compare prices, speak to the seller, book a viewing
          and bid on auctions, all in one place.
        </p>
        <p>
          We do not sell cars ourselves. We provide the platform where buyers and sellers find
          each other and arrange a deal directly. Our job is to make that meeting transparent,
          convenient and safe.
        </p>
        <p>
          Our goal is simple: <strong>find the right car, and buy with confidence.</strong>
        </p>
      </div>

      <div className="mt-12 grid sm:grid-cols-3 gap-4">
        {PILLARS.map((p) => (
          <div key={p.title} className="card p-5">
            <p className="font-display text-xl font-bold text-graphite-900">{p.title}</p>
            <p className="mt-2 text-sm text-slate leading-relaxed">{p.text}</p>
          </div>
        ))}
      </div>

      <div className="mt-12 panel-dark on-dark p-8">
        <p className="eyebrow">How we protect you</p>
        <ul className="mt-4 space-y-3 text-sm text-zinc-300 leading-relaxed list-disc pl-5">
          <li>Accounts are protected with hashed passwords and optional two-factor sign-in.</li>
          <li>You can see every device signed in to your account and end any session.</li>
          <li>Suspicious listings can be reported and are investigated by our team.</li>
          <li>Administrator actions are recorded in an audit log.</li>
        </ul>
        <p className="mt-6 text-xs text-zinc-500">
          No online system is risk free. Always inspect a car and its paperwork in person before
          you pay.
        </p>
      </div>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/About.jsx
// =============================================================
