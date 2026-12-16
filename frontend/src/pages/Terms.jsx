// =============================================================
// FILE: frontend/src/pages/Terms.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Terms of Service for Rotavo Motors.
//
//   IMPORTANT: this is a plain-language starting draft. Have a
//   qualified Kenyan lawyer review it (and the Privacy page) before
//   launch, and update TERMS_VERSION and TERMS_DATE whenever the
//   wording changes. The date below is fixed on purpose: a "last
//   updated" date that changes every day would be misleading.
//   Keep it in step with what the code does (docs/SECURITY.md,
//   the Privacy page): version 1.2 added price offers, paid promotions,
//   ending accounts and changes to these terms.
// =============================================================

const TERMS_VERSION = '1.2';
const TERMS_DATE = '16 December 2026';

export default function Terms() {
  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-16">
      <p className="eyebrow eyebrow-dark">Legal</p>
      <h1 className="mt-2 text-4xl font-extrabold text-graphite-900">Terms of Service</h1>
      <p className="mt-2 text-xs text-slate">
        Version {TERMS_VERSION} · Last updated {TERMS_DATE}
      </p>

      <div className="mt-8 space-y-7 text-sm text-graphite-700 leading-relaxed">
        <section>
          <h2 className="text-lg font-bold text-graphite-900">1. The platform</h2>
          <p className="mt-2">
            Rotavo Motors provides a marketplace where buyers and sellers of vehicles can
            connect. We are not a party to any transaction and we do not own, inspect or warrant
            the vehicles listed.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-graphite-900">2. Accounts and security</h2>
          <p className="mt-2">
            You are responsible for the accuracy of your account information and for activity
            under your account. Keep your password private, use a password you do not use
            elsewhere, and turn on two-factor authentication where offered. Tell us promptly if
            you think your account has been accessed without your permission.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-graphite-900">3. Listings</h2>
          <p className="mt-2">
            Sellers warrant that they have the right to sell the vehicles they list and that
            the information and photos are accurate. New listings are reviewed and may be
            rejected, changed or removed at our discretion, including when reported by others.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-graphite-900">4. Viewings and auctions</h2>
          <p className="mt-2">
            Viewings are arrangements between buyer and seller. Auctions are bound by the rules
            shown at the time of the auction, including the minimum bid and any extension of the
            closing time. A winning bid is a commitment to buy. A price offer is a proposal
            between buyer and seller, not a contract: when a seller accepts one, the listing is
            reserved for that buyer and the two of you still arrange the sale yourselves, and
            offers expire if nobody answers.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-graphite-900">5. Prohibited conduct</h2>
          <p className="mt-2">
            Fraud, misrepresentation, fake or stolen listings, spam, harassment, and attempts to
            bypass or test the platform&apos;s security without permission are prohibited and may
            result in suspension or removal.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-graphite-900">6. Payments</h2>
          <p className="mt-2">
            Rotavo Motors does not currently take payment for vehicles. Never send money to
            anyone you have not met, and do not pay a deposit before you have seen the car and
            its documents. Sellers may pay for optional promotion of a listing. The price and
            length are shown before you pay, and a promotion buys more visibility, not a
            guarantee of a sale or any special trust from us.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-graphite-900">7. Limitation of liability</h2>
          <p className="mt-2">
            To the maximum extent permitted by law, we are not liable for any loss arising from
            a transaction between users.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-graphite-900">8. Ending your account and changes</h2>
          <p className="mt-2">
            You can close your account yourself from the Account page when you have no live
            auction, unsettled bid or upcoming viewing; see the Privacy Policy for what is erased
            and what is kept. We may suspend or remove accounts and listings that break these
            terms. We may change these terms; the version and date at the top show when. If you
            keep using Rotavo Motors after a change, you accept the new version.
          </p>
        </section>
      </div>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/Terms.jsx
// =============================================================