// =============================================================
// FILE: backend/tests/leadService.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for enquiry (lead) management rules: first-response time,
//   follow-up reminders and response-time statistics. No database.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { applyLeadUpdate, isFollowUpDue, responseStats } = require('../src/services/leadService');

const NOW = new Date('2026-11-27T10:00:00Z');
const lead = (o = {}) => ({ status: 'new', firstRespondedAt: null, followUpAt: null, sellerNotes: '', ...o });

test('first move out of "new" records firstRespondedAt, and it is never overwritten', () => {
  const l = lead();
  applyLeadUpdate(l, { status: 'contacted' }, NOW);
  assert.equal(l.firstRespondedAt, NOW);
  applyLeadUpdate(l, { status: 'in-progress' }, new Date('2026-11-28T10:00:00Z'));
  assert.equal(l.firstRespondedAt, NOW);
});

test('notes alone do not count as a response', () => {
  const l = lead();
  applyLeadUpdate(l, { sellerNotes: 'will call' }, NOW);
  assert.equal(l.firstRespondedAt, null);
  assert.equal(l.status, 'new');
});

test('unknown status is refused with 400', () => {
  assert.throws(() => applyLeadUpdate(lead(), { status: 'won' }, NOW), (e) => e.status === 400);
});

test('follow-up date: set, clear, reject nonsense and far-future dates', () => {
  const l = lead({ status: 'contacted' });
  applyLeadUpdate(l, { followUpAt: '2026-12-01T08:00:00Z' }, NOW);
  assert.equal(l.followUpAt.toISOString(), '2026-12-01T08:00:00.000Z');
  applyLeadUpdate(l, { followUpAt: null }, NOW);
  assert.equal(l.followUpAt, null);
  assert.throws(() => applyLeadUpdate(l, { followUpAt: 'not a date' }, NOW), (e) => e.status === 400);
  assert.throws(() => applyLeadUpdate(l, { followUpAt: '2030-01-01' }, NOW), (e) => e.status === 400);
});

test('closing clears the follow-up and a closed lead cannot get a new one', () => {
  const l = lead({ status: 'contacted', followUpAt: new Date('2026-12-01') });
  applyLeadUpdate(l, { status: 'closed' }, NOW);
  assert.equal(l.followUpAt, null);
  applyLeadUpdate(l, { followUpAt: '2026-12-05' }, NOW);
  assert.equal(l.followUpAt, null);
});

test('isFollowUpDue: only open leads whose date has passed', () => {
  assert.equal(isFollowUpDue(lead({ followUpAt: new Date('2026-11-26') }), NOW), true);
  assert.equal(isFollowUpDue(lead({ followUpAt: new Date('2026-11-30') }), NOW), false);
  assert.equal(isFollowUpDue(lead({ followUpAt: new Date('2026-11-26'), status: 'closed' }), NOW), false);
  assert.equal(isFollowUpDue(lead(), NOW), false);
});

test('responseStats: median, share within 24h, ignores unanswered and bad data', () => {
  const t = (iso) => new Date(iso);
  const s = responseStats([
    { createdAt: t('2026-11-01T10:00:00Z'), firstRespondedAt: t('2026-11-01T10:10:00Z') }, // 10 min
    { createdAt: t('2026-11-02T10:00:00Z'), firstRespondedAt: t('2026-11-02T12:00:00Z') }, // 120 min
    { createdAt: t('2026-11-03T10:00:00Z'), firstRespondedAt: t('2026-11-06T10:00:00Z') }, // 3 days
    { createdAt: t('2026-11-04T10:00:00Z'), firstRespondedAt: null },
    { createdAt: t('2026-11-05T10:00:00Z'), firstRespondedAt: t('2026-11-05T09:00:00Z') },  // before arrival: ignored
  ]);
  assert.deepEqual(s, { total: 5, responded: 3, medianMinutes: 120, within24hPercent: 67 });
});

test('responseStats: empty input is safe', () => {
  assert.deepEqual(responseStats([]), { total: 0, responded: 0, medianMinutes: null, within24hPercent: null });
  assert.deepEqual(responseStats(undefined), { total: 0, responded: 0, medianMinutes: null, within24hPercent: null });
});

// =============================================================
// END OF FILE: backend/tests/leadService.test.js
// =============================================================
