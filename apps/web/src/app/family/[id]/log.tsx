import Link from 'next/link';
import type { latestCases } from '@/server/cases';
import { claimOf, statusOf } from '@/server/timeline';
import { Clock, Day } from '../../time';

type Row = Awaited<ReturnType<typeof latestCases>>[number];

/** The forwarded messages as an operator's log: who it said it was, and whom we got through to. */
export function CallLog({ familyId, rows }: { familyId: string; rows: Row[] }) {
  return (
    <ol className="border-ink border-t-2">
      {rows.map((row) => {
        const { who, wants } = claimOf(row);
        const { id, state, createdAt } = row.case;
        return (
          <li key={id} className="border-line border-b">
            <Link
              href={`/family/${familyId}/cases/${id}`}
              prefetch={false}
              className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1 py-3.5 text-base text-muted md:min-h-22 md:grid-cols-[6.5rem_minmax(0,1fr)_13rem_minmax(0,1.1fr)] md:py-0"
            >
              <span className="max-md:order-2 max-md:text-right">
                <b className="block font-semibold text-ink">
                  <Day at={createdAt} short />
                </b>
                <Clock at={createdAt} />
              </span>
              <span className="max-md:order-1">
                <b className="block font-semibold text-ink text-lg">{who}</b>
                {wants}
              </span>
              <Cord reached={reachedBy(row)} />
              <span className="max-md:order-4 max-md:col-span-2">
                <b
                  className={`font-semibold text-lg underline-offset-4 group-hover:underline ${looks[state]}`}
                >
                  {statusOf(row)}
                </b>
                <span className="block">{waited(row)}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

// No green for a yes: they said they sent it, which doesn't make it a good idea to pay.
const looks: Record<Row['case']['state'], string> = {
  guardian_review: 'rounded bg-hold px-2 py-0.5 text-ink',
  denied: 'text-stop',
  unverified: 'text-stop',
  reading: 'text-ink',
  checking: 'text-ink',
  confirmed: 'text-ink',
  closed: 'text-ink',
};

function waited({ case: { createdAt, closedAt, state } }: Row) {
  if (!closedAt || state === 'closed') return null;
  const minutes = Math.max(1, Math.round((closedAt.getTime() - createdAt.getTime()) / 60_000));
  if (minutes >= 120) return `after ${Math.round(minutes / 60)} hours`;
  return minutes === 1 ? 'after a minute' : `after ${minutes} minutes`;
}

type Reached = 'them' | 'nobody' | 'not tried';

function reachedBy({ case: { state }, claimed, closer }: Row): Reached {
  if (closer?.role === 'contact') return 'them';
  return claimed && (state === 'checking' || state === 'unverified') ? 'nobody' : 'not tried';
}

/** The parent's jack on the left and the relative's on the right, joined if they answered. */
function Cord({ reached }: { reached: Reached }) {
  return (
    <svg
      viewBox="0 0 210 58"
      fill="none"
      aria-hidden="true"
      className={`mt-3 w-52 max-md:order-3 max-md:col-span-2 max-md:mt-1 max-md:w-38 ${reached === 'not tried' ? 'max-md:hidden' : ''}`}
    >
      {reached === 'them' && (
        <path
          d="M15 15C34 62 176 62 195 15"
          className="stroke-cord"
          strokeWidth="6"
          strokeLinecap="round"
        />
      )}
      {reached === 'nobody' && (
        <>
          <path d="M15 15C24 58 74 54 104 41" className="stroke-cord" strokeWidth="6" />
          <path d="M104 41l20-8" className="stroke-ink" strokeWidth="12" />
          <path d="M124 33l9-3.5" stroke="#8b887f" strokeWidth="6" />
        </>
      )}
      <Jack x={15} isUsed={reached !== 'not tried'} />
      {reached !== 'not tried' && <Jack x={195} isUsed={reached === 'them'} />}
    </svg>
  );
}

const Jack = ({ x, isUsed }: { x: number; isUsed: boolean }) => (
  <>
    <circle cx={x} cy="15" r="11" className="fill-[#d9d6cd] stroke-ink" strokeWidth="1.5" />
    <circle cx={x} cy="15" r="6" className={isUsed ? 'fill-cord' : 'fill-ink'} />
  </>
);
