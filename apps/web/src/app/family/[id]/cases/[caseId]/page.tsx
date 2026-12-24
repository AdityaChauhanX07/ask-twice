import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { findCase, historyOf, isUnsettled } from '@/server/cases';
import { findGuardian } from '@/server/families';
import { requireSignIn } from '@/server/sign-in';
import { claimOf, reasons, statusOf } from '@/server/timeline';
import { FamilyMenu } from '../../../../frame';
import { Refresh } from '../../../../refresh';
import { Submit } from '../../../../submit';
import { UsePasskey, WidePage } from '../../../../ui';
import { Details } from '../../details';
import { OnHold } from '../../on-hold';
import { decide } from './actions';

export const metadata: Metadata = { title: 'Forwarded message · Ask Twice' };

type Props = { params: Promise<{ id: string; caseId: string }> };

export default async function CasePage({ params }: Props) {
  const { id, caseId } = await params;
  const path = `/family/${id}/cases/${caseId}`;
  const signIn = await requireSignIn(path);
  if (!signIn.passkeyId) return <UsePasskey returnTo={path} />;
  const guardian = await findGuardian(id, signIn, { demo: true });
  const found = guardian && (await findCase(id, caseId));
  if (!found) notFound();

  const history = await historyOf(found);
  const { isSandbox, name } = guardian.family;
  const { who, wants } = claimOf(found);
  const needsUs = found.case.state === 'guardian_review';
  return (
    <WidePage
      title={`${who} ${wants}`.trim()}
      back={
        isSandbox
          ? { href: '/demo/live', label: 'Back to the demo' }
          : { href: `/family/${id}`, label: `All of ${name}’s messages` }
      }
      menu={isSandbox ? undefined : <FamilyMenu id={id} />}
      intro={
        <>
          <p className="font-semibold text-ink">{statusOf(found)}.</p>
          {needsUs && history.reason && <p>{reasons[history.reason]}</p>}
          {isUnsettled(found.case) && !needsUs && (
            <form action={decide.bind(null, id, caseId)}>
              <input type="hidden" name="decision" value="scam" />
              <Submit look="link">I know it’s a scam. Tell {found.parent.name} not to pay</Submit>
            </form>
          )}
        </>
      }
    >
      {isUnsettled(found.case) && <Refresh />}
      {needsUs && (
        <section className="mt-7 rounded-2xl bg-hold p-4 md:p-6.5">
          <OnHold found={found} />
        </section>
      )}
      <div className="mt-9 border-ink border-t-2 pt-6">
        <Details found={found} history={history} />
      </div>
    </WidePage>
  );
}
