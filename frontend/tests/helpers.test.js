// =============================================================
// FILE: frontend/tests/helpers.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Quick automated checks (npm test) for the small pure helpers the pages
//   rely on: price text, offer amounts and time left, WhatsApp/share links,
//   the "recently viewed" and compare lists, browser-tab title routing and
//   the Kiswahili message maps. They run in plain Node, with no browser.
// =============================================================

import test from 'node:test';
import assert from 'node:assert/strict';

// Tiny stand-in for the browser storage the list helpers use.
function fakeStorage(options = {}) {
  const data = new Map();
  return {
    getItem: (k) => {
      if (options.broken) throw new Error('blocked');
      return data.has(k) ? data.get(k) : null;
    },
    setItem: (k, v) => {
      if (options.broken) throw new Error('blocked');
      data.set(k, String(v));
    },
    removeItem: (k) => data.delete(k),
  };
}

globalThis.window = { localStorage: fakeStorage(), sessionStorage: fakeStorage() };

const { formatPrice, formatPriceConverted } = await import('../src/utils/formatPrice.js');
const { toMinor, timeLeft, timeLeftT } = await import('../src/utils/offerFormat.js');
const { whatsappLink, shareUrl } = await import('../src/utils/shareLinks.js');
const recent = await import('../src/utils/recentlyViewed.js');
const compare = await import('../src/utils/compareList.js');
const { titleKeyFor, ROUTE_TITLE_KEYS } = await import('../src/i18n/routeTitles.js');
const sm = await import('../src/i18n/serverMessages.js');

const id = (n) => String(n).padStart(24, 'a');

test('formatPrice shows whole shillings and dollars, and a dash for nothing', () => {
  assert.equal(formatPrice(450000000, 'KES'), 'KSh 4,500,000');
  assert.equal(formatPrice(150000, 'USD'), '$ 1,500');
  assert.equal(formatPrice(null), '—');
  assert.equal(formatPrice(NaN), '—');
});

test('formatPriceConverted keeps the real price first and marks the converted one approximate', () => {
  const same = formatPriceConverted({ amountMinor: 100000, originalCurrency: 'KES', displayCurrency: 'KES', rate: 1 });
  assert.equal(same.secondary, null);
  const noRate = formatPriceConverted({ amountMinor: 100000, originalCurrency: 'KES', displayCurrency: 'USD', rate: 0 });
  assert.equal(noRate.secondary, null);
  const conv = formatPriceConverted({ amountMinor: 1290000, originalCurrency: 'KES', displayCurrency: 'USD', rate: 0.01 });
  assert.equal(conv.primary, 'KSh 12,900');
  assert.equal(conv.secondary, '≈ $ 129');
});

test('toMinor accepts clean amounts only', () => {
  assert.equal(toMinor('4,500,000'), 450000000);
  assert.equal(toMinor(' 4500000 '), 450000000);
  for (const bad of ['', '0', '-5', '12.5', 'abc', '1e6', '9999999999999', null, undefined]) {
    assert.equal(toMinor(bad), null, String(bad));
  }
});

test('timeLeft words and the translated version agree on the boundaries', () => {
  const now = Date.parse('2026-01-01T00:00:00Z');
  const at = (h) => new Date(now + h * 3600000).toISOString();
  assert.equal(timeLeft(at(-1), now), 'Closing soon');
  assert.equal(timeLeft('nonsense', now), 'Closing soon');
  assert.equal(timeLeft(at(0.5), now), 'Less than an hour left');
  assert.equal(timeLeft(at(1), now), '1 hour left');
  assert.equal(timeLeft(at(5), now), '5 hours left');
  assert.equal(timeLeft(at(47), now), '47 hours left');
  assert.equal(timeLeft(at(48), now), '2 days left');
  const t = (key, vars) => `${key}:${vars ? vars.count : ''}`;
  assert.equal(timeLeftT(t, at(-1), now), 'offer.closing:');
  assert.equal(timeLeftT(t, at(0.5), now), 'offer.lessHour:');
  assert.equal(timeLeftT(t, at(1), now), 'offer.hoursOne:1');
  assert.equal(timeLeftT(t, at(5), now), 'offer.hoursMany:5');
  assert.equal(timeLeftT(t, at(72), now), 'offer.daysLeft:3');
});

test('whatsappLink uses digits only and encodes the message', () => {
  const link = whatsappLink('+254 712-345 678', 'Hi & bye?');
  assert.equal(link, 'https://wa.me/254712345678?text=Hi%20%26%20bye%3F');
  assert.ok(whatsappLink('"><script>', 'x').startsWith('https://wa.me/?text='));
});

test('shareUrl cannot be steered away from the vehicle path', () => {
  assert.equal(shareUrl('abc123', 'https://rotavo-motors.web.app'), 'https://rotavo-motors.web.app/vehicles/abc123');
  assert.equal(shareUrl('a/../b?x=1', 'https://x.test'), 'https://x.test/vehicles/a%2F..%2Fb%3Fx%3D1');
});

