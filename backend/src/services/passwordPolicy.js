// =============================================================
// FILE: backend/src/services/passwordPolicy.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Extra password checks on top of "10+ characters with upper case, lower
//   case and a number" (pure functions, no database, tested). Those rules
//   alone allow "Password123" and "Qwerty12345", which attackers try first.
//
//   weakReason(password, { email, name }) returns a short message, or null
//   when the password is acceptable. A password is refused when:
//     - its letters, after undoing common tricks (P@ssw0rd, digits and
//       symbols added at the end), are a well-known password or a
//       well-known word such as the site's own name;
//     - it is one repeated character, or a run along the keyboard or the
//       alphabet (abcdefgh, qwertyuiop);
//     - it contains the person's email name or their name (4+ letters).
//   Nothing is sent anywhere and nothing is stored: the check only looks at
//   the password in memory during sign-up, reset and change. It is not a
//   list of breached passwords; it stops the most guessed ones.
// =============================================================

'use strict';

const COMMON = new Set([
  'password', 'passwd', 'qwerty', 'qwertyuiop', 'qwertyui', 'asdfgh', 'asdfghjkl', 'zxcvbn', 'zxcvbnm', 'letmein', 'welcome',
  'admin', 'administrator', 'login', 'iloveyou', 'monkey', 'dragon', 'football', 'baseball', 'basketball', 'master', 'sunshine',
  'princess', 'shadow', 'superman', 'batman', 'trustno', 'abcdef', 'abcdefg', 'abcdefgh', 'changeme', 'secret', 'killer',
  'hello', 'freedom', 'whatever', 'michael', 'jordan', 'charlie', 'donald', 'ashley', 'jessica', 'nicole', 'daniel', 'hunter',
  'soccer', 'hockey', 'ranger', 'starwars', 'pokemon', 'naruto', 'liverpool', 'arsenal', 'chelsea', 'manutd', 'manchester',
  'barcelona', 'realmadrid', 'nairobi', 'kenya', 'mombasa', 'kisumu', 'nakuru', 'safaricom', 'mpesa', 'rotavo', 'rotavomotors',
  'toyota', 'mercedes', 'subaru', 'nissan', 'mazda', 'honda', 'cars', 'carmarket', 'marketplace', 'testing', 'tester', 'test',
  'default', 'guest', 'user', 'root', 'system', 'internet', 'computer', 'cheese', 'summer', 'winter', 'spring', 'autumn',
  'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
  'mypassword', 'yourpassword', 'newpassword', 'passwordpassword', 'welcomehome', 'iloveyou', 'loveyou', 'lovely',
  'blessed', 'jesus', 'godisgood', 'mungu', 'asante', 'karibu', 'jambo', 'harambee', 'pass', 'pass1234',
]);

const SEQUENCES = ['abcdefghijklmnopqrstuvwxyz', 'qwertyuiopasdfghjklzxcvbnm', 'zyxwvutsrqponmlkjihgfedcba'];
const LEET = { '@': 'a', '4': 'a', '0': 'o', '3': 'e', '$': 's', '5': 's', '1': 'i', '!': 'i', '7': 't' };

/**
 * Lower-case letters only. Digits and symbols added at the END are dropped
 * first (Password123!), then look-alike swaps are undone (P@ssw0rd), then
 * anything left that is not a letter is dropped.
 */
function letters(password) {
  return String(password || '')
    .toLowerCase()
    .replace(/[^a-z]+$/, '')
    .replace(/[@403$51!7]/g, (c) => LEET[c])
    .replace(/[^a-z]/g, '');
}

/** A common word with at most two extra letters after it ("iloveyoua"). */
function startsWithCommon(l) {
  for (const base of COMMON) {
    if (base.length >= 6 && l.startsWith(base) && l.length - base.length <= 2) return true;
  }
  return false;
}

/** The same, but digits and symbols are only dropped (not swapped). */
function lettersPlain(password) {
  return String(password || '').toLowerCase().replace(/[^a-z]/g, '');
}

function isSequence(s) {
  return s.length >= 6 && SEQUENCES.some((seq) => seq.includes(s));
}

/** True when the password (letters only) contains the whole text or any 4+ letter piece of it. */
function containsPart(passwordLetters, text) {
  const t = String(text || '').toLowerCase();
  const pieces = [t.replace(/[^a-z]/g, ''), ...t.split(/[^a-z]+/)];
  return pieces.some((p) => p.length >= 4 && passwordLetters.includes(p));
}

/**
 * @param {string} password
 * @param {{ email?: string, name?: string }} [who]
 * @returns {string|null} why it is refused, or null when it is fine
 */
function weakReason(password, who = {}) {
  const pw = String(password || '');
  for (const l of [letters(pw), lettersPlain(pw)]) {
    if (COMMON.has(l) || startsWithCommon(l)) return 'That password is too common. Choose something less guessable.';
    if (l.length >= 6 && isSequence(l)) return 'Avoid keyboard or alphabet runs like "qwerty" or "abcdef".';
  }
  if (/^(.)\1+$/.test(lettersPlain(pw)) && lettersPlain(pw).length >= 4) return 'Avoid repeating the same character.';
  if (/^(.)\1+$/.test(pw)) return 'Avoid repeating the same character.';

  const own = lettersPlain(pw);
  const emailName = String(who.email || '').split('@')[0];
  if (containsPart(own, emailName)) return 'Your password should not contain your email name.';
  for (const word of String(who.name || '').split(/\s+/)) {
    if (containsPart(own, word)) return 'Your password should not contain your name.';
  }
  return null;
}

module.exports = { weakReason, _internal: { letters, COMMON } };

// =============================================================
// END OF FILE: backend/src/services/passwordPolicy.js
// PROJECT: Rotavo Motors
// =============================================================