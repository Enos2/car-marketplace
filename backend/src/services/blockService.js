// =============================================================
// FILE: backend/src/services/blockService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Blocking rules.
//     - assertCanBlock(me, target): cannot block yourself
//     - blockState(me, other, Block): who blocked whom between two
//       users. Block is injectable for tests.
//     - assertNotBlocked(...): throws a generic 403 when the OTHER
//       person has blocked me. The message is deliberately vague so
//       the blocked person learns nothing about why.
// =============================================================

'use strict';

const ApiError = require('../utils/ApiError');

function assertCanBlock(me, target) {
  if (String(me) === String(target)) throw ApiError.badRequest('You cannot block yourself');
}

/**
 * @returns {Promise<{ byMe: boolean, byThem: boolean }>}
 */
async function blockState(me, other, Block = require('../models/Block')) {
  if (!me || !other) return { byMe: false, byThem: false };
  const rows = await Block.find({
    $or: [
      { blocker: me, blocked: other },
      { blocker: other, blocked: me },
    ],
  })
    .select('blocker')
    .limit(2)
    .lean();
  return {
    byMe: rows.some((r) => String(r.blocker) === String(me)),
    byThem: rows.some((r) => String(r.blocker) === String(other)),
  };
}

/** Blocked in either direction means no messages either way. */
async function assertNotBlocked(me, other, Block) {
  const s = await blockState(me, other, Block);
  if (s.byMe || s.byThem) {
    throw new ApiError(403, 'You cannot message this person.', undefined, 'MESSAGING_UNAVAILABLE');
  }
}

module.exports = { assertCanBlock, blockState, assertNotBlocked };

// =============================================================
// END OF FILE: backend/src/services/blockService.js
// PROJECT: Rotavo Motors
// =============================================================
