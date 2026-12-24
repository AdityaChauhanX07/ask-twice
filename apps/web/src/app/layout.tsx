import type { Metadata } from 'next';
import { Mukta } from 'next/font/google';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import './globals.css';

// One family for Latin and Devanagari, so Hindi and English sit together on a line.
const mukta = Mukta({
  subsets: ['latin', 'devanagari'],
  weight: ['400', '600', '800'],
  variable: '--font-mukta',
});

export const metadata: Metadata = {
  title: 'Ask Twice',
  description:
    'When a message claims to be family and asks for money, Ask Twice checks with the real person before anyone pays.',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // A page rendered at build time would have no nonce, and its scripts would be blocked.
  await connection();
  return (
    <html lang="en" className={mukta.variable}>
      <body className="bg-white font-sans text-ink text-lg leading-relaxed antialiased">
        {children}
      </body>
    </html>
  );
}
