// =============================================================
// FILE: frontend/src/i18n/en.pages2.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   More English texts, kept in their own file so en.js does not keep
//   growing: saved searches, the three account-recovery pages (forgot
//   password, reset password, verify email) and the public seller page.
//   They are merged on top of en.js (see I18nProvider.jsx). Every key
//   here must also exist in sw.pages2.js (run `npm run check:i18n`).
// =============================================================

const enPages2 = {
  // ----- saved searches -----
  'ss.title': 'Saved searches',
  'ss.sub': 'Re-run any of your saved filter sets in one click.',
  'ss.confirmDelete': 'Delete this saved search?',
  'ss.empty': 'No saved searches yet.',
  'ss.start': 'Start browsing →',
  'ss.noFilters': 'No filters',
  'ss.run': 'Run',
  'ss.delete': 'Delete',

  // ----- forgot password -----
  'fp.title': 'Reset your password',
  'fp.subtitle': 'Enter the email you signed up with and we will send you a reset link.',
  'fp.back': '← Back to sign in',
  'fp.sent': 'If an account exists for that email, a reset link is on its way. It works once and expires in 30 minutes. Check your spam folder if you do not see it.',
  'fp.sending': 'Sending…',
  'fp.send': 'Send reset link',
  'fp.error': 'Something went wrong. Please try again.',

  // ----- reset password -----
  'rp.needTitle': 'Reset link needed',
  'rp.needSub': 'Open the link from your reset email, or request a new one.',
  'rp.request': 'Request a reset link',
  'rp.doneTitle': 'Password updated',
  'rp.newTitle': 'Choose a new password',
  'rp.doneSub': 'You have been signed out of all devices.',
  'rp.newSub': 'Pick something you do not use anywhere else.',
  'rp.changed': 'Your password has been changed.',
  'rp.label': 'New password',
  'rp.rules': 'Please choose a password that meets every rule below.',
  'rp.invalid': 'This reset link is invalid or has expired. Please request a new one.',
  'rp.failed': 'Could not reset your password.',
  'rp.newLink': 'Request a new link',
  'rp.saving': 'Saving…',
  'rp.save': 'Save new password',

  // ----- verify email -----
  've.okTitle': 'Email verified',
  've.working': 'Verifying your email…',
  've.problem': 'Verification problem',
  've.wait': 'Please wait a moment.',
  've.thanks': 'Thank you. Your email address is confirmed.',
  've.continue': 'Continue to Rotavo Motors',
  've.missing': 'This page needs the link from your verification email.',
  've.invalid': 'This verification link is invalid or has expired.',
  've.failed': 'We could not verify your email.',
  've.hintIn': 'You can request a new verification email from the banner at the top of any page.',
  've.hintOut': 'Sign in, then request a new verification email from the banner at the top of the page.',
  've.home': 'Go to home',

  // ----- public seller page -----
  'sf.loading': 'Loading',
  'sf.notFound': 'This dealer page does not exist.',
  'sf.notFound2': 'Dealer not found.',
  'sf.browse': 'Browse vehicles',
  'sf.verified': '✓ Verified seller',
  'sf.dealer': 'Dealer',
  'sf.private': 'Private seller',
  'sf.review1': '1 review',
  'sf.reviews': '{n} reviews',
  'sf.forSale': 'Vehicles for sale',
  'sf.none': 'No vehicles for sale right now.',
  'sf.reply.hour': 'Usually replies within an hour',
  'sf.reply.hours': 'Usually replies within a few hours',
  'sf.reply.day': 'Usually replies within a day',
};

export default enPages2;

// =============================================================
// END OF FILE: frontend/src/i18n/en.pages2.js
// PROJECT: Rotavo Motors
// =============================================================