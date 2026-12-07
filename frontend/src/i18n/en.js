// =============================================================
// FILE: frontend/src/i18n/en.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   English text for the site chrome (header, footer, banners) and the home
//   page. English is the source: every key here must also exist in sw.js
//   (run `npm run check:i18n`). {name} marks a value filled in at run time.
// =============================================================

const en = {
  // ----- language switcher -----
  'lang.label': 'Language',
  'lang.en': 'English',
  'lang.sw': 'Kiswahili',

  // ----- header and menus -----
  'nav.skip': 'Skip to main content',
  'nav.homeLabel': 'Rotavo Motors home',
  'nav.main': 'Main',
  'nav.mobile': 'Mobile',
  'nav.browse': 'Browse',
  'nav.auctions': 'Auctions',
  'nav.saved': 'Saved',
  'nav.viewings': 'My viewings',
  'nav.dashboard': 'Dashboard',
  'nav.admin': 'Admin',
  'nav.signin': 'Sign in',
  'nav.sell': 'Sell a car',
  'nav.notifications': 'Notifications',
  'nav.notificationsUnread': 'Notifications, {count} unread',
  'nav.menuOpen': 'Open menu',
  'nav.menuClose': 'Close menu',
  'menu.security': 'Account security',
  'menu.account': 'My data and account',
  'menu.messages': 'Messages',
  'menu.verification': 'Seller verification',
  'menu.profile': 'Profile and dealer page',
  'menu.import': 'Import listings (CSV)',
  'menu.offers': 'My offers',
  'menu.offersReceived': 'Offers on my cars',
  'menu.savedSearches': 'Saved searches',
  'menu.signout': 'Sign out',

  // ----- banners -----
  'banner.mfa': 'Two-factor authentication is required for administrators.',
  'banner.mfaCta': 'Set it up now',
  'banner.verify': 'Please verify your email address to keep your account secure.',
  'banner.verifySent': 'Verification email sent. Check your inbox.',
  'banner.verifySending': 'Sending…',
  'banner.verifyResend': 'Resend email',
  'banner.verifyError': 'Could not send. Try again later.',
  'common.loading': 'Loading…',

  // ----- footer -----
  'footer.blurb': 'Find the right car. Buy with confidence. Rotavo Motors connects buyers with dealers and private sellers across Kenya.',
  'footer.browse': 'Browse',
  'footer.allVehicles': 'All vehicles',
  'footer.liveAuctions': 'Live auctions',
  'footer.finance': 'Finance calculator',
  'footer.suvs': 'SUVs',
  'footer.sedans': 'Sedans',
  'footer.pickups': 'Pickups',
  'footer.sell': 'Sell',
  'footer.listVehicle': 'List a vehicle',
  'footer.submitAuction': 'Submit for auction',
  'footer.sellerDashboard': 'Seller dashboard',
  'footer.sellingGuide': 'Selling guide',
  'footer.company': 'Company',
  'footer.about': 'About Rotavo Motors',
  'footer.help': 'Help and safety',
  'footer.terms': 'Terms',
  'footer.privacy': 'Privacy',
  'footer.warning': 'Never pay a deposit before you have seen the car and the paperwork.',

  // ----- body types -----
  'body.suv': 'SUV',
  'body.sedan': 'Sedan',
  'body.pickup': 'Pickup',
  'body.hatchback': 'Hatchback',
  'body.van': 'Van',
  'body.coupe': 'Coupe',

  // ----- home page -----
  'home.title': 'Find your next car.',
  'home.lead': 'Buy with confidence. Compare cars from dealers and private sellers across Kenya, speak to the seller, and book a viewing before you commit.',
  'home.search': 'Search vehicles',
  'home.searchWord': 'Make, model or keyword',
  'home.anyBody': 'Any body type',
  'home.bodyLabel': 'Body type',
  'home.anyBudget': 'Any budget',
  'home.budgetLabel': 'Budget',
  'home.budgetUpTo': 'Up to KES {amount}',
  'home.selling': 'Selling a car?',
  'home.listIt': 'List it with Rotavo Motors',
  'home.trustLabel': 'Why Rotavo Motors',
  'home.trust1.title': 'Reviewed listings',
  'home.trust1.text': 'Every listing is checked by our team before it goes live.',
  'home.trust2.title': 'Book a viewing',
  'home.trust2.text': 'Pick a time that suits you and the seller. No endless phone tag.',
  'home.trust3.title': 'Live auctions',
  'home.trust3.text': 'Bid in real time with a clear minimum bid and countdown.',
  'home.trust4.title': 'Report anything odd',
  'home.trust4.text': 'Flag a suspicious listing in one click. We investigate every report.',
  'home.handpicked': 'Hand-picked',
  'home.featured': 'Featured vehicles',
  'home.bestMatch': 'Best match',
  'home.topPicks': 'Top picks',
  'home.topPicksLead': 'Complete, fresh listings from trusted sellers that buyers are looking at.',
  'home.browseBody': 'Browse by body type',
  'home.viewAll': 'View all →',
  'home.justListed': 'Just listed',
  'home.latest': 'Latest listings',
  'home.priceDrops': 'Price drops',
  'home.loadError': 'We could not load vehicles: {message}',
  'home.empty': 'No vehicles are published yet. Check back soon.',
  'home.sellEyebrow': 'For sellers and dealers',
  'home.sellTitle': 'Sell with Rotavo Motors',
  'home.sellText': 'List your vehicle, receive buyer enquiries in one inbox, set your own viewing times and, if you wish, run an auction.',
  'home.sellCta': 'Create a seller account',
  'home.safeEyebrow': 'Buy safely',
  'home.safeTitle': 'Before you pay anyone',
  'home.safe1': "See the car in person and check the logbook against the seller's ID.",
  'home.safe2': 'Never send a deposit to someone you have not met.',
  'home.safe3': 'Keep the conversation on Rotavo Motors so there is a record.',
  'home.safe4': 'Report listings that look too good to be true.',
  'home.safeCta': 'Read the safety guide',
};

export default en;

// =============================================================
// END OF FILE: frontend/src/i18n/en.js
// PROJECT: Rotavo Motors
// =============================================================
