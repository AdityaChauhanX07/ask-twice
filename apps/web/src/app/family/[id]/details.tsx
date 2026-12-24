import type { ReactNode } from 'react';
import { claimedIdentity, type findCase, type historyOf } from '@/server/cases';
import { originalMessage } from '@/server/message';
import { claimOf } from '@/server/timeline';
import { Forwarded } from '../../forwarded';
import { Timeline } from '../../timeline';
import { Problem } from '../../ui';

type Case = NonNullable<Awaited<ReturnType<typeof findCase>>>;
type Props = { found: Case; history: Awaited<ReturnType<typeof historyOf>> };

const warnings: Record<string, string> = {
  new_number: 'says it’s a new number',
  urgency: 'is in a hurry',
  secrecy: 'wants it kept secret',
  emotional_pressure: 'plays on feelings',
  instructions_to_ai: 'gives our software instructions',
};

/** Everything we know about one forwarded message. */
export async function Details({ found, history }: Props) {
  const { id, familyId } = found.case;
  const [message, read] = await Promise.all([originalMessage(found.message), whatWeRead(found)]);
  return (
    <div className="grid gap-x-10 gap-y-8 text-base lg:grid-cols-[1.05fr_1fr_1.25fr]">
      <Column title={`What ${found.parent.name} sent`}>
        <Forwarded
          parent={found.parent.name}
          message={message}
          path={`/family/${familyId}/cases/${id}`}
        />
      </Column>
      <Column title="What our model read. It can be wrong.">
        {read ? (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">
            {read.map(([name, value]) => (
              <div key={name} className="contents">
                <dt>{name}</dt>
                <dd className="font-medium wrap-anywhere">{value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p>Nothing it could use.</p>
        )}
      </Column>
      <Column title="What happened">
        <Timeline entries={history.entries} />
        {history.intact ? (
          <p className="mt-4">
            Your local time. Every line carries a fingerprint of the one before it, and they all
            match.
          </p>
        ) : (
          <Problem>A line in this family’s log was changed after it was written.</Problem>
        )}
      </Column>
    </div>
  );
}

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 font-semibold text-lg">{title}</h2>
      {children}
    </section>
  );
}

async function whatWeRead(found: Case) {
  const from = await claimedIdentity(found.message.id);
  if (!from) return null;
  const { destination, flags } = found.case;
  const relationship = from.relationship === 'unknown' ? null : from.relationship.replace('_', ' ');
  const signs = flags.flatMap((flag) => warnings[flag] ?? []);
  const who = [from.name, relationship].filter(Boolean).join(', ');
  const wants = claimOf(found).wants;
  return [
    ['From', who || 'Doesn’t say'],
    ['Request', wants ? `It ${wants}` : 'None'],
    ...(destination ? [['Pay to', destination]] : []),
    ...(signs.length > 0 ? [['Signs', `It ${new Intl.ListFormat('en').format(signs)}`]] : []),
  ] as [string, string][];
}
