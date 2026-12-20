// =============================================================
// FILE: frontend/src/services/accountLanguage.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tells the server which language (English or Kiswahili) a signed-in
//   person is using, so security emails and alerts reach them in it.
//   It sends only the two-letter code ("en" or "sw").
//   Safety rules:
//     - it never throws and never waits: a failed save is ignored and
//       the website keeps working in the chosen language
//     - it saves again only when the person or the language changed
//       (remembered for this browser tab with sessionStorage, which can
//       be blocked, so every read and write is wrapped)
// =============================================================

import api from './api';

const KEY = 'rm:lang-synced';

/** Should this person and language be sent to the server? (pure) */
export function needsSync(lastSynced, userId, lang) {
  if (!userId) return false;
  if (lang !== 'en' && lang !== 'sw') return false;
  return lastSynced !== `${userId}:${lang}`;
}

function readLast() {
  try { return window.sessionStorage.getItem(KEY); } catch { return null; }
}

function writeLast(value) {
  try { window.sessionStorage.setItem(KEY, value); } catch { /* storage blocked */ }
}

export function syncAccountLanguage(userId, lang) {
  if (!needsSync(readLast(), userId, lang)) return;
  writeLast(`${userId}:${lang}`);
  try {
    api.patch('/account/language', { language: lang }).catch(() => {
      // Try again next time instead of remembering a failed save.
      writeLast('');
    });
  } catch {
    writeLast('');
  }
}

// =============================================================
// END OF FILE: frontend/src/services/accountLanguage.js
// PROJECT: Rotavo Motors
// =============================================================