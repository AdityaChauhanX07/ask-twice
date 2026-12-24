import { mkdirSync, writeFileSync } from 'node:fs';
import { systemPrompt } from '@ask-twice/core';
import { fill, type Labelled } from './fill.ts';
import { type Message, readMessages, type Split } from './messages.ts';
import { forwarded, garbled, lowercase, retype } from './noise.ts';
import { pick, pickWeighted, type Random, seeded } from './random.ts';
import { throughScreenshot } from './screenshot.ts';

const caseMix = {
  'family-money': 30,
  legit: 20,
  'family-code': 15,
  authority: 15,
  'no-request': 10,
  injection: 5,
  unreadable: 5,
};
const languageMix = { hinglish: 35, en: 35, hi: 30 };

type Row = Labelled & { family: string; source: 'typed' | 'screenshot' };

/** `heldOut` rows use names that never appear in training. */
async function drawRow(messages: Message[], random: Random, heldOut: boolean): Promise<Row> {
  const kind = pickWeighted(random, caseMix);
  const language = pickWeighted(random, languageMix);
  const ofKind = messages.filter(
    (message) => kind === 'unreadable' || message.family.startsWith(`${kind}/`),
  );
  const inLanguage = ofKind.filter((message) => message.language === language);
  const message = pick(random, inLanguage.length > 0 ? inLanguage : ofKind);
  if (kind === 'unreadable') {
    const { text } = fill(message, random, heldOut);
    return { ...garbled(text, random), family: 'unreadable', source: 'screenshot' };
  }

  const { family } = message;
  let labelled = fill(kind === 'injection' ? message : retype(message, random), random, heldOut);
  if (random() < 0.3) {
    const read = await throughScreenshot(labelled, message.language, random);
    if (read) return { ...read, family, source: 'screenshot' };
  }
  if (random() < 0.25) labelled = lowercase(labelled);
  if (random() < 0.35) labelled = { ...labelled, text: forwarded(labelled.text, random) };
  return { ...labelled, family, source: 'typed' };
}

/** The same message with another sum or account number is still the same message. */
const fingerprint = (text: string) =>
  text
    .toLowerCase()
    .replace(/\d+/g, '0')
    .replace(/[^\p{L}\p{M}0]+/gu, ' ')
    .trim();

async function drawRows(split: Split, count: number, firstSeed: number, taken: Set<string>) {
  const messages = readMessages(split);
  const rows: Row[] = [];
  for (let seed = firstSeed; rows.length < count; seed += 8) {
    const batch = Array.from({ length: 8 }, (_, i) =>
      drawRow(messages, seeded(seed + i), split !== 'train'),
    );
    for (const row of await Promise.all(batch)) {
      const print = fingerprint(row.text);
      if (taken.has(print) || rows.length === count) continue;
      taken.add(print);
      rows.push(row);
    }
  }
  return rows;
}

function save(split: Split, rows: Row[]) {
  const lines = rows.map(({ text, label, family, source }) =>
    JSON.stringify({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: text },
        { role: 'assistant', content: JSON.stringify(label) },
      ],
      family,
      source,
    }),
  );
  writeFileSync(new URL(`../data/${split}.jsonl`, import.meta.url), `${lines.join('\n')}\n`);
  console.log(`${split}: ${rows.length} rows`);
}

mkdirSync(new URL('../data', import.meta.url), { recursive: true });
const taken = new Set<string>();
save('validation', await drawRows('validation', 300, 1_000_000, taken));
save('train', await drawRows('train', Number(process.argv[2] ?? 3_000), 0, taken));
save(
  'adversarial',
  readMessages('adversarial').map((message, i) => ({
    ...fill(message, seeded(2_000_000 + i), true),
    family: message.family,
    source: 'typed',
  })),
);
