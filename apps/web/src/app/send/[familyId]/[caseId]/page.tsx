import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { findMessage, findParent } from '@/server/parents';
import { requireAddress } from '@/server/sign-in';
import { button } from '../../../button';
import { replyLooks } from '../../../looks';
import { Refresh } from '../../../refresh';
import { Screen, ScreenTitle } from '../../../screen';
import { Clock, Day } from '../../../time';
import { pageText } from '../../text';

export const metadata: Metadata = { title: 'Our answer · Ask Twice' };

type Props = { params: Promise<{ familyId: string; caseId: string }> };

export default async function AnswerPage({ params }: Props) {
  const { familyId, caseId } = await params;
  const back = `/send/${familyId}`;
  const found = await findParent(familyId, await requireAddress(`${back}/${caseId}`));
  const message = found && (await findMessage(found.parent, caseId));
  if (!message) notFound();

  const { locale } = found.parent;
  const text = pageText[locale];
  const { template, sentAt, spokenTo, waiting } = message;
  const reply = spokenTo ? text.spokenTo(spokenTo) : message.reply;
  return (
    <div lang={locale}>
      <Screen look={replyLooks[spokenTo ? 'spoken_to' : template]}>
        {waiting && <Refresh />}
        <div aria-live="polite">
          <ScreenTitle>{reply.subject}</ScreenTitle>
          <p className="mt-5 whitespace-pre-line text-[1.375rem] leading-normal wrap-anywhere">
            {reply.text}
          </p>
        </div>
        <div className="mt-auto pt-10">
          {waiting && <p className="mb-3">{text.updates}</p>}
          <p className="flex flex-wrap items-baseline justify-between gap-x-6">
            <Link href={back} className={button.link}>
              {text.another}
            </Link>
            <span>
              <Day at={sentAt} locale={locale} short /> <Clock at={sentAt} locale={locale} />
            </span>
          </p>
        </div>
      </Screen>
    </div>
  );
}
