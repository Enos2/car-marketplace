// =============================================================
// FILE: frontend/src/i18n/serverMessages.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Kiswahili versions of the most common error messages, form problems and
//   notification titles, in one place.
//   The server and services/api.js write these in English. When the visitor
//   reads the site in Kiswahili, localizeMessage() swaps an EXACT known
//   English message for its Kiswahili twin, localizeDetails() does the same
//   for field-by-field form problems, localizeNotificationTitle() for
//   notification titles (including the three that carry a rating or a car
//   name) and localizeNotificationBody() for the text under the title of the
//   buyer-facing alerts (outbid, auction won, saved-search match, price drop,
//   watched car sold, viewing cancelled, new sign-in). Anything not in the
//   list is shown unchanged, so a new server message never breaks; it simply
//   stays English until someone adds it here.
//
//   Why a lookup by exact text: it needs no change on the server and can
//   never hide a message. The language is read from <html lang>, which
//   I18nProvider keeps in step with the visitor's choice.
//   Wording needs a native speaker's review.
// =============================================================

export const SERVER_MESSAGES = {
  // ----- from services/api.js (connection problems) -----
  'The request timed out. Please try again.': 'Ombi limechukua muda mrefu sana. Tafadhali jaribu tena.',
  'Could not reach the server. Check your connection.': 'Seva haikupatikana. Angalia muunganisho wako wa intaneti.',
  'Something went wrong. Please try again.': 'Hitilafu imetokea. Tafadhali jaribu tena.',

  // ----- sign-in and sessions -----
  'Authentication required': 'Unahitaji kuingia kwanza.',
  'Invalid credentials': 'Barua pepe au nywila si sahihi.',
  'Session expired. Please sign in again.': 'Kipindi chako kimeisha. Tafadhali ingia tena.',
  'Your session ended for security reasons. Please sign in again.': 'Kipindi chako kimeisha kwa sababu za usalama. Tafadhali ingia tena.',
  'Verification expired. Please sign in again.': 'Muda wa uthibitisho umeisha. Tafadhali ingia tena.',
  'Invalid verification code': 'Msimbo wa uthibitisho si sahihi.',
  'Verification code is incorrect': 'Msimbo wa uthibitisho si sahihi.',
  'Account suspended': 'Akaunti hii imesimamishwa.',
  'Account unavailable': 'Akaunti hii haipatikani.',
  'Password is incorrect': 'Nywila si sahihi.',
  'Current password is incorrect': 'Nywila ya sasa si sahihi.',
  'An account with this email already exists': 'Akaunti yenye barua pepe hii tayari ipo.',
  'This reset link is invalid or has expired': 'Kiungo hiki cha kuweka upya nywila si sahihi au muda wake umeisha.',
  'Please verify your email address first': 'Tafadhali thibitisha anwani yako ya barua pepe kwanza.',
  'Verify your email address before making an offer': 'Thibitisha anwani yako ya barua pepe kabla ya kutoa ofa.',
  'Insufficient permissions': 'Huna ruhusa ya kufanya hivi.',
  'Forbidden': 'Hairuhusiwi.',
  'Invalid or missing CSRF token': 'Ombi limekataliwa kwa sababu za usalama. Pakia ukurasa upya na ujaribu tena.',
  'Request origin not allowed': 'Ombi limekataliwa kwa sababu za usalama.',

  // ----- not found -----
  'Vehicle not found': 'Gari halikupatikana.',
  'Listing not found': 'Tangazo halikupatikana.',
  'Seller not found': 'Muuzaji hakupatikana.',
  'Seller profile not found': 'Wasifu wa muuzaji haukupatikana.',
  'Auction not found': 'Mnada haukupatikana.',
  'Viewing not found': 'Ziara ya kutazama haikupatikana.',
  'Offer not found': 'Ofa haikupatikana.',
  'Review not found': 'Maoni hayakupatikana.',
  'Conversation not found': 'Mazungumzo hayakupatikana.',
  'Message not found': 'Ujumbe haukupatikana.',
  'Notification not found': 'Arifa haikupatikana.',
  'Saved search not found': 'Utafutaji uliohifadhiwa haukupatikana.',
  'Inquiry not found': 'Swali halikupatikana.',
  'Payment not found': 'Malipo hayakupatikana.',
  'User not found': 'Mtumiaji hakupatikana.',

  // ----- buying, viewing, offers, bidding -----
  'Slot is already booked': 'Muda huu tayari umehifadhiwa.',
  'That time slot is already booked': 'Muda huu tayari umehifadhiwa.',
  'You already have an upcoming viewing booked for this vehicle': 'Tayari una ziara ijayo ya kutazama gari hili.',
  'Viewing cannot be cancelled in its current state': 'Ziara hii haiwezi kughairiwa kwa hali yake ya sasa.',
  'You already have an open offer on this car': 'Tayari una ofa iliyo wazi kwa gari hili.',
  'This offer has expired': 'Muda wa ofa hii umeisha.',
  'This offer changed. Refresh and try again.': 'Ofa hii imebadilika. Pakia upya na ujaribu tena.',
  'This car is no longer on sale': 'Gari hili halipo sokoni tena.',
  'The listing changed. Refresh and try again.': 'Tangazo limebadilika. Pakia upya na ujaribu tena.',
  'You cannot bid on your own auction': 'Huwezi kuweka zabuni kwenye mnada wako mwenyewe.',
  'You have already reviewed this seller. Edit your review instead.': 'Tayari umetoa maoni kuhusu muuzaji huyu. Hariri maoni yako badala yake.',
  'This review was removed by a moderator': 'Maoni haya yameondolewa na msimamizi.',
  'Sign in to report a message': 'Ingia ili kuripoti ujumbe.',

  // ----- general input and limits -----
  'Validation failed': 'Baadhi ya taarifa si sahihi. Tafadhali kagua na ujaribu tena.',
  'Invalid id': 'Kitambulisho si sahihi.',
  'Invalid vehicle id': 'Kitambulisho cha gari si sahihi.',
  'Invalid identifier or value': 'Kitambulisho au thamani si sahihi.',
  'Invalid date': 'Tarehe si sahihi.',
  'Currency must be KES or USD': 'Sarafu lazima iwe KES au USD.',
  'Malformed request body': 'Ombi halijaandikwa vizuri.',
  'Request body too large': 'Ombi ni kubwa mno.',
  'Server error': 'Hitilafu ya seva. Tafadhali jaribu tena baadaye.',
  'Too many attempts. Try again later.': 'Majaribio mengi mno. Jaribu tena baadaye.',
  'Too many verification attempts. Try again later.': 'Majaribio mengi mno ya uthibitisho. Jaribu tena baadaye.',
  'Too many requests. Try again later.': 'Maombi mengi mno. Jaribu tena baadaye.',
  'Too many requests.': 'Maombi mengi mno.',
  'Too many enquiries.': 'Maswali mengi mno.',
  'Too many booking attempts.': 'Majaribio mengi mno ya kuhifadhi ziara.',
  'Too many bids. Slow down.': 'Zabuni nyingi mno. Punguza kasi.',
  'Too many review actions. Try again later.': 'Vitendo vingi mno vya maoni. Jaribu tena baadaye.',
  'Too many offer actions. Try again later.': 'Vitendo vingi mno vya ofa. Jaribu tena baadaye.',
  // ----- notification titles (the notification page uses localizeNotificationTitle) -----
  'Your listing is paused for review': 'Tangazo lako limesimamishwa kwa ukaguzi',
  'Your viewing was cancelled': 'Ziara yako ya kutazama imeghairiwa',
  'New enquiry': 'Swali jipya',
  'New message': 'Ujumbe mpya',
  'You have been outbid': 'Zabuni yako imezidiwa',
  'New team member': 'Mwanatimu mpya',
  'Your listing is live': 'Tangazo lako liko hewani',
  'Your listing needs changes': 'Tangazo lako linahitaji marekebisho',
  'Your listing was removed': 'Tangazo lako limeondolewa',
  'A car you were watching was sold': 'Gari ulilokuwa unafuatilia limeuzwa',
  'Your listing was renewed': 'Tangazo lako limehuishwa',
  'A promotion was switched off': 'Promosheni imezimwa',
  'New offer on your car': 'Ofa mpya kwenye gari lako',
  'Your offer was not accepted': 'Ofa yako haikukubaliwa',
  'Your promotion is live': 'Promosheni yako iko hewani',
  'Payment received, promotion not started': 'Malipo yamepokelewa, promosheni haijaanza',
  'Your promotion ended': 'Promosheni yako imeisha',
  'Your promotion ends soon': 'Promosheni yako inakaribia kuisha',
  'Your listing has expired': 'Tangazo lako limeisha muda',
  'Your listing expires soon': 'Tangazo lako linakaribia kuisha muda',
  'New viewing booked': 'Ziara mpya ya kutazama imehifadhiwa',
  'You won the auction': 'Umeshinda mnada',
  'Your auction has a winner': 'Mnada wako una mshindi',
  'Your auction ended without a winner': 'Mnada wako umeisha bila mshindi',
  'New sign-in to your account': 'Ingizo jipya kwenye akaunti yako',
  // ----- sign-up, password and form checks (shown beside the form) -----
  'Password is required': 'Nywila inahitajika.',
  'Password must be 10-128 characters': 'Nywila lazima iwe na herufi 10 hadi 128.',
  'Password must contain an uppercase letter': 'Nywila lazima iwe na herufi kubwa moja.',
  'Password must contain a lowercase letter': 'Nywila lazima iwe na herufi ndogo moja.',
  'Password must contain a number': 'Nywila lazima iwe na nambari moja.',
  'That password is too common. Choose something less guessable.': 'Nywila hiyo imezoeleka mno. Chagua nywila ambayo ni vigumu kukisia.',
  'Avoid keyboard or alphabet runs like "qwerty" or "abcdef".': 'Epuka mfuatano wa kibodi au alfabeti kama "qwerty" au "abcdef".',
  'Avoid repeating the same character.': 'Epuka kurudia herufi ile ile.',
  'Your password should not contain your email name.': 'Nywila yako isiwe na jina la barua pepe yako.',
  'Your password should not contain your name.': 'Nywila yako isiwe na jina lako.',
  'Name must be 2-120 characters': 'Jina lazima liwe na herufi 2 hadi 120.',
  'Enter a valid email': 'Weka barua pepe halali.',
  'Code is required': 'Msimbo unahitajika.',
  'Enter the 6-digit code or a backup code': 'Weka msimbo wa tarakimu 6 au msimbo wa akiba.',
  'Invalid session id': 'Kitambulisho cha kipindi si sahihi.',
  'Type DELETE to confirm': 'Andika DELETE ili kuthibitisha.',
  'Rating must be 1 to 5': 'Ukadiriaji lazima uwe kati ya 1 na 5.',
  'Message text is required': 'Maandishi ya ujumbe yanahitajika.',
};

