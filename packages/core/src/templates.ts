import type { Extraction } from './extraction.ts';
import { showMoney } from './money.ts';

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

/** How an email starts and ends. Replies to a parent come without it, because our pages show them too. */
export const letter: Record<Locale, (name: string, text: string) => string> = {
  en: (name, text) => `Hello ${name},\n\n${text}\n\nAsk Twice`,
  hi: (name, text) => `नमस्ते ${name} जी,\n\n${text}\n\nAsk Twice`,
};

export type Claim = {
  amount: number | null;
  currency: string | null;
  destination: string | null;
};

/** `relative` answered. `claimed` is who the message says it's from, usually the same person. */
type Verdict = { relative: string; claimed: string } & Claim;

const verdicts = {
  denied: {
    en: ({ relative, claimed }) => ({
      subject: `Don’t pay. ${claimed} did not send this`,
      text: `${relative} says ${relative === claimed ? 'they' : claimed} did NOT send this. It looks like a scam. Don’t send money and don’t reply to that number.`,
    }),
    hi: ({ relative, claimed }) => ({
      subject: `पैसे मत भेजिए। यह ${claimed} ने नहीं भेजा`,
      text: `${relative} ने बताया कि यह संदेश ${relative === claimed ? 'उन्होंने' : `${claimed} ने`} नहीं भेजा। यह धोखाधड़ी लगती है। पैसे न भेजें और उस नंबर को जवाब न दें।`,
    }),
  },
  // Covers what the relative confirmed and nothing else, and never calls the payment safe.
  confirmed: {
    en: ({ relative, amount, currency, destination }) => {
      const sum = amount === null ? null : showMoney({ amount, currency });
      const text = (what: string, before: string) =>
        `${relative} confirmed they sent this${what}. Before you pay${before}.`;
      return {
        subject: `${relative} says they sent this`,
        text:
          sum && destination
            ? text(
                `, asking for ${sum} to ${destination}`,
                ', check that the amount and the address match exactly',
              )
            : sum
              ? text(`, asking for ${sum}`, ', check the amount and ask them where to send it')
              : destination
                ? text(`, with the address ${destination}`, ' anything, ask them how much')
                : text('', ' anything, ask them how much and where to'),
      };
    },
    hi: ({ relative, amount, currency, destination }) => {
      const sum = amount === null ? null : showMoney({ amount, currency });
      const claim = [sum, destination].filter((part) => part !== null).join(', ');
      const before =
        sum && destination
          ? 'भेजने से पहले रकम और पता ठीक से मिला लें।'
          : sum
            ? 'भेजने से पहले रकम मिला लें और उनसे पूछ लें कि पैसे कहां भेजने हैं।'
            : destination
              ? 'पैसे भेजने से पहले उनसे पूछ लें कि कितने भेजने हैं।'
              : 'पैसे भेजने से पहले उनसे पूछ लें कि कितने और कहां भेजने हैं।';
      return {
        subject: `${relative} ने बताया कि यह उन्होंने भेजा है`,
        text: `${relative} ने पुष्टि की है कि यह संदेश उन्होंने भेजा है${claim && ` (${claim})`}। ${before}`,
      };
    },
  },
} satisfies Record<string, Record<Locale, (verdict: Verdict) => Email>>;

const unverified = {
  en: (claimed) => ({
    subject: 'Don’t pay. We couldn’t confirm this',
    text: `We couldn’t confirm this message with ${claimed ?? 'your family'}. Don’t send money until you have spoken to ${claimed ?? 'them'} on the number you’ve always used. If your family has a code word, ask the caller for it.`,
  }),
  hi: (claimed) => ({
    subject: 'पैसे मत भेजिए। पुष्टि नहीं हो पाई',
    text: `हम ${claimed ?? 'आपके परिवार'} से इस संदेश की पुष्टि नहीं कर पाए। जब तक आप ${claimed ?? 'परिवार'} से उनके पुराने नंबर पर बात न कर लें, तब तक पैसे न भेजें। अगर आपके परिवार का कोई कोड वर्ड है, तो फ़ोन करने वाले से वह पूछें।`,
  }),
} satisfies Record<Locale, (claimed: string | null) => Email>;

