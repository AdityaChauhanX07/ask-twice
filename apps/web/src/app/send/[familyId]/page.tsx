import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { findParent, latestMessages, maxPictures } from '@/server/parents';
import { requireAddress } from '@/server/sign-in';
import { control } from '../../control';
import { Submit } from '../../submit';
import { Clock, Day } from '../../time';
import { Page, Problem, SignOut } from '../../ui';
import { Pictures } from '../pictures';
import { pageText } from '../text';
import { upload } from './actions';

export const metadata: Metadata = { title: 'Send us a message · Ask Twice' };

type Props = {
  params: Promise<{ familyId: string }>;
  searchParams: Promise<{ problem?: string }>;
};

export default async function SendPage({ params, searchParams }: Props) {
  const { familyId } = await params;
  const { problem = '' } = await searchParams;
  const found = await findParent(familyId, await requireAddress(`/send/${familyId}`));
  if (!found) notFound();

  const { parent } = found;
  const text = pageText[parent.locale];
  const problems: Record<string, string> = text.problems;
  const sent = await latestMessages(parent);
  return (
    <div lang={parent.locale}>
      <Page title={text.title} intro={text.intro} menu={null}>
        {problems[problem] && <Problem>{problems[problem]}</Problem>}
        <form action={upload.bind(null, familyId)} className="grid gap-5">
          <Pictures
            choose={text.choose}
            chosen={text.chosen}
            tooMuch={text.problems.too_much}
            max={maxPictures}
          />
          <label className="block font-semibold">
            {text.paste}
            <textarea name="text" rows={3} maxLength={5000} className={control} />
          </label>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <Submit busy={text.sending}>{text.send}</Submit>
            <p className="text-base text-muted">{text.deletion}</p>
          </div>
        </form>

        {sent.length > 0 && (
          <section className="mt-12">
            <h2 className="subtitle mb-3.5">{text.sent}</h2>
            <ul className="border-ink border-t-2">
              {sent.map(({ id, sentAt, reply, spokenTo }) => (
                <li key={id} className="border-line border-b">
                  <Link
                    href={`/send/${familyId}/${id}`}
                    prefetch={false}
                    className="flex flex-wrap items-baseline justify-between gap-x-6 py-3.5 hover:underline"
                  >
                    <span className="font-semibold">
                      {spokenTo ? text.spokenTo(spokenTo).subject : reply.subject}
                    </span>
                    <span className="text-base text-muted">
                      <Day at={sentAt} locale={parent.locale} short />{' '}
                      <Clock at={sentAt} locale={parent.locale} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        <SignOut label={text.signOut} />
      </Page>
    </div>
  );
}
