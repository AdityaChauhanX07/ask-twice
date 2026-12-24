import type { Locale } from '@ask-twice/core';

export type Lamp = 'off' | 'soft' | 'on' | 'blink';

export type BoardState = {
  display: [string, string, string];
  lamps: [Lamp, Lamp, Lamp];
  onHold: boolean;
  /** The jack the loose end of the cord is in, or null if it lies on the desk. */
  cordTo: number | null;
};

/** A name under a lamp. Written in pencil until that person has joined. */
export type Plate = { name: string; about: string; joined: boolean } | null;

/** What the board shows at each point of the made-up check. */
export const calls = {
  quiet: (time) => ({
    display: ['no calls', '', time],
    lamps: ['off', 'off', 'off'],
    onHold: false,
    cordTo: null,
  }),
  waiting: (time, sum) => ({
    display: ['says it’s Rohan', `wants ${sum}`, `new number   ${time}`],
    lamps: ['soft', 'off', 'off'],
    onHold: true,
    cordTo: null,
  }),
  asking: (time) => ({
    display: ['asking Rohan', 'Sunita on hold', time],
    lamps: ['blink', 'off', 'off'],
    onHold: true,
    cordTo: 0,
  }),
  askingPriyaToo: (time) => ({
    display: ['asking Priya too', 'Sunita on hold', time],
    lamps: ['blink', 'blink', 'off'],
    onHold: true,
    cordTo: 0,
  }),
  no: (time) => ({
    display: ['Rohan says no', 'don’t pay', `passkey used  ${time}`],
    lamps: ['on', 'off', 'off'],
    onHold: true,
    cordTo: 0,
  }),
  yes: (time, sum) => ({
    display: ['Rohan says yes', `check ${sum}`, `passkey used  ${time}`],
    lamps: ['on', 'off', 'off'],
    onHold: false,
    cordTo: 0,
  }),
  notSure: (time) => ({
    display: ['Rohan isn’t sure', 'asking Priya', time],
    lamps: ['off', 'blink', 'off'],
    onHold: true,
    cordTo: 0,
  }),
  nobody: (time) => ({
    display: ['nobody answered', 'don’t pay', time],
    lamps: ['off', 'off', 'off'],
    onHold: true,
    cordTo: 0,
  }),
} satisfies Record<string, (time: string, sum: string) => BoardState>;

export const sharmas: Record<Locale, Plate[]> = {
  en: [
    { name: 'Rohan', about: 'son', joined: true },
    { name: 'Priya', about: 'daughter', joined: true },
    { name: 'Arun', about: 'brother', joined: true },
  ],
  hi: [
    { name: 'रोहन', about: 'Rohan, son', joined: true },
    { name: 'प्रिया', about: 'Priya, daughter', joined: true },
    { name: 'अरुण', about: 'Arun, brother', joined: true },
  ],
};