const scam = {
  en: (guardian) => ({
    subject: 'Don’t pay. This is a scam',
    text: `${guardian} looked at the message you sent us and says it’s a scam. Don’t send money and don’t reply to that number.`,
  }),
  hi: (guardian) => ({
    subject: 'पैसे मत भेजिए। यह धोखाधड़ी है',
    text: `${guardian} ने आपका भेजा हुआ संदेश देखा और बताया कि यह धोखाधड़ी है। पैसे न भेजें और उस नंबर को जवाब न दें।`,
  }),
} satisfies Record<Locale, (guardian: string) => Email>;

export type ReplyTemplate = TemplateName | keyof typeof verdicts | 'unverified' | 'scam';

type Outcome = Claim & {
  /** Who the message says it's from. Null when we never knew whom to ask. */
  claimed: string | null;
  /** The relative who answered, or the guardian who called it a scam. */
  by: string | null;
};

/** What a parent is told about a message they sent us. */
export function renderReply(
  template: ReplyTemplate,
  locale: Locale,
  { claimed, by, ...claim }: Outcome,
): Email {
  switch (template) {
    case 'confirmed':
    case 'denied':
      if (!by || !claimed) throw new Error(`nobody answered, so there is no "${template}" reply`);
      return verdicts[template][locale]({ relative: by, claimed, ...claim });
    case 'unverified':
      return unverified[locale](claimed);
    case 'scam':
      if (!by) throw new Error('a "scam" reply has to name a guardian');
      return scam[locale](by);
    default:
      return templates[template][locale];
  }
}

/** Sent once a day at most, to a parent whose messages we have stopped checking. */
export const renderLimit = (locale: Locale, name: string, limit: number): Email =>
  ({
    en: {
      subject: 'Don’t pay anyone yet. Call your family',
      text: letter.en(
        name,
        `You’ve sent us ${limit} messages today, and we can’t check more until tomorrow. Call your family before you pay anyone.`,
      ),
    },
    hi: {
      subject: 'अभी किसी को पैसे मत भेजिए। परिवार को फ़ोन कीजिए',
      text: letter.hi(
        name,
        `आज आप ${limit} संदेश भेज चुके हैं। अब कल तक हम और संदेशों की जांच नहीं कर सकते। किसी को भी पैसे भेजने से पहले परिवार को फ़ोन कीजिए।`,
      ),
    },
  })[locale];

/** Asks a guardian to step in when there is no relative we can safely ask. */
export function renderReview(
  locale: Locale,
  guardian: string,
  { parent, url }: { parent: string; url: string },
): Email {
  return {
    en: {
      subject: `Please call ${parent} now`,
      text: letter.en(
        guardian,
        `${parent} forwarded a message that we couldn’t check with one of your contacts. We’ve told them not to pay yet.\n\nPlease call ${parent} and look at it together: ${url}`,
      ),
    },
    hi: {
      subject: `कृपया ${parent} को अभी फ़ोन करें`,
      text: letter.hi(
        guardian,
        `${parent} ने एक संदेश भेजा है, जिसकी जांच हम आपके किसी संपर्क से नहीं कर पाए। हमने उनसे अभी पैसे न भेजने को कहा है।\n\nकृपया ${parent} को फ़ोन करें और संदेश साथ में देखें: ${url}`,
      ),
    },
  }[locale];
}

const asks: Record<Extraction['request_type'], Record<Locale, string>> = {
  money: { en: 'It asks for money.', hi: 'उसमें पैसे मांगे गए हैं।' },
  otp_or_code: { en: 'It asks for a code.', hi: 'उसमें कोड मांगा गया है।' },
  gift_card: { en: 'It asks for gift cards.', hi: 'उसमें गिफ़्ट कार्ड मांगे गए हैं।' },
  click_link: { en: 'It asks them to open a link.', hi: 'उसमें एक लिंक खोलने को कहा गया है।' },
  none: { en: '', hi: '' },
};

type Check = {
  parent: string;
  /** Who the message says it's from, when that isn't the person we're writing to. */
  claimed: string | null;
  requestType: keyof typeof asks;
  url: string;
};

