// =============================================================
// FILE: frontend/src/pages/Privacy.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The Privacy Policy page at /privacy (English only until a lawyer has
//   reviewed a Kiswahili version). It describes what the code really does:
//   keep it in step with backend/src/controllers/accountController.js and
//   docs/SECURITY.md, and update PRIVACY_DATE whenever the text changes.
//   This is a plain-language description, not legal advice; have it
//   reviewed by a lawyer before taking real users or money.
// =============================================================

import { Link } from 'react-router-dom';

// Update this date whenever the policy text changes (it used to show today's date,
// which made the page claim it was rewritten every day).
const PRIVACY_DATE = '18 December 2026';

export default function Privacy() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-4xl font-extrabold text-zinc-900">Privacy Policy</h1>
      <p className="mt-2 text-xs text-zinc-600">Last updated {PRIVACY_DATE}</p>

      <div className="mt-8 space-y-6 text-sm text-zinc-700 leading-relaxed">
        <section>
          <h2 className="text-lg font-bold text-zinc-900">What we collect</h2>
          <p className="mt-2">
            When you register, we collect your name, email, and optionally your
            phone number. When you list a vehicle or send an enquiry, we store
            the content of what you submit, including photos, messages, offers,
            viewing bookings, saved cars and saved searches. For security we
            also record sign-ins and important account actions, with the time,
            the address (IP address) and the type of browser or device they came
            from. You can see the latest of these events for your own account,
            and where you are signed in, under Account, Security.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-zinc-900">How we use it</h2>
          <p className="mt-2">
            Your information is used to operate the marketplace: authenticating
            you, enabling contact between buyers and sellers, moderating
            listings, preventing fraud and abuse, and keeping your account
            safe (for example, telling you about a sign-in from a new device).
            If you switch on email alerts, we also send you notices and
            a weekly summary, and every one of those emails has a one-click link
            to stop them.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-zinc-900">What other people can see</h2>
          <p className="mt-2">
            We do not sell your data. Phone numbers are never shown on public
            pages. A seller&rsquo;s phone number is shown only to signed-in buyers,
            and only if the seller chose to share it. If you send an enquiry or
            book a viewing, the seller sees the contact details you entered. A
            seller can show a public email address on their page if they choose
            to. Reviews and bids show your name in a shortened form where
            possible. People who report a listing are never shown to the seller.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-zinc-900">Cookies</h2>
          <p className="mt-2">
            We use only the cookies needed to keep you signed in and to protect
            your account from forged requests. We do not use advertising or
            tracking cookies, and the site does not load third-party analytics
            scripts. Your language choice is remembered in your browser.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-zinc-900">How long we keep it</h2>
          <p className="mt-2">
            We keep your account details, listings, photos, saved cars and
            searches until you close your account. When you close it, they are
            erased. Messages, enquiries and viewings stay so the other person&rsquo;s
            history still makes sense, but the text and contact details you
            wrote are removed or replaced. Bids, auctions, reports and the
            security log are kept with your details anonymised, so that history
            and fraud checks stay consistent. Short-lived items, such as
            one-time email links, delete themselves automatically.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-zinc-900">Your rights</h2>
          <p className="mt-2">
            You can update your account information at any time. Signed in, you
            can open your <Link to="/account" className="font-semibold text-brand-500 underline">Account</Link> page to
            download a copy of your data and to close your account yourself. Closing
            needs your password and, if you use two-factor sign-in, a two-factor
            sign-in. It is blocked while you have a live auction, an unsettled
            bid or an upcoming viewing, and the page tells you what to finish first.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-zinc-900">Kenyan data protection</h2>
          <p className="mt-2">
            We handle personal data in line with the Kenya Data Protection Act
            (2019). For data-protection questions, contact us at the email
            listed in the footer.
          </p>
        </section>
      </div>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/Privacy.jsx
// PROJECT: Rotavo Motors
// =============================================================