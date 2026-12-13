// =============================================================
// FILE: frontend/tests/notifications.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Automatic checks (npm test) for the Kiswahili text under notification
//   titles: known buyer alerts are translated with their car names, prices,
//   dates and devices kept exactly; English, unknown text and non-text are
//   left alone.
// =============================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import * as sm from '../src/i18n/serverMessages.js';

test('notification bodies: known buyer alerts are translated and keep their values', () => {
  const sw = (b) => sm.localizeNotificationBody(b, 'sw');
  assert.equal(sw('Matches your saved search "SUV under 3M" at KES 2,950,000.'), 'Inalingana na utafutaji wako uliohifadhiwa "SUV under 3M" kwa KES 2,950,000.');
  assert.equal(sw('Now KES 2,800,000, down 5% from 2,950,000.'), 'Sasa KES 2,800,000, imeshuka 5% kutoka 2,950,000.');
  assert.equal(sw('Someone placed a higher bid on "2018 Prado".'), 'Mtu ameweka zabuni ya juu zaidi kwenye "2018 Prado".');
  assert.equal(sw('Your bid won "2018 Prado". The seller will be in touch to complete the sale.'), 'Zabuni yako imeshinda "2018 Prado". Muuzaji atawasiliana nawe kukamilisha mauzo.');
  assert.equal(sw('2018 Toyota Prado is no longer available.'), '2018 Toyota Prado halipatikani tena.');
  assert.equal(sw('The seller cancelled viewing RM-1234 on 2026-12-20 at 10:30.'), 'Muuzaji ameghairi ziara RM-1234 ya tarehe 2026-12-20 saa 10:30.');
  assert.equal(sw('About 2018 Toyota Prado: Is it still available? Thanks: John'), 'Kuhusu 2018 Toyota Prado: Is it still available? Thanks: John');
  assert.equal(
    sw('Your account was signed in from Chrome on Windows (address 105.48.x.x) at 2026-12-13 10:00 UTC, a device we have not seen for you before.'),
    'Akaunti yako iliingiwa kutoka Chrome on Windows (anwani 105.48.x.x) saa 2026-12-13 10:00 UTC, kifaa ambacho hatujakiona kwako hapo awali.',
  );
});

test('notification bodies: English, unknown text and non-text are left alone', () => {
  const body = 'Someone placed a higher bid on "2018 Prado".';
  assert.equal(sm.localizeNotificationBody(body, 'en'), body);
  assert.equal(sm.localizeNotificationBody('Something unexpected happened.', 'sw'), 'Something unexpected happened.');
  assert.equal(sm.localizeNotificationBody(undefined, 'sw'), undefined);
  assert.equal(sm.localizeNotificationBody(5, 'sw'), 5);
  assert.equal(sm.localizeNotificationTitle('New sign-in to your account', 'sw'), 'Ingizo jipya kwenye akaunti yako');
});

// =============================================================
// END OF FILE: frontend/tests/notifications.test.js
// PROJECT: Rotavo Motors
// =============================================================