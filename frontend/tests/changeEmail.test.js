// =============================================================
// FILE: frontend/tests/changeEmail.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guards the "change email address" screens: the card is on the
//   account security page, the API helpers call the right routes, the
//   public confirm page is routed, titled, exempt from session refresh,
//   submits its one-time token once, and removes it from the address bar.
//   Run: cd frontend && npm test
// =============================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8');

test('the card is on the account security page, after the email card', () => {
  const page = read('src/pages/AccountSecurity.jsx');
  assert.match(page, /import ChangeEmailCard from '\.\.\/components\/ChangeEmailCard'/);
  assert.match(page, /<EmailCard [^>]*\/>\s*<ChangeEmailCard \/>/);
});

test('the API helpers call the right routes', () => {
  const api = read('src/services/api.js');
  assert.match(api, /api\.post\('\/auth\/change-email', \{ password, newEmail \}\)/);
  assert.match(api, /api\.post\('\/auth\/confirm-email-change', \{ token \}\)/);
  assert.match(api, /NO_REFRESH_PATHS = \[[^\]]*'\/auth\/confirm-email-change'/s);
});

test('the card never says whether the address already has an account', () => {
  const card = read('src/components/ChangeEmailCard.jsx');
  assert.match(card, /If that address can be used/);
  assert.doesNotMatch(card, /already (registered|in use|taken)/i);
  assert.match(card, /MFA_REQUIRED/);
  assert.match(card, /BAD_PASSWORD/);
});

test('the confirm page is routed and titled', () => {
  assert.match(read('src/App.jsx'), /path="\/confirm-email-change" element=\{<ConfirmEmailChange \/>\}/);
  assert.match(read('src/i18n/routeTitles.js'), /'\/confirm-email-change': 'title\.confirmEmailChange'/);
});

test('the confirm page submits the token once and removes it from the address bar', () => {
  const page = read('src/pages/ConfirmEmailChange.jsx');
  assert.match(page, /started\.current/);
  assert.match(page, /navigate\('\/confirm-email-change', \{ replace: true \}\)/);
  assert.match(page, /authApi\s*\.confirmEmailChange\(token\)/);
});

// =============================================================
// END OF FILE: frontend/tests/changeEmail.test.js
// PROJECT: Rotavo Motors
// =============================================================