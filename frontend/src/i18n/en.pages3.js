// =============================================================
// FILE: frontend/src/i18n/en.pages3.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   More English texts: compare vehicles, my offers, my viewings, the seller away notice,
//   page titles, the make landing pages (/cars/:make), report a listing,
//   the finance calculator, the compare bar and the account page.
//   Merged on top of en.js and en.pages2.js (see I18nProvider.jsx).
//   Every key must also exist in sw.pages3.js (`npm run check:i18n`).
// =============================================================

const enPages3 = {
  // ----- compare -----
  'cmp.loading': 'Loading comparison',
  'cmp.choose': 'Choose vehicles',
  'cmp.title': 'Compare vehicles',
  'cmp.price': 'Price',
  'cmp.year': 'Year',
  'cmp.mileage': 'Mileage',
  'cmp.condition': 'Condition',
  'cmp.body': 'Body type',
  'cmp.fuel': 'Fuel',
  'cmp.trans': 'Transmission',
  'cmp.location': 'Location',
  'cmp.seller': 'Seller',
  'cmp.gone1': '1 vehicle is no longer available and not shown.',
  'cmp.goneN': '{n} vehicles are no longer available and not shown.',
  'cmp.currencies': 'These vehicles are priced in different currencies, so the lowest price is not highlighted.',
  'cmp.need2': 'At least 2 available vehicles are needed to compare.',
  'cmp.browse': 'Browse vehicles',
  'cmp.remove': 'Remove from list',
  'cmp.best': ' (best)',

  // ----- my offers -----
  'mo.eyebrow': 'Buying',
  'mo.title': 'My offers',
  'mo.sub': 'Sellers have 72 hours to reply to an offer. Make new offers from a car\'s page.',
  'mo.agreed': 'Agreed. The car is reserved for you. Message the seller to arrange the next step.',
  'mo.withdrawn': 'Offer withdrawn.',
  'mo.loading': 'Loading',
  'mo.none': 'You have not made any offers yet.',
  'mo.browse': 'Browse cars',
  'mo.listing': 'Listing',
  'mo.sellerWord': 'Seller',
  'mo.asking': 'Asking {price}',
  'mo.yourOffer': 'Your offer:',
  'mo.counter': 'Counter offer:',
  'mo.agreedAt': 'Agreed at',
  'mo.messageSeller': 'Message the seller',
  'mo.toArrange': 'to arrange payment and handover. Never pay before you have seen the car and the paperwork.',
  'mo.accept': 'Accept counter',
  'mo.withdraw': 'Withdraw',

  // ----- seller away notice -----
  'sf.away': 'Away until {date}. Replies may be slower.',

  'detail.pageTitle': '{name} for sale in Kenya',

  // ----- make landing pages (/cars/:make) -----
  'mk.title': '{make} cars for sale in Kenya',
  'mk.metaDesc': 'Browse {n} {make} cars for sale in Kenya on Rotavo Motors. Verified sellers, honest prices.',
  'mk.metaNone': 'Find {make} cars for sale in Kenya on Rotavo Motors.',
  'mk.loading': 'Loading cars',
  'mk.none': 'There are no {make} cars for sale right now. Check back soon or browse all cars.',
  'mk.count1': '1 {make} car for sale',
  'mk.countN': '{n} {make} cars for sale',
  'mk.seeAll': 'See all {make} cars',
  'mk.browseAll': 'Browse all cars',

  // ----- report a listing -----
  'rl.back': '← Back to the listing',
  'rl.sentTitle': 'Report received',
  'rl.sentText': 'Thanks. Our team will review this listing. You can keep browsing.',
  'rl.title': 'Report this listing',
  'rl.sub': 'Reports are confidential. Only our moderation team sees them.',
  'rl.reason': 'Reason',
  'rl.r.fraud': 'Fraud or scam',
  'rl.r.inaccurate': 'Inaccurate information',
  'rl.r.inappropriate': 'Inappropriate content',
  'rl.r.duplicate': 'Duplicate listing',
  'rl.r.other': 'Other',
  'rl.details': 'What\'s wrong? (optional)',
  'rl.sending': 'Sending…',
  'rl.send': 'Submit report',
  'rl.error': 'Could not send report.',

  // ----- finance calculator -----
  'fc.title': 'Finance calculator',
  'fc.sub': 'Work out a monthly instalment before you talk to a lender.',
  'fc.for': 'For',
  'fc.price': 'Vehicle price (KES)',
  'fc.deposit': 'Deposit (KES)',
  'fc.months': 'Loan length (months)',
  'fc.rate': 'Interest rate (% a year)',
  'fc.rateHint': 'Ask your lender for their real rate.',
  'fc.income': 'Monthly income (optional)',
  'fc.incomeHint': 'Used only to show what share of it the instalment takes. Nothing is saved.',
  'fc.calc': 'Calculate',
  'fc.calculating': 'Calculating…',
  'fc.monthly': 'Monthly instalment',
  'fc.interest': 'Total interest',
  'fc.total': 'Total cost',
  'fc.loanLine': 'Loan of {loan} after a {deposit} deposit ({pct}% of the price).',
  'fc.incomeShare': 'The instalment is {pct}% of your monthly income.',
  'fc.compare': 'Compare loan lengths',
  'fc.colMonths': 'Months',
  'fc.colMonthly': 'Monthly',
  'fc.colInterest': 'Interest',
  'fc.colTotal': 'Total',

  // ----- compare bar -----
  'cb.region': 'Vehicle comparison',
  'cb.selected': '{n} of {max} selected to compare',
  'cb.atLeast': ' · choose at least 2',
  'cb.clear': 'Clear',
  'cb.compare': 'Compare',

  // ----- my data and account -----
  'ac.title': 'My data and account',
  'ac.dlTitle': 'Download my data',
  'ac.dlText': 'Get a file with your profile, listings, enquiries, saved cars and activity. Passwords and security secrets are never included.',
  'ac.preparing': 'Preparing…',
  'ac.closeTitle': 'Close my account',
  'ac.closeText': 'This erases your personal details and photos and cannot be undone. You cannot close the account while you have a live auction or a booked viewing. Security records (which include IP addresses) are kept on purpose. Want a copy first? Download your data above.',
  'ac.password': 'Current password',
  'ac.confirm': 'Type DELETE to confirm',
  'ac.closing': 'Closing…',
  'ac.security': 'Security settings →',

  // ----- my viewings -----
  'mv.title': 'My viewings',
  'mv.loading': 'Loading…',
  'mv.count1': '1 booking',
  'mv.countN': '{n} bookings',
  'mv.none': 'You have no viewings booked yet.',
  'mv.browse': 'Browse vehicles →',
  'mv.vehicle': 'Vehicle',
  'mv.receipt': 'View receipt →',
  'mv.rate': 'Rate this seller ★',
  'mv.st.pending-payment': 'Pending payment',
  'mv.st.confirmed': 'Confirmed',
  'mv.st.rescheduled': 'Rescheduled',
  'mv.st.completed': 'Completed',
  'mv.st.cancelled-by-buyer': 'Cancelled',
  'mv.st.cancelled-by-seller': 'Cancelled by seller',
  'mv.st.cancelled-by-admin': 'Cancelled',
  'mv.st.no-show': 'No show',
  'mv.st.payment-failed': 'Payment failed',
  'mv.st.payment-refunded': 'Refunded',
};

export default enPages3;

// =============================================================
// END OF FILE: frontend/src/i18n/en.pages3.js
// PROJECT: Rotavo Motors
// =============================================================