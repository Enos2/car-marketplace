// =============================================================
// FILE: frontend/src/i18n/sw.pages3.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Kiswahili texts for en.pages3.js (compare vehicles, my offers, my
//   viewings, away notice, page titles, make landing pages, report a
//   listing, finance calculator, compare bar, account page). Keys and
//   {placeholders} must match exactly (`npm run check:i18n`). Wording
//   needs a native speaker's review.
// =============================================================

const swPages3 = {
  // ----- compare -----
  'cmp.loading': 'Inapakia ulinganisho',
  'cmp.choose': 'Chagua magari',
  'cmp.title': 'Linganisha magari',
  'cmp.price': 'Bei',
  'cmp.year': 'Mwaka',
  'cmp.mileage': 'Umbali uliotembea',
  'cmp.condition': 'Hali',
  'cmp.body': 'Aina ya mwili',
  'cmp.fuel': 'Mafuta',
  'cmp.trans': 'Gia',
  'cmp.location': 'Mahali',
  'cmp.seller': 'Muuzaji',
  'cmp.gone1': 'Gari 1 halipatikani tena na halionyeshwi.',
  'cmp.goneN': 'Magari {n} hayapatikani tena na hayaonyeshwi.',
  'cmp.currencies': 'Magari haya yana bei katika sarafu tofauti, kwa hivyo bei ya chini kabisa haijaangaziwa.',
  'cmp.need2': 'Unahitaji angalau magari 2 yanayopatikana ili kulinganisha.',
  'cmp.browse': 'Vinjari magari',
  'cmp.remove': 'Ondoa kwenye orodha',
  'cmp.best': ' (bora zaidi)',

  // ----- my offers -----
  'mo.eyebrow': 'Kununua',
  'mo.title': 'Ofa zangu',
  'mo.sub': 'Wauzaji wana saa 72 kujibu ofa. Toa ofa mpya kutoka kwenye ukurasa wa gari.',
  'mo.agreed': 'Mmekubaliana. Gari limehifadhiwa kwa ajili yako. Mtumie muuzaji ujumbe ili kupanga hatua inayofuata.',
  'mo.withdrawn': 'Ofa imeondolewa.',
  'mo.loading': 'Inapakia',
  'mo.none': 'Bado hujatoa ofa yoyote.',
  'mo.browse': 'Vinjari magari',
  'mo.listing': 'Tangazo',
  'mo.sellerWord': 'Muuzaji',
  'mo.asking': 'Anauza kwa {price}',
  'mo.yourOffer': 'Ofa yako:',
  'mo.counter': 'Ofa mbadala:',
  'mo.agreedAt': 'Mmekubaliana kwa',
  'mo.messageSeller': 'Mtumie muuzaji ujumbe',
  'mo.toArrange': 'ili kupanga malipo na makabidhiano. Usilipe kamwe kabla ya kuona gari na stakabadhi zake.',
  'mo.accept': 'Kubali ofa mbadala',
  'mo.withdraw': 'Ondoa',

  // ----- seller away notice -----
  'sf.away': 'Hayupo hadi {date}. Majibu yanaweza kuchelewa.',

  'detail.pageTitle': '{name} inauzwa Kenya',

  // ----- make landing pages (/cars/:make) -----
  'mk.title': 'Magari ya {make} yanayouzwa Kenya',
  'mk.metaDesc': 'Vinjari magari {n} ya {make} yanayouzwa Kenya kwenye Rotavo Motors. Wauzaji waliothibitishwa, bei za uaminifu.',
  'mk.metaNone': 'Tafuta magari ya {make} yanayouzwa Kenya kwenye Rotavo Motors.',
  'mk.loading': 'Inapakia magari',
  'mk.none': 'Hakuna magari ya {make} yanayouzwa kwa sasa. Rudi tena hivi karibuni au vinjari magari yote.',
  'mk.count1': 'Gari 1 la {make} linauzwa',
  'mk.countN': 'Magari {n} ya {make} yanauzwa',
  'mk.seeAll': 'Tazama magari yote ya {make}',
  'mk.browseAll': 'Vinjari magari yote',

  // ----- report a listing -----
  'rl.back': '← Rudi kwenye tangazo',
  'rl.sentTitle': 'Ripoti imepokelewa',
  'rl.sentText': 'Asante. Timu yetu itakagua tangazo hili. Unaweza kuendelea kuvinjari.',
  'rl.title': 'Ripoti tangazo hili',
  'rl.sub': 'Ripoti ni siri. Ni timu yetu ya usimamizi pekee inayoziona.',
  'rl.reason': 'Sababu',
  'rl.r.fraud': 'Ulaghai au utapeli',
  'rl.r.inaccurate': 'Taarifa zisizo sahihi',
  'rl.r.inappropriate': 'Maudhui yasiyofaa',
  'rl.r.duplicate': 'Tangazo lililorudiwa',
  'rl.r.other': 'Nyingine',
  'rl.details': 'Kuna tatizo gani? (si lazima)',
  'rl.sending': 'Inatuma…',
  'rl.send': 'Tuma ripoti',
  'rl.error': 'Haikuweza kutuma ripoti.',

  // ----- finance calculator -----
  'fc.title': 'Kikokotoo cha mkopo wa gari',
  'fc.sub': 'Kokotoa malipo ya kila mwezi kabla ya kuzungumza na mkopeshaji.',
  'fc.for': 'Kwa ajili ya',
  'fc.price': 'Bei ya gari (KES)',
  'fc.deposit': 'Amana ya awali (KES)',
  'fc.months': 'Muda wa mkopo (miezi)',
  'fc.rate': 'Riba (% kwa mwaka)',
  'fc.rateHint': 'Mwulize mkopeshaji wako riba halisi.',
  'fc.income': 'Mapato ya kila mwezi (si lazima)',
  'fc.incomeHint': 'Hutumika tu kuonyesha sehemu ya mapato inayochukuliwa na malipo. Hakuna kinachohifadhiwa.',
  'fc.calc': 'Kokotoa',
  'fc.calculating': 'Inakokotoa…',
  'fc.monthly': 'Malipo ya kila mwezi',
  'fc.interest': 'Jumla ya riba',
  'fc.total': 'Gharama ya jumla',
  'fc.loanLine': 'Mkopo wa {loan} baada ya amana ya {deposit} ({pct}% ya bei).',
  'fc.incomeShare': 'Malipo ni {pct}% ya mapato yako ya kila mwezi.',
  'fc.compare': 'Linganisha muda wa mkopo',
  'fc.colMonths': 'Miezi',
  'fc.colMonthly': 'Kila mwezi',
  'fc.colInterest': 'Riba',
  'fc.colTotal': 'Jumla',

  // ----- compare bar -----
  'cb.region': 'Ulinganisho wa magari',
  'cb.selected': '{n} kati ya {max} zimechaguliwa kulinganisha',
  'cb.atLeast': ' · chagua angalau 2',
  'cb.clear': 'Futa',
  'cb.compare': 'Linganisha',

  // ----- my data and account -----
  'ac.title': 'Data yangu na akaunti',
  'ac.dlTitle': 'Pakua data yangu',
  'ac.dlText': 'Pata faili lenye wasifu wako, matangazo, maswali, magari uliyohifadhi na shughuli zako. Nywila na siri za usalama hazijumuishwi kamwe.',
  'ac.preparing': 'Inaandaa…',
  'ac.closeTitle': 'Funga akaunti yangu',
  'ac.closeText': 'Hii inafuta taarifa zako binafsi na picha, na haiwezi kutenduliwa. Huwezi kufunga akaunti ukiwa na mnada unaoendelea au ziara ya kutazama iliyohifadhiwa. Rekodi za usalama (zinazojumuisha anwani za IP) huhifadhiwa kwa makusudi. Unataka nakala kwanza? Pakua data yako hapo juu.',
  'ac.password': 'Nywila ya sasa',
  'ac.confirm': 'Andika DELETE ili kuthibitisha',
  'ac.closing': 'Inafunga…',
  'ac.security': 'Mipangilio ya usalama →',

  // ----- my viewings -----
  'mv.title': 'Ziara zangu za kutazama',
  'mv.loading': 'Inapakia…',
  'mv.count1': 'Uhifadhi 1',
  'mv.countN': 'Uhifadhi {n}',
  'mv.none': 'Bado hujahifadhi ziara yoyote ya kutazama gari.',
  'mv.browse': 'Vinjari magari →',
  'mv.vehicle': 'Gari',
  'mv.receipt': 'Tazama risiti →',
  'mv.rate': 'Mpe muuzaji huyu alama ★',
  'mv.st.pending-payment': 'Inasubiri malipo',
  'mv.st.confirmed': 'Imethibitishwa',
  'mv.st.rescheduled': 'Imepangwa upya',
  'mv.st.completed': 'Imekamilika',
  'mv.st.cancelled-by-buyer': 'Imeghairiwa',
  'mv.st.cancelled-by-seller': 'Imeghairiwa na muuzaji',
  'mv.st.cancelled-by-admin': 'Imeghairiwa',
  'mv.st.no-show': 'Hakufika',
  'mv.st.payment-failed': 'Malipo hayakufanikiwa',
  'mv.st.payment-refunded': 'Imerejeshewa pesa',
};

export default swPages3;

// =============================================================
// END OF FILE: frontend/src/i18n/sw.pages3.js
// PROJECT: Rotavo Motors
// =============================================================