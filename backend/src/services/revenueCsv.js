// =============================================================
// FILE: backend/src/services/revenueCsv.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Turns the revenue report (services/revenueRules.js buildRevenue) into
//   a CSV file an accountant can open in Excel (no database here, tested).
//
//   One line per Kenyan day (oldest first): Date, Payments, Amount (KES);
//   then the totals: received, refunded, net, number of payments, average
//   payment, and money still owed back. Amounts are whole shillings.
//
//   Every cell is escaped: quotes are doubled and cells containing a
//   comma, quote or line break are quoted. A cell that starts with = + - @
//   (or a tab or carriage return) gets a leading apostrophe, so a
//   spreadsheet can never run it as a formula. Lines end in CRLF and the
//   file starts with a byte-order mark so Excel reads it as UTF-8.
//   The report holds no personal data, so neither does the file.
// =============================================================

'use strict';

const BOM = '﻿';

function cell(value) {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

function line(cells) {
  return cells.map(cell).join(',');
}

/**
 * @param {object} report  result of buildRevenue()
 * @returns {string} CSV text
 */
function buildRevenueCsv(report) {
  const rows = [
    ['Date', 'Payments', 'Amount (KES)'],
    ...report.byDay.map((d) => [d.date, d.count, d.amountKes]),
    [],
    ['Summary', 'Payments', 'Amount (KES)'],
    ['Received', report.count, report.gross],
    ['Refunded', '', report.refunded],
    ['Net', '', report.net],
    ['Average payment', '', report.averageKes],
    ['Still to refund', report.toRefund.count, report.toRefund.amountKes],
  ];
  return BOM + rows.map(line).join('\r\n') + '\r\n';
}

module.exports = { buildRevenueCsv, cell };

// =============================================================
// END OF FILE: backend/src/services/revenueCsv.js
// PROJECT: Rotavo Motors
// =============================================================
