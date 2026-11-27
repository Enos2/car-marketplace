// =============================================================
// FILE: backend/src/services/storageQuotaService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Per-user photo storage limit, so one account cannot fill the
//   bucket (and the bill) with photos. Pure functions.
//
//   Admins are exempt. A limit of 0 means "no limit".
//   The size counted is the stored size AFTER re-encoding (what
//   actually sits in the bucket), not the size of the upload.
// =============================================================

'use strict';

const ApiError = require('../utils/ApiError');

const MB = 1024 * 1024;

/**
 * @param {{usedBytes:number, incomingBytes:number, limitMb:number, role?:string}} p
 * @returns {{ allowed:boolean, usedBytes:number, limitBytes:number, remainingBytes:(number|null) }}
 */
function checkQuota({ usedBytes, incomingBytes, limitMb, role }) {
  const used = Math.max(0, Number(usedBytes) || 0);
  const incoming = Math.max(0, Number(incomingBytes) || 0);
  const limitBytes = Math.max(0, Number(limitMb) || 0) * MB;
  if (role === 'admin' || limitBytes === 0) {
    return { allowed: true, usedBytes: used, limitBytes, remainingBytes: null };
  }
  return {
    allowed: used + incoming <= limitBytes,
    usedBytes: used,
    limitBytes,
    remainingBytes: Math.max(0, limitBytes - used),
  };
}

/** Throws 413 when the upload would go over the limit. */
function assertWithinQuota(params) {
  const r = checkQuota(params);
  if (!r.allowed) {
    throw new ApiError(
      413,
      `Photo storage limit reached (${Math.round(r.limitBytes / MB)} MB). Delete old photos or listings to free space.`,
      { usedBytes: r.usedBytes, limitBytes: r.limitBytes, remainingBytes: r.remainingBytes },
      'STORAGE_QUOTA_EXCEEDED'
    );
  }
  return r;
}

function sumSizes(items) {
  return (Array.isArray(items) ? items : []).reduce((n, i) => n + (Number(i && i.sizeBytes) || 0), 0);
}

module.exports = { MB, checkQuota, assertWithinQuota, sumSizes };

// =============================================================
// END OF FILE: backend/src/services/storageQuotaService.js
// =============================================================
