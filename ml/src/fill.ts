import { contactRelationships, type Extraction } from '@ask-twice/core';
import * as fakes from './fakes.ts';
import type { Message } from './messages.ts';
import { between, pick, type Random } from './random.ts';

export type Labelled = { text: string; label: Extraction };

/** Turns one written message into a labelled one, with invented people, sums and addresses. */
export function fill(message: Message, random: Random, heldOut: boolean): Labelled {
  const { language, request, sender, signals } = message;
  const script = language === 'hi' ? 'hi' : 'latin';
  const gender = message.gender ?? pick(random, ['m', 'f']);
  const self = fakes.person(random, gender, heldOut);
  const other = (who: fakes.Gender) => {
    let found = fakes.person(random, who, heldOut);
    while (found.latin === self.latin) found = fakes.person(random, who, heldOut);
    return found[script];
  };

  let amount: number | null = null;
  let destination: Extraction['destination'] = { kind: 'none', value: null };
  const address = (who: keyof typeof fakes.address) => pick(random, fakes.address[who][language]);
  const slots: Record<string, () => string> = {
    mum: () => address('mum'),
    dad: () => address('dad'),
    parent: () => address(pick(random, ['mum', 'dad'])),
    gran: () => address('gran'),
    name: () => self[script],
    person: () => other(pick(random, ['m', 'f'])),
    man: () => other('m'),
    bank: () => pick(random, fakes.banks[script]),
    code: () => fakes.digits(random, 6),
    paid: () => between(random, 100, 60_000).toLocaleString('en-IN'),
    amount: () => {
      amount = message.family.startsWith('legit')
        ? fakes.rupees(random, 50, 20_000)
        : fakes.rupees(random, 500, 300_000);
      return fakes.writeRupees(random, amount, language);
    },
    upi: () => {
      const value = fakes.upiId(random, self);
      destination = { kind: 'upi', value };
      return value;
    },
    upi_cut: () => fakes.upiId(random, self).replace(/@(..).*/, `@$1${pick(random, ['…', '...'])}`),
    phone: () => {
      const value = fakes.phoneNumber(random);
      destination = { kind: 'phone', value };
      return value;
    },
    // We only record rupees, so other money leaves the amount empty.
    dollars: () => fakes.foreignSum(random),
    account: () => {
      const { value, written } = fakes.bankAccount(random);
      destination = { kind: 'bank_account', value };
      return written;
    },
    link: () => {
      const value = fakes.link(random);
      destination = { kind: 'link', value };
      return value;
    },
    link_cut: () =>
      `${fakes.link(random).slice(0, between(random, 9, 14))}${pick(random, ['…', '...'])}`,
  };

  const text = message.text
    .replace(/\[([^|\]]*)\|([^|\]]*)\]/g, (_, he, she) => (gender === 'm' ? he : she))
    .replace(/\{(\w+)\}/g, (_, slot) => {
      const write = slots[slot];
      if (!write) throw new Error(`unknown slot {${slot}} in ${message.family}`);
      return write();
    });

  const relationship = sender === 'child' ? (gender === 'm' ? 'son' : 'daughter') : sender;
  const name = message.text.includes('{name}') ? self[script] : null;
  return {
    text,
    label: {
      request_type: request,
      claimed_identity: { relationship, name },
      amount,
      currency: amount === null ? null : 'INR',
      destination,
      signals,
      language,
      route: route(request, relationship, name, signals),
    },
  };
}

/** The last section of the labeling guide. */
function route(
  request: Extraction['request_type'],
  relationship: Extraction['claimed_identity']['relationship'],
  name: string | null,
  signals: Extraction['signals'],
): Extraction['route'] {
  if (signals.instructions_to_ai) return 'guardian_review';
  if (request === 'none') return signals.new_number ? 'guardian_review' : 'none_needed';
  if (relationship === 'unknown') return name === null ? 'guardian_review' : 'trusted_contact';
  const known: readonly string[] = contactRelationships;
  return known.includes(relationship) ? 'trusted_contact' : 'guardian_review';
}
