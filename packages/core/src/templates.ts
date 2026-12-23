import type { Extraction } from './extraction.ts';

export const locales = ['hi', 'en'] as const;
export type Locale = (typeof locales)[number];

// Everything we email is written here. Nothing from the model or the forwarded message goes into
// an email except the amount and destination a relative has confirmed.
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

type Email = { subject: string; text: string };

const letter: Record<Locale, (name: string, text: string) => string> = {
  en: (name, text) => `Hello ${name},\n\n${text}\n\nAsk Twice`,
  hi: (name, text) => `नमस्ते ${name} जी,\n\n${text}\n\nAsk Twice`,
};

/** A reply to a parent that says the same thing every time. */
export function render(template: TemplateName, locale: Locale, parentName: string): Email {
  const { subject, text } = templates[template][locale];
  return { subject, text: letter[locale](parentName, text) };
}

export type Claim = { amountPaise: number | null; destination: string | null };

export function rupees(paise: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    trailingZeroDisplay: 'stripIfInteger',
  }).format(paise / 100);
}

type Verdict = { relative: string } & Claim;

const verdicts = {
  denied: {
    en: ({ relative }) => ({
      subject: `Don’t pay. ${relative} did not send this`,
      text: `${relative} says they did NOT send this. It looks like a scam. Don’t send money and don’t reply to that number.`,
    }),
    hi: ({ relative }) => ({
      subject: `पैसे मत भेजिए। यह ${relative} ने नहीं भेजा`,
      text: `${relative} ने बताया कि यह संदेश उन्होंने नहीं भेजा। यह धोखाधड़ी लगती है। पैसे न भेजें और उस नंबर को जवाब न दें।`,
    }),
  },
  // Covers what the relative confirmed and nothing else, and never calls the payment safe.
  confirmed: {
    en: ({ relative, amountPaise, destination }) => {
      const amount = amountPaise === null ? '' : ` for ${rupees(amountPaise)}`;
      const to = destination === null ? '' : ` to ${destination}`;
      return {
        subject: `${relative} says they sent this`,
        text:
          amount || to
            ? `${relative} confirmed they sent this, asking${amount}${to}. Before you pay, check that the amount and the address match exactly.`
            : `${relative} confirmed they sent this. Before you pay anything, ask them how much and where to.`,
      };
    },
    hi: ({ relative, amountPaise, destination }) => {
      const claim = [amountPaise === null ? null : rupees(amountPaise), destination]
        .filter((part) => part !== null)
        .join(', ');
      return {
        subject: `${relative} ने बताया कि यह उन्होंने भेजा है`,
        text: claim
          ? `${relative} ने पुष्टि की है कि यह संदेश उन्होंने भेजा है (${claim})। भेजने से पहले रकम और पता ठीक से मिला लें।`
          : `${relative} ने पुष्टि की है कि यह संदेश उन्होंने भेजा है। पैसे भेजने से पहले उनसे पूछ लें कि कितने और कहां भेजने हैं।`,
      };
    },
  },
} satisfies Record<string, Record<Locale, (verdict: Verdict) => Email>>;

/** Tells a parent what their relative answered. */
export function renderVerdict(
  answer: keyof typeof verdicts,
  locale: Locale,
  parentName: string,
  verdict: Verdict,
): Email {
  const { subject, text } = verdicts[answer][locale](verdict);
  return { subject, text: letter[locale](parentName, text) };
}

const asks: Record<Extraction['request_type'], Record<Locale, string>> = {
  money: { en: 'It asks for money.', hi: 'उसमें पैसे मांगे गए हैं।' },
  otp_or_code: { en: 'It asks for a code.', hi: 'उसमें कोड मांगा गया है।' },
  gift_card: { en: 'It asks for gift cards.', hi: 'उसमें गिफ़्ट कार्ड मांगे गए हैं।' },
  click_link: { en: 'It asks them to open a link.', hi: 'उसमें एक लिंक खोलने को कहा गया है।' },
  none: { en: '', hi: '' },
};

/** Asks a relative whether they sent something. The details stay behind the sign-in. */
export function renderCheck(
  locale: Locale,
  relative: string,
  { parent, requestType, url }: { parent: string; requestType: keyof typeof asks; url: string },
): Email {
  const ask = asks[requestType][locale];
  return {
    en: {
      subject: `Did you send this to ${parent}?`,
      text: letter.en(
        relative,
        `${parent} got a message that says it is from you. ${ask}\n\nSee it and answer with your passkey: ${url}\n\nThe link works once and expires in 20 minutes. We never ask you for a code or a payment.`,
      ),
    },
    hi: {
      subject: `क्या यह संदेश ${parent} को आपने भेजा है?`,
      text: letter.hi(
        relative,
        `${parent} को एक संदेश मिला है, जिसमें लिखा है कि वह आपने भेजा है। ${ask}\n\nसंदेश देखें और अपनी पासकी से जवाब दें: ${url}\n\nयह लिंक एक बार चलता है और 20 मिनट में बंद हो जाता है। हम आपसे कभी कोड या पैसे नहीं मांगते।`,
      ),
    },
  }[locale];
}

export type OutboundTemplate = TemplateName | keyof typeof verdicts | 'check';
