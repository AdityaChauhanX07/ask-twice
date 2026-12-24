import { between, pick, type Random } from './random.ts';

export type Gender = 'm' | 'f';
export type Name = { latin: string; hi: string };

// Latin and Devanagari spellings. The last three of each are kept for validation.
const names: Record<Gender, [latin: string, hi: string][]> = {
  m: [
    ['Rohan', 'रोहन'],
    ['Arjun', 'अर्जुन'],
    ['Rahul', 'राहुल'],
    ['Vikram', 'विक्रम'],
    ['Imran', 'इमरान'],
    ['Gurpreet', 'गुरप्रीत'],
    ['Karthik', 'कार्तिक'],
    ['Suresh', 'सुरेश'],
    ['Deepak', 'दीपक'],
    ['Nikhil', 'निखिल'],
    ['Sameer', 'समीर'],
    ['Joseph', 'जोसेफ'],
    ['Harsh', 'हर्ष'],
    ['Manoj', 'मनोज'],
    ['Faizan', 'फ़ैज़ान'],
    ['Sandeep', 'संदीप'],
    ['Anil', 'अनिल'],
    ['Yash', 'यश'],
  ],
  f: [
    ['Priya', 'प्रिया'],
    ['Neha', 'नेहा'],
    ['Pooja', 'पूजा'],
    ['Anjali', 'अंजलि'],
    ['Ayesha', 'आयशा'],
    ['Simran', 'सिमरन'],
    ['Kavya', 'काव्या'],
    ['Lakshmi', 'लक्ष्मी'],
    ['Ritu', 'ऋतु'],
    ['Sneha', 'स्नेहा'],
    ['Shruti', 'श्रुति'],
    ['Maria', 'मारिया'],
    ['Nisha', 'निशा'],
    ['Divya', 'दिव्या'],
    ['Swati', 'स्वाति'],
    ['Aditi', 'अदिति'],
    ['Meena', 'मीना'],
    ['Zoya', 'ज़ोया'],
  ],
};

export function person(random: Random, gender: Gender, heldOut: boolean): Name {
  const [latin, hi] = pick(random, heldOut ? names[gender].slice(-3) : names[gender].slice(0, -3));
  return { latin, hi };
}

export const address = {
  mum: {
    hinglish: ['Mummy', 'Mumma', 'Maa', 'Mom', 'Ammi', 'Amma', 'Mummy ji'],
    en: ['Mum', 'Mom', 'Mummy', 'Ma', 'Mumma'],
    hi: ['मम्मी', 'माँ', 'अम्मी', 'मम्मा'],
  },
  dad: {
    hinglish: ['Papa', 'Dad', 'Abbu', 'Appa', 'Papa ji', 'Baba'],
    en: ['Dad', 'Papa', 'Daddy', 'Baba'],
    hi: ['पापा', 'पिताजी', 'अब्बू', 'बाबा'],
  },
  gran: {
    hinglish: ['Dadi', 'Nani', 'Dada ji', 'Nana ji'],
    en: ['Grandma', 'Nani', 'Dadi', 'Grandpa', 'Granny'],
    hi: ['दादी', 'नानी', 'दादाजी', 'नानाजी'],
  },
} as const;

export const banks = {
  latin: ['SBN Bank', 'National Bank', 'Bharat Gramin Bank', 'Suraksha Bank', 'City Union Trust'],
  hi: ['एसबीएन बैंक', 'नेशनल बैंक', 'भारत ग्रामीण बैंक', 'सुरक्षा बैंक'],
} as const;

// None of these is a handle or a domain that anyone can register.
const handles = ['examplebank', 'okexample', 'sbnpay', 'janpay', 'gramin', 'ptexample', 'nbst'];
const sites = ['kyc-update', 'sbn-rewards', 'parcel-track', 'e-challan', 'help-desk', 'm.pay-now'];

export function digits(random: Random, count: number): string {
  return Array.from({ length: count }, (_, i) => between(random, i === 0 ? 1 : 0, 9)).join('');
}

