// =============================================================
// FILE: backend/src/services/messageService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Rules for buyer/seller messaging. Pure functions, no database.
//     - cleanBody(text)       trims, removes control characters,
//                             1 to 2000 characters
//     - roleIn(inquiry, id)   'buyer' | 'seller' | null
//     - assertCanPost(...)    who may write, and when
//
//   Rules:
//     - Only the buyer and the seller of the enquiry take part.
//       Anyone else gets a 404 (not 403), so the existence of other
//       people's conversations is not revealed.
//     - A guest enquiry (no buyer account) cannot be replied to in the
//       app: there is no account to deliver to. The seller uses the
//       contact details on the enquiry.
//     - A closed enquiry is read-only for both sides.
// =============================================================

'use strict';

const ApiError = require('../utils/ApiError');

const MAX_BODY = 2000;

/** @returns {string} the cleaned text; throws a 400 when empty or too long */
function cleanBody(raw) {
  if (typeof raw !== 'string') throw ApiError.badRequest('Message text is required');
  // eslint-disable-next-line no-control-regex
  const text = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (text.length < 1) throw ApiError.badRequest('Message cannot be empty');
  if (text.length > MAX_BODY) throw ApiError.badRequest(`Message must be at most ${MAX_BODY} characters`);
  return text;
}

function roleIn(inquiry, userId) {
  if (!inquiry || !userId) return null;
  const id = String(userId);
  if (inquiry.seller && String(inquiry.seller) === id) return 'seller';
  if (inquiry.buyer && String(inquiry.buyer) === id) return 'buyer';
  return null;
}

/** 404 for strangers, so other conversations are not revealed. */
function assertParticipant(inquiry, userId) {
  const role = roleIn(inquiry, userId);
  if (!role) throw ApiError.notFound('Conversation not found');
  return role;
}

function assertCanPost(inquiry) {
  if (!inquiry.buyer) {
    throw new ApiError(
      409,
      'This enquiry was sent by a guest, so it cannot be answered in the app. Use the contact details on the enquiry.',
      undefined,
      'GUEST_ENQUIRY'
    );
  }
  if (inquiry.status === 'closed') {
    throw new ApiError(409, 'This conversation is closed.', undefined, 'CONVERSATION_CLOSED');
  }
}

function counterpartOf(role) {
  return role === 'seller' ? 'buyer' : 'seller';
}

module.exports = { MAX_BODY, cleanBody, roleIn, assertParticipant, assertCanPost, counterpartOf };

// =============================================================
// END OF FILE: backend/src/services/messageService.js
// PROJECT: Rotavo Motors
// =============================================================