/** The Kiswahili text for a known English message, else the message unchanged. */
export function localizeMessage(message, lang) {
  if (typeof message !== 'string') return message;
  const current = lang || (typeof document !== 'undefined' ? document.documentElement.lang : 'en');
  if (current !== 'sw') return message;
  return Object.prototype.hasOwnProperty.call(SERVER_MESSAGES, message) ? SERVER_MESSAGES[message] : message;
}

/** Field-by-field form problems ({field, message}): each message is swapped like localizeMessage. */
export function localizeDetails(details, lang) {
  if (!Array.isArray(details)) return details;
  return details.map((d) => {
    if (!d || typeof d !== 'object') return d;
    const out = { ...d };
    if (typeof out.message === 'string') out.message = localizeMessage(out.message, lang);
    if (typeof out.msg === 'string') out.msg = localizeMessage(out.msg, lang);
    return out;
  });
}

/**
 * Notification titles: fixed titles come from the table above; the three that
 * carry a car name or a rating are matched by their pattern. Anything else is
 * returned unchanged. (The text underneath is handled by localizeNotificationBody.)
 */
export function localizeNotificationTitle(title, lang) {
  if (typeof title !== 'string') return title;
  const current = lang || (typeof document !== 'undefined' ? document.documentElement.lang : 'en');
  if (current !== 'sw') return title;
  let m = /^New (\d)-star review$/.exec(title);
  if (m) return `Maoni mapya ya nyota ${m[1]}`;
  m = /^New match: (.+)$/.exec(title);
  if (m) return `Inayolingana mpya: ${m[1]}`;
  m = /^Price drop: (.+)$/.exec(title);
  if (m) return `Bei imeshuka: ${m[1]}`;
  return localizeMessage(title, current);
}