test('recently viewed: newest first, no duplicates, capped, bad ids ignored', () => {
  recent.clearViewed();
  recent.recordViewed(id(1));
  recent.recordViewed(id(2));
  recent.recordViewed(id(1));
  assert.deepEqual(recent.getRecentlyViewed(), [id(1), id(2)]);
  recent.recordViewed('not-an-id');
  recent.recordViewed({ $ne: 1 });
  assert.deepEqual(recent.getRecentlyViewed(), [id(1), id(2)]);
  for (let i = 3; i < 20; i += 1) recent.recordViewed(id(i));
  assert.equal(recent.getRecentlyViewed().length, recent.RECENT_MAX);
  assert.equal(recent.getRecentlyViewed()[0], id(19));
  recent.forgetViewed([id(19)]);
  assert.ok(!recent.getRecentlyViewed().includes(id(19)));
  recent.clearViewed();
  assert.deepEqual(recent.getRecentlyViewed(), []);
});

test('recently viewed ignores junk already in storage', () => {
  window.localStorage.setItem('rm:recent', JSON.stringify([id(1), 5, 'x', id(1), '<b>']));
  assert.deepEqual(recent.getRecentlyViewed(), [id(1)]);
  window.localStorage.setItem('rm:recent', '{broken json');
  assert.doesNotThrow(() => recent.getRecentlyViewed());
  recent.clearViewed();
});

test('recently viewed still works when storage is blocked', () => {
  const saved = window.localStorage;
  window.localStorage = fakeStorage({ broken: true });
  assert.doesNotThrow(() => recent.recordViewed(id(7)));
  assert.deepEqual(recent.getRecentlyViewed(), [id(7)]);
  window.localStorage = saved;
  recent.clearViewed();
});

test('compare list: add, remove, limit of four, listeners told', () => {
  compare.clearCompare();
  let calls = 0;
  const off = compare.subscribeCompare(() => { calls += 1; });
  for (let i = 1; i <= compare.COMPARE_MAX; i += 1) assert.equal(compare.toggleCompare(id(i)), true);
  assert.equal(compare.toggleCompare(id(9)), false, 'a fifth car is refused');
  assert.deepEqual(compare.getCompareList(), [id(1), id(2), id(3), id(4)]);
  assert.equal(compare.toggleCompare(id(2)), true);
  assert.deepEqual(compare.getCompareList(), [id(1), id(3), id(4)]);
  assert.ok(calls >= 5);
  off();
  compare.clearCompare();
  assert.deepEqual(compare.getCompareList(), []);
});

test('route titles: known pages, patterns, the home page and unknown paths', () => {
  assert.equal(titleKeyFor('/'), null);
  assert.equal(titleKeyFor('/vehicles'), 'title.vehicles');
  assert.equal(titleKeyFor('/vehicles/'), 'title.vehicles');
  assert.equal(titleKeyFor('/vehicles/64b000000000000000000001'), null);
  assert.equal(titleKeyFor('/vehicles/64b000000000000000000001/book'), 'title.book');
  assert.equal(titleKeyFor('/cars/toyota'), null);
  assert.equal(titleKeyFor('/seller/listings/new'), 'title.sellerArea');
  assert.equal(titleKeyFor('/admin/users'), 'title.adminArea');
  assert.equal(titleKeyFor('/nope/nothing'), 'title.notFound');
  assert.equal(titleKeyFor('/constructor'), 'title.notFound');
  assert.equal(titleKeyFor(undefined), null);
  assert.ok(ROUTE_TITLE_KEYS.includes('title.notFound'));
});

test('server messages: Kiswahili only when asked, unknown text unchanged', () => {
  assert.equal(sm.localizeMessage('Vehicle not found', 'sw'), 'Gari halikupatikana.');
  assert.equal(sm.localizeMessage('Vehicle not found', 'en'), 'Vehicle not found');
  assert.equal(sm.localizeMessage('Totally new message', 'sw'), 'Totally new message');
  assert.equal(sm.localizeMessage('constructor', 'sw'), 'constructor');
  assert.equal(sm.localizeMessage('toString', 'sw'), 'toString');
  assert.equal(sm.localizeMessage(undefined, 'sw'), undefined);
});

test('form problems and notification titles are translated field by field', () => {
  const details = [{ field: 'email', message: 'Enter a valid email' }, null, { field: 'x', msg: 'Unknown' }];
  const out = sm.localizeDetails(details, 'sw');
  assert.notEqual(out[0].message, 'Enter a valid email');
  assert.equal(out[1], null);
  assert.equal(out[2].msg, 'Unknown');
  assert.equal(details[0].message, 'Enter a valid email', 'the original is not changed');
  assert.equal(sm.localizeDetails('nope', 'sw'), 'nope');
  assert.equal(sm.localizeNotificationTitle('New 5-star review', 'sw'), 'Maoni mapya ya nyota 5');
  assert.equal(sm.localizeNotificationTitle('Price drop: Toyota Prado', 'sw'), 'Bei imeshuka: Toyota Prado');
  assert.equal(sm.localizeNotificationTitle('Price drop: Toyota Prado', 'en'), 'Price drop: Toyota Prado');
});

// =============================================================
// END OF FILE: frontend/tests/helpers.test.js
// PROJECT: Rotavo Motors
// =============================================================