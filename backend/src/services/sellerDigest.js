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
//   Consent: the digest goes only to people who opted in to email alerts
//   in their notification settings, and every email says how to stop (a
//   one-click link made by services/unsubscribeToken.js when the job passes
//   makeUnsubscribeUrl, plus the notification settings page). The same link
//   is passed to the sender as unsubscribeUrl, which adds the List-Unsubscribe
//   header that mail apps use for their own "Unsubscribe" link.
//   Only counts are included: no buyer names, emails or phone numbers.
// =============================================================

'use strict';

const logger = require('../utils/logger');
const { buildSummary } = require('./sellerSummaryService');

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

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * @param {{ summary: object, name?: string, base: string, unsubscribeUrl?: string }} p
 * @returns {null | { subject: string, heading: string, paragraphs: string[], ctaLabel: string, ctaUrl: string, unsubscribeUrl?: string, footnote: string }}
 */
function buildDigest({ summary, name, base, unsubscribeUrl }) {
  if (!summary) return null;
  const { week, attention = [], promotions = {}, spend = {} } = summary;
  const quiet = !week.enquiries && !week.offers && !week.sold && attention.length === 0;
  if (quiet) return null;

  const paragraphs = [`${name ? `Hi ${String(name).split(' ')[0]}, ` : ''}here is your week on Rotavo Motors.`];
  paragraphs.push(
    `Last 7 days: ${plural(week.enquiries, 'enquiry', 'enquiries')}, ${plural(week.offers, 'offer', 'offers')}, ${week.sold} sold.`
  );
  if (attention.length) {
    paragraphs.push('Needs your attention:');
    attention.slice(0, 6).forEach((a) => paragraphs.push(`- ${a.text}`));
  }
  if (promotions.running) {
    paragraphs.push(`Promotions running: ${promotions.running}${promotions.soonestEndsInDays !== null && promotions.soonestEndsInDays !== undefined ? ` (next ends in ${plural(promotions.soonestEndsInDays, 'day', 'days')})` : ''}.`);
  }
  if (spend.last30DaysKes) paragraphs.push(`Promotion spend in the last 30 days: KES ${Number(spend.last30DaysKes).toLocaleString('en-KE')}.`);

  const root = String(base || '').replace(/\/+$/, '');
  return {
    subject: attention.length ? `Your week: ${plural(attention.length, 'thing needs', 'things need')} you` : 'Your week on Rotavo Motors',
    heading: 'Your week on Rotavo Motors',
    paragraphs,
    ctaLabel: 'Open my dashboard',
    ctaUrl: `${root}/seller`,
    unsubscribeUrl: unsubscribeUrl || undefined,
    footnote: `You get this email because you turned on email alerts. ${unsubscribeUrl ? `Stop these emails with one click: ${unsubscribeUrl}\nOr change` : 'Turn it off any time in'} your notification settings: ${root}/notifications/preferences`,
  };
}

/**
 * @param {object} d
 * @param {object} d.User @param {object} d.DigestLog @param {object} d.Vehicle
 * @param {object} d.Inquiry @param {object} d.Offer @param {object} d.Payment
 * @param {Function} d.buttonEmail  sends one email; resolves { ok }
 * @param {string} d.base           site address
 * @param {Function} [d.makeUnsubscribeUrl]  (userId) => one-click "stop" link put in the footnote
 * @param {Date} [d.now]
 * @returns {Promise<{ examined: number, sent: number, skipped: number, failed: number }>}
 */
async function sendWeeklyDigests({ User, DigestLog, Vehicle, Inquiry, Offer, Payment, buttonEmail, base, makeUnsubscribeUrl, now = new Date() }) {
  const week = isoWeek(now);
  const sellers = await User.find({
    role: 'seller',
    status: 'active',
    emailVerifiedAt: { $ne: null },
    'notificationPrefs.emailAlerts': true,
  })
    .select('email name')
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
      const summary = await buildSummary({ Vehicle, Inquiry, Offer, Payment, sellerId: s._id, now });
      const mail = buildDigest({ summary, name: s.name, base, unsubscribeUrl: makeUnsubscribeUrl ? makeUnsubscribeUrl(s._id) : undefined });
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