/** Asks a relative about a message. The details stay behind the sign-in. */
export function renderCheck(
  locale: Locale,
  relative: string,
  { parent, claimed, requestType, url }: Check,
): Email {
  const ask = asks[requestType][locale];
  return {
    en: {
      subject: `Did ${claimed ?? 'you'} send this to ${parent}?`,
      text: letter.en(
        relative,
        `${parent} got a message that says it is from ${claimed ?? 'you'}. ${ask}${claimed ? ` We haven’t been able to confirm it with ${claimed}.` : ''}\n\nSee it and answer with your passkey: ${url}\n\nThe link works once and expires in 20 minutes. We never ask you for a code or a payment.`,
      ),
    },
    hi: {
      subject: `क्या यह संदेश ${parent} को ${claimed ? `${claimed} ने` : 'आपने'} भेजा है?`,
      text: letter.hi(
        relative,
        `${parent} को एक संदेश मिला है, जिसमें लिखा है कि वह ${claimed ? `${claimed} ने` : 'आपने'} भेजा है। ${ask}${claimed ? ` हम ${claimed} से इसकी पुष्टि नहीं कर पाए हैं।` : ''}\n\nसंदेश देखें और अपनी पासकी से जवाब दें: ${url}\n\nयह लिंक एक बार चलता है और 20 मिनट में बंद हो जाता है। हम आपसे कभी कोड या पैसे नहीं मांगते।`,
      ),
    },
  }[locale];
}

export type Role = 'guardian' | 'parent' | 'contact';

type Invite = {
  role: Role;
  guardian: string;
  /** The parents in the family, for people who are asked to help them. */
  parents: string[];
  inboxAddress: string;
  url: string;
};

const listOf = (locale: Locale, names: string[]) =>
  new Intl.ListFormat(locale, { type: 'conjunction' }).format(names);

/** Asks someone to join a family. For parents it is also the test that our emails reach them. */
export function renderInvite(
  locale: Locale,
  name: string,
  { role, guardian, parents, inboxAddress, url }: Invite,
): Email {
  const family =
    parents.length > 0 ? listOf(locale, parents) : { en: 'your family', hi: 'आपके परिवार' }[locale];
  const { subject, text } = {
    en: {
      parent: {
        subject: 'Before you send money, forward the message here',
        text: `${guardian} set up Ask Twice for you. When a message asks for money or a code, forward it to ${inboxAddress} before you do anything, even if it looks like it’s from family. We ask the real person and tell you what they say.\n\nPlease open this link, so we know our emails reach you: ${url}\n\nIf this email was in your spam folder, mark it “Not spam”.`,
      },
      contact: {
        subject: `${guardian} wants your help protecting ${family} from scams`,
        text: `Scammers pretend to be family and ask parents for money. If a message like that reaches ${family} with your name on it, we’ll email you to ask if you really sent it.\n\nJoin and make your passkey: ${url}\n\nThe link works for 7 days. If you don’t know ${guardian}, ignore this email.`,
      },
      guardian: {
        subject: `${guardian} asked you to look after Ask Twice with them`,
        text: `Ask Twice checks messages that ask ${family} for money. As a guardian you can change who is in the family, and we ask you to call when we can’t check a message ourselves.\n\nJoin and make your passkey: ${url}\n\nThe link works for 7 days. If you don’t know ${guardian}, ignore this email.`,
      },
    },
    hi: {
      parent: {
        subject: 'पैसे भेजने से पहले संदेश यहां भेजें',
        text: `${guardian} ने आपके लिए Ask Twice शुरू किया है। जब किसी संदेश में पैसे या कोड मांगा जाए, तो कुछ भी करने से पहले उसे ${inboxAddress} पर फ़ॉरवर्ड करें, चाहे वह परिवार का ही लगे। हम असली व्यक्ति से पूछकर आपको बताएंगे।\n\nकृपया यह लिंक खोलें, ताकि हमें पता चले कि हमारे ईमेल आप तक पहुंचते हैं: ${url}\n\nअगर यह ईमेल स्पैम में मिला हो, तो उसे “स्पैम नहीं है” चुनें।`,
      },
      contact: {
        subject: `${family} को धोखाधड़ी से बचाने में ${guardian} को आपकी मदद चाहिए`,
        text: `धोखेबाज़ परिवार का सदस्य बनकर माता-पिता से पैसे मांगते हैं। अगर ${family} को आपके नाम से ऐसा संदेश मिले, तो हम आपसे ईमेल पर पूछेंगे कि क्या वह सच में आपने भेजा है।\n\nजुड़ें और अपनी पासकी बनाएं: ${url}\n\nयह लिंक 7 दिन तक चलेगा। अगर आप ${guardian} को नहीं जानते, तो इस ईमेल पर ध्यान न दें।`,
      },
      guardian: {
        subject: `${guardian} के साथ मिलकर Ask Twice संभालें`,
        text: `जब कोई संदेश ${family} से पैसे मांगता है, तो Ask Twice उसकी जांच करता है। आप तय कर सकेंगे कि परिवार में कौन-कौन है, और जब हम खुद जांच न कर पाएं तो हम आपसे फ़ोन करने को कहेंगे।\n\nजुड़ें और अपनी पासकी बनाएं: ${url}\n\nयह लिंक 7 दिन तक चलेगा। अगर आप ${guardian} को नहीं जानते, तो इस ईमेल पर ध्यान न दें।`,
      },
    },
  }[locale][role];
  return { subject, text: letter[locale](name, text) };
}

