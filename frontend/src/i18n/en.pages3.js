// =============================================================
// FILE: frontend/src/i18n/en.pages3.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   More English texts: compare vehicles, my offers and my viewings,
//   plus the seller "away" notice. Merged on top of en.js and
//   en.pages2.js (see I18nProvider.jsx). Every key must also exist in
//   sw.pages3.js (`npm run check:i18n`).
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