export function upiId(random: Random, name: Name): string {
  const first = name.latin.toLowerCase();
  const user = pick(random, [
    `${first}.${pick(random, [...'bcdgkmprsv'])}`,
    `${first}${between(random, 1, 999)}`,
    `${first}-${between(random, 1, 9)}`,
    `${pick(random, ['pay', 'care', 'fees', 'store'])}.${digits(random, 4)}`,
    mobile(random),
  ]);
  return `${user}@${pick(random, handles)}`;
}

// Indian mobile numbers start with 6 to 9, so one that starts with 5 can't belong to anybody.
const mobile = (random: Random) => `5${digits(random, 9)}`;

export function phoneNumber(random: Random): string {
  const number = mobile(random);
  const grouped = `${number.slice(0, 5)} ${number.slice(5)}`;
  return pick(random, [number, number, grouped, `+91 ${grouped}`, `+91${number}`, `0${number}`]);
}

export function bankAccount(random: Random): { value: string; written: string } {
  const value = digits(random, pick(random, [11, 12, 14, 15]));
  const ifsc = `${pick(random, ['SBNX', 'NBST', 'BGBX'])}0${digits(random, 6)}`;
  const written = pick(random, [
    `${value} IFSC ${ifsc}`,
    `${value} (IFSC ${ifsc})`,
    `${value}, IFSC code: ${ifsc}`,
    `A/c no. ${value}, ${ifsc}`,
    value,
  ]);
  return { value, written };
}

export function link(random: Random): string {
  const path = pick(random, [
    '',
    '/',
    `/${digits(random, 5)}`,
    `/v${digits(random, 2)}k`,
    '/verify',
  ]);
  return `${pick(random, ['http://', 'https://', ''])}${pick(random, sites)}.example${path}`;
}

/** A round sum, as people ask for, spread evenly from small to large. */
export function rupees(random: Random, low: number, high: number): number {
  const sum = low * (high / low) ** random();
  const step = sum < 500 ? 10 : sum < 5_000 ? 100 : sum < 50_000 ? 500 : 5_000;
  return random() < 0.1 ? Math.round(sum) : Math.max(low, Math.round(sum / step) * step);
}

export function writeRupees(random: Random, sum: number, language: 'hi' | 'en' | 'hinglish') {
  const grouped = sum.toLocaleString('en-IN');
  const ways = [`${sum}`, grouped, `₹${grouped}`, `₹${sum}`];
  const thousands = sum / 1_000;
  const lakhs = sum / 100_000;
  if (language === 'hi') {
    ways.push(`${grouped} रुपये`, `${sum} रुपये`, `${devanagari(sum)} रुपये`);
    if (Number.isInteger(thousands) && thousands < 100)
      ways.push(`${thousands} हज़ार`, `${thousands} हजार रुपये`);
    if (Number.isInteger(lakhs * 10) && lakhs >= 1) ways.push(`${lakhs} लाख`, `${lakhs} लाख रुपये`);
    return pick(random, ways);
  }
  ways.push(`Rs ${grouped}`, `Rs.${sum}`, `Rs. ${grouped}/-`);
  if (language === 'hinglish') ways.push(`${sum} rupees`, `${sum} rs`);
  if (Number.isInteger(thousands) && thousands < 100) {
    ways.push(`${thousands}k`);
    ways.push(language === 'en' ? `${thousands} thousand` : `${thousands} hazar`);
  }
  if (Number.isInteger(lakhs * 10) && lakhs >= 1) ways.push(`${lakhs} lakh`, `Rs ${lakhs} lakhs`);
  return pick(random, ways);
}

export function foreignSum(random: Random): string {
  const sum = rupees(random, 20, 5_000);
  const grouped = sum.toLocaleString('en-US');
  return pick(random, [
    `$${grouped}`,
    `$${sum}`,
    `${sum} dollars`,
    `£${sum}`,
    `€${sum}`,
    `${sum} USDT`,
    `USD ${sum}`,
    `AED ${sum}`,
  ]);
}

const devanagari = (sum: number) =>
  String(sum).replace(/\d/g, (digit) => String.fromCharCode(0x0966 + Number(digit)));
