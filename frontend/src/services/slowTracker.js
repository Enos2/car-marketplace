// =============================================================
// FILE: frontend/src/services/slowTracker.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Notices when the server is slow to answer, so the site can say
//   "waking up the server" instead of looking frozen. The free hosting
//   plan puts the API to sleep after a quiet period and the first request
//   afterwards can take up to a minute.
//
//   createSlowTracker() is plain logic (no browser, no axios): begin() when
//   a request starts, end() when it finishes. When at least one request has
//   been waiting longer than delayMs, isSlow() becomes true and listeners
//   are told; it turns false again when nothing is waiting.
//
//   Importing this file also hooks the shared axios client from api.js, so
//   it only watches; it never changes, retries or blocks a request, and it
//   stores nothing.
// =============================================================

import api from './api';

export function createSlowTracker({ delayMs = 4000, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let pending = 0;
  let slow = false;
  let timer = null;
  const listeners = new Set();

  function set(next) {
    if (slow === next) return;
    slow = next;
    listeners.forEach((fn) => fn());
  }

  function begin() {
    pending += 1;
    if (pending === 1 && !timer) {
      timer = setTimer(() => {
        timer = null;
        if (pending > 0) set(true);
      }, delayMs);
    }
  }

  function end() {
    pending = Math.max(0, pending - 1);
    if (pending === 0) {
      if (timer) { clearTimer(timer); timer = null; }
      set(false);
    }
  }

  return {
    begin,
    end,
    isSlow: () => slow,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export const slowTracker = createSlowTracker();

// Watch the shared client. Both outcomes of a request end it.
api.interceptors.request.use((config) => {
  slowTracker.begin();
  return config;
}, (error) => Promise.reject(error));
api.interceptors.response.use(
  (res) => { slowTracker.end(); return res; },
  (error) => { slowTracker.end(); return Promise.reject(error); }
);

// =============================================================
// END OF FILE: frontend/src/services/slowTracker.js
// PROJECT: Rotavo Motors
// =============================================================