/**
 * The text under a notification title, for the buyer-facing alerts whose wording
 * is fixed apart from a car name, a price, a date or a device. Each pattern keeps
 * those parts exactly as the server sent them. A body that matches nothing is
 * returned unchanged (still English), so nothing is ever lost or invented.
 */
const BODY_PATTERNS = [
  [/^Matches your saved search "(.*)" at (.+)\.$/s, (m) => `Inalingana na utafutaji wako uliohifadhiwa "${m[1]}" kwa ${m[2]}.`],
  [/^Now (.+), down (\d+(?:\.\d+)?)% from (.+)\.$/s, (m) => `Sasa ${m[1]}, imeshuka ${m[2]}% kutoka ${m[3]}.`],
  [/^Someone placed a higher bid on "(.*)"\.$/s, (m) => `Mtu ameweka zabuni ya juu zaidi kwenye "${m[1]}".`],
  [/^Your bid won "(.*)"\. The seller will be in touch to complete the sale\.$/s, (m) => `Zabuni yako imeshinda "${m[1]}". Muuzaji atawasiliana nawe kukamilisha mauzo.`],
  [/^(.+) is no longer available\.$/s, (m) => `${m[1]} halipatikani tena.`],
  [/^The seller cancelled viewing (\S+) on (\S+) at (\S+)\.$/, (m) => `Muuzaji ameghairi ziara ${m[1]} ya tarehe ${m[2]} saa ${m[3]}.`],
  [/^The (.+) is now reserved for another buyer\.$/s, (m) => `${m[1]} sasa limehifadhiwa kwa mnunuzi mwingine.`],
  [/^About (.+?): (.*)$/s, (m) => `Kuhusu ${m[1]}: ${m[2]}`],
  [
    /^Your account was signed in from (.+) \(address (.+)\) at (.+), a device we have not seen for you before\.$/s,
    (m) => `Akaunti yako iliingiwa kutoka ${m[1]} (anwani ${m[2]}) saa ${m[3]}, kifaa ambacho hatujakiona kwako hapo awali.`,
  ],
];

export function localizeNotificationBody(body, lang) {
  if (typeof body !== 'string') return body;
  const current = lang || (typeof document !== 'undefined' ? document.documentElement.lang : 'en');
  if (current !== 'sw') return body;
  for (const [re, build] of BODY_PATTERNS) {
    const m = re.exec(body);
    if (m) return build(m);
  }
  return body;
}

// =============================================================
// END OF FILE: frontend/src/i18n/serverMessages.js
// PROJECT: Rotavo Motors
// =============================================================