import { contactRelationships } from '@ask-twice/core';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { loginUrl } from '@/server/sign-in';

type Back = { href: string; label: string };

export function Page({
  title,
  back,
  children,
}: {
  title: string;
  back?: Back;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto max-w-xl px-5 py-10">
      <p className="font-extrabold print:hidden">Ask Twice</p>
      {back && (
        <Link href={back.href} className="mt-6 block text-base text-muted underline">
          {back.label}
        </Link>
      )}
      <h1 className="mt-8 mb-4 font-extrabold text-3xl leading-tight">{title}</h1>
      {children}
    </main>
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
      <a href={loginUrl(returnTo)} className="mt-6 inline-block font-semibold underline">
        Sign in again with your passkey
      </a>
    </Page>
  );
}

export function SignOut({ label = 'Sign out' }: { label?: string }) {
  return (
    <form method="post" action="/auth/logout" className="mt-6">
      <button type="submit" className="cursor-pointer font-semibold underline">
        {label}
      </button>
    </form>
  );
}

export const control = 'mt-1 w-full rounded-lg border border-muted bg-white px-3 py-2 font-normal';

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
      <select name={name} defaultValue={preferred} className={control}>
        <option value="hi">हिन्दी</option>
        <option value="en">English</option>
      </select>
    </label>
  );
}

export const relationshipNames: Record<(typeof contactRelationships)[number], string> = {
  son: 'Son',
  daughter: 'Daughter',
  grandchild: 'Grandchild',
  sibling: 'Brother or sister',
  spouse: 'Husband or wife',
  other_relative: 'Another relative',
  friend: 'Friend',
};

export function Relationship({ label, name }: { label: string; name: string }) {
  return (
    <label className="block font-semibold">
      {label}
      <select name={name} required defaultValue="" className={control}>
        <option value="" disabled>
          Choose one
        </option>
        {contactRelationships.map((relationship) => (
          <option key={relationship} value={relationship}>
            {relationshipNames[relationship]}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Problem({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="my-4 rounded-lg bg-hold px-4 py-3">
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
