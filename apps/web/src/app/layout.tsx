import type { Metadata } from 'next';
import { Doto, Instrument_Sans, Mukta } from 'next/font/google';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import './globals.css';

const instrument = Instrument_Sans({ subsets: ['latin'], variable: '--font-instrument' });
const mukta = Mukta({
  subsets: ['devanagari'],
  weight: ['400', '600', '700'],
  variable: '--font-mukta',
});
// Only for the display on the board.
const doto = Doto({ subsets: ['latin'], weight: '900', variable: '--font-doto', preload: false });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_BASE_URL ?? 'http://localhost:3000'),
  title: 'Ask Twice',
  description:
    'When a message claims to be family and asks for money, Ask Twice checks with the real person before anyone pays.',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // A page rendered at build time would have no nonce, and its scripts would be blocked.
  await connection();
  return (
    <html lang="en" className={`${instrument.variable} ${mukta.variable} ${doto.variable}`}>
      <body className="bg-ground font-sans text-ink text-lg leading-snug antialiased">
        {children}
      </body>
    </html>
  );
}
