// =============================================================
// FILE: backend/src/services/slugService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Dealer storefront addresses such as /dealers/kamau-motors.
//   Pure functions.
//     - slugify(text)        "Kamau Motors Ltd." -> "kamau-motors-ltd"
//     - validateSlug(slug)   3 to 40 characters, a-z 0-9 and single
//                            hyphens, not a reserved word
//     - suggestSlug(name)    a valid slug from a business name, or ""
//   Reserved words keep dealers from taking addresses that look like
//   site pages or official accounts (admin, support, rotavo ...).
// =============================================================

'use strict';

const ApiError = require('../utils/ApiError');

const RESERVED = new Set([
  'admin', 'administrator', 'api', 'auth', 'login', 'signin', 'signup', 'register', 'account', 'dashboard',
  'seller', 'sellers', 'dealer', 'dealers', 'vehicles', 'auctions', 'help', 'support', 'about', 'terms',
  'privacy', 'contact', 'security', 'rotavo', 'rotavo-motors', 'official', 'staff', 'moderator', 'billing',
  'payments', 'settings', 'notifications', 'messages', 'favorites', 'compare', 'search', 'sitemap', 'robots',
  'www', 'mail', 'null', 'undefined',
]);

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function slugify(text) {
  return String(text || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
}

/** @returns {string} the slug; throws a 400 with a clear reason when invalid */
function validateSlug(raw) {
  const slug = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (slug.length < 3 || slug.length > 40) throw ApiError.badRequest('Address must be 3 to 40 characters');
  if (!SLUG_PATTERN.test(slug)) throw ApiError.badRequest('Use only lower-case letters, numbers and single hyphens');
  if (RESERVED.has(slug)) throw ApiError.badRequest('That address is reserved. Please choose another.');
  return slug;
}

function suggestSlug(name) {
  const s = slugify(name);
  try {
    return validateSlug(s);
  } catch {
    return '';
  }
}

module.exports = { RESERVED, slugify, validateSlug, suggestSlug };

// =============================================================
// END OF FILE: backend/src/services/slugService.js
// PROJECT: Rotavo Motors
// =============================================================
