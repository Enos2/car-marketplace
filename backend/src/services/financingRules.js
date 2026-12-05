// =============================================================
// FILE: backend/src/services/financingRules.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Pure maths for the vehicle finance calculator (no database).
//
//   estimate({ price, deposit, months, ratePct, income })
//     Standard reducing-balance loan: the same instalment every month,
//     interest charged on what is still owed.
//       instalment = P * r / (1 - (1 + r)^-n)     r = ratePct / 1200
//     (a 0% rate is simply P / n). Returns the loan amount, monthly
//     instalment, total payable, total interest, the deposit share and
//     plain-language notes. When a monthly income is given it also shows
//     what share of it the instalment takes.
//
//   compareTerms(input, terms)  the same loan over several lengths, so a
//     buyer sees how a longer term lowers the instalment but raises the
//     interest.
//
//   Every input is validated and clamped to sensible limits; bad input
//   throws a 400 ApiError. All money is in whole currency units here
//   (shillings), rounded to 2 decimals. This is an ESTIMATE: real lenders
//   add fees, insurance and their own rates.
// =============================================================

'use strict';

const ApiError = require('../utils/ApiError');

const DEFAULT_RATE_PCT = 14;
const DEFAULT_MONTHS = 48;
const TERMS = [24, 36, 48, 60];
const LIMITS = { maxPrice: 1e10, minMonths: 6, maxMonths: 96, maxRate: 60 };

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function num(value, label, { min = 0, max = Infinity, integer = false, required = true } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw ApiError.badRequest(`${label} is required`);
    return undefined;
  }
  const n = Number(value);
  if (!Number.isFinite(n)) throw ApiError.badRequest(`${label} must be a number`);
  if (n < min || n > max) throw ApiError.badRequest(`${label} must be between ${min} and ${max}`);
  if (integer && !Number.isInteger(n)) throw ApiError.badRequest(`${label} must be a whole number`);
  return n;
}

/** Validate and normalise the inputs. @returns {{price:number, deposit:number, months:number, ratePct:number, income?:number}} */
function clean(input) {
  const price = num(input.price, 'Price', { min: 1, max: LIMITS.maxPrice });
  const deposit = num(input.deposit === undefined || input.deposit === '' ? 0 : input.deposit, 'Deposit', { min: 0, max: LIMITS.maxPrice });
  if (deposit >= price) throw ApiError.badRequest('The deposit must be less than the price');
  const months = num(input.months === undefined || input.months === '' ? DEFAULT_MONTHS : input.months, 'Months', {
    min: LIMITS.minMonths, max: LIMITS.maxMonths, integer: true,
  });
  const ratePct = num(input.ratePct === undefined || input.ratePct === '' ? DEFAULT_RATE_PCT : input.ratePct, 'Interest rate', {
    min: 0, max: LIMITS.maxRate,
  });
  const income = num(input.income, 'Monthly income', { min: 1, max: LIMITS.maxPrice, required: false });
  return { price, deposit, months, ratePct, income };
}

function instalment(principal, months, ratePct) {
  if (ratePct === 0) return principal / months;
  const r = ratePct / 1200;
  return (principal * r) / (1 - (1 + r) ** -months);
}

function estimate(input) {
  const { price, deposit, months, ratePct, income } = clean(input);
  const loanAmount = price - deposit;
  const monthly = round2(instalment(loanAmount, months, ratePct));
  const totalPayable = round2(monthly * months);
  const totalInterest = round2(totalPayable - loanAmount);
  const depositPct = round2((deposit / price) * 100);

  const notes = [];
  if (depositPct < 10) notes.push('Most lenders ask for a deposit of at least 10% to 30% of the price.');
  if (months > 60) notes.push('A long term lowers the monthly amount but you pay much more interest overall.');
  if (ratePct > 25) notes.push('This rate is high. Compare offers from several banks or saccos.');

  const out = {
    price: round2(price),
    deposit: round2(deposit),
    depositPct,
    loanAmount: round2(loanAmount),
    months,
    ratePct,
    monthlyPayment: monthly,
    totalPayable,
    totalInterest,
    totalCost: round2(totalPayable + deposit),
    notes,
  };

  if (income !== undefined) {
    const share = round2((monthly / income) * 100);
    out.incomeSharePct = share;
    if (share > 40) notes.push('This instalment is more than 40% of your income. Lenders may decline it, and it may be hard to keep up.');
    else if (share > 30) notes.push('This instalment is over 30% of your income, which is on the high side.');
  }
  return out;
}

/** The same loan over several terms. */
function compareTerms(input, terms = TERMS) {
  const base = clean(input);
  return terms
    .filter((t) => t >= LIMITS.minMonths && t <= LIMITS.maxMonths)
    .map((months) => {
      const e = estimate({ ...base, months });
      return { months, monthlyPayment: e.monthlyPayment, totalInterest: e.totalInterest, totalPayable: e.totalPayable };
    });
}

module.exports = { estimate, compareTerms, clean, instalment, DEFAULT_RATE_PCT, DEFAULT_MONTHS, TERMS, LIMITS };

// =============================================================
// END OF FILE: backend/src/services/financingRules.js
// PROJECT: Rotavo Motors
// =============================================================
