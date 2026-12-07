// =============================================================
// FILE: frontend/src/i18n/sw.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Kiswahili text for the site chrome (header, footer, banners) and the home
//   page. Every key must match en.js (run `npm run check:i18n`). {name} marks
//   a value filled in at run time and must be kept as written. Missing keys
//   fall back to English, so a gap is never blank.
//   Please have a Kiswahili speaker review the wording before launch.
// =============================================================

const sw = {
  // ----- language switcher -----
  'lang.label': 'Lugha',
  'lang.en': 'English',
  'lang.sw': 'Kiswahili',

  // ----- header and menus -----
  'nav.skip': 'Ruka hadi maudhui makuu',
  'nav.homeLabel': 'Ukurasa wa mwanzo wa Rotavo Motors',
  'nav.main': 'Menyu kuu',
  'nav.mobile': 'Simu',
  'nav.browse': 'Tazama magari',
  'nav.auctions': 'Minada',
  'nav.saved': 'Yaliyohifadhiwa',
  'nav.viewings': 'Ziara zangu',
  'nav.dashboard': 'Dashibodi',
  'nav.admin': 'Msimamizi',
  'nav.signin': 'Ingia',
  'nav.sell': 'Uza gari',
  'nav.notifications': 'Arifa',
  'nav.notificationsUnread': 'Arifa, {count} hazijasomwa',
  'nav.menuOpen': 'Fungua menyu',
  'nav.menuClose': 'Funga menyu',
  'menu.security': 'Usalama wa akaunti',
  'menu.account': 'Data na akaunti yangu',
  'menu.messages': 'Ujumbe',
  'menu.verification': 'Uthibitisho wa muuzaji',
  'menu.profile': 'Wasifu na ukurasa wa duka',
  'menu.import': 'Leta orodha ya magari (CSV)',
  'menu.offers': 'Ofa zangu',
  'menu.offersReceived': 'Ofa kwa magari yangu',
  'menu.savedSearches': 'Utafutaji uliohifadhiwa',
  'menu.signout': 'Toka',

  // ----- banners -----
  'banner.mfa': 'Wasimamizi wanatakiwa kutumia uthibitisho wa hatua mbili.',
  'banner.mfaCta': 'Uweke sasa',
  'banner.verify': 'Tafadhali thibitisha barua pepe yako ili akaunti yako iwe salama.',
  'banner.verifySent': 'Barua pepe ya uthibitisho imetumwa. Angalia kikasha chako.',
  'banner.verifySending': 'Inatuma…',
  'banner.verifyResend': 'Tuma tena barua pepe',
  'banner.verifyError': 'Imeshindwa kutuma. Jaribu tena baadaye.',
  'common.loading': 'Inapakia…',

  // ----- footer -----
  'footer.blurb': 'Pata gari linalokufaa. Nunua kwa uhakika. Rotavo Motors huunganisha wanunuzi na wauzaji wa kampuni na wa kibinafsi kote Kenya.',
  'footer.browse': 'Tazama',
  'footer.allVehicles': 'Magari yote',
  'footer.liveAuctions': 'Minada ya moja kwa moja',
  'footer.finance': 'Kikokotoo cha mkopo',
  'footer.suvs': 'SUV',
  'footer.sedans': 'Sedani',
  'footer.pickups': 'Pick-up',
  'footer.sell': 'Uza',
  'footer.listVehicle': 'Orodhesha gari',
  'footer.submitAuction': 'Peleka kwenye mnada',
  'footer.sellerDashboard': 'Dashibodi ya muuzaji',
  'footer.sellingGuide': 'Mwongozo wa kuuza',
  'footer.company': 'Kampuni',
  'footer.about': 'Kuhusu Rotavo Motors',
  'footer.help': 'Msaada na usalama',
  'footer.terms': 'Masharti',
  'footer.privacy': 'Faragha',
  'footer.warning': 'Usilipe amana kabla ya kuliona gari na kukagua nyaraka zake.',

  // ----- body types -----
  'body.suv': 'SUV',
  'body.sedan': 'Sedani',
  'body.pickup': 'Pick-up',
  'body.hatchback': 'Hatchback',
  'body.van': 'Van',
  'body.coupe': 'Coupe',

  // ----- home page -----
  'home.title': 'Tafuta gari lako lijalo.',
  'home.lead': 'Nunua kwa uhakika. Linganisha magari kutoka kwa wauzaji wa kampuni na wa kibinafsi kote Kenya, zungumza na muuzaji, na weka ratiba ya kulitazama gari kabla ya kuamua.',
  'home.search': 'Tafuta magari',
  'home.searchWord': 'Chapa, modeli au neno',
  'home.anyBody': 'Aina yoyote ya gari',
  'home.bodyLabel': 'Aina ya gari',
  'home.anyBudget': 'Bajeti yoyote',
  'home.budgetLabel': 'Bajeti',
  'home.budgetUpTo': 'Hadi KES {amount}',
  'home.selling': 'Unauza gari?',
  'home.listIt': 'Liorodheshe kwenye Rotavo Motors',
  'home.trustLabel': 'Kwa nini Rotavo Motors',
  'home.trust1.title': 'Orodha zilizokaguliwa',
  'home.trust1.text': 'Kila tangazo hukaguliwa na timu yetu kabla ya kuchapishwa.',
  'home.trust2.title': 'Weka ratiba ya kutazama',
  'home.trust2.text': 'Chagua wakati unaokufaa wewe na muuzaji. Hakuna kupigiana simu bila mwisho.',
  'home.trust3.title': 'Minada ya moja kwa moja',
  'home.trust3.text': 'Weka zabuni papo hapo ukiona kiwango cha chini na saa ya kuhesabu.',
  'home.trust4.title': 'Ripoti jambo la kutiliwa shaka',
  'home.trust4.text': 'Ripoti tangazo la kutiliwa shaka kwa mbofyo mmoja. Tunachunguza kila ripoti.',
  'home.handpicked': 'Zilizochaguliwa',
  'home.featured': 'Magari maalum',
  'home.bestMatch': 'Zinazokufaa zaidi',
  'home.topPicks': 'Chaguo bora',
  'home.topPicksLead': 'Matangazo kamili na mapya kutoka kwa wauzaji wanaoaminika, ambayo wanunuzi wanayatazama.',
  'home.browseBody': 'Tazama kwa aina ya gari',
  'home.viewAll': 'Tazama yote →',
  'home.justListed': 'Mapya',
  'home.latest': 'Matangazo ya karibuni',
  'home.priceDrops': 'Bei zilizopunguzwa',
  'home.loadError': 'Hatukuweza kupakia magari: {message}',
  'home.empty': 'Bado hakuna magari yaliyochapishwa. Rudi baadaye.',
  'home.sellEyebrow': 'Kwa wauzaji na wafanyabiashara',
  'home.sellTitle': 'Uza na Rotavo Motors',
  'home.sellText': 'Orodhesha gari lako, pokea maswali ya wanunuzi katika kikasha kimoja, weka nyakati zako za kutazama na, ukipenda, fanya mnada.',
  'home.sellCta': 'Fungua akaunti ya muuzaji',
  'home.safeEyebrow': 'Nunua kwa usalama',
  'home.safeTitle': 'Kabla ya kumlipa mtu yeyote',
  'home.safe1': 'Liangalie gari ana kwa ana na ulinganishe kadi ya gari (logbook) na kitambulisho cha muuzaji.',
  'home.safe2': 'Usimtumie amana mtu ambaye hujakutana naye.',
  'home.safe3': 'Endelea na mazungumzo ndani ya Rotavo Motors ili kuwe na kumbukumbu.',
  'home.safe4': 'Ripoti matangazo yanayoonekana kuwa mazuri kupita kiasi.',
  'home.safeCta': 'Soma mwongozo wa usalama',
};

export default sw;

// =============================================================
// END OF FILE: frontend/src/i18n/sw.js
// PROJECT: Rotavo Motors
// =============================================================
