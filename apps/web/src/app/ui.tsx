import Link from 'next/link';
import type { ReactNode } from 'react';
import { loginUrl } from '@/server/sign-in';
import { button } from './button';
import { Footer, Header, SiteMenu } from './frame';
import { relationshipNames } from './relationships';

type Back = { href: string; label: string };

type PageProps = {
  title: string;
  /** Under the title, before anything there is to do. */
  intro?: ReactNode;
  back?: Back;
  /** Other links than the ones for visitors. Null on pages for parents. */
  menu?: ReactNode;
  children: ReactNode;
};

/** The title on the left, everything else on the right. On a phone one is under the other. */
export function Page({ title, intro, back, menu = <SiteMenu />, children }: PageProps) {
  return (
    <div className="flex min-h-svh flex-col">
      <Header>{menu}</Header>
      <main className="mx-4 grid gap-x-14 gap-y-7 pt-3 pb-16 md:mx-14 md:pt-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="max-w-lg">
          {back && (
            <Link
              href={back.href}
              className="mb-3 inline-block text-base underline underline-offset-5"
            >
              {back.label}
            </Link>
          )}
          <h1 className="title">{title}</h1>
          {intro && <div className="mt-4 text-muted text-xl">{intro}</div>}
        </div>
        <div className="max-w-2xl lg:pt-1.5">{children}</div>
      </main>
      <Footer />
    </div>
  );
}

export function UsePasskey({ returnTo }: { returnTo: string }) {
  return (
    <Page title="Please use your passkey">
      <p>
        We couldn’t tell that you signed in with your passkey. A code from your email isn’t enough,
        because anyone who can read your email could use it. If you don’t have a passkey yet, you’ll
        be offered one after the code.
      </p>
      <a href={loginUrl(returnTo)} className={`${button.main} mt-6`}>
        Sign in again with your passkey
      </a>
    </Page>
  );
}

export function SignOut({ label = 'Sign out' }: { label?: string }) {
  return (
    <form method="post" action="/auth/logout" className="mt-6">
      <button type="submit" className={button.link}>
        {label}
      </button>
    </form>
  );
}

export const control =
  'mt-1.5 min-h-12 w-full rounded-lg border-2 border-ink bg-paper px-3.5 py-2.5 font-normal';

export function Field({
  label,
  name,
  type = 'text',
  placeholder,
}: {
  label: string;
  name: string;
  type?: 'text' | 'email';
  placeholder?: string;
}) {
  return (
    <label className="block font-semibold">
      {label}
      <input
        name={name}
        type={type}
        required
        maxLength={type === 'email' ? 254 : 40}
        placeholder={placeholder}
        autoComplete="off"
        className={control}
      />
    </label>
  );
}

export function Language({ name, preferred }: { name: string; preferred: 'en' | 'hi' }) {
  return (
    <label className="block font-semibold">
      Language for our emails
      <select name={name} defaultValue={preferred} className={`${control} dropdown`}>
        <option value="hi">हिन्दी</option>
        <option value="en">English</option>
      </select>
    </label>
  );
}

export function Relationship({ label, name }: { label: string; name: string }) {
  return (
    <label className="block font-semibold">
      {label}
      <select name={name} required defaultValue="" className={`${control} dropdown`}>
        <option value="" disabled>
          Choose one
        </option>
        {Object.entries(relationshipNames).map(([relationship, title]) => (
          <option key={relationship} value={relationship}>
            {title}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Problem({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="mb-6 rounded-lg bg-hold px-5 py-4">
      {children}
    </p>
  );
}

const inIndia = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

export function Time({ at }: { at: Date }) {
  return (
    <time dateTime={at.toISOString()} className="text-base text-muted">
      {inIndia.format(at)}
    </time>
  );
}
