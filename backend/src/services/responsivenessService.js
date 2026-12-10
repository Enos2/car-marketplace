// =============================================================
// FILE: backend/src/services/responsivenessService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The public "Usually replies within ..." line on a seller's page (pure
//   rules, no database, tested). It is built from the same response-time
//   numbers sellers see on their own dashboard (leadService.responseStats,
//   last 90 days), and only shown when it is fair to the seller:
//     - at least MIN_RESPONDED answered enquiries, so one lucky or unlucky
//       reply never decides it;
//     - the typical (median) first reply is within one day. A slow seller
//       simply shows no line: the page never shames anyone, and an honest
//       "no information" is better than a guess.
//   Buckets: within an hour, within a few hours (4), within a day.
//   Only the label is public; the numbers stay on the seller's dashboard.
//   It is an indicator of how fast an enquiry was first handled, not a
//   promise, and the wording says "usually".
// =============================================================

'use strict';

const MIN_RESPONDED = 5;

const BUCKETS = [
  { maxMinutes: 60, key: 'hour', label: 'Usually replies within an hour' },
  { maxMinutes: 240, key: 'hours', label: 'Usually replies within a few hours' },
  { maxMinutes: 1440, key: 'day', label: 'Usually replies within a day' },
];

/**
 * @param {{ responded:number, medianMinutes:(number|null) }} stats from leadService.responseStats
 * @returns {{ key:string, label:string } | null}
 */
function responsiveness(stats) {
  if (!stats || !(stats.responded >= MIN_RESPONDED) || typeof stats.medianMinutes !== 'number') return null;
  const hit = BUCKETS.find((b) => stats.medianMinutes <= b.maxMinutes);
  return hit ? { key: hit.key, label: hit.label } : null;
}

module.exports = { MIN_RESPONDED, BUCKETS, responsiveness };

// =============================================================
// END OF FILE: backend/src/services/responsivenessService.js
// PROJECT: Rotavo Motors
// =============================================================