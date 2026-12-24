import Link from 'next/link';
import type { ReactNode } from 'react';
import { button } from './button';

/** Two jacks joined by a cord. */
export function Mark() {
  return (
    <svg width="26" height="20" viewBox="0 0 26 20" fill="none" aria-hidden="true">
      <path
        d="M5 11C5-1 21-1 21 11"
        className="stroke-cord in-[.bg-stop]:stroke-current"
        strokeWidth="2.8"
      />
      <g stroke="currentColor" strokeWidth="2.4">
        <circle cx="5" cy="15" r="3.8" />
        <circle cx="21" cy="15" r="3.8" />
      </g>
    </svg>
  );
}

/** Every page starts with this. Where someone has one thing to do, there is no menu. */
export function Header({ children }: { children?: ReactNode }) {
  return (
    <header className="mx-4 flex h-15 shrink-0 items-center justify-between md:mx-14 md:h-18 print:hidden">
      <Link
        href="/"
        prefetch={false}
        className="flex items-center gap-2.5 font-semibold text-xl tracking-tight"
      >
        <Mark />
        Ask Twice
      </Link>
      {children && (
        <nav aria-label="Main" className="flex items-center gap-7 text-base">
          {children}
        </nav>
      )}
    </header>
  );
}

type MenuLinkProps = { href: string; onPhones?: boolean; children: ReactNode };

export function MenuLink({ href, onPhones, children }: MenuLinkProps) {
  return (
    <Link
      href={href}
      prefetch={false}
      className={`underline-offset-5 hover:underline ${onPhones ? '' : 'max-md:hidden'}`}
    >
      {children}
    </Link>
  );
}

export function SiteMenu() {
  return (
    <>
      <MenuLink href="/demo">How it works</MenuLink>
      <MenuLink href="/privacy">What we keep</MenuLink>
      <MenuLink href="/scores">Our scores</MenuLink>
      <MenuLink href="/family">Sign in</MenuLink>
      <Link href="/family/new" prefetch={false} className={button.small}>
        Set it up
      </Link>
    </>
  );
}

export function FamilyMenu({ id }: { id: string }) {
  return (
    <>
      <MenuLink href={`/family/${id}`} onPhones>
        Messages
      </MenuLink>
      <MenuLink href={`/family/${id}/people`} onPhones>
        People
      </MenuLink>
      <MenuLink href={`/family/${id}/card`}>Fridge card</MenuLink>
      <MenuLink href="/privacy">What we keep</MenuLink>
    </>
  );
}

export function Footer() {
  return (
    <footer className="mx-4 mt-auto flex flex-wrap items-baseline gap-x-7 gap-y-2 border-line border-t py-6 text-base text-muted md:mx-14 print:hidden">
      <Link href="/send" prefetch={false} className="text-ink underline underline-offset-5">
        Send us a message to check <span lang="hi">(संदेश की जांच)</span>
      </Link>
      {[
        ['/demo', 'How it works'],
        ['/privacy', 'What we keep'],
        ['/scores', 'Our scores'],
        ['/family', 'Sign in'],
        ['https://github.com/AdityaChauhanX07/syntax_hacks', 'Source code'],
      ].map(([href = '', label]) => (
        <Link
          key={href}
          href={href}
          prefetch={false}
          className="underline-offset-5 hover:underline"
        >
          {label}
        </Link>
      ))}
    </footer>
  );
}
