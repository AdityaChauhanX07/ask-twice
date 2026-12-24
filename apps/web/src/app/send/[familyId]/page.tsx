import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { findParent, latestMessages, maxPictures } from '@/server/parents';
import { requireAddress } from '@/server/sign-in';
import { Submit } from '../../submit';
import { control, Page, Problem, SignOut, Time } from '../../ui';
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
      <Page title={text.title}>
        {problems[problem] && <Problem>{problems[problem]}</Problem>}
        <p>{text.intro}</p>
        <form action={upload.bind(null, familyId)} className="mt-6 grid gap-5">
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
          <Submit busy={text.sending}>{text.send}</Submit>
          <p className="text-base text-muted">{text.deletion}</p>
        </form>

        {sent.length > 0 && (
          <section className="mt-12">
            <h2 className="font-extrabold text-xl">{text.sent}</h2>
            <ul className="mt-3 divide-y divide-line border-line border-y">
              {sent.map(({ id, sentAt, reply, spokenTo }) => (
                <li key={id}>
                  <Link href={`/send/${familyId}/${id}`} className="block py-3 hover:underline">
                    <span className="block font-semibold">
                      {spokenTo ? text.spokenTo(spokenTo).subject : reply.subject}
                    </span>
                    <Time at={sentAt} />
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
