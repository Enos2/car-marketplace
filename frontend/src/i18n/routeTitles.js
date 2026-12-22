// =============================================================
// FILE: frontend/src/i18n/routeTitles.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Which browser-tab title belongs to which address. titleKeyFor(pathname)
//   returns the i18n key of the title ("title.vehicles" and so on), or null
//   when the address has no title here:
//     - "/" keeps the title from index.html;
//     - /vehicles/:id and /cars/:make set their own, more specific titles
//       (car name, make) from the page, so they are left alone here;
//     - an address nobody knows gets the "Page not found" title.
//   Plain logic, no React, checked by `npm run check:i18n` (every key must
//   exist in both languages).
// =============================================================

// Exact addresses.
const EXACT = {
  '/vehicles': 'title.vehicles',
  '/auctions': 'title.auctions',
  '/compare': 'title.compare',
  '/finance': 'title.finance',
  '/favorites': 'title.favorites',
  '/saved-searches': 'title.savedSearches',
  '/viewings': 'title.viewings',
  '/offers': 'title.offers',
  '/messages': 'title.messages',
  '/notifications': 'title.notifications',
  '/notifications/preferences': 'title.notificationSettings',
  '/account': 'title.account',
  '/account/security': 'title.security',
  '/about': 'title.about',
  '/help': 'title.help',
  '/terms': 'title.terms',
  '/privacy': 'title.privacy',
  '/signin': 'title.signin',
  '/signup': 'title.signup',
  '/forgot-password': 'title.forgot',
  '/reset-password': 'title.reset',
  '/verify-email': 'title.verify',
  '/confirm-email-change': 'title.confirmEmailChange',
  '/unsubscribe': 'title.unsubscribe',
};

// Patterns for addresses with an id in them, and whole areas.
const PATTERNS = [
  [/^\/vehicles\/[^/]+\/contact$/, 'title.contact'],
  [/^\/vehicles\/[^/]+\/book$/, 'title.book'],
  [/^\/vehicles\/[^/]+\/report$/, 'title.report'],
  [/^\/vehicles\/[^/]+\/?$/, null], // the page sets the car's own title
  [/^\/cars\/[^/]+\/?$/, null], // the page sets the make's own title
  [/^\/auctions\/[^/]+$/, 'title.auction'],
  [/^\/messages\/[^/]+$/, 'title.messages'],
  [/^\/viewings\/[^/]+\/receipt$/, 'title.receipt'],
  [/^\/(dealers|sellers)\/[^/]+$/, 'title.seller'],
  [/^\/seller(\/|$)/, 'title.sellerArea'],
  [/^\/team\/accept$/, 'title.sellerArea'],
  [/^\/admin(\/|$)/, 'title.adminArea'],
];

/** Every key this file can return (used by the translation check). */
export const ROUTE_TITLE_KEYS = [
  ...new Set([...Object.values(EXACT), ...PATTERNS.map((p) => p[1]).filter(Boolean), 'title.notFound']),
];

export function titleKeyFor(pathname) {
  const path = String(pathname || '/').replace(/\/+$/, '') || '/';
  if (path === '/') return null;
  if (Object.prototype.hasOwnProperty.call(EXACT, path)) return EXACT[path];
  for (const [re, key] of PATTERNS) {
    if (re.test(path)) return key;
  }
  return 'title.notFound';
}

// =============================================================
// END OF FILE: frontend/src/i18n/routeTitles.js
// PROJECT: Rotavo Motors
// =============================================================