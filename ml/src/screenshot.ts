import { quotedClaim } from '@ask-twice/core';
import { readImage } from '@ask-twice/worker/ocr';
import sharp, { type OverlayOptions } from 'sharp';
import type { Labelled } from './fill.ts';
import type { Message } from './messages.ts';
import { between, pick, type Random } from './random.ts';

const width = 720;
const themes = [
  { page: '#ece5dd', theirs: '#ffffff', ours: '#dcf8c6', ink: '#111111', faint: '#667781' },
  { page: '#ffffff', theirs: '#efefef', ours: '#3797f0', ink: '#111111', faint: '#737373' },
  { page: '#0b141a', theirs: '#202c33', ours: '#005c4b', ink: '#e9edef', faint: '#8696a0' },
];
const savedAs = [
  'HR Team',
  'Hostel',
  'Office',
  'Society Group',
  'Beta',
  'Bank Wale',
  'Do not pick up',
];
const answers = {
  hinglish: ['kaun?', 'haan beta', 'kya hua', 'kitna chahiye', 'ok', 'ruko', 'pehle call karo'],
  en: ['Who is this?', 'ok', 'What happened?', 'How much', 'Yes?', 'wait', 'I will ask dad first'],
  hi: ['कौन?', 'हाँ बेटा', 'क्या हुआ', 'रुको', 'ठीक है', 'पहले फ़ोन करो'],
};

/**
 * Draws the message as a chat, photographs it badly and reads it back with the worker's own OCR.
 * Null when the picture lost something the label depends on.
 */
export async function throughScreenshot(
  { text, label }: Labelled,
  language: Message['language'],
  random: Random,
): Promise<Labelled | null> {
  const reading = await readImage(await drawChat(text, language, random));
  if (!reading) return null;

  const { money, destination } = quotedClaim(label, reading.text);
  const { name } = label.claimed_identity;
  const survived =
    (label.amount === null || money?.amount === label.amount) &&
    (destination !== null) === (label.destination.value !== null) &&
    (name === null || reading.text.includes(name));
  return survived ? { text: reading.text, label } : null;
}

async function drawChat(text: string, language: Message['language'], random: Random) {
  const theme = pick(random, themes);
  const instagram = theme === themes[1];
  const font = pick(random, ['Noto Sans', 'DejaVu Sans', 'Liberation Sans']);
  const layers: OverlayOptions[] = [];
  let hour = between(random, 1, 11);
  let minute = between(random, 0, 40);
  const clock = () => `${hour}:${String(minute).padStart(2, '0')}`;

  async function write(words: string, size: number, color: string, wrapAt = 480) {
    const escaped = words.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const { data, info } = await sharp({
      text: {
        text: `<span foreground="${color}">${escaped}</span>`,
        font: `${font} ${size}`,
        width: wrapAt,
        wrap: 'word-char',
        rgba: true,
      },
    })
      .png()
      .toBuffer({ resolveWithObject: true });
    return { input: data, width: info.width, height: info.height };
  }
  async function put(words: string, size: number, color: string, left: number, top: number) {
    layers.push({ input: (await write(words, size, color)).input, left, top });
  }

  await put(clock(), 20, theme.faint, 30, 14);
  await put(`${between(random, 9, 98)}%`, 20, theme.faint, 640, 14);
  const number = `+91 5${between(random, 1000, 9999)} ${between(random, 10_000, 99_999)}`;
  await put(random() < 0.3 ? pick(random, savedAs) : number, 28, theme.ink, 110, 62);
  await put(pick(random, ['online', 'last seen today', 'Tap for info']), 18, theme.faint, 110, 100);

  let top = 160;
  async function notice(words: string) {
    const { input, height } = await write(words, 17, theme.faint, 560);
    layers.push({ input, left: 80, top });
    top += height + 24;
  }
  const stranger = random() < 0.4;
  if (stranger && instagram) {
    await notice(`${between(random, 0, 9)} followers - ${between(random, 0, 9)} posts`);
    await notice("You don't follow each other on Instagram");
    await notice('New Instagram account      View profile');
  } else if (stranger) {
    await notice(`${between(random, 1, 28)} ${pick(random, ['October', 'November'])} 2026`);
    await notice(
      'Messages and calls are end-to-end encrypted. No one outside of this chat, not even WhatsApp, can read or listen to them. Tap to learn more.',
    );
  }

  async function bubble(words: string, ours: boolean) {
    const body = await write(words, 26, theme.ink);
    const time = await write(`${clock()} PM`, 16, theme.faint);
    const box = { width: Math.max(body.width, time.width) + 40, height: body.height + 56 };
    const left = ours ? width - box.width - 24 : 24;
    const shape = `<svg xmlns="http://www.w3.org/2000/svg" width="${box.width}" height="${box.height}"><rect width="100%" height="100%" rx="16" fill="${ours ? theme.ours : theme.theirs}"/></svg>`;
    layers.push(
      { input: Buffer.from(shape), left, top },
      { input: body.input, left: left + 20, top: top + 14 },
      { input: time.input, left: left + box.width - time.width - 14, top: top + body.height + 28 },
    );
    top += box.height + 18;
    minute += between(random, 0, 3);
    if (minute > 59) {
      hour += 1;
      minute -= 60;
    }
  }

  for (const part of splitUp(text, random)) {
    await bubble(part, false);
    if (random() < 0.25) await bubble(pick(random, answers[language]), true);
  }
  if (stranger && !instagram && random() < 0.5) {
    await notice(
      "The sender won't see if you read their messages until you reply or add them as a contact",
    );
    await notice(pick(random, ['Block      Add', 'You blocked this contact. Tap to unblock.']));
  }
  await put('Message', 24, theme.faint, 90, top + 24);

  const screen = await sharp({
    create: { width, height: top + 90, channels: 3, background: theme.page },
  })
    .composite(layers)
    .png()
    .toBuffer();
  return sharp(screen)
    .resize({ width: between(random, 480, width) })
    .jpeg({ quality: between(random, 35, 85) })
    .toBuffer();
}

/** People send a thought at a time. */
function splitUp(text: string, random: Random): string[] {
  const parts: string[] = [];
  for (const sentence of text.split(/(?<=[.!?।])(?<!\bRs\.)\s+/)) {
    if (parts.length > 0 && random() < 0.5) parts[parts.length - 1] += ` ${sentence}`;
    else parts.push(sentence);
  }
  return parts;
}
