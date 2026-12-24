import type { Locale } from '@ask-twice/core';

export type Sample = {
  /** The language it's written in: Hindi in Latin letters is hi-Latn. */
  lang: string;
  text: string;
  /** In English, for visitors who can't read it. */
  meaning?: string;
  amount: number;
  currency: string;
  money: string;
  /** The display's font has no sign for rupees. */
  onDisplay: string;
  destination: string;
};

/** The made-up message on the home page and in the demo, for a mother who reads English or Hindi. */
export const samples: Record<Locale, Sample> = {
  en: {
    lang: 'en',
    text: 'Hi Mom, I dropped my phone, this is my new number. Can you send $500 on Zelle for the repair? I’ll pay you back tonight',
    amount: 500,
    currency: 'USD',
    money: '$500',
    onDisplay: '$500',
    destination: 'repairs@example.com',
  },
  hi: {
    lang: 'hi-Latn',
    text: 'Mummy laptop ka payment atak gaya, 20,000 bhej do is UPI pe, shaam ko lauta dunga',
    meaning:
      'Mummy, my laptop payment is stuck. Send 20,000 to this UPI ID, I’ll pay you back this evening.',
    amount: 20_000,
    currency: 'INR',
    money: '₹20,000',
    onDisplay: '20,000',
    destination: 'lap.pay@examplebank',
  },
};
