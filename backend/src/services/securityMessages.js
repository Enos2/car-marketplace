// =============================================================
// FILE: backend/src/services/securityMessages.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The words of security alerts in English and Kiswahili, kept in one
//   place so a translator can review them together. Each message is a
//   function of its details; nothing here reads a database.
//
//   Messages here: new device sign-in, replayed sign-in token, password
//   changed or reset, two-factor on or off, backup codes, lockout, data
//   export, account closed, suspension and reactivation, and the emails
//   that carry a link (confirm your email, reset your password, confirm a
//   new email address), and the alerts about an email address change.
//   The English text is the text the site has always sent.
//
//   The Kiswahili needs review by a native speaker before it is relied on.
// =============================================================

'use strict';

const { normaliseLanguage } = require('./languagePrefs');

const MESSAGES = {
  en: {
    subject: (appName) => `${appName} security alert`,
    newDevice: {
      heading: 'New sign-in to your account',
      detail: ({ device, address, when }) =>
        `Your account was signed in from ${device} (address ${address}) at ${when}, a device we have not seen for you before.`,
      advice:
        'If this was you, no action is needed. If it was not, reset your password immediately, then use "Sign out everywhere" in your account security settings.',
    },
    reuse: {
      heading: 'A sign-in on your account was ended for safety',
      detail: ({ device, address, when }) =>
        `An old sign-in token for your account was used again from ${device} (address ${address}) at ${when}. That can mean a copy of it was stolen, so that device was signed out.`,
      advice:
        'If you did not expect this, change your password now, then use "Sign out everywhere" in your account security settings.',
    },
    generalAdvice:
      'If this was you, no action is needed. If it was not, reset your password immediately and contact support.',
    alerts: {
      lockout: {
        heading: 'Your account was temporarily locked',
        detail: () => 'There were 5 wrong password or code attempts, so sign-in is paused for 15 minutes.',
      },
      backupCodeUsed: {
        heading: 'A backup code was used to sign in',
        detail: ({ remaining }) => `Backup codes remaining: ${remaining}.`,
      },
      passwordChanged: {
        heading: 'Your password was changed',
        detail: () => 'Your password was just changed and other devices were signed out.',
      },
      passwordReset: {
        heading: 'Your password was reset',
        detail: () => 'Your password was reset using an emailed link and all devices were signed out.',
      },
      mfaOn: {
        heading: 'Two-factor authentication was turned on',
        detail: () => 'Your account now requires a code from your authenticator app at sign-in.',
      },
      mfaOff: {
        heading: 'Two-factor authentication was turned off',
        detail: () => 'Your account no longer requires an authenticator code at sign-in.',
      },
      codesReplaced: {
        heading: 'Your backup codes were replaced',
        detail: () => 'New two-factor backup codes were generated. The old ones no longer work.',
      },
      emailChangeRequested: {
        heading: 'A change of your email address was requested',
        detail: ({ maskedEmail }) =>
          `Someone asked to change the email address of your account to ${maskedEmail}. Nothing changes until the link sent to that address is opened.`,
      },
      emailChanged: {
        heading: 'Your email address was changed',
        detail: ({ maskedEmail }) =>
          `The email address of your account was changed to ${maskedEmail}. You were signed out on all devices, and this address will no longer receive messages about the account.`,
      },
    },
    account: {
      exported: {
        heading: 'Your data was downloaded',
        detail: ({ appName, when }) => `A copy of the data held in your ${appName} account was downloaded at ${when}.`,
        advice: () =>
          'If this was you, no action is needed. If it was not, reset your password immediately, then use "Sign out everywhere" in your account security settings.',
      },
      closed: {
        heading: 'Your account was closed',
        detail: ({ appName, when }) =>
          `Your ${appName} account was closed and your personal data erased at ${when}. It can never be signed in to again.`,
        advice: ({ support }) =>
          `If you did not do this, ${support} right away. This is the only message we will send to this address about it.`,
      },
    },
    notice: {
      subject: (appName) => `${appName} account notice`,
      suspended: {
        heading: 'Your account was suspended',
        paragraphs: ({ appName, support }) => [
          `Our team suspended your ${appName} account, so you cannot sign in for now.`,
          `If you think this is a mistake, ${support} and we will look at it.`,
        ],
      },
      reactivated: {
        heading: 'Your account is active again',
        paragraphs: ({ appName }) => [
          `Your ${appName} account was switched back on. You can sign in again.`,
          'If you did not expect this, change your password after signing in.',
        ],
      },
    },
    links: {
      verify: {
        subject: ({ appName }) => `Verify your email for ${appName}`,
        heading: 'Confirm your email address',
        paragraphs: ({ appName, name }) => [
          `Hi ${name}, welcome to ${appName}.`,
          'Please confirm your email address so we can keep your account secure.',
        ],
        ctaLabel: 'Verify email',
        footnote: 'This link expires in 24 hours. If you did not create this account, you can ignore this email.',
      },
      reset: {
        subject: ({ appName }) => `Reset your ${appName} password`,
        heading: 'Reset your password',
        paragraphs: ({ appName }) => [
          `We received a request to reset the password for your ${appName} account.`,
          'This link works once and expires in 30 minutes.',
        ],
        ctaLabel: 'Choose a new password',
        footnote: 'If you did not ask for this, ignore this email. Your password has not changed.',
      },
      emailChange: {
        subject: ({ appName }) => `Confirm your new ${appName} email address`,
        heading: 'Confirm your new email address',
        paragraphs: ({ appName }) => [
          `We received a request to use this email address for your ${appName} account.`,
          'This link works once and expires in 60 minutes. When you open it, you will be signed out everywhere and can sign in with this address.',
        ],
        ctaLabel: 'Confirm new email address',
        footnote: 'If you did not ask for this, ignore this email. Nothing will change.',
      },
    },
  },
  sw: {
    subject: (appName) => `Tahadhari ya usalama ya ${appName}`,
    newDevice: {
      heading: 'Umeingia kwenye akaunti yako kwa kifaa kipya',
      detail: ({ device, address, when }) =>
        `Akaunti yako imeingiwa kutoka ${device} (anwani ${address}) saa ${when}, kifaa ambacho hatujawahi kukiona kwenye akaunti yako.`,
      advice:
        'Kama ulikuwa wewe, hakuna hatua inayohitajika. Kama haukuwa wewe, badilisha nenosiri lako mara moja, kisha tumia "Toka kila mahali" kwenye mipangilio ya usalama ya akaunti yako.',
    },
    reuse: {
      heading: 'Kikao kimoja kwenye akaunti yako kimekatishwa kwa usalama',
      detail: ({ device, address, when }) =>
        `Tokeni ya zamani ya kuingia kwenye akaunti yako imetumika tena kutoka ${device} (anwani ${address}) saa ${when}. Hilo linaweza kumaanisha nakala yake iliibwa, kwa hiyo kifaa hicho kimetolewa.`,
      advice:
        'Kama hukutarajia hili, badilisha nenosiri lako sasa, kisha tumia "Toka kila mahali" kwenye mipangilio ya usalama ya akaunti yako.',
    },
    generalAdvice:
      'Kama ulikuwa wewe, hakuna hatua inayohitajika. Kama haukuwa wewe, badilisha nenosiri lako mara moja na uwasiliane na msaada.',
    alerts: {
      lockout: {
        heading: 'Akaunti yako imefungwa kwa muda',
        detail: () => 'Majaribio 5 yasiyo sahihi ya nenosiri au msimbo yamefanyika, kwa hiyo kuingia kumesitishwa kwa dakika 15.',
      },
      backupCodeUsed: {
        heading: 'Msimbo wa akiba umetumika kuingia',
        detail: ({ remaining }) => `Misimbo ya akiba iliyobaki: ${remaining}.`,
      },
      passwordChanged: {
        heading: 'Nenosiri lako limebadilishwa',
        detail: () => 'Nenosiri lako limebadilishwa sasa hivi na vifaa vingine vimetolewa.',
      },
      passwordReset: {
        heading: 'Nenosiri lako limewekwa upya',
        detail: () => 'Nenosiri lako liliwekwa upya kwa kiungo kilichotumwa kwa barua pepe na vifaa vyote vimetolewa.',
      },
      mfaOn: {
        heading: 'Uthibitishaji wa hatua mbili umewashwa',
        detail: () => 'Akaunti yako sasa inahitaji msimbo kutoka kwenye programu yako ya uthibitishaji unapoingia.',
      },
      mfaOff: {
        heading: 'Uthibitishaji wa hatua mbili umezimwa',
        detail: () => 'Akaunti yako haihitaji tena msimbo wa uthibitishaji unapoingia.',
      },
      codesReplaced: {
        heading: 'Misimbo yako ya akiba imebadilishwa',
        detail: () => 'Misimbo mipya ya akiba ya hatua mbili imetengenezwa. Ile ya zamani haifanyi kazi tena.',
      },
      emailChangeRequested: {
        heading: 'Ombi la kubadilisha barua pepe ya akaunti yako limetolewa',
        detail: ({ maskedEmail }) =>
          `Mtu ameomba kubadilisha barua pepe ya akaunti yako kuwa ${maskedEmail}. Hakuna kitakachobadilika mpaka kiungo kilichotumwa kwa anwani hiyo kifunguliwe.`,
      },
      emailChanged: {
        heading: 'Barua pepe ya akaunti yako imebadilishwa',
        detail: ({ maskedEmail }) =>
          `Barua pepe ya akaunti yako imebadilishwa kuwa ${maskedEmail}. Umetolewa kwenye vifaa vyote, na anwani hii haitapokea tena ujumbe kuhusu akaunti.`,
      },
    },
    account: {
      exported: {
        heading: 'Data yako imepakuliwa',
        detail: ({ appName, when }) => `Nakala ya data iliyo kwenye akaunti yako ya ${appName} ilipakuliwa saa ${when}.`,
        advice: () =>
          'Kama ulikuwa wewe, hakuna hatua inayohitajika. Kama haukuwa wewe, badilisha nenosiri lako mara moja, kisha tumia "Toka kila mahali" kwenye mipangilio ya usalama ya akaunti yako.',
      },
      closed: {
        heading: 'Akaunti yako imefungwa',
        detail: ({ appName, when }) =>
          `Akaunti yako ya ${appName} imefungwa na data zako binafsi zimefutwa saa ${when}. Haiwezi kuingiwa tena kamwe.`,
        advice: ({ support }) =>
          `Kama hukufanya hivi, ${support} mara moja. Huu ndio ujumbe pekee tutakaotuma kwa anwani hii kuhusu jambo hili.`,
      },
    },
    notice: {
      subject: (appName) => `Taarifa kuhusu akaunti yako ya ${appName}`,
      suspended: {
        heading: 'Akaunti yako imesimamishwa',
        paragraphs: ({ appName, support }) => [
          `Timu yetu imesimamisha akaunti yako ya ${appName}, kwa hiyo huwezi kuingia kwa sasa.`,
          `Kama unadhani ni kosa, ${support} nasi tutalichunguza.`,
        ],
      },
      reactivated: {
        heading: 'Akaunti yako imerudi kuwa hai',
        paragraphs: ({ appName }) => [
          `Akaunti yako ya ${appName} imewashwa tena. Unaweza kuingia tena.`,
          'Kama hukutarajia hili, badilisha nenosiri lako baada ya kuingia.',
        ],
      },
    },
    links: {
      verify: {
        subject: ({ appName }) => `Thibitisha barua pepe yako ya ${appName}`,
        heading: 'Thibitisha anwani yako ya barua pepe',
        paragraphs: ({ appName, name }) => [
          `Habari ${name}, karibu ${appName}.`,
          'Tafadhali thibitisha anwani yako ya barua pepe ili tuweze kulinda akaunti yako.',
        ],
        ctaLabel: 'Thibitisha barua pepe',
        footnote: 'Kiungo hiki kinaisha muda baada ya saa 24. Kama hukufungua akaunti hii, unaweza kupuuza barua pepe hii.',
      },
      reset: {
        subject: ({ appName }) => `Weka upya nenosiri lako la ${appName}`,
        heading: 'Weka upya nenosiri lako',
        paragraphs: ({ appName }) => [
          `Tumepokea ombi la kuweka upya nenosiri la akaunti yako ya ${appName}.`,
          'Kiungo hiki kinafanya kazi mara moja tu na kinaisha muda baada ya dakika 30.',
        ],
        ctaLabel: 'Chagua nenosiri jipya',
        footnote: 'Kama hukuomba hili, puuza barua pepe hii. Nenosiri lako halijabadilika.',
      },
      emailChange: {
        subject: ({ appName }) => `Thibitisha barua pepe yako mpya ya ${appName}`,
        heading: 'Thibitisha anwani yako mpya ya barua pepe',
        paragraphs: ({ appName }) => [
          `Tumepokea ombi la kutumia anwani hii ya barua pepe kwa akaunti yako ya ${appName}.`,
          'Kiungo hiki kinafanya kazi mara moja tu na kinaisha muda baada ya dakika 60. Ukikifungua, utatolewa kila mahali na unaweza kuingia kwa anwani hii.',
        ],
        ctaLabel: 'Thibitisha barua pepe mpya',
        footnote: 'Kama hukuomba hili, puuza barua pepe hii. Hakuna kitakachobadilika.',
      },
    },
  },
};

/** The message set for a language (unknown values give English). */
function messagesFor(language) {
  return MESSAGES[normaliseLanguage(language)];
}

module.exports = { messagesFor, MESSAGES };

// =============================================================
// END OF FILE: backend/src/services/securityMessages.js
// PROJECT: Rotavo Motors
// =============================================================