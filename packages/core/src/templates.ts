export const locales = ['hi', 'en'] as const;
export type Locale = (typeof locales)[number];

// Everything we email is written here. Nothing from the model or the forwarded message goes into
// a parent-facing reply except through a named slot.
const templates = {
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
} satisfies Record<string, Record<Locale, { subject: string; text: string }>>;

export type TemplateName = keyof typeof templates;

export function render(template: TemplateName, locale: Locale) {
  return templates[template][locale];
}
