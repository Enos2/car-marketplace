// =============================================================
// FILE: frontend/src/components/ScrollAndFocus.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Makes moving between pages behave like a normal website. A single-page
//   app does not do this by itself: after clicking a link in the footer the
//   new page would open scrolled down, a keyboard or screen-reader user
//   would be left on the link they used, and the Back button would drop you
//   at the top of the list you were browsing. On every change of page this:
//     - scrolls to the top (or to the part named in the address after "#",
//       waiting up to 2 seconds for it when the page is still loading);
//     - moves keyboard focus to the main content, unless the visitor is
//       already typing in a field or the page has taken focus itself;
//     - on Back / Forward, returns to where you were on that page. The
//       position is noted just before you leave (at the click or the Back
//       press) and kept in memory only. Pages load their data a moment
//       after they open, so it retries for about 2 seconds until the page
//       is tall enough to scroll there.
//   Changing only the search filters on /vehicles keeps the scroll position,
//   because only the page address matters here, not the "?" part. It renders
//   nothing and skips the very first page load.
// =============================================================

import { useEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

const RETRY_MS = 100;
const RETRY_TIMES = 20;

/** True when focus is on the page itself or on a link/button the visitor just used. */
function focusIsFree() {
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return true;
  const tag = el.tagName;
  return tag === 'A' || tag === 'BUTTON';
}

/** Scroll to y, retrying while the page is still too short (its data is loading). */
function restoreScroll(y, isCancelled) {
  let tries = 0;
  const attempt = () => {
    if (isCancelled()) return;
    const tallEnough = document.documentElement.scrollHeight >= y + window.innerHeight;
    window.scrollTo(0, y);
    tries += 1;
    if (!tallEnough && tries < RETRY_TIMES) setTimeout(attempt, RETRY_MS);
  };
  attempt();
}

/**
 * Scroll to the element named in the address after "#". A page that loads in
 * a moment (lazy pages, data) does not have the element yet, so retry for about
 * 2 seconds; give up quietly by staying at the top.
 */
function scrollToHash(id, isCancelled) {
  let tries = 0;
  const attempt = () => {
    if (isCancelled()) return;
    const target = document.getElementById(id);
    if (target) {
      target.scrollIntoView();
      return;
    }
    tries += 1;
    if (tries < RETRY_TIMES) setTimeout(attempt, RETRY_MS);
  };
  attempt();
}

export default function ScrollAndFocus() {
  const { pathname, hash, key } = useLocation();
  const navType = useNavigationType();
  const first = useRef(true);
  const currentKey = useRef(key);
  const positions = useRef(new Map());

  // The browser must not restore scroll by itself; this component does it.
  useEffect(() => {
    const previous = window.history.scrollRestoration;
    try { window.history.scrollRestoration = 'manual'; } catch { /* not supported */ }
    return () => {
      try { window.history.scrollRestoration = previous; } catch { /* not supported */ }
    };
  }, []);

  // Note the scroll position just before the page changes: at a click or at Back/Forward,
  // while the old page is still on screen.
  useEffect(() => {
    const note = () => positions.current.set(currentKey.current, window.scrollY);
    window.addEventListener('click', note, true);
    window.addEventListener('popstate', note, true);
    return () => {
      window.removeEventListener('click', note, true);
      window.removeEventListener('popstate', note, true);
    };
  }, []);

  // Remember which history entry is on screen (it also changes when only the filters change).
  useEffect(() => {
    currentKey.current = key;
  }, [key]);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return undefined;
    }
    let cancelled = false;
    const isCancelled = () => cancelled;

    if (navType === 'POP' && positions.current.has(key)) {
      restoreScroll(positions.current.get(key), isCancelled);
      return () => { cancelled = true; };
    }
    let hashId = '';
    try { hashId = hash ? decodeURIComponent(hash.slice(1)) : ''; } catch { hashId = ''; }
    const target = hashId ? document.getElementById(hashId) : null;
    if (target) {
      target.scrollIntoView();
      return undefined;
    }
    window.scrollTo(0, 0);
    // The part named after "#" may not be on screen yet (the page is still loading): keep looking.
    if (hashId) {
      scrollToHash(hashId, isCancelled);
      return () => { cancelled = true; };
    }
    const main = document.getElementById('main');
    if (main && focusIsFree()) {
      // The main area is not a control, so it needs no focus ring (it would be one big box).
      main.style.outline = 'none';
      main.focus({ preventScroll: true });
    }
    return undefined;
    // Only a change of page address (not of the "?" part) counts; `key` also changes then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, hash]);

  return null;
}

// =============================================================
// END OF FILE: frontend/src/components/ScrollAndFocus.jsx
// PROJECT: Rotavo Motors
// =============================================================