export const locales = ['hi', 'en'] as const;
export type Locale = (typeof locales)[number];

// Everything we email is written here. Nothing from the model or the forwarded message goes into
// a parent-facing reply except through a named slot.
export const templates = {
  // Sent before the message has been read, so it can't name a relative yet.
  pause: {
    en: {
      subject: 'Don’t pay yet, we’re checking',
      text: 'Don’t send money or share any code yet. We’re checking with your family whether this message is really from them. You’ll hear back within 20 minutes.',
    },
    hi: {
      subject: 'अभी पैसे मत भेजिए, हम पता कर रहे हैं',
      text: 'अभी पैसे मत भेजिए और कोई कोड मत बताइए। हम आपके परिवार से पूछ रहे हैं कि यह संदेश सच में उन्होंने भेजा है या नहीं। 20 मिनट के अंदर आपको जवाब मिलेगा।',
    },
  },
  nothing_asked: {
    en: {
      subject: 'Nothing to pay in this message',
      text: 'This message doesn’t ask for money or a code. If someone asks later, forward that too.',
    },
    hi: {
      subject: 'इस संदेश में पैसे नहीं मांगे गए हैं',
      text: 'इस संदेश में पैसे या कोड नहीं मांगे गए हैं। अगर बाद में कोई मांगे, तो वह संदेश भी हमें भेजें।',
    },
  },
  resend: {
    en: {
      subject: 'We couldn’t read this message',
      text: 'We couldn’t read this, so please don’t send any money yet. Send a clearer screenshot, or copy the text of the message.',
    },
    hi: {
      subject: 'हम यह संदेश पढ़ नहीं पाए',
      text: 'हम इसे पढ़ नहीं पाए, इसलिए अभी पैसे मत भेजिए। कृपया साफ़ स्क्रीनशॉट भेजें या संदेश का टेक्स्ट कॉपी करके भेजें।',
    },
  },
} satisfies Record<string, Record<Locale, { subject: string; text: string }>>;

export type TemplateName = keyof typeof templates;

const greeting: Record<Locale, (name: string) => string> = {
  en: (name) => `Hello ${name},`,
  hi: (name) => `नमस्ते ${name} जी,`,
};

/** The email for a parent. A bare line about money, with no greeting or name, reads like fraud to spam filters. */
export function render(template: TemplateName, locale: Locale, parentName: string) {
  const { subject, text } = templates[template][locale];
  return { subject, text: `${greeting[locale](parentName)}\n\n${text}\n\nAsk Twice` };
}