type Change = {
  what: 'member_added' | 'member_removed' | 'member_joined';
  /** The guardian who made the change. */
  by: string;
  member: { name: string; email: string; role: Role };
};

const roleNames: Record<Locale, Record<Role, string>> = {
  en: {
    guardian: 'a guardian',
    parent: 'someone whose messages we check',
    contact: 'a trusted contact',
  },
  hi: {
    guardian: 'गार्जियन',
    parent: 'जिनके संदेश हम जांचते हैं',
    contact: 'भरोसेमंद संपर्क',
  },
};

/** Tells the family who was added, removed or joined, so nobody can do it quietly. */
export function renderChange(locale: Locale, name: string, { what, by, member }: Change): Email {
  const who = `${member.name} (${member.email})`;
  const as = roleNames[locale][member.role];
  const { subject, text } = {
    en: {
      member_added: {
        subject: `${member.name} was added to your family on Ask Twice`,
        text: `${by} added ${who} as ${as}. If you didn’t expect this, call ${by} now.`,
      },
      member_removed: {
        subject: `${member.name} was removed from your family on Ask Twice`,
        text: `${by} removed ${who}, who was ${as}. If you didn’t expect this, call ${by} now.`,
      },
      member_joined: {
        subject: `${member.name} joined your family on Ask Twice`,
        text: `${who} joined as ${as} and set up a passkey. Please call ${member.name} to make sure it was really them. If it wasn’t, remove them.`,
      },
    },
    hi: {
      member_added: {
        subject: `Ask Twice पर आपके परिवार में ${member.name} को जोड़ा गया`,
        text: `${by} ने ${who} को जोड़ा है (${as})। अगर आपको इसकी उम्मीद नहीं थी, तो अभी ${by} को फ़ोन करें।`,
      },
      member_removed: {
        subject: `Ask Twice पर आपके परिवार से ${member.name} को हटाया गया`,
        text: `${by} ने ${who} को हटा दिया है (${as})। अगर आपको इसकी उम्मीद नहीं थी, तो अभी ${by} को फ़ोन करें।`,
      },
      member_joined: {
        subject: `${member.name} अब Ask Twice पर आपके परिवार में हैं`,
        text: `${who} अब आपके परिवार में हैं (${as}) और उनकी पासकी बन गई है। कृपया ${member.name} को फ़ोन करके पक्का करें कि यह सच में उन्होंने ही किया है। अगर नहीं, तो उन्हें हटा दें।`,
      },
    },
  }[locale][what];
  return { subject, text: letter[locale](name, text) };
}

/** Sent when a guardian deletes the family, above all so that parents stop relying on us. */
export function renderFarewell(
  locale: Locale,
  name: string,
  { by, inboxAddress }: { by: string; inboxAddress: string },
): Email {
  return {
    en: {
      subject: `${by} has turned off Ask Twice for your family`,
      text: letter.en(
        name,
        `Please don’t forward messages to ${inboxAddress} any more, because you won’t get an answer. If someone asks you for money, call your family on the number you’ve always used before you pay.\n\n${by} did this. If you didn’t expect it, call ${by} now. We’re deleting everything we kept about your family.`,
      ),
    },
    hi: {
      subject: `${by} ने आपके परिवार का Ask Twice बंद कर दिया है`,
      text: letter.hi(
        name,
        `अब ${inboxAddress} पर संदेश मत भेजिए, वहां से कोई जवाब नहीं आएगा। अगर कोई पैसे मांगे, तो भेजने से पहले परिवार को उनके पुराने नंबर पर फ़ोन कीजिए।\n\nयह ${by} ने किया है। अगर आपको इसकी उम्मीद नहीं थी, तो अभी ${by} को फ़ोन करें। आपके परिवार की सारी जानकारी हम मिटा रहे हैं।`,
      ),
    },
  }[locale];
}

export type OutboundTemplate =
  ReplyTemplate | Change['what'] | 'family_deleted' | 'too_many' | 'check' | 'review' | 'invite';
