import type { Locale } from '@ask-twice/core';

const en = {
  title: 'Send us a message to check',
  intro:
    'Is someone asking you for money or a code? Don’t pay yet. Send us their message, and we’ll ask the real person.',
  choose: 'Choose screenshots',
  chosen: 'Choose different ones',
  paste: 'Or paste the message here',
  deletion: 'We delete the message and your screenshots after 7 days.',
  send: 'Send it to us',
  sending: 'Sending…',
  sent: 'Messages you’ve sent us',
  another: 'Send another message',
  updates: 'This page changes by itself when we know more. We’ll email you too.',
  signOut: 'Sign out',
  problems: {
    empty: 'Choose a screenshot or paste the message first.',
    too_much: 'That’s too much at once. Send up to 5 screenshots.',
    not_a_picture: 'We couldn’t open that picture. Take a screenshot of the message and send that.',
    too_often:
      'You’ve sent us 20 messages today and we can’t check more. Call your family before you pay anyone.',
  },
  spokenTo: (guardian: string) => ({
    subject: `You’ve talked to ${guardian} about this`,
    text: `If you get another message like it, call ${guardian} again before you pay.`,
  }),
};

const hi: typeof en = {
  title: 'जांच के लिए संदेश भेजिए',
  intro: 'क्या कोई आपसे पैसे या कोड मांग रहा है? अभी पैसे मत भेजिए। उनका संदेश हमें भेजिए, हम असली व्यक्ति से पूछेंगे।',
  choose: 'स्क्रीनशॉट चुनिए',
  chosen: 'दूसरे स्क्रीनशॉट चुनिए',
  paste: 'या संदेश यहां पेस्ट कीजिए',
  deletion: '7 दिन बाद हम संदेश और स्क्रीनशॉट मिटा देते हैं।',
  send: 'हमें भेजिए',
  sending: 'भेज रहे हैं…',
  sent: 'आपके भेजे हुए संदेश',
  another: 'एक और संदेश भेजिए',
  updates: 'जैसे ही कुछ पता चलेगा, वह इसी पेज पर दिखेगा। हम आपको ईमेल भी करेंगे।',
  signOut: 'साइन आउट',
  problems: {
    empty: 'पहले स्क्रीनशॉट चुनिए या संदेश पेस्ट कीजिए।',
    too_much: 'एक बार में इतना नहीं भेज सकते। 5 तक स्क्रीनशॉट भेजिए।',
    not_a_picture: 'यह फ़ोटो नहीं खुली। संदेश का स्क्रीनशॉट लेकर भेजिए।',
    too_often:
      'आज आप 20 संदेश भेज चुके हैं, इससे ज़्यादा की जांच हम नहीं कर सकते। किसी को भी पैसे भेजने से पहले परिवार को फ़ोन कीजिए।',
  },
  spokenTo: (guardian) => ({
    subject: `इस बारे में ${guardian} से आपकी बात हो चुकी है`,
    text: `ऐसा कोई और संदेश आए, तो पैसे भेजने से पहले ${guardian} को फिर से फ़ोन कीजिए।`,
  }),
};

export const pageText: Record<Locale, typeof en> = { en, hi };
