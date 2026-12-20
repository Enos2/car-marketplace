// =============================================================
// FILE: frontend/tests/languageInEmails.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guards that sign-up and "forgot password" tell the server which
//   language the person is reading, so the emails we send them (confirm
//   your email, reset your password) are in that language. Only the
//   two-letter code is sent. Run: cd frontend && npm test
// =============================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8');

test('sign-up sends the language being read', () => {
  const src = read('src/pages/SignUp.jsx');
  assert.match(src, /const \{ t, lang \} = useI18n\(\)/);
  assert.match(src, /language: lang/);
});

test('forgot password sends the language being read', () => {
  const src = read('src/pages/ForgotPassword.jsx');
  assert.match(src, /const \{ t, lang \} = useI18n\(\)/);
  assert.match(src, /authApi\.forgotPassword\(email\.trim\(\), lang\)/);
});

test('the API helper adds the language only when one is given', () => {
  const src = read('src/services/api.js');
  assert.match(src, /forgotPassword: \(email, language\) =>/);
  assert.match(src, /language \? \{ email, language \} : \{ email \}/);
});

// =============================================================
// END OF FILE: frontend/tests/languageInEmails.test.js
// PROJECT: Rotavo Motors
// =============================================================