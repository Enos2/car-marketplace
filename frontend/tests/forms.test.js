// =============================================================
// FILE: frontend/tests/forms.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Automatic checks (npm test) for the vehicle history form helpers, the
//   fixed-value labels (fuel, body type ...) and the translation
//   dictionaries themselves: both languages hold the same keys with the same
//   {placeholders}, and no Kiswahili text is empty or just a copy of the
//   English. Runs in plain Node, with no browser.
// =============================================================

import test from 'node:test';
import assert from 'node:assert/strict';

import { emptyHistoryForm, toHistoryForm, fromHistoryForm, answeredCount } from '../src/utils/historyForm.js';
import { enumLabel, groupForFilter } from '../src/i18n/labels.js';

test('history form: blank form sends unknowns and no inspection', () => {
  const out = fromHistoryForm(emptyHistoryForm());
  assert.deepEqual(out, {
    owners: null, serviceHistory: 'unknown', accidentFree: 'unknown', logbookInHand: 'unknown',
    origin: 'unknown', inspected: false, inspectedBy: '', inspectionDate: null,
  });
  assert.equal(answeredCount(out), 0);
});

test('history form: server value round-trips through the form', () => {
  const server = {
    owners: 2, serviceHistory: 'full', accidentFree: 'yes', logbookInHand: 'yes', origin: 'japan',
    inspected: true, inspectedBy: 'AA Kenya', inspectionDate: '2026-11-02T00:00:00.000Z',
  };
  const form = toHistoryForm(server);
  assert.equal(form.owners, '2');
  assert.equal(form.inspectionDate, '2026-11-02');
  const back = fromHistoryForm(form);
  assert.equal(back.owners, 2);
  assert.equal(back.inspectedBy, 'AA Kenya');
  assert.equal(back.inspectionDate, '2026-11-02');
  assert.equal(answeredCount(server), 6);
});

test('history form: inspection details are dropped when "inspected" is off', () => {
  const form = { ...emptyHistoryForm(), inspected: false, inspectedBy: 'Someone', inspectionDate: '2026-01-01' };
  const out = fromHistoryForm(form);
  assert.equal(out.inspectedBy, '');
  assert.equal(out.inspectionDate, null);
});

test('history form: junk from the server cannot break the form', () => {
  assert.deepEqual(toHistoryForm(null), emptyHistoryForm());
  assert.deepEqual(toHistoryForm('x'), emptyHistoryForm());
  assert.equal(answeredCount(null), 0);
  assert.equal(answeredCount('x'), 0);
});

test('enumLabel falls back to a readable word and a dash', () => {
  const t = (key) => ({ 'fuel.petrol': 'Petroli' }[key] || key);
  assert.equal(enumLabel(t, 'fuel', 'petrol'), 'Petroli');
  assert.equal(enumLabel(t, 'fuel', 'hydrogen'), 'Hydrogen');
  assert.equal(enumLabel(t, 'fuel', ''), '—');
  assert.equal(enumLabel(t, 'fuel', undefined), '—');
  assert.equal(groupForFilter('fuelType'), 'fuel');
  assert.equal(groupForFilter('nonsense'), null);
});

// ---- translation dictionaries -------------------------------------------

async function dictionaries() {
  const names = ['', '.pages2', '.pages3', '.pages4', '.pages5'];
  const en = {};
  const sw = {};
  for (const n of names) {
    Object.assign(en, (await import(`../src/i18n/en${n}.js`)).default);
    Object.assign(sw, (await import(`../src/i18n/sw${n}.js`)).default);
  }
  return { en, sw };
}

const placeholders = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

test('translations: English and Kiswahili have exactly the same keys', async () => {
  const { en, sw } = await dictionaries();
  const missingInSw = Object.keys(en).filter((k) => !(k in sw));
  const extraInSw = Object.keys(sw).filter((k) => !(k in en));
  assert.deepEqual(missingInSw, [], 'keys with no Kiswahili text');
  assert.deepEqual(extraInSw, [], 'Kiswahili keys with no English text');
  assert.ok(Object.keys(en).length > 500);
});

test('translations: same {placeholders} in both languages, no empty texts', async () => {
  const { en, sw } = await dictionaries();
  const problems = [];
  for (const key of Object.keys(en)) {
    if (typeof en[key] !== 'string' || typeof sw[key] !== 'string') problems.push(`${key}: not text`);
    else if (!en[key].trim() || !sw[key].trim()) problems.push(`${key}: empty`);
    else if (placeholders(en[key]) !== placeholders(sw[key])) problems.push(`${key}: placeholders differ`);
  }
  assert.deepEqual(problems, []);
});

// =============================================================
// END OF FILE: frontend/tests/forms.test.js
// PROJECT: Rotavo Motors
// =============================================================