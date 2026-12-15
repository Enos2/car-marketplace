// =============================================================
// FILE: backend/tests/viewingView.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks what buyers and sellers get back about a viewing booking: never
//   the administrators' internal note, the internal slot keys, the
//   soft-delete marker or the car photos' fingerprints and storage keys.
//   The booking details they need stay. Administrators keep the note.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const { forParticipant } = require('../src/services/viewingView');

function booking() {
  return {
    _id: 'b1', reference: 'RM-1', date: '2026-12-20', startTime: '10:00', bookingStatus: 'confirmed',
    adminNote: 'ADMINONLY', slotKeys: ['KEY1'], deletedAt: null,
    buyerContact: { name: 'Jane', phone: '0712 000 000' },
    vehicle: { _id: 'v1', make: 'Toyota', images: [{ url: '/a.webp', sha256: 'SHA', phash: 'PH', storageKey: 'SK' }] },
  };
}

test('forParticipant: hides the admin note, slot keys and soft-delete marker', () => {
  const out = forParticipant(booking());
  for (const key of ['adminNote', 'slotKeys', 'deletedAt']) assert.equal(key in out, false, key);
  assert.equal(JSON.stringify(out).includes('ADMINONLY'), false);
});

test('forParticipant: keeps the booking details people need', () => {
  const out = forParticipant(booking());
  assert.equal(out.reference, 'RM-1');
  assert.equal(out.date, '2026-12-20');
  assert.equal(out.buyerContact.name, 'Jane');
  assert.equal(out.bookingStatus, 'confirmed');
});

test('forParticipant: photos lose fingerprints and storage keys but keep the address', () => {
  const out = forParticipant(booking());
  assert.deepEqual(out.vehicle.images, [{ url: '/a.webp' }]);
  const text = JSON.stringify(out);
  for (const secret of ['SHA', 'PH"', 'SK"']) assert.equal(text.includes(secret), false, secret);
});

test('forParticipant: an administrator keeps the internal note but still gets no slot keys', () => {
  const out = forParticipant(booking(), { admin: true });
  assert.equal(out.adminNote, 'ADMINONLY');
  assert.equal('slotKeys' in out, false);
});

test('forParticipant: works on database-style documents and an unpopulated vehicle id', () => {
  const out = forParticipant({ toObject: () => ({ ...booking(), vehicle: 'v1' }) });
  assert.equal(out.vehicle, 'v1');
  assert.equal('adminNote' in out, false);
});

// =============================================================
// END OF FILE: backend/tests/viewingView.test.js
// PROJECT: Rotavo Motors
// =============================================================