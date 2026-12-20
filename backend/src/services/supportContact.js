// =============================================================
// FILE: backend/src/services/supportContact.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   One place for the "how do I reach you" words used in account
//   emails. When SUPPORT_EMAIL is set (project-root .env, or Render's
//   Environment tab) the emails give that address; otherwise they point
//   to the support contact on the website. An address is never made up.
//   config/env.js already throws away anything that is not one plain
//   address, so the value is safe to put in an email.
// =============================================================

'use strict';

/**
 * A short phrase that finishes "If you ...".
 * @param {{ SUPPORT_EMAIL?: string }} [envObj] test seam
 * @param {string} [language] 'en' (default) or 'sw'
 * @returns {string} for example "contact us at help@example.com"
 */
function supportHint(envObj, language = 'en') {
  const e = envObj || require('../config/env');
  if (language === 'sw') {
    return e.SUPPORT_EMAIL ? `wasiliana nasi kupitia ${e.SUPPORT_EMAIL}` : 'tumia mawasiliano ya msaada kwenye tovuti yetu';
  }
  return e.SUPPORT_EMAIL ? `contact us at ${e.SUPPORT_EMAIL}` : 'use the support contact on our website';
}

module.exports = { supportHint };

// =============================================================
// END OF FILE: backend/src/services/supportContact.js
// PROJECT: Rotavo Motors
// =============================================================