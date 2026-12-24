/** A sum as a message gives it. The currency is null if the message doesn't say. */
export type Money = { amount: number; currency: string | null };

// How messages write each currency, before or after the number. The ones that end in "$" come before
// the bare sign, which we take for US dollars and always show as "$" again.
const marks: Record<string, string> = {
  INR: String.raw`₹|rs\.?|inr|rupees?|rupa?y[ae]|रुपये|रुपए|रुपया|रु\.?|\/-`,
  CAD: String.raw`ca?\$|cad`,
  AUD: String.raw`au?\$|aud`,
  NZD: String.raw`nz\$|nzd`,
  SGD: String.raw`s\$|sgd`,
  HKD: String.raw`hk\$|hkd`,
  BRL: String.raw`r\$|brl|reais`,
  USD: String.raw`us\$|\$|usd|dollars?|bucks|डॉलर`,
  GBP: '£|gbp|pounds?|quid',
  EUR: '€|eur|euros?',
  AED: 'aed|dhs?|dirhams?',
  SAR: 'sar|riyals?',
  NGN: '₦|ngn|naira',
  GHS: 'gh₵|₵|ghs|cedis?',
  KES: 'kes|kshs?',
  ZAR: String.raw`zar|rand|r(?=\d)`,
  PHP: '₱|php',
  MYR: 'myr|rm|ringgit',
  JPY: '¥|jpy|yen',
};
const scales = [
  { times: 1e3, ways: 'k|thousand' },
  { times: 1e3, ways: 'ha[zj]aa?r|हज़ार|हजार', currency: 'INR' },
  { times: 1e5, ways: 'lakhs?|lac|लाख', currency: 'INR' },
];

const wordEnds = String.raw`(?![\p{L}\p{M}])`;
const anyMark = (side: 'before' | 'after') =>
  Object.entries(marks)
    .map(([code, ways]) => `(?<${side}${code}>${ways})`)
    .join('|');
const anyScale = scales.map(({ ways }, i) => `(?<scale${i}>${ways})`).join('|');
const sum = new RegExp(
  [
    String.raw`(?:(?<!\p{L})(?:${anyMark('before')})\s?)?`,
    // Not part of a longer number, and not a sum in a cryptocurrency.
    String.raw`(?<!\d|\d[.,])(?<number>\d(?:[\d.,]*\d)?)(?!\d|\s?usdt)`,
    String.raw`(?:\s?(?:${anyScale})${wordEnds})?`,
    String.raw`(?:\s?(?:${anyMark('after')})${wordEnds})?`,
  ].join(''),
  'giu',
);

/** Every number in the text that could be a sum of money. Expects western digits. */
export function sumsIn(text: string): Money[] {
  return [...text.matchAll(sum)].map(({ groups = {} }) => {
    const scale = scales.find((_, i) => groups[`scale${i}`]);
    const marked = (side: string) => Object.keys(marks).find((code) => groups[side + code]);
    return {
      amount: Math.round(toNumber(groups.number ?? '') * (scale?.times ?? 1) * 100) / 100,
      currency: marked('before') ?? marked('after') ?? scale?.currency ?? null,
    };
  });
}

/** Reads "1,50,000", "1,450.00" and the "1.450,00" that much of Europe writes. */
function toNumber(written: string): number {
  const [, whole = '', cents = '0'] = /^(.*?)(?:[.,](\d{1,2}))?$/.exec(written) ?? [];
  return Number(`${whole.replace(/[.,]/g, '')}.${cents}`);
}

export function showMoney({ amount, currency }: Money): string {
  const locale = currency === 'INR' ? 'en-IN' : 'en';
  return new Intl.NumberFormat(locale, {
    ...(currency && { style: 'currency', currency }),
    trailingZeroDisplay: 'stripIfInteger',
  }).format(amount);
}
