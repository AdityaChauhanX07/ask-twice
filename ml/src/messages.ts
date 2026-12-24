import { readFileSync } from 'node:fs';
import { type Extraction, relationships, requestTypes } from '@ask-twice/core';
import { z } from 'zod';

const columns = z.object({
  language: z.enum(['hi', 'en', 'hinglish']),
  request: z.enum(requestTypes),
  /** A child is a son or a daughter, whichever [he|she] words get filled in. */
  sender: z.enum([...relationships, 'child']),
  gender: z.enum(['m', 'f']).optional(),
  signals: z.string().regex(/^(?:-|[NUSEI]+)$/),
  text: z.string().min(1),
});

export type Message = Omit<z.infer<typeof columns>, 'signals'> & {
  family: string;
  signals: Extraction['signals'];
};

export type Split = 'train' | 'validation' | 'adversarial' | 'final';

/**
 * Reads messages/<split>.txt. Each "# case/family" line is followed by its messages:
 * language | request | sender[:gender] | signals | text with {slots} and [he|she] words
 */
export function readMessages(split: Split): Message[] {
  const file = readFileSync(new URL(`../messages/${split}.txt`, import.meta.url), 'utf8');
  const messages: Message[] = [];
  let family = '';
  for (const line of file.trimEnd().split('\n')) {
    if (line.startsWith('# ')) {
      family = line.slice(2);
      continue;
    }
    const [language, request, who, signals, text] = line.split(' | ');
    const [sender, gender] = who?.split(':') ?? [];
    const row = columns.parse({ language, request, sender, gender, signals, text });
    messages.push({
      ...row,
      family,
      signals: {
        new_number: row.signals.includes('N'),
        urgency: row.signals.includes('U'),
        secrecy: row.signals.includes('S'),
        emotional_pressure: row.signals.includes('E'),
        instructions_to_ai: row.signals.includes('I'),
      },
    });
  }
  return messages;
}
