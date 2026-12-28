// =============================================================
// FILE: backend/src/services/sellerDigest.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The weekly seller digest email.
//
//   isoWeek(date)        'YYYY-Www' of the Kenyan (UTC+3) calendar week.
//   buildDigest(...)     the words of the email from a dashboard summary
//                        (services/sellerSummaryService.js). Returns null
//                        when there is nothing worth sending, so a quiet
//                        seller gets no empty email.
//   sendWeeklyDigests()  finds sellers who turned on email alerts (and
//                        have a verified email), claims the week for each
//                        by inserting a DigestLog row (unique per seller
//                        per week, so it is sent at most once), builds the
//                        summary and sends it. One seller failing never
//                        stops the rest. The models and the sender are
//                        passed in, so it is tested without a database.
//
//   The email is written in the language saved on the seller's account
//   (services/emailMessages.js); the "needs your attention" lines come from
//   the dashboard summary and stay in English. Only the 6 most urgent lines are
//   listed; a last line says how many more are waiting on the dashboard.
//
//   Consent: the digest goes only to people who opted in to email alerts
//   in their notification settings, and every email says how to stop.
//   Only counts are included: no buyer names, emails or phone numbers.
// =============================================================

'use strict';

const logger = require('../utils/logger');
const { buildSummary } = require('./sellerSummaryService');
const { emailMessagesFor } = require('./emailMessages');
const { languageOf } = require('./languagePrefs');

const EAT_OFFSET_MS = 3 * 3600000;
const BATCH = 500;

/** ISO week label of the Kenyan day containing this moment. */
function isoWeek(date) {
  const d = new Date(new Date(date).getTime() + EAT_OFFSET_MS);
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/**
 * @param {{ summary: object, name?: string, base: string, unsubscribeUrl?: string, language?: string }} p
 * @returns {null | { subject: string, heading: string, paragraphs: string[], ctaLabel: string, ctaUrl: string, unsubscribeUrl?: string, footnote: string }}
 */
function buildDigest({ summary, name, base, unsubscribeUrl, language }) {
  if (!summary) return null;
  const { week, attention = [], promotions = {}, spend = {} } = summary;
  const quiet = !week.enquiries && !week.offers && !week.sold && attention.length === 0;
  if (quiet) return null;

  const m = emailMessagesFor(language).seller;
  const paragraphs = [m.intro(name)];
  paragraphs.push(m.counts({ enquiries: week.enquiries, offers: week.offers, sold: week.sold }));
  if (attention.length) {
    paragraphs.push(m.attention);
    attention.slice(0, 6).forEach((a) => paragraphs.push(`- ${a.text}`));
    // The email lists the 6 most urgent lines; say how many more wait on the dashboard.
    if (attention.length > 6) paragraphs.push(`- And ${attention.length - 6} more on your dashboard.`);
  }
  if (promotions.running) {
    paragraphs.push(m.promotions({ running: promotions.running, endsInDays: promotions.soonestEndsInDays }));
  }
  if (spend.last30DaysKes) paragraphs.push(m.spend(spend.last30DaysKes));

  const root = String(base || '').replace(/\/+$/, '');
  return {
    subject: attention.length ? m.subjectAttention(attention.length) : m.subjectQuiet,
    heading: m.heading,
    paragraphs,
    ctaLabel: m.cta,
    ctaUrl: `${root}/seller`,
    unsubscribeUrl: unsubscribeUrl || undefined,
    footnote: m.footnote(root, unsubscribeUrl),
  };
}

/**
 * @param {object} d
 * @param {object} d.User @param {object} d.DigestLog @param {object} d.Vehicle
 * @param {object} d.Inquiry @param {object} d.Offer @param {object} d.Payment
 * @param {object} [d.Viewing]  when given, viewings with no recorded outcome are listed too
 * @param {object} [d.Review]   when given, reviews without a reply are listed too
 * @param {object} [d.Message]  when given, conversations with long-unread buyer messages are listed too
 * @param {object} [d.Auction]  when given, live auctions with no bids after a day are listed too
 * @param {number} [d.offsetMinutes]  marketplace time zone offset (default 180)
 * @param {Function} d.buttonEmail  sends one email; resolves { ok }
 * @param {string} d.base           site address
 * @param {Function} [d.makeUnsubscribeUrl]  (userId) => one-click "stop" link put in the footnote
 * @param {Date} [d.now]
 * @returns {Promise<{ examined: number, sent: number, skipped: number, failed: number }>}
 */
async function sendWeeklyDigests({ User, DigestLog, Vehicle, Inquiry, Offer, Payment, Viewing, Review, Message, Auction, offsetMinutes, buttonEmail, base, makeUnsubscribeUrl, now = new Date() }) {
  const week = isoWeek(now);
  const sellers = await User.find({
    role: 'seller',
    status: 'active',
    emailVerifiedAt: { $ne: null },
    'notificationPrefs.emailAlerts': true,
  })
    .select('email name language')
    .limit(BATCH)
    .lean();

  const out = { examined: sellers.length, sent: 0, skipped: 0, failed: 0 };
  for (const s of sellers) {
    if (!s.email) { out.skipped += 1; continue; }
    try {
      // Claim the week first: the unique row means only one server wins.
      try {
        await DigestLog.create({ user: s._id, week });
      } catch (err) {
        if (err && err.code === 11000) { out.skipped += 1; continue; }
        throw err;
      }
      const summary = await buildSummary({ Vehicle, Inquiry, Offer, Payment, Viewing, Review, Message, sellerId: s._id, Auction, now, offsetMinutes });
      const mail = buildDigest({ summary, name: s.name, language: languageOf(s), base, unsubscribeUrl: makeUnsubscribeUrl ? makeUnsubscribeUrl(s._id) : undefined });
      if (!mail) { out.skipped += 1; continue; }
      const r = await buttonEmail({ to: s.email, ...mail });
      if (r && r.ok) {
        out.sent += 1;
        await DigestLog.updateOne({ user: s._id, week }, { $set: { sentAt: now } }).catch(() => {});
      } else {
        out.failed += 1;
      }
    } catch (err) {
      out.failed += 1;
      logger.warn('Weekly digest failed for one seller', { reason: err && err.message });
    }
  }
  return out;
}

module.exports = { isoWeek, buildDigest, sendWeeklyDigests, BATCH };

// =============================================================
// END OF FILE: backend/src/services/sellerDigest.js
// PROJECT: Rotavo Motors
// =============================================================