// =============================================================
// FILE: backend/src/services/sellerVerificationService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Rules for the "Verified seller" badge. Pure functions, so they
//   can be tested without a database.
//
//   Workflow (status lives on User.verificationStatus):
//
//       unverified --submit--> pending --approve--> verified
//                                 |                    |
//                              reject               revoke
//                                 v                    v
//                             rejected            unverified
//       rejected --submit (again)--> pending
//
//   What a seller submits
//     - legal name
//     - national ID or passport number
//     - business registration number (dealers only)
//   No ID photos are accepted: storing them safely needs a private
//   (non-public) bucket with its own access rules, which is not part
//   of this system yet. An administrator checks the details against
//   the real world (registry, phone call, in person) and records the
//   decision.
//
//   Protecting the ID number
//     - Stored ENCRYPTED (AES-256-GCM) with a key derived from the
//       server's two-factor key (MFA_ENCRYPTION_KEY), never in plain
//       text. Only an administrator opening one specific case sees it,
//       and that is written to the audit log.
//     - A keyed hash (HMAC) is stored next to it so the system can say
//       "this ID is already used by another account" without
//       decrypting anything.
//     - The seller only ever sees the last 3 characters.
// =============================================================

'use strict';

const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const { deriveKey, encryptString, decryptString, hmacHex } = require('../utils/crypto');

const ID_PATTERN = /^[A-Z0-9]{6,12}$/;
const REG_PATTERN = /^[A-Z0-9][A-Z0-9 /.\-]{2,28}[A-Z0-9]$/; // 4 to 30 characters
const NAME_PATTERN = /^[\p{L}][\p{L}\p{M} .'’-]*$/u;

const REVIEW_ACTIONS = ['approve', 'reject', 'revoke'];
const REASON_REQUIRED = ['reject', 'revoke'];
const REASON_MIN = 5;

// current status -> action -> next status
const TRANSITIONS = {
  pending: { approve: 'verified', reject: 'rejected' },
  verified: { revoke: 'unverified' },
};

let keyCache = null;
function keys() {
  if (!keyCache) {
    const master = env.MFA_KEY.toString('hex');
    keyCache = {
      enc: deriveKey(master, 'rotavo:identity:enc:v1'),
      mac: deriveKey(master, 'rotavo:identity:hash:v1').toString('hex'),
    };
  }
  return keyCache;
}

/** Upper-case, remove spaces and dashes: "12 345-678" -> "12345678". */
function normalizeId(raw) {
  return String(raw === undefined || raw === null ? '' : raw).toUpperCase().replace(/[\s-]/g, '');
}

function normalizeReg(raw) {
  return String(raw === undefined || raw === null ? '' : raw).toUpperCase().trim().replace(/\s+/g, ' ');
}

/**
 * Check what a seller submitted.
 * @param {object} input request body
 * @param {'private'|'dealer'} sellerType
 * @returns {{ ok: boolean, errors: Array<{field:string,message:string}>, value: object }}
 */
function validateSubmission(input, sellerType) {
  const body = input && typeof input === 'object' ? input : {};
  const errors = [];

  const legalName = typeof body.legalName === 'string' ? body.legalName.trim().replace(/\s+/g, ' ') : '';
  if (legalName.length < 2 || legalName.length > 120) {
    errors.push({ field: 'legalName', message: 'Enter your full legal name (2 to 120 characters)' });
  } else if (!NAME_PATTERN.test(legalName)) {
    errors.push({ field: 'legalName', message: "Name can only contain letters, spaces and . ' -" });
  }

  const nationalId = normalizeId(body.nationalId);
  if (!ID_PATTERN.test(nationalId)) {
    errors.push({ field: 'nationalId', message: 'ID or passport number must be 6 to 12 letters and digits' });
  }

  let businessRegNumber = '';
  if (sellerType === 'dealer') {
    businessRegNumber = normalizeReg(body.businessRegNumber);
    if (!REG_PATTERN.test(businessRegNumber)) {
      errors.push({ field: 'businessRegNumber', message: 'Enter your business registration number (4 to 30 characters)' });
    }
  }

  return { ok: errors.length === 0, errors, value: { legalName, nationalId, businessRegNumber } };
}

/**
 * Encrypt an ID number for storage and make its lookup hash.
 * @param {string} nationalId already normalised
 */
function sealIdentity(nationalId) {
  const k = keys();
  return {
    nationalIdEnc: encryptString(nationalId, k.enc),
    nationalIdLast3: nationalId.slice(-3),
    identityHash: hmacHex(k.mac, nationalId),
  };
}

/** Decrypt a stored ID number. Throws if the data was altered or the key changed. */
function openIdentity(nationalIdEnc) {
  return decryptString(nationalIdEnc, keys().enc);
}

/** What a seller may see of their own ID: "*****123". */
function maskId(last3) {
  return last3 ? `*****${String(last3).slice(-3)}` : '';
}

/** Can this seller send details for review right now? Throws a 409 if not. */
function assertCanSubmit(status) {
  if (status === 'pending') {
    throw ApiError.conflict('Your verification is already being reviewed').withCode('VERIFICATION_PENDING');
  }
  if (status === 'verified') {
    throw ApiError.conflict('You are already verified. Contact support to change your details.').withCode('ALREADY_VERIFIED');
  }
}

/**
 * The status an admin action leads to. Throws a 409 for an action that
 * does not fit the current status (for example approving a case that
 * was already decided).
 */
function nextStatus(current, action) {
  const next = TRANSITIONS[current] && TRANSITIONS[current][action];
  if (!next) {
    throw ApiError.conflict(`Cannot ${action} a verification that is "${current}"`).withCode('INVALID_TRANSITION');
  }
  return next;
}

module.exports = {
  REVIEW_ACTIONS,
  REASON_REQUIRED,
  REASON_MIN,
  normalizeId,
  normalizeReg,
  validateSubmission,
  sealIdentity,
  openIdentity,
  maskId,
  assertCanSubmit,
  nextStatus,
};

// =============================================================
// END OF FILE: backend/src/services/sellerVerificationService.js
// =============================================================
