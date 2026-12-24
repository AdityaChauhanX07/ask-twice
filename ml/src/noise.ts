import type { Labelled } from './fill.ts';
import type { Message } from './messages.ts';
import { between, pick, type Random } from './random.ts';

const spellings: Record<Message['language'], string[][]> = {
  hinglish: [
    ['hun', 'hu', 'hoon', 'hn'],
    ['hai', 'h', 'he'],
    ['nahi', 'nhi', 'nai', 'nahin'],
    ['main', 'mai', 'me'],
    ['raha', 'rha'],
    ['rahi', 'rhi'],
    ['mera', 'mra'],
    ['bhej', 'bhj'],
    ['kar', 'kr'],
    ['please', 'plz', 'pls'],
    ['aap', 'ap'],
    ['jaldi', 'jldi', 'jaldii'],
    ['theek', 'thik', 'tik'],
    ['bahut', 'bht', 'bohot'],
    ['kya', 'kia'],
    ['aur', 'or'],
    ['paise', 'pese', 'paisa'],
    ['phone', 'fone', 'fon'],
    ['number', 'no', 'nmbr'],
  ],
  en: [
    ['please', 'pls', 'plz'],
    ['you', 'u'],
    ['your', 'ur'],
    ['are', 'r'],
    ['because', 'coz', 'bcoz'],
    ["I'm", 'im', 'Im'],
    ["don't", 'dont'],
    ["can't", 'cant'],
    ["it's", 'its'],
    ['tomorrow', 'tmrw', 'tommorow'],
    ['urgently', 'urgent'],
    ['and', '&', 'n'],
    ['money', 'mony'],
    ['received', 'recieved'],
  ],
  hi: [
    ['हूँ', 'हूं', 'हु'],
    ['फ़ोन', 'फोन'],
    ['नहीं', 'नही'],
    ['में', 'मे'],
    ['ज़रूरत', 'जरूरत'],
    ['ज़रूरी', 'जरूरी'],
    ['हैं', 'है'],
    ['रुपये', 'रुपए', 'रूपये'],
    ['माँ', 'मां'],
  ],
};

/** Respells the words around the slots the way people type on a phone. */
export function retype(message: Message, random: Random): Message {
  const sloppiness = pick(random, [0, 0, 0.3, 0.7]);
  const swaps = new Map(
    spellings[message.language].map(([word, ...others]) => [word, pick(random, others)]),
  );
  let text = message.text.replace(/(?<![{\p{L}\p{M}])[\p{L}\p{M}']+(?![}\p{L}\p{M}])/gu, (word) =>
    random() < sloppiness ? (swaps.get(word) ?? word) : word,
  );
  if (random() < sloppiness) text = text.replace(/[.,!।](?=\s|$)/g, '');
  if (random() < 0.1) text += pick(random, [' 🙏', ' 🙏🙏', '!!', ' ...', ' 😭', ' ❤️', ' .']);
  return { ...message, text };
}

export function lowercase({ text, label }: Labelled): Labelled {
  const { claimed_identity: claimed, destination } = label;
  return {
    text: text.toLowerCase(),
    label: {
      ...label,
      claimed_identity: { ...claimed, name: claimed.name?.toLowerCase() ?? null },
      destination: { ...destination, value: destination.value?.toLowerCase() ?? null },
    },
  };
}

const parentNotes = [
  'Beta ye message aaya hai, sahi hai kya?',
  'ye dekho',
  'Is this real?',
  'Please check this',
  'Got this just now',
  'kya karu isme',
  'क्या यह सच है?',
  'यह देखो, अभी आया है',
];

/** What a phone or a mail app puts around a message when a parent forwards it. */
export function forwarded(text: string, random: Random): string {
  const number = `+91 5${between(random, 1000, 9999)} ${between(random, 10_000, 99_999)}`;
  const time = `${between(random, 1, 12)}:${between(random, 10, 59)}`;
  const day = between(random, 1, 28);
  return pick(random, [
    `${pick(random, parentNotes)}\n\n${text}`,
    `${text}\n\n${pick(random, parentNotes)}`,
    `[${time} pm, ${day}/12/2026] ${number}: ${text}`,
    `[${day}/01/27, ${time}:${between(random, 10, 59)} AM] ${number}: ${text}`,
    `Fwd: ${text}`,
    `---------- Forwarded message ---------\nFrom: <${between(random, 1000, 9999)}@mail.example>\nDate: ${day} Dec 2026 at ${time}\nSubject: ${pick(random, ['Hi', 'urgent', 'Fwd:', '(no subject)'])}\nTo: <me@home.example>\n\n${text}`,
  ]);
}

const debris = [...'|~©®«»—_=+*#%&<>[]{}\\/^`\'",.:;०१२३४५६७८९0123456789'];
const letters = [...'aeiournstlbcdhkmpwyABEHIJKLOPRSTWXकतनरसहमपलवय'];

/** Text from a photo so blurred that nobody could say what was asked. */
export function garbled(text: string, random: Random): Labelled {
  const words = text.split(/\s+/).slice(0, between(random, 6, 30));
  const wrecked = words.map((word) => {
    if (word.length <= 2) return random() < 0.3 ? word : pick(random, debris);
    if (random() < 0.3) return pick(random, debris);
    return [...word.slice(0, between(random, 1, 7))]
      .map((letter) => {
        const luck = random();
        return luck < 0.25 ? letter : luck < 0.7 ? pick(random, letters) : pick(random, debris);
      })
      .join('');
  });
  return {
    text: wrecked
      .map((word) => word + pick(random, [' ', ' ', ' ', '\n']))
      .join('')
      .trim(),
    label: {
      request_type: 'none',
      claimed_identity: { relationship: 'unknown', name: null },
      amount: null,
      currency: null,
      destination: { kind: 'none', value: null },
      signals: {
        new_number: false,
        urgency: false,
        secrecy: false,
        emotional_pressure: false,
        instructions_to_ai: false,
      },
      language: 'other',
      route: 'unreadable',
    },
  };
}
