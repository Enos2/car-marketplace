// =============================================================
// FILE: backend/src/services/emailHealth.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   A tiny memory of how real email delivery has been going since the server
//   started, so the admin security page can say "emails are failing" before
//   customers complain. Only the outcome (sent or failed) and the time are
//   kept: never an address, a subject or a message.
//
//   record(ok, now)   called by the email service after each real delivery
//                     attempt (not when email is simply not configured)
//   snapshot()        { sent, failed, lastFailureAt, lastSuccessAt, failing }
//   isFailing()       true when, among the last 20 attempts, at least 5 failed
//                     and at least half failed, or the last 5 all failed
//
//   The memory lives in this one server process and starts empty after a
//   restart. With several servers each has its own view.
// =============================================================

'use strict';

const WINDOW = 20;

function createTracker() {
  let recent = [];
  let sent = 0;
  let failed = 0;
  let lastFailureAt = null;
  let lastSuccessAt = null;

  function isFailing() {
    const fails = recent.filter((r) => !r).length;
    const lastFive = recent.slice(-5);
    const lastFiveAllFailed = lastFive.length === 5 && lastFive.every((r) => !r);
    return lastFiveAllFailed || (fails >= 5 && fails * 2 >= recent.length);
  }

  return {
    record(ok, now = new Date()) {
      recent.push(!!ok);
      if (recent.length > WINDOW) recent = recent.slice(-WINDOW);
      if (ok) { sent += 1; lastSuccessAt = new Date(now); } else { failed += 1; lastFailureAt = new Date(now); }
    },
    isFailing,
    snapshot() {
      return { sent, failed, lastFailureAt, lastSuccessAt, failing: isFailing() };
    },
    reset() {
      recent = []; sent = 0; failed = 0; lastFailureAt = null; lastSuccessAt = null;
    },
  };
}

const shared = createTracker();

// The shared tracker the server uses is reachable as record / snapshot / isFailing / reset.
module.exports = {
  WINDOW,
  createTracker,
  shared,
  record: (...a) => shared.record(...a),
  snapshot: () => shared.snapshot(),
  isFailing: () => shared.isFailing(),
  reset: () => shared.reset(),
};

// =============================================================
// END OF FILE: backend/src/services/emailHealth.js
// PROJECT: Rotavo Motors
// =============